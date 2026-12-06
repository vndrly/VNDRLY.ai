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
 private static void Prepare(){Call("StartPollCreation");((TextBox)Get("pollCreationTitle")).Text="Synthetic safety poll";((TextBox)Get("pollCreationQuestion")).Text="Ready to proceed?";Call("ReviewPollCreation");Check(Get("pollCreationAttempt")!=null,"Actual poll form reaches review");Check(((TextBlock)Get("commsBody")).Text.Contains("Ready to proceed?"),"Exact question present in review");}
 [STAThread]public static void Main(string[] args){var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(Dispatcher.CurrentDispatcher));var assembly=Assembly.LoadFrom(args[0]);var wt=assembly.GetType("GlassWidget");var root=Activator.CreateInstance(wt,F,null,new object[]{false},null);var side=Activator.CreateInstance(wt,F,null,new object[]{true},null);var window=(Window)wt.GetField("window",F).GetValue(root);var assistant=(Window)wt.GetField("window",F).GetValue(side);type=assembly.GetType("WorkHubDesk");desk=Activator.CreateInstance(type,new object[]{window,assistant,(Action)Delegate.CreateDelegate(typeof(Action),root,wt.GetMethod("ShowAssistant",F)),(Action)Delegate.CreateDelegate(typeof(Action),root,wt.GetMethod("HideAssistant",F)),root});window.Loaded-=(RoutedEventHandler)Delegate.CreateDelegate(typeof(RoutedEventHandler),desk,type.GetMethod("RestoreLastSignIn",F));
  var api=Get("api");var handler=new SyntheticPolls();var client=new HttpClient(handler){BaseAddress=new Uri("https://synthetic.invalid")};((HttpClient)api.GetType().GetField("client",F).GetValue(api)).Dispose();api.GetType().GetField("client",F).SetValue(api,client);api.GetType().GetField("token",F).SetValue(api,"synthetic-only");Set("desktopSession",handler.Session);var folder=Path.Combine(Path.GetTempPath(),"VWIN-synthetic-polls-"+Guid.NewGuid().ToString("N"));Set("pollCreationJournalFolder",folder);window.Show();((FrameworkElement)Get("calendarPanel")).Visibility=Visibility.Visible;((FrameworkElement)Get("communicationsPanel")).Visibility=Visibility.Visible;Set("commsMode","polls");
  try{
   Prepare();Check(handler.Creates.Count==0&&handler.Publishes.Count==0&&!Directory.Exists(folder),"Review makes no server writes or pending journal");Call("ConfirmPollCreation",false);Check(handler.Creates.Count==1&&handler.Publishes.Count==0&&Get("pollCreationAttempt")==null,"Save draft confirms readback without publishing");Check(Directory.GetFiles(folder).Length==0,"Verified draft clears durable pending journal");Check(((TextBlock)Get("commsStatus")).Text.Contains("No notifications were sent"),"Draft outcome honestly states no notification");
   Prepare();handler.LoseCreateResponse=true;Call("ConfirmPollCreation",true);var attempt=Get("pollCreationAttempt");Check(attempt!=null&&Directory.GetFiles(folder).Length==1,"Lost create receipt retains encrypted durable attempt");Check(!Encoding.UTF8.GetString(File.ReadAllBytes(Directory.GetFiles(folder)[0])).Contains("Synthetic safety poll"),"Pending poll journal is not plaintext");Call("ClearPollCreation");Check(Get("pollCreationAttempt")==null,"Session UI cleanup clears in-memory draft");Call("StartPollCreation");Check(Get("pollCreationAttempt")!=null,"Opening creator restores original pending operation from journal");handler.RefusePublishOnce=true;Call("ConfirmPollCreation",true);Check(handler.Creates.Count==3&&handler.Creates[1]==handler.Creates[2],"Retry after restored journal uses identical create operation/body");Check(Get("pollCreationAttempt")!=null&&handler.Publishes.Count==1,"Publish failure retains original intent and verified draft");Call("ConfirmPollCreation",true);Check(handler.Creates.Count==3&&handler.Publishes.Count==2&&handler.Publishes[0]==handler.Publishes[1],"Publication retry uses identical operation/version and does not recreate poll");Check(Get("pollCreationAttempt")==null&&Directory.GetFiles(folder).Length==0,"Verified publication clears encrypted journal");Check(((TextBlock)Get("commsStatus")).Text.Contains("published and verified"),"Published readback controls final success");
   Prepare();int beforeFailure=handler.Creates.Count;var blocked=Path.Combine(folder,"blocked-journal-folder");File.WriteAllText(blocked,"Synthetic filesystem failure");Set("pollCreationJournalFolder",blocked);
   try{Call("ConfirmPollCreation",false);}catch(IOException){}
   Check(handler.Creates.Count==beforeFailure,"Failed initial journal write prevents create POST");
   Check(((TextBlock)Get("commsStatus")).Text.Contains("No new create request was sent"),"Journal failure does not claim durable recovery was saved");
   var retryFolder=Path.Combine(folder,"retry-journal");Set("pollCreationJournalFolder",retryFolder);handler.RequiredJournalFolder=retryFolder;Call("ConfirmPollCreation",false);
   Check(!handler.MissingJournalTransport&&handler.Creates.Count==beforeFailure+1,"Retry after journal failure must persist journal before create POST");
   bool savedLink=false;foreach(var child in ((StackPanel)Get("commsChoices")).Children){var button=child as Button;if(button!=null&&Convert.ToString(button.Content)=="Open saved poll")savedLink=true;}Check(savedLink,"Saved draft exposes existing campaign route without opening a browser in this test");
  }finally{wt.GetField("closingWorkspace",F).SetValue(root,true);assistant.Close();window.Close();client.Dispose();app.Shutdown();if(Directory.Exists(folder))foreach(var directory in Directory.GetDirectories(folder)){foreach(var file in Directory.GetFiles(directory))File.Delete(file);Directory.Delete(directory);}if(Directory.Exists(folder))foreach(var file in Directory.GetFiles(folder))File.Delete(file);if(Directory.Exists(folder))Directory.Delete(folder);}
  Console.WriteLine("Native poll creation: "+checks+" WPF/form/journal/fake-HTTP checks passed; no real polls, notifications or network sockets.");
 }
}
