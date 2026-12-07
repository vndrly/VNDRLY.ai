using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Threading;
internal sealed class SyntheticPolls:HttpMessageHandler
{
 internal readonly Dictionary<string,object> Session=new Dictionary<string,object>{{"userId",2000000011},{"activeMembershipId",2000000012},{"vendorId",2000000013},{"partnerId",0},{"role","admin"}};
 internal readonly List<string> Creates=new List<string>(),Publishes=new List<string>();internal bool LoseCreateResponse,RefusePublishOnce;
 internal string RequiredJournalFolder;internal bool MissingJournalTransport;
 private readonly JavaScriptSerializer json=new JavaScriptSerializer();private readonly Dictionary<string,string> ids=new Dictionary<string,string>();private readonly Dictionary<string,Dictionary<string,object>> configs=new Dictionary<string,Dictionary<string,object>>();private readonly HashSet<string> published=new HashSet<string>();
 protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken cancel){object result;var path=request.RequestUri.AbsolutePath;var status=HttpStatusCode.OK;
  if(path=="/api/auth/me")result=Session;
  else if(path=="/api/work-hub/form-campaigns/options")result=new{owner=new{type="vendor",id=2000000013},people=new[]{new{userId=2000000021,name="Synthetic member",role="field_employee"}}};
  else if(path=="/api/work-hub/form-campaigns"&&request.Method==HttpMethod.Post){if(RequiredJournalFolder!=null&&(!Directory.Exists(RequiredJournalFolder)||Directory.GetFiles(RequiredJournalFolder).Length==0))MissingJournalTransport=true;var body=await request.Content.ReadAsStringAsync();Creates.Add(body);var command=json.DeserializeObject(body) as Dictionary<string,object>;var op=(string)command["operationId"];if(!ids.ContainsKey(op)){ids[op]=Guid.NewGuid().ToString();configs[ids[op]]=command["payload"] as Dictionary<string,object>;}if(LoseCreateResponse){LoseCreateResponse=false;throw new HttpRequestException("Synthetic lost create receipt");}result=new{operationId=op,appliedAt="2026-12-06T20:00:00Z",replayed=Creates.Count>1,resource=new{campaignId=ids[op],state=new{status="draft",version=0}}};}
  else if(path.EndsWith("/publish")&&request.Method==HttpMethod.Post){var body=await request.Content.ReadAsStringAsync();Publishes.Add(body);var command=json.DeserializeObject(body) as Dictionary<string,object>;var id=path.Split('/')[4];if(RefusePublishOnce){RefusePublishOnce=false;status=HttpStatusCode.ServiceUnavailable;result=new{error="synthetic_retry"};}else{published.Add(id);result=new{operationId=command["operationId"],appliedAt="2026-12-06T20:00:00Z",replayed=false,resource=new{campaignId=id,state=new{status="published",version=1}}};}}
  else if(request.Method==HttpMethod.Get&&path.StartsWith("/api/work-hub/form-campaigns/")){var id=path.Substring("/api/work-hub/form-campaigns/".Length);if(!configs.ContainsKey(id))throw new Exception("Unknown synthetic campaign");result=new{campaignId=id,canManage=true,config=configs[id],state=new{status=published.Contains(id)?"published":"draft",version=published.Contains(id)?1:0}};}
  else throw new Exception("Fail-closed synthetic poll route: "+request.Method+" "+path);
  return new HttpResponseMessage(status){Content=new StringContent(json.Serialize(result),Encoding.UTF8,"application/json")};
 }
}
internal static class PollCreationIntegrationTests
{
 private static readonly BindingFlags F=BindingFlags.Instance|BindingFlags.NonPublic;private static Type type;private static object desk;private static int checks;
 private static object Get(string name){return type.GetField(name,F).GetValue(desk);}private static void Set(string name,object value){type.GetField(name,F).SetValue(desk,value);}
 private static void Call(string method,params object[] args){var task=type.GetMethod(method,F).Invoke(desk,args) as Task;if(task==null)return;while(!task.IsCompleted){var frame=new DispatcherFrame();Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.Background,new Action(()=>frame.Continue=false));Dispatcher.PushFrame(frame);}task.GetAwaiter().GetResult();}
 private static void Check(bool value,string label){if(!value)throw new Exception(label);checks++;}
 private static void Prepare(){Call("StartPollCreation");((TextBox)Get("pollCreationTitle")).Text="Synthetic safety poll";((TextBox)Get("pollCreationQuestion")).Text="Ready to proceed?";Check(Get("pollCreationAttempt")==null,"Form remains editable before Submit");}
 [STAThread]public static void Main(string[] args){var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(Dispatcher.CurrentDispatcher));var assembly=Assembly.LoadFrom(args[0]);var wt=assembly.GetType("GlassWidget");var root=Activator.CreateInstance(wt,F,null,new object[]{false},null);var side=Activator.CreateInstance(wt,F,null,new object[]{true},null);var window=(Window)wt.GetField("window",F).GetValue(root);var assistant=(Window)wt.GetField("window",F).GetValue(side);type=assembly.GetType("WorkHubDesk");desk=Activator.CreateInstance(type,new object[]{window,assistant,(Action)Delegate.CreateDelegate(typeof(Action),root,wt.GetMethod("ShowAssistant",F)),(Action)Delegate.CreateDelegate(typeof(Action),root,wt.GetMethod("HideAssistant",F)),root});window.Loaded-=(RoutedEventHandler)Delegate.CreateDelegate(typeof(RoutedEventHandler),desk,type.GetMethod("RestoreLastSignIn",F));
  var api=Get("api");var handler=new SyntheticPolls();var client=new HttpClient(handler){BaseAddress=new Uri("https://synthetic.invalid")};((HttpClient)api.GetType().GetField("client",F).GetValue(api)).Dispose();api.GetType().GetField("client",F).SetValue(api,client);api.GetType().GetField("token",F).SetValue(api,"synthetic-only");Set("desktopSession",handler.Session);var folder=Path.Combine(Path.GetTempPath(),"VWIN-synthetic-polls-"+Guid.NewGuid().ToString("N"));Set("pollCreationJournalFolder",folder);window.Show();((FrameworkElement)Get("calendarPanel")).Visibility=Visibility.Visible;((FrameworkElement)Get("communicationsPanel")).Visibility=Visibility.Visible;Set("commsMode","polls");
  try{
   Prepare();Check(handler.Creates.Count==0&&handler.Publishes.Count==0,"Opening form sends nothing");Call("ReviewPollCreation");Check(handler.Creates.Count==1&&handler.Publishes.Count==1&&Get("pollCreationAttempt")==null,"One Submit creates, publishes and verifies without review");
   Check(Directory.GetFiles(folder).Length==0,"Verified submission clears journal");
   Prepare();handler.LoseCreateResponse=true;Call("ReviewPollCreation");Check(Get("pollCreationAttempt")!=null&&Directory.GetFiles(folder).Length==1,"Lost receipt retains durable pending operation");
   Check(!Encoding.UTF8.GetString(File.ReadAllBytes(Directory.GetFiles(folder)[0])).Contains("Synthetic safety poll"),"Pending operation encrypted");
   Call("ClearPollCreation");Call("StartPollCreation");Check(Get("pollCreationAttempt")!=null,"Pending Submit restores after UI cleanup");handler.RefusePublishOnce=true;Call("ConfirmPollCreation",true);
   Check(handler.Creates.Count==3&&handler.Creates[1]==handler.Creates[2],"Retry uses identical original create operation");Call("ConfirmPollCreation",true);
   Check(handler.Publishes.Count==3&&handler.Publishes[1]==handler.Publishes[2],"Publication retry preserves operation and version");Check(Get("pollCreationAttempt")==null,"Successful retry clears pending Submit");
   Prepare();var blocked=Path.Combine(folder,"blocked");File.WriteAllText(blocked,"synthetic");Set("pollCreationJournalFolder",blocked);int before=handler.Creates.Count;Call("ReviewPollCreation");Check(handler.Creates.Count==before,"Journal failure prevents POST");
   Set("pollCreationJournalFolder",Path.Combine(folder,"retry"));handler.RequiredJournalFolder=(string)Get("pollCreationJournalFolder");Call("ConfirmPollCreation",true);Check(!handler.MissingJournalTransport&&handler.Creates.Count==before+1,"Retry persists intent before POST");

  }finally{wt.GetField("closingWorkspace",F).SetValue(root,true);assistant.Close();window.Close();client.Dispose();app.Shutdown();if(Directory.Exists(folder))foreach(var directory in Directory.GetDirectories(folder)){foreach(var file in Directory.GetFiles(directory))File.Delete(file);Directory.Delete(directory);}if(Directory.Exists(folder))foreach(var file in Directory.GetFiles(folder))File.Delete(file);if(Directory.Exists(folder))Directory.Delete(folder);}
  Console.WriteLine("Native poll creation: "+checks+" WPF/form/journal/fake-HTTP checks passed; no real polls, notifications or network sockets.");
 }
}
