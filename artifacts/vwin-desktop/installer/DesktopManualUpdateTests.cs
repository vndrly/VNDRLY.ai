using System;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Threading;
sealed class ManifestTransport:HttpMessageHandler {
 internal string Version="2099.1.1.1";internal bool Fail;internal int Requests;
 protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r,CancellationToken c){Requests++;if(!r.RequestUri.Query.StartsWith("?check=",StringComparison.Ordinal)||r.Headers.CacheControl==null||!r.Headers.CacheControl.NoCache)throw new Exception("Manual update must bypass a cached release pointer");return Task.FromResult(new HttpResponseMessage(Fail?HttpStatusCode.ServiceUnavailable:HttpStatusCode.OK){Content=new StringContent("{\"version\":\""+Version+"\",\"url\":\"https://github.com/vndrly/VNDRLY.ai/releases/download/vwin-"+Version+"/VWIN-Setup-"+Version+".exe\",\"sha256\":\""+new string('a',64)+"\",\"bytes\":1}")});}
}
static class DesktopManualUpdateTests {
 static readonly BindingFlags F=BindingFlags.Instance|BindingFlags.NonPublic;
 static void Run(Task task){while(!task.IsCompleted){var frame=new DispatcherFrame();Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.Background,new Action(()=>frame.Continue=false));Dispatcher.PushFrame(frame);}task.GetAwaiter().GetResult();}
 [STAThread]static int Main(string[] args){var app=new Application();SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(Dispatcher.CurrentDispatcher));var assembly=Assembly.LoadFrom(args[0]);var type=assembly.GetType("DesktopUpdates");var manual=type.GetMethod("ManualCheckAndInstall",F);if(manual==null)throw new Exception("Manual click must refresh latest manifest before installing");var desk=Activator.CreateInstance(type,F,null,new object[]{new Window(),new Button()},null);var transport=new ManifestTransport();type.GetField("client",F).SetValue(desk,new HttpClient(transport));string installed=null;int installs=0;type.GetField("installReady",F).SetValue(desk,new Func<Task>(()=>{installs++;var release=type.GetField("available",F).GetValue(desk);installed=(string)release.GetType().GetProperty("version").GetValue(release,null);return Task.FromResult(false);}));
 Run((Task)type.GetMethod("Check",F).Invoke(desk,null));transport.Version="2099.1.1.2";Run((Task)manual.Invoke(desk,null));if(transport.Requests!=2||installs!=1||installed!=transport.Version)throw new Exception("Cached update cannot override newest manifest");
 transport.Fail=true;Run((Task)manual.Invoke(desk,null));if(installs!=1)throw new Exception("Failed refresh cannot install cached update");transport.Fail=false;transport.Version="1999.1.1.1";Run((Task)manual.Invoke(desk,null));if(installs!=1)throw new Exception("Current app must only check");((IDisposable)desk).Dispose();app.Shutdown();Console.WriteLine("Manual update: 3 fresh-manifest/current/error checks passed; no downloads or installs.");return 0;}
}
