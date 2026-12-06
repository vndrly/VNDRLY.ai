using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Threading;

sealed class CaptureHttp:HttpMessageHandler {
 internal const string Call="12345678-1234-4123-8123-123456789abc",Meeting="22345678-1234-4123-8123-123456789abc",Stream="32345678-1234-4123-8123-123456789abc";
 internal readonly Dictionary<string,object> Session=new Dictionary<string,object>{{"userId",1900000001},{"vendorId",1900000003},{"partnerId",0},{"activeMembershipId",1900000002},{"role","synthetic-capture"}};
 internal readonly List<string> Paths=new List<string>();internal readonly List<Dictionary<string,object>> Frames=new List<Dictionary<string,object>>();
 internal string Device,Connection;internal bool Policy,Consent=true,Native,LeaseMoved,DenyFrame,CompanyPolicy;internal Action AfterRegister;
 internal TaskCompletionSource<bool> NativeWait,PresenceWait;internal bool NativeEntered,PresenceEntered;
 internal string Expiry {get{return DateTimeOffset.UtcNow.AddMinutes(1).ToString("o");}}
 protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken cancellation) {
  string path=request.RequestUri.AbsolutePath;Paths.Add(request.Method+" "+path);object data=new{};
  var json=new JavaScriptSerializer();var body=request.Content==null?new Dictionary<string,object>():json.Deserialize<Dictionary<string,object>>(await request.Content.ReadAsStringAsync());
  if(path=="/api/auth/me")data=Session;
  else if(path=="/api/work-hub/calls")data=new{items=new[]{new{id=Call,occurrenceId=Meeting,status="active"}}};
  else if(path.EndsWith("/devices/register")){Device=Convert.ToString(body["deviceId"]);if(AfterRegister!=null){var action=AfterRegister;AfterRegister=null;action();}}
  else if(path.EndsWith("/heartbeat")){Connection=Convert.ToString(body["connectionId"]);}
  else if(path.EndsWith("/join")) {CheckIdentity(body);data=new{roomId="room"};}
  else if(path.EndsWith("/audio-lease")) {CheckIdentity(body);data=new{token=new string('a',32),generation=1,expiresAt=Expiry};}
  else if(path.EndsWith("/presence")||path.EndsWith("/leave")){CheckIdentity(body);if(path.EndsWith("/presence")&&body.ContainsKey("muted")&&true.Equals(body["muted"])&&PresenceWait!=null){PresenceEntered=true;await PresenceWait.Task;}}
  else if(path.EndsWith("/audio-state"))data=new{connectionPresent=true,audioOwnership=new{active=true,deviceId=LeaseMoved?Guid.NewGuid().ToString():Device,generation=1}};
  else if(path.EndsWith("/transcription-state"))data=new{enabled=Policy,policyVersion=1};
  else if(path.EndsWith("/transcription-stream")){CheckLease(body);data=new{sessionId=Stream,frameDurationMs=500};}
  else if(path.EndsWith("/frame")){CheckLease(body);if(Convert.FromBase64String(Convert.ToString(body["pcmBase64"])).Length!=16000)throw new Exception("Malformed PCM");Frames.Add(body);if(DenyFrame)return new HttpResponseMessage(HttpStatusCode.Forbidden){Content=new StringContent("{}")};data=new{turns=new[]{new{id=Stream,text="Synthetic streaming turn",startsAtMs=0,endsAtMs=500,turnOrder=1}}};}
  else if(path.EndsWith("/close")){}
  else if(path=="/api/work-hub/meetings/"+Meeting)data=new{transcription=Consent||CompanyPolicy,myConsent=Consent?"accepted":"declined",transcriptionAuthorization=new{authorized=CompanyPolicy,source=CompanyPolicy?"company_policy":"individual_consent"},nativeCaptureAvailable=Native,streamingCaptureAvailable=!Native,occurrence=new{status="live",askvInvitedAt=CompanyPolicy?null:DateTime.UtcNow.ToString("o"),startedAt=DateTime.UtcNow.AddMinutes(-1).ToString("o")},participants=new[]{new{userId=1900000001,present=true,muted=false}}};
  else if(path.EndsWith("/transcribe-audio")){CheckLease(body);var wav=Convert.FromBase64String(Convert.ToString(body["audioBase64"]));if(wav.Length!=16044)throw new Exception("Expected final half-second WAV");NativeEntered=true;if(NativeWait!=null)await NativeWait.Task;data=new{text="Synthetic final partial"};}
  else if(path.EndsWith("/transcript")){}
  else throw new Exception("Unexpected capture fixture endpoint "+path);
  return new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent(json.Serialize(data),Encoding.UTF8,"application/json")};
 }
 void CheckIdentity(Dictionary<string,object> body){if(Convert.ToString(body["deviceId"])!=Device||Convert.ToString(body["connectionId"])!=Connection)throw new Exception("Wrong device identity");}
 void CheckLease(Dictionary<string,object> body){CheckIdentity(body);if(Convert.ToString(body["token"])!=new string('a',32)||Convert.ToInt32(body["generation"])!=1)throw new Exception("Wrong lease");}
}
static class NativeTranscriptionIntegrationTests {
 static readonly BindingFlags F=BindingFlags.Instance|BindingFlags.NonPublic;static Type type;static object desk;static int count;
 static object Get(string name){return type.GetField(name,F).GetValue(desk);}static void Set(string name,object value){type.GetField(name,F).SetValue(desk,value);}
 static object Field(object value,string name){return value.GetType().GetField(name,F).GetValue(value);}static void Field(object value,string name,object v){value.GetType().GetField(name,F).SetValue(value,v);}
 static void Pump(){var frame=new DispatcherFrame();Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.Background,new Action(()=>frame.Continue=false));Dispatcher.PushFrame(frame);}
 static object Call(string name,params object[] args){var result=type.GetMethod(name,F).Invoke(desk,args);var task=result as Task;if(task!=null){var end=DateTime.UtcNow.AddSeconds(10);while(!task.IsCompleted){if(DateTime.UtcNow>end)throw new Exception("Timeout "+name);Pump();}task.GetAwaiter().GetResult();}return result;}
 static void Drain(object audio){var capture=Field(audio,"Capture");if(capture==null)return;var task=(Task)capture.GetType().GetMethod("Drain",F).Invoke(capture,null);while(!task.IsCompleted)Pump();task.GetAwaiter().GetResult();}
 static void Check(bool value,string name){if(!value)throw new Exception(name);count++;Console.WriteLine("PASS "+name);}
 static readonly List<string> Commands=new List<string>();
 static string[] CommandSnapshot(){lock(Commands)return Commands.ToArray();}
 static void Until(Func<bool> condition){var end=DateTime.UtcNow.AddSeconds(5);while(!condition()){if(DateTime.UtcNow>end)throw new Exception("Synthetic worker timeout");Pump();}}
 static void ResetCommands(Process worker){string barrier="barrier-"+Guid.NewGuid();worker.StandardInput.WriteLine(barrier);worker.StandardInput.Flush();Until(()=>CommandSnapshot().Contains(barrier));lock(Commands)Commands.Clear();}
 static bool FirstMuted(){var lines=CommandSnapshot();if(lines.Length==0)return false;var command=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(lines[0]);return Convert.ToString(command["op"])=="mute"&&true.Equals(command["muted"]);}
 static void Wait(Task task){Until(()=>task.IsCompleted);task.GetAwaiter().GetResult();}
 [STAThread]static int Main(string[] args){if(args.Length==1&&args[0]=="--synthetic-worker"){string line;while((line=Console.ReadLine())!=null){Console.WriteLine(line);Console.Out.Flush();}return 0;}var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};Process worker=null;Window window=null,assistant=null;Type widget=null;object root=null;HttpClient client=null;
 try {
  SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(Dispatcher.CurrentDispatcher));var assembly=Assembly.LoadFrom(args[0]);widget=assembly.GetType("GlassWidget");root=Activator.CreateInstance(widget,F,null,new object[]{false},null);var side=Activator.CreateInstance(widget,F,null,new object[]{true},null);window=(Window)widget.GetField("window",F).GetValue(root);assistant=(Window)widget.GetField("window",F).GetValue(side);type=assembly.GetType("WorkHubDesk");desk=Activator.CreateInstance(type,new object[]{window,assistant,(Action)Delegate.CreateDelegate(typeof(Action),root,widget.GetMethod("ShowAssistant",F)),(Action)Delegate.CreateDelegate(typeof(Action),root,widget.GetMethod("HideAssistant",F)),root});window.Loaded-=(RoutedEventHandler)Delegate.CreateDelegate(typeof(RoutedEventHandler),desk,type.GetMethod("RestoreLastSignIn",F));
  var http=new CaptureHttp();client=new HttpClient(http){BaseAddress=new Uri("https://synthetic.invalid")};var api=Get("api");((HttpClient)api.GetType().GetField("client",F).GetValue(api)).Dispose();api.GetType().GetField("client",F).SetValue(api,client);api.GetType().GetField("token",F).SetValue(api,"synthetic-only");Set("desktopSession",http.Session);Set("nativeCallId",CaptureHttp.Call);
  Call("BeginNativeCallAuthority",CaptureHttp.Call);var audio=Get("nativeCallAudio");
  worker=new Process{StartInfo=new ProcessStartInfo(Assembly.GetExecutingAssembly().Location,"--synthetic-worker"){UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true}};worker.OutputDataReceived+=(sender,eventArgs)=>{if(eventArgs.Data!=null)lock(Commands)Commands.Add(eventArgs.Data);};worker.Start();worker.BeginOutputReadLine();Field(audio,"Worker",worker);
  Call("RefreshNativeCallAuthority");Check(Field(audio,"Capture")==null&&!worker.HasExited,"Policy off leaves existing ordinary call audio running with no caption session");
  Check(http.Paths.FindIndex(p=>p.EndsWith("/join"))<http.Paths.FindIndex(p=>p.EndsWith("/audio-lease")),"Call registers, heartbeats, joins, then acquires exact device lease");
  http.Policy=true;Call("RefreshNativeCallAuthority");Check(Field(audio,"Capture")!=null,"Policy on opens call caption stream");
  var message=new Dictionary<string,object>{{"payload",Convert.ToBase64String(new byte[16000])}};Call("ReceiveNativeTranscription",audio,message);Drain(audio);Check(http.Frames.Count==1&&Convert.ToInt32(http.Frames[0]["sequence"])==0,"Real call capture handler sends synthetic PCM with sequence and device lease");
  ResetCommands(worker);http.PresenceWait=new TaskCompletionSource<bool>();var callMute=(Task)type.GetMethod("SetNativeCallMicrophone",F).Invoke(desk,new object[]{false});Until(()=>http.PresenceEntered&&CommandSnapshot().Length>=2);
  Check(!callMute.IsCompleted&&FirstMuted(),"Native call mutes transmission before waiting for deferred server presence/lease release");http.PresenceWait.SetResult(true);Wait(callMute);http.PresenceWait=null;
  Check(Field(audio,"Capture")==null&&Field(audio,"Token")==null,"Mute closes capture before releasing microphone lease");
  Call("SetNativeCallMicrophone",true);Call("RefreshNativeCallAuthority");Check(Field(audio,"Capture")!=null,"Unmute reacquires lease and restarts one stream");
  http.DenyFrame=true;Call("ReceiveNativeTranscription",audio,message);Drain(audio);Call("ReceiveNativeTranscription",audio,message);Check(Field(audio,"Capture")==null&&!worker.HasExited,"Caption rejection stops capture without ending voice");http.DenyFrame=false;
  Field(audio,"CaptureFailed",false);Field(audio,"LeaseExpires",DateTime.UtcNow.AddSeconds(-1));Check(!(bool)Call("CurrentCaptureAuthority",audio),"Expired lease immediately denies capture");Field(audio,"LeaseExpires",DateTime.UtcNow.AddMinutes(1));
  http.LeaseMoved=true;bool denied=false;try{Call("RefreshNativeCallAuthority");}catch{denied=true;}Check(denied,"Lease handoff denies old desktop ownership");http.LeaseMoved=false;
  Call("StopNativeTranscription",audio);Set("nativeCallAudio",null);Set("nativeCallId",null);Set("meetingAudio",audio);Field(audio,"CaptureFailed",false);
  http.Consent=false;Call("RefreshMeetingTranscription",audio);Check(Field(audio,"Capture")==null,"Meeting consent denial never opens capture");
  http.Consent=true;Call("RefreshMeetingTranscription",audio);Call("ReceiveNativeTranscription",audio,message);Drain(audio);Check(http.Paths.Any(p=>p=="POST /api/work-hub/meetings/"+CaptureHttp.Meeting+"/transcript"),"Streaming meeting turns persist through existing transcript endpoint");
  Call("StopNativeTranscription",audio);http.Native=true;Call("RefreshMeetingTranscription",audio);Call("ReceiveNativeTranscription",audio,message);Call("FlushNativeTranscription",audio);Check(http.Paths.Any(p=>p.EndsWith("/transcribe-audio")),"Normal meeting stop flushes authorized final half-second to native WAV endpoint");
  Call("ReceiveNativeTranscription",audio,message);Drain(audio);ResetCommands(worker);http.NativeWait=new TaskCompletionSource<bool>();http.NativeEntered=false;
  var meetingMute=(Task)type.GetMethod("ChangeMeetingMute",F).Invoke(desk,new object[]{true});Until(()=>http.NativeEntered&&CommandSnapshot().Length>=2);
  Check(!meetingMute.IsCompleted&&FirstMuted(),"Meeting mutes transmission immediately while final partial native inference remains deferred");
  Check(Field(audio,"Token")!=null,"Only buffered audio flush retains server authority while already locally muted");http.NativeWait.SetResult(true);Wait(meetingMute);http.NativeWait=null;Call("ChangeMeetingMute",false);
  http.Consent=false;Call("RefreshMeetingTranscription",audio);Check(Field(audio,"Capture")==null,"Consent revocation stops native capture and discards remaining audio");
  http.CompanyPolicy=true;Call("RefreshMeetingTranscription",audio);Check(Field(audio,"Capture")!=null,"Verified company policy authorizes internal transcription without individual consent or fake Ask V invitation");Call("StopNativeTranscription",audio);http.CompanyPolicy=false;
  var original=Get("desktopSession");Set("desktopSession",new Dictionary<string,object>(http.Session));Check(!(bool)Call("CurrentCaptureAuthority",audio),"Session/company switch denies stale capture before any upload");Set("desktopSession",original);
  Call("StopNativeTranscription",audio);Set("meetingAudio",null);Set("nativeCallId",CaptureHttp.Call);http.AfterRegister=()=>Set("desktopSession",new Dictionary<string,object>(http.Session));int before=http.Paths.Count;try{Call("BeginNativeCallAuthority",CaptureHttp.Call);}catch{}Check(http.Paths.Skip(before).Count(p=>p.Contains("heartbeat")||p.EndsWith("/join"))==0,"Session switch during registration prevents later writes under new token");
  Set("desktopSession",original);Set("nativeCallAudio",null);Set("nativeCallId",null);Set("meetingAudio",audio);http.Consent=true;Call("RefreshMeetingTranscription",audio);Call("ReceiveNativeTranscription",audio,message);Drain(audio);ResetCommands(worker);http.NativeWait=new TaskCompletionSource<bool>();http.NativeEntered=false;
  var leaving=(Task)type.GetMethod("LeaveMeetingAudio",F).Invoke(desk,null);Until(()=>http.NativeEntered&&CommandSnapshot().Length>=2);
  Check(!leaving.IsCompleted&&FirstMuted(),"Leave stops local transmission immediately before waiting for final native inference");
  Check(true.Equals(Field(audio,"ChangingMute")),"Pending final leave fences polling lease renewal so it cannot unmute transmission");http.NativeWait.SetResult(true);Wait(leaving);http.NativeWait=null;
  Check(Get("meetingAudio")==null&&Field(audio,"Worker")==null,"Completed leave stops worker and removes meeting audio after authorized buffered flush");
  Set("nativeCallAudio",null);Set("nativeCallId",null);Set("meetingAudio",null);Console.WriteLine("Native capture WPF: "+count+" checks; synthetic HTTP and PCM only, no media worker, microphone, real network or shared writes.");return 0;
 }catch(Exception error){Console.Error.WriteLine(error);return 1;}
 finally{if(desk!=null){Set("nativeCallWorker",null);Set("nativeCallAudio",null);Set("nativeCallId",null);Set("meetingAudio",null);}if(worker!=null){try{worker.StandardInput.Close();if(!worker.WaitForExit(1000))worker.Kill();}catch(InvalidOperationException){}worker.Dispose();}if(root!=null)widget.GetField("closingWorkspace",F).SetValue(root,true);if(assistant!=null)assistant.Close();if(window!=null)window.Close();if(client!=null)client.Dispose();app.Shutdown();}
 }
}
