using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Threading;

internal sealed class SyntheticCallCreationTransport:HttpMessageHandler
{
 internal readonly List<string> DirectoryQueries=new List<string>();
 internal readonly List<string> CallBodies=new List<string>();
 internal readonly Dictionary<string,object> Session=new Dictionary<string,object>{{"userId",1900000001},{"activeMembershipId",1900000002},{"vendorId",1900000003},{"partnerId",0},{"role","synthetic-calls-"+Guid.NewGuid().ToString("N")}};
 internal int Mode;internal Dictionary<string,object> Authority;
 protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken cancellation)
 {
  var path=request.RequestUri.AbsolutePath;object result;
  if(request.Method==HttpMethod.Get&&path=="/api/auth/me")result=Authority??Session;
  else if(request.Method==HttpMethod.Get&&path=="/api/work-hub/calls")result=new{items=new object[0]};
  else if(request.Method==HttpMethod.Get&&path=="/api/work-hub/voicemail")result=new{items=new object[0]};
  else if(request.Method==HttpMethod.Get&&path=="/api/work-hub/calls/settings")result=new{speedDial=new int[0]};
  else if(request.Method==HttpMethod.Get&&path=="/api/work-hub/people"){
   var query=System.Web.HttpUtility.ParseQueryString(request.RequestUri.Query);
   if(query["directory"]!="calls")throw new Exception("Directory must be authorized calls directory.");
   DirectoryQueries.Add(query["search"]);
   result=new{items=new[]{new{userId=1700000011,displayName="Sam Example",email="sam.one@example.invalid"},new{userId=1700000012,displayName="Sam Example",email="sam.two@example.invalid"}}};
  }
  else if(request.Method==HttpMethod.Post&&path=="/api/work-hub/calls"){
   CallBodies.Add(await request.Content.ReadAsStringAsync());
   if(Mode==0)return new HttpResponseMessage(HttpStatusCode.Forbidden){Content=new StringContent("{}")};
   if(Mode==1)throw new HttpRequestException("Synthetic response lost after call request; never sent to a network.");
   result=new{id="12345678-1234-4123-8123-123456789abc",status="unavailable"};
  }
  else throw new Exception("Fail-closed call fixture: unexpected "+request.Method+" "+request.RequestUri.PathAndQuery);
  return new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent(new JavaScriptSerializer().Serialize(result),Encoding.UTF8,"application/json")};
 }
}
internal static class CallCreationIntegrationTests
{
 static readonly BindingFlags F=BindingFlags.Instance|BindingFlags.NonPublic;
 static Type type;static object desk;static Window window;static int checks;
 static object Get(string name){return type.GetField(name,F).GetValue(desk);}
 static void Set(string name,object value){type.GetField(name,F).SetValue(desk,value);}
 static void Pump(){var frame=new DispatcherFrame();Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.Background,new Action(()=>frame.Continue=false));Dispatcher.PushFrame(frame);}
 static void Call(string name,params object[] args){var task=type.GetMethod(name,F).Invoke(desk,args) as Task;if(task==null)return;var until=DateTime.UtcNow.AddSeconds(8);while(!task.IsCompleted){if(DateTime.UtcNow>until)throw new Exception("Synthetic call UI timed out: "+name);Pump();}task.GetAwaiter().GetResult();}
 static void Click(Button button){if(!button.IsEnabled)throw new Exception("Tried disabled control "+button.Content);typeof(Button).GetMethod("OnClick",F).Invoke(button,null);var until=DateTime.UtcNow.AddSeconds(8);do{Pump();if(DateTime.UtcNow>until)throw new Exception("Synthetic button handler timed out");}while((bool)Get("busy"));}
 static StackPanel Messages {get{return (StackPanel)Get("commsMessages");}}
 static StackPanel Choices {get{return (StackPanel)Get("commsChoices");}}
 static Button ButtonIn(Panel panel,string text){return panel.Children.OfType<Button>().Single(button=>Convert.ToString(button.Content)==text);}
 static void Check(bool pass,string text){if(!pass)throw new Exception(text);checks++;}
 static object PrepareReview(SyntheticCallCreationTransport handler){
  Click((Button)window.FindName("CommsNewCall"));
  var boxes=Messages.Children.OfType<TextBox>().ToArray();boxes[0].Text="Sam";
  Click(ButtonIn(Messages,"Search contacts"));
  var contacts=Messages.Children.OfType<ListBox>().Single();
  Check(contacts.Items.Count==2&&contacts.SelectedItem==null,"Same-name authorized contacts require an explicit exact selection.");
  contacts.SelectedItem=contacts.Items[1];Click(ButtonIn(Messages,"Review recipient"));
  Check(((TextBlock)Get("commsBody")).Text.Contains("sam.two@example.invalid"),"Review shows the selected recipient email to disambiguate equal names.");
  return Get("callCreationReview");
 }
 [STAThread] static int Main(string[] args){
  Application app=null;object root=null,side=null;Type widgetType=null;HttpClient client=null;
  try{
   app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(Dispatcher.CurrentDispatcher));
   var assembly=Assembly.LoadFrom(args[0]);widgetType=assembly.GetType("GlassWidget");root=Activator.CreateInstance(widgetType,F,null,new object[]{false},null);side=Activator.CreateInstance(widgetType,F,null,new object[]{true},null);
   window=(Window)widgetType.GetField("window",F).GetValue(root);var assistant=(Window)widgetType.GetField("window",F).GetValue(side);
   type=assembly.GetType("WorkHubDesk");desk=Activator.CreateInstance(type,new object[]{window,assistant,(Action)Delegate.CreateDelegate(typeof(Action),root,widgetType.GetMethod("ShowAssistant",F)),(Action)Delegate.CreateDelegate(typeof(Action),root,widgetType.GetMethod("HideAssistant",F)),root});
   window.Loaded-=(RoutedEventHandler)Delegate.CreateDelegate(typeof(RoutedEventHandler),desk,type.GetMethod("RestoreLastSignIn",F));
   var api=Get("api");var transport=new SyntheticCallCreationTransport();client=new HttpClient(transport){BaseAddress=new Uri("https://synthetic.invalid")};((HttpClient)api.GetType().GetField("client",F).GetValue(api)).Dispose();api.GetType().GetField("client",F).SetValue(api,client);api.GetType().GetField("token",F).SetValue(api,"synthetic-only");
   var launched=new List<string>();Set("launchCallUri",(Action<string>)(uri=>launched.Add(uri)));
   Set("desktopSession",transport.Session);Set("communicationsCacheSession",transport.Session);((FrameworkElement)Get("authScroll")).Visibility=Visibility.Collapsed;window.Show();((FrameworkElement)Get("calendarPanel")).Visibility=Visibility.Visible;
   Call("OpenCommunications","calls",false);
   Check(((Button)window.FindName("CommsNewCall")).IsVisible,"Calls shows independent New call button.");
   var review=PrepareReview(transport);Check(transport.CallBodies.Count==0&&transport.DirectoryQueries.SequenceEqual(new[]{"Sam"}),"Directory lookup and review do not place a call.");
   transport.Authority=new Dictionary<string,object>(transport.Session);transport.Authority["userId"]=1900000999;
   Click(ButtonIn(Choices,"Start call"));Check(transport.CallBodies.Count==0,"Authoritative session user change must block call POST even while cached desktop session stays unchanged.");transport.Authority=null;
   Click(ButtonIn(Choices,"Start call"));Check(transport.CallBodies.Count==1&&ReferenceEquals(review,Get("callCreationReview"))&&Get("nativeCallId")==null,"Refused call preserves review and starts no native media. Posts="+transport.CallBodies.Count+" review="+ReferenceEquals(review,Get("callCreationReview"))+" native="+Get("nativeCallId")+" status="+((TextBlock)Get("commsStatus")).Text);
   transport.Mode=1;Click((Button)window.FindName("CommsNewCall"));
   Check(ReferenceEquals(review,Get("callCreationReview")),"New call cannot replace the pending original request.");
   Click(ButtonIn(Choices,"Retry original call request"));Check(transport.CallBodies.Count==2&&transport.CallBodies[0]==transport.CallBodies[1],"Uncertain retry retains exact recipient and operation ID.");
   var payload=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(transport.CallBodies[0]);Guid operation;
   Check(Convert.ToInt32(payload["recipientUserId"])==1700000012&&Guid.TryParse(Convert.ToString(payload["operationId"]),out operation),"Canonical call POST identifies exact selected user and stable UUID.");
   var originalSession=Get("desktopSession");Set("desktopSession",new Dictionary<string,object>(transport.Session));
   int before=transport.CallBodies.Count;Click(ButtonIn(Choices,"Retry original call request"));Check(transport.CallBodies.Count==before,"Session change blocks pending call submission before HTTP.");Set("desktopSession",originalSession);
   Set("listening",true);Click(ButtonIn(Choices,"Retry original call request"));Check(transport.CallBodies.Count==before,"Existing voice capture blocks competing native call creation.");Set("listening",false);
   transport.Mode=2;Click(ButtonIn(Choices,"Retry original call request"));Check(transport.CallBodies.Count==3&&transport.CallBodies.Distinct().Count()==1&&Get("callCreationReview")==null,"Confirmed replay completes only original operation.");
   Check(Get("nativeCallId")==null&&Get("nativeCallWorker")==null,"Unavailable synthetic recipient never launches a media worker.");
   Click((Button)window.FindName("CommsNewCall"));var number=Messages.Children.OfType<TextBox>().Last();
   number.Text="tel:4055550123?injected=yes";Click(ButtonIn(Messages,"Open phone dialer"));Check(launched.Count==0,"Telephone URI injection is rejected before launcher seam.");
   number.Text="+1 (405) 555-0123";Click(ButtonIn(Messages,"Open phone dialer"));Check(launched.SequenceEqual(new[]{"tel:+14055550123"}),"Only explicit valid-number click hands off normalized tel URI to injected launcher.");
   Check(((TextBlock)Get("commsStatus")).Text.Contains("not verified"),"Phone handoff never claims connected call.");
   Click(ButtonIn(Messages,"Open Phone Link setup"));Check(launched.Last()=="ms-settings:mobile-devices-addphone-direct","Phone Link setup emits the documented URI without pairing or changing defaults.");
   Call("ClearCallCreation");Check(Get("callCreationReview")==null,"Session cleanup clears call creation review.");
   Console.WriteLine("Actual native call form: "+checks+" checks passed; fake HTTP only, no network sockets, calls, recording, pairing or OS launches.");return 0;
  }catch(Exception error){Console.Error.WriteLine(error);return 1;}
  finally{
   if(root!=null&&widgetType!=null)widgetType.GetField("closingWorkspace",F).SetValue(root,true);
   if(side!=null&&widgetType!=null)((Window)widgetType.GetField("window",F).GetValue(side)).Close();if(window!=null)window.Close();if(client!=null)client.Dispose();if(app!=null)app.Shutdown();
  }
 }
}
