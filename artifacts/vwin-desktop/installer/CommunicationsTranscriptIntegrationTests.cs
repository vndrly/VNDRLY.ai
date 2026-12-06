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
using System.Windows.Threading;

internal sealed class SyntheticAvailableTranscripts:HttpMessageHandler
{
 internal readonly List<string> Paths=new List<string>();internal bool Deny,Unauthorized;internal Action BeforeResponse;
 internal readonly Dictionary<string,object> Session=new Dictionary<string,object>{{"userId",1900000001},{"activeMembershipId",1900000002},{"vendorId",1900000003},{"partnerId",0},{"role","synthetic-transcript-"+Guid.NewGuid().ToString("N")}};
 internal const string CallId="12345678-1234-4123-8123-123456789abc",MeetingId="22345678-1234-4123-8123-123456789abc",VoicemailId="32345678-1234-4123-8123-123456789abc";
 protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken token){
  if(request.Method!=HttpMethod.Get)throw new Exception("Transcript fixture rejects every mutation/capture request.");
  var path=request.RequestUri.AbsolutePath;Paths.Add(path);object data;
  if(path=="/api/work-hub/calls")data=new{items=new[]{new{id=CallId,status="ended",callerName="Other",callerUserId=1900000002,recipientUserId=1900000001,incoming=true}}};
  else if(path=="/api/work-hub/voicemail")data=new{items=new[]{new{id=VoicemailId,senderName="Saved sender",senderUserId=1900000002,transcript="Already saved voicemail text",durationMs=3000}}};
  else if(path=="/api/work-hub/calls/"+CallId+"/transcript")data=new{segments=new[]{new{speakerUserId=1900000001,speakerName="Current speaker",text="Second segment",startsAtMs=2000},new{speakerUserId=1900000002,speakerName="Other speaker",text="First segment",startsAtMs=1000}}};
  else if(path=="/api/work-hub/meetings/"+MeetingId+"/catch-up")data=new{transcript=new[]{new{speakerUserId=1900000002,displayName="Meeting speaker",text="Saved meeting segment",startsAtMs=500}}};
  else throw new Exception("Fail-closed transcript fixture: unexpected GET "+path);
  if(BeforeResponse!=null){var action=BeforeResponse;BeforeResponse=null;action();}
  var status=Unauthorized?HttpStatusCode.Unauthorized:Deny?HttpStatusCode.Forbidden:HttpStatusCode.OK;
  return Task.FromResult(new HttpResponseMessage(status){Content=new StringContent(new JavaScriptSerializer().Serialize(data),Encoding.UTF8,"application/json")});
 }
}
internal static class CommunicationsTranscriptIntegrationTests
{
 static readonly BindingFlags F=BindingFlags.Instance|BindingFlags.NonPublic;static Type type;static object desk;static Window window;static int checks;
 static object Get(string name){return type.GetField(name,F).GetValue(desk);}static void Set(string name,object value){type.GetField(name,F).SetValue(desk,value);}
 static void Pump(){var frame=new DispatcherFrame();Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.Background,new Action(()=>frame.Continue=false));Dispatcher.PushFrame(frame);}
 static void Call(string name,params object[] args){var task=type.GetMethod(name,F).Invoke(desk,args) as Task;if(task==null)return;var until=DateTime.UtcNow.AddSeconds(8);while(!task.IsCompleted){if(DateTime.UtcNow>until)throw new Exception("Transcript test timeout");Pump();}task.GetAwaiter().GetResult();}
 static void Check(bool value,string text){if(!value)throw new Exception(text);checks++;}
 static void Select(object item){Set("updatingComms",true);((ListBox)Get("commsList")).SelectedItem=item;Set("updatingComms",false);}
 static object First(){return ((ListBox)Get("commsList")).Items[0];}
 static StackPanel Panel{get{return (StackPanel)Get("availableTranscriptPanel");}}
 static string Body(Grid grid){return ((TextBlock)((StackPanel)((Border)grid.Children[0]).Child).Children[1]).Text;}
 [STAThread] static int Main(string[] args){Application app=null;object root=null,side=null;Type widget=null;HttpClient client=null;System.Diagnostics.Process syntheticWorker=null;
 try{
  app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(Dispatcher.CurrentDispatcher));
  var assembly=Assembly.LoadFrom(args[0]);widget=assembly.GetType("GlassWidget");root=Activator.CreateInstance(widget,F,null,new object[]{false},null);side=Activator.CreateInstance(widget,F,null,new object[]{true},null);
  window=(Window)widget.GetField("window",F).GetValue(root);var assistant=(Window)widget.GetField("window",F).GetValue(side);
  type=assembly.GetType("WorkHubDesk");desk=Activator.CreateInstance(type,new object[]{window,assistant,(Action)Delegate.CreateDelegate(typeof(Action),root,widget.GetMethod("ShowAssistant",F)),(Action)Delegate.CreateDelegate(typeof(Action),root,widget.GetMethod("HideAssistant",F)),root});
  window.Loaded-=(RoutedEventHandler)Delegate.CreateDelegate(typeof(RoutedEventHandler),desk,type.GetMethod("RestoreLastSignIn",F));
  var api=Get("api");var handler=new SyntheticAvailableTranscripts();client=new HttpClient(handler){BaseAddress=new Uri("https://synthetic.invalid")};((HttpClient)api.GetType().GetField("client",F).GetValue(api)).Dispose();api.GetType().GetField("client",F).SetValue(api,client);api.GetType().GetField("token",F).SetValue(api,"synthetic-only");
  Set("desktopSession",handler.Session);Set("communicationsCacheSession",handler.Session);((FrameworkElement)Get("authScroll")).Visibility=Visibility.Collapsed;window.Show();((FrameworkElement)Get("calendarPanel")).Visibility=Visibility.Visible;
  Call("OpenCommunications","calls",false);var call=First();Select(call);Call("LoadCommunicationsItem",call);
  Check(((StackPanel)Get("commsChoices")).Children.OfType<Button>().Any(button=>Convert.ToString(button.Content)=="View transcript"),"Actual call details expose explicit View transcript.");
  Check(!handler.Paths.Any(path=>path.EndsWith("/transcript")),"Selecting call details never starts transcript request or capture.");
  Call("RefreshAvailableTranscript");var bubbles=Panel.Children.OfType<Grid>().ToArray();
  Check(bubbles.Length==2&&Body(bubbles[0])=="First segment"&&Body(bubbles[1])=="Second segment","Available call segments render in timestamp order.");
  Check(((Border)bubbles[0].Children[0]).HorizontalAlignment==HorizontalAlignment.Left&&((Border)bubbles[1].Children[0]).HorizontalAlignment==HorizontalAlignment.Right,"Other/current speakers render left/right with shared message-bubble factory.");
  Check(((TextBlock)Get("availableTranscriptStatus")).Text.Contains("5,000")&&((TextBlock)Get("availableTranscriptStatus")).Text.Contains("does not start recording"),"Viewer discloses limit and no-recording behavior.");
  Check(!((DispatcherTimer)Get("availableTranscriptWatch")).IsEnabled,"Ended call never starts transcript polling.");
  handler.Deny=true;Call("RefreshAvailableTranscript");
  Check(!Panel.Children.OfType<Grid>().Any()&&Panel.Children.OfType<Button>().Any(button=>Convert.ToString(button.Content)=="Refresh transcript"),"Denial after successful view clears saved text and retains explicit retry.");
  handler.Deny=false;Call("RefreshAvailableTranscript");
  handler.Unauthorized=true;Call("RefreshAvailableTranscript");
  Check(!Panel.Children.OfType<Grid>().Any()&&((TextBlock)Get("availableTranscriptStatus")).Text.Contains("Sign in again"),"401 after successful view erases saved text and requires a valid session.");
  handler.Unauthorized=false;Call("RefreshAvailableTranscript");
  syntheticWorker=System.Diagnostics.Process.GetCurrentProcess();Set("nativeCallId",SyntheticAvailableTranscripts.CallId);Set("nativeCallWorker",syntheticWorker);Call("RefreshAvailableTranscript");
  Check(((DispatcherTimer)Get("availableTranscriptWatch")).IsEnabled&&((DispatcherTimer)Get("availableTranscriptWatch")).Interval==TimeSpan.FromSeconds(5),"Only explicit opened active own call enables five-second refresh.");
  var ownedPanel=Panel;Call("ClearAvailableTranscript");Check(!((StackPanel)Get("commsMessages")).Children.Contains(ownedPanel)&&ownedPanel.Children.Count==0,"Clear removes and empties the owned transcript panel immediately.");Set("nativeCallWorker",null);Set("nativeCallId",null);syntheticWorker.Dispose();syntheticWorker=null;
  Check(!((DispatcherTimer)Get("availableTranscriptWatch")).IsEnabled,"Selection/session clear stops transcript polling immediately.");
  Call("AddAvailableTranscriptControls",call);handler.Deny=true;Call("RefreshAvailableTranscript");
  Check(((TextBlock)Get("availableTranscriptStatus")).Text.Contains("did not grant access"),"403 cannot become empty/success transcript claim.");handler.Deny=false;
  var stalePanel=Panel;handler.BeforeResponse=()=>Call("ClearAvailableTranscript");Call("RefreshAvailableTranscript");Check(Get("availableTranscriptPanel")==null&&stalePanel.Children.OfType<Grid>().Count()==0,"Cleared selection rejects a late transcript response.");
  Call("OpenCommunications","voicemail",false);var voicemail=First();Select(voicemail);Call("LoadCommunicationsItem",voicemail);int before=handler.Paths.Count;Call("RefreshAvailableTranscript");
  Check(handler.Paths.Count==before&&Body(Panel.Children.OfType<Grid>().Single())=="Already saved voicemail text","Saved voicemail transcript displays without GET or transcribe mutation.");
  Check(((StackPanel)Get("commsMessages")).Children.Count>=2,"Voicemail player remains beside additive transcript panel.");
  Call("ClearAvailableTranscript");Call("ResetCommunicationsDetail");Set("commsMode","meetings");
  var meeting=Activator.CreateInstance(type.GetNestedType("CommsItem",BindingFlags.NonPublic));meeting.GetType().GetProperty("Fields").SetValue(meeting,new Dictionary<string,object>{{"id","meeting-row"},{"occurrence",new Dictionary<string,object>{{"id",SyntheticAvailableTranscripts.MeetingId}}}},null);
  meeting.GetType().GetProperty("Title").SetValue(meeting,"Synthetic meeting",null);Set("updatingComms",true);((ListBox)Get("commsList")).ItemsSource=new object[]{meeting};((ListBox)Get("commsList")).SelectedItem=meeting;Set("updatingComms",false);
  Call("AddAvailableTranscriptControls",meeting);Call("RefreshAvailableTranscript");
  Check(handler.Paths.Last().EndsWith("/meetings/"+SyntheticAvailableTranscripts.MeetingId+"/catch-up")&&Body(Panel.Children.OfType<Grid>().Single())=="Saved meeting segment","Meeting uses explicit catch-up transcript projection through synthetic HTTP only.");
  Check(!((DispatcherTimer)Get("availableTranscriptWatch")).IsEnabled,"Meeting catch-up is never polled or implicitly scheduled repeatedly.");
  Console.WriteLine("Actual available transcript UI: "+checks+" checks passed; fake GET-only HTTP, no network, capture, consent changes, recap jobs or audio.");return 0;
 }catch(Exception error){Console.Error.WriteLine(error);return 1;}
 finally{
  if(desk!=null){Set("nativeCallWorker",null);Set("nativeCallId",null);Call("ClearAvailableTranscript");}
  if(syntheticWorker!=null)syntheticWorker.Dispose();if(root!=null&&widget!=null)widget.GetField("closingWorkspace",F).SetValue(root,true);if(side!=null&&widget!=null)((Window)widget.GetField("window",F).GetValue(side)).Close();if(window!=null)window.Close();if(client!=null)client.Dispose();if(app!=null)app.Shutdown();
 }
 }
}
