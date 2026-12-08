// Fixture-only: public manifest transport and install handoff are replaced in memory.
using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Threading;
sealed class SignInManifestTransport:HttpMessageHandler {
 internal int Requests;internal bool AuthHeader;internal TaskCompletionSource<HttpResponseMessage> Pending;
 protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken token){Requests++;AuthHeader|=request.Headers.Authorization!=null;return Pending.Task;}
 internal void Reply(string version){Pending.SetResult(new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent("{\"version\":\""+version+"\",\"url\":\"https://github.com/vndrly/VNDRLY.ai/releases/download/vwin-"+version+"/VWIN-Setup-"+version+".exe\",\"sha256\":\""+new string('a',64)+"\",\"bytes\":1}")});}
}
static class SignInUpdateTests {
 static readonly BindingFlags F=BindingFlags.Instance|BindingFlags.NonPublic;static int checks;
 static void Assert(bool ok,string description){if(!ok)throw new Exception(description);checks++;}
 static void PumpUntil(Func<bool> ready){var deadline=DateTime.UtcNow.AddSeconds(5);while(!ready()){if(DateTime.UtcNow>=deadline)throw new Exception("Fixture dispatcher did not settle");var frame=new DispatcherFrame();Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.Background,new Action(()=>frame.Continue=false));Dispatcher.PushFrame(frame);}}
 static void Layout(Window window,double width,double height){window.Width=width;window.Height=height;var root=(FrameworkElement)window.Content;root.Measure(new Size(width,height));root.Arrange(new Rect(0,0,width,height));root.UpdateLayout();var frame=new DispatcherFrame();Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.Background,new Action(()=>frame.Continue=false));Dispatcher.PushFrame(frame);}
 [STAThread]static int Main(string[] args){try{
  var app=new Application();SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(Dispatcher.CurrentDispatcher));var assembly=Assembly.LoadFrom(args[0]);Window window;
  using(var markup=assembly.GetManifestResourceStream("GlassWindow.xaml"))window=(Window)XamlReader.Load(markup);
  var login=(Button)window.FindName("SignInUpdateButton");var consult=(Button)window.FindName("VwinUpdateButton");var surface=(FrameworkElement)window.FindName("AuthSurface");var scroll=(FrameworkElement)window.FindName("AuthScroll");var panel=(FrameworkElement)window.FindName("LoginPanel");
  Assert(login!=null&&consult!=null&&!ReferenceEquals(login,consult),"Sign-in copies the existing control rather than moving it");Assert(((FrameworkElement)window.FindName("VwinUpdateBar"))!=null,"Consult V updater bar remains");
  foreach(var size in new[]{new Size(560,560),new Size(320,320)}){Layout(window,size.Width,size.Height);var point=login.TranslatePoint(new Point(0,0),surface);Assert(Math.Abs(point.X-8)<1&&Math.Abs(point.Y+login.ActualHeight-(surface.ActualHeight-8))<1,"Updater stays at sign-in surface bottom-left: point="+point+" surface="+surface.ActualWidth+"x"+surface.ActualHeight+" button="+login.ActualWidth+"x"+login.ActualHeight);Assert(login.ActualWidth==30&&login.ActualHeight==30,"Copied updater remains30x30 at narrow and normal widths");}
  Assert(((RotateTransform)((System.Windows.Shapes.Path)window.FindName("SignInUpdateDownloadIcon")).RenderTransform).Angle==-90,"Sign-in preserves download-arrow orientation");
  scroll.Visibility=Visibility.Collapsed;Layout(window,560,560);Assert(surface.Visibility==Visibility.Collapsed,"Updater surface hides with authenticated workspace");scroll.Visibility=Visibility.Visible;panel.Visibility=Visibility.Collapsed;Layout(window,560,560);Assert(login.Visibility==Visibility.Collapsed,"Sign-in control hides during company selection");panel.Visibility=Visibility.Visible;Layout(window,560,560);Assert(login.Visibility==Visibility.Visible&&surface.Visibility==Visibility.Visible,"Sign-out restores pre-auth updater visibility");
  var type=assembly.GetType("DesktopUpdates");var controller=Activator.CreateInstance(type,F,null,new object[]{window,consult,login},null);var transport=new SignInManifestTransport{Pending=new TaskCompletionSource<HttpResponseMessage>()};((HttpClient)type.GetField("client",F).GetValue(controller)).Dispose();type.GetField("client",F).SetValue(controller,new HttpClient(transport));var handoff=new TaskCompletionSource<bool>();int installs=0;type.GetField("installReady",F).SetValue(controller,new Func<Task>(()=>{installs++;return handoff.Task;}));
  Assert(login.IsEnabled&&consult.IsEnabled&&login.Opacity==.8&&consult.Opacity==.8,"Both current-state controls are usable before authentication");Assert(type.GetField("buttons",F).GetValue(controller) is Button[]&&((Button[])type.GetField("buttons",F).GetValue(controller)).Length==2,"One controller owns both buttons");
  login.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));consult.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));Assert(transport.Requests==1&&!transport.AuthHeader,"Cross-control clicks share one unauthenticated public manifest request");transport.Reply("2099.1.1.1");PumpUntil(()=>installs==1);Assert(login.Opacity==1&&consult.Opacity==1&&Equals(login.ToolTip,consult.ToolTip),"Available update status synchronizes both controls");consult.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));login.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));Assert(transport.Requests==1&&installs==1,"Shared guard prevents duplicate checks/install handoffs across both controls");handoff.SetResult(true);PumpUntil(()=>!(bool)type.GetField("manualAction",F).GetValue(controller));
  type.GetField("downloading",F).SetValue(controller,true);type.GetMethod("Current",F).Invoke(controller,new object[]{"Downloading fixture"});Assert(!login.IsEnabled&&!consult.IsEnabled&&Equals(login.ToolTip,consult.ToolTip),"Download state disables and synchronizes both controls");type.GetField("downloading",F).SetValue(controller,false);type.GetMethod("Failed",F).Invoke(controller,new object[]{new IOException("Fixture failure")});Assert(login.IsEnabled&&consult.IsEnabled&&AutomationProperties.GetName(login)=="Retry V/WIN update"&&AutomationProperties.GetName(consult)=="Retry V/WIN update","Retry state reaches both controls without downloading");
  ((IDisposable)controller).Dispose();login.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));Assert(transport.Requests==1,"Disposed controller never starts another request");window.Close();app.Shutdown();Console.WriteLine("PASS "+checks+" sign-in updater layout/shared-state/race checks; no sign-in, external HTTP, download or install.");return 0;
 }catch(Exception error){Console.Error.WriteLine(error);return 1;}}
}
