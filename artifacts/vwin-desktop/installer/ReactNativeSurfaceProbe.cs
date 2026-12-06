// Isolated fixture-only RNW probe. It never restores real sessions or sends HTTP.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
internal static class ReactNativeSurfaceProbe
{
 static readonly JavaScriptSerializer Json=new JavaScriptSerializer{MaxJsonLength=24*1024*1024};
 static readonly BindingFlags F=BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;
 static string folder,route="/vendors/2000000003",logo,control;static object surface;static Window window;static Border adminBody;static int reads,blocked,reopens;static string failure,lastCommand;static readonly List<string> paths=new List<string>();static readonly Dictionary<string,string> secure=new Dictionary<string,string>();static Dictionary<string,object> fixtures=new Dictionary<string,object>();
 static UIElement BuildFixtureContent(bool toolbar){
  adminBody=new Border{Child=(UIElement)surface};if(!toolbar)return adminBody;
  var grid=new Grid();grid.RowDefinitions.Add(new RowDefinition{Height=new GridLength(50)});grid.RowDefinitions.Add(new RowDefinition{Height=new GridLength(1,GridUnitType.Star)});
  var header=new StackPanel{Orientation=Orientation.Horizontal,Background=new SolidColorBrush(Color.FromRgb(30,30,30))};
  var menuButton=new Button{Content="Fixture shell menu",Margin=new Thickness(8),Padding=new Thickness(12,0,12,0)};
  menuButton.Click+=(s,e)=>{var menu=new ContextMenu{PlacementTarget=menuButton};menu.Items.Add(new MenuItem{Header="Harmless shell menu item"});menu.Items.Add(new MenuItem{Header="Another shell menu item"});menu.IsOpen=true;};
  var dialogButton=new Button{Content="Fixture shell dialog",Margin=new Thickness(8),Padding=new Thickness(12,0,12,0)};
  dialogButton.Click+=(s,e)=>{var panel=new StackPanel{Margin=new Thickness(20)};panel.Children.Add(new TextBlock{Text="Harmless owned WPF dialog. No data is saved.",TextWrapping=TextWrapping.Wrap});var close=new Button{Content="Close fixture dialog",Margin=new Thickness(0,20,0,0)};panel.Children.Add(close);var dialog=new Window{Title="V/Win fixture shell dialog",Owner=window,Width=360,Height=180,WindowStartupLocation=WindowStartupLocation.CenterOwner,Content=panel};close.Click+=(sender,args)=>dialog.Close();dialog.ShowDialog();};
  header.Children.Add(menuButton);header.Children.Add(dialogButton);grid.Children.Add(header);Grid.SetRow(adminBody,1);grid.Children.Add(adminBody);return grid;
 }
 static object Bootstrap(){return new{route,contextKey="isolated-rnw-fixture",identity=new{userId=2000000001,role="vendor",membershipRole="admin",displayName="Fixture Administrator",vendorId=2000000003,partnerId=(int?)null,activeMembershipId=2000000002,orgName="Field Services Fixture"},brand=new{primary="#0fb0c7",accent="#08B5D5",companyLogoUrl=logo,squareLogoUrl=logo},locale="en",features=new{semanticServiceMarketplaceEnabled=true,accountingEnabled=false,taxReportingEnabled=false}};}
 static Task<object> Dispatch(string method,string[] args)
 {
  object value=null;
  if(method=="getBootstrap")value=Bootstrap();
  else if(method=="request"){
   if(args[0]!="GET"){blocked++;value=new{status=403,body=new{message="Business mutations are blocked by the isolated fixture probe."}};}
   else{reads++;var path=args[1].Split('?')[0];paths.Add(path);object body=new{items=new object[0]};
    if(path=="/api/vendors/2000000003")body=new{id=2000000003,name="Field Services Fixture",logoUrl=logo,logoSquareUrl=logo,createdAt="2020-02-14T00:00:00Z",physicalAddress="125 Industrial Way, Midland, TX 79701",billingAddress="PO Box 125, Midland, TX 79702",businessPhone="4325550100",hoursOfOperation="Monday–Friday, 7 AM–5 PM",stateTaxId="Fixture state ID",federalTaxId="Fixture federal ID",blurb="Field service crews supporting safe, reliable operations with experienced people and responsive service.",contactName="Fixture Administrator",contactEmail="office@example.test"};
    else if(path.EndsWith("/ratings"))body=new{average=4.8,count=12,ratings=new object[0]};
    else if(path.EndsWith("/work-types"))body=new{items=new[]{new{id=7,name="Field Service",selected=true,unit="per_hour",unitPrice="125.00",currency="USD"}}};
    else if(path.EndsWith("/operating-area"))body=new{operatingRadiusMiles=150,latitude=31.9973,longitude=-102.0779};
    else if(path.EndsWith("/partner-relationships"))body=new{items=new object[0]};
    else if(path.EndsWith("/transcription-policy"))body=new{enabled=false,retentionDays=30};
    else if(path.Contains("/connections"))body=new{connections=new object[0]};
    else if(path=="/api/marketplace/service-requests")body=new{items=new object[0]};
    object replacement;if(fixtures.TryGetValue(args[1],out replacement)||fixtures.TryGetValue(path,out replacement))body=replacement;
    value=new{status=200,body};
   }
  }
  else if(method=="navigate"){route=args[0];var notify=(Task)surface.GetType().GetMethod("Notify",F).Invoke(surface,new object[]{"VWinAdminRouteChanged",Json.Serialize(Bootstrap())});value=true;}
  else if(method=="createOperationId")value=Guid.NewGuid().ToString();
  else if(method=="getSecureValue"){string saved;value=secure.TryGetValue(args[0],out saved)?saved:null;}
  else if(method=="setSecureValue"){secure[args[0]]=args[1];value=true;}
  else if(method=="removeSecureValue"){secure.Remove(args[0]);value=true;}
  else if(method=="releaseSelection")value=true;
  else if(method=="resolveImage")value=logo;
  else throw new InvalidOperationException("This isolated probe blocks " + method);
  SaveProof();return Task.FromResult(value);
 }
 static void SaveProof(){
  if(folder==null||window==null)return;var hwnd=new WindowInteropHelper(window).Handle;var nodes=new List<object>();
  Action<IntPtr> record=child=>{uint pid;var threadId=GetWindowThreadProcessId(child,out pid);Rect rect;GetWindowRect(child,out rect);nodes.Add(new{hwnd=child.ToInt64(),pid,threadId,owner=GetWindow(child,4).ToInt64(),left=rect.Left,top=rect.Top,width=rect.Right-rect.Left,height=rect.Bottom-rect.Top,dpi=GetDpiForWindow(child),visible=IsWindowVisible(child),isDescendant=IsChild(hwnd,child)});};
  if(hwnd!=IntPtr.Zero){EnumChildWindows(hwnd,(child,data)=>{record(child);return true;},IntPtr.Zero);EnumWindows((owned,data)=>{uint pid;GetWindowThreadProcessId(owned,out pid);if(owned!=hwnd&&pid==(uint)Process.GetCurrentProcess().Id&&GetAncestor(owned,3)==hwnd){record(owned);EnumChildWindows(owned,(child,ignored)=>{record(child);return true;},IntPtr.Zero);}return true;},IntPtr.Zero);}
  var surfaceType=surface.GetType();var flags=F|BindingFlags.Static;var ownership=(System.Threading.SemaphoreSlim)surfaceType.GetField("nativeOwnership",flags).GetValue(null);var restart=(bool)surfaceType.GetField("restartRequired",flags).GetValue(null);
  File.WriteAllText(Path.Combine(folder,"probe-state.json"),Json.Serialize(new{timestamp=DateTime.UtcNow.ToString("o"),fixtureOnly=true,networkRequests=0,reads,blockedMutations=blocked,paths=paths.ToArray(),route,hostPid=Process.GetCurrentProcess().Id,hostHwnd=hwnd.ToInt64(),parentDpi=hwnd==IntPtr.Zero?0:GetDpiForWindow(hwnd),width=window.ActualWidth,height=window.ActualHeight,allowsTransparency=window.AllowsTransparency,surfaceAttached=adminBody.Child!=null,reopens,nativeOwnershipAvailable=ownership.CurrentCount,restartRequired=restart,childWindows=nodes,failure}));
 }
 static void CheckManagedWrapper(string path){try{var loaded=Assembly.LoadFrom(Path.GetFullPath(path));var type=loaded.GetType("Microsoft.Web.WebView2.Core.CoreWebView2Environment",true);File.WriteAllText(Path.Combine(folder,"managed-webview-proof.json"),Json.Serialize(new{ok=true,assembly=loaded.FullName,type=type.FullName,runtime=loaded.ImageRuntimeVersion,networkRequests=0}));}catch(Exception error){File.WriteAllText(Path.Combine(folder,"managed-webview-proof.json"),Json.Serialize(new{ok=false,errorType=error.GetType().FullName,networkRequests=0}));}}
 [STAThread] static int Main(string[] args){try{
  folder=Path.GetFullPath(args[1]);Directory.CreateDirectory(folder);control=Path.Combine(folder,"probe-control.json");logo="data:image/png;base64,"+Convert.ToBase64String(File.ReadAllBytes(args[2]));
  var fixtureFile=args.Length>3?args[3]:Path.Combine(folder,"api-fixtures.json");if(File.Exists(fixtureFile))fixtures=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(fixtureFile));
  var app=new Application{ShutdownMode=ShutdownMode.OnMainWindowClose};var assembly=Assembly.LoadFrom(Path.GetFullPath(args[0]));var type=assembly.GetType("ReactNativeAdminSurface");
  SynchronizationContextInstall();surface=Activator.CreateInstance(type,F,null,new object[]{(Func<string,string[],Task<object>>)Dispatch,(Action<string>)(message=>{failure=message;SaveProof();})},null);
  if(args.Length>4){var presentation=args[4];type.GetField("PresentationMode",F).SetValue(surface,presentation=="popup"?1:presentation=="child"?0:-1);}
  window=new Window{Title="V/Win .7 React Native Admin · isolated fixture probe",Width=1180,Height=820,Left=50,Top=60,ShowActivated=false,Background=new SolidColorBrush(Color.FromRgb(36,36,36)),Content=BuildFixtureContent(args.Contains("toolbar"))};
  if(args.Contains("layered")){window.WindowStyle=WindowStyle.None;window.AllowsTransparency=true;window.Background=Brushes.Transparent;}
  window.SizeChanged+=(s,e)=>SaveProof();window.Closed+=(s,e)=>{((IDisposable)surface).Dispose();SaveProof();};
  var timer=new DispatcherTimer{Interval=TimeSpan.FromSeconds(1)};timer.Tick+=(s,e)=>{if(File.Exists(control)){var raw=File.ReadAllText(control);if(raw!=lastCommand){lastCommand=raw;var command=Json.DeserializeObject(raw) as Dictionary<string,object>;var action=Convert.ToString(command["action"]);if(action=="resize"){window.Width=Convert.ToDouble(command["width"]);window.Height=Convert.ToDouble(command["height"]);}else if(action=="move"){window.Left=Convert.ToDouble(command["left"]);window.Top=Convert.ToDouble(command["top"]);}else if(action=="window-state"){window.WindowState=Convert.ToString(command["state"])=="minimized"?WindowState.Minimized:WindowState.Normal;}else if(action=="route"){route=Convert.ToString(command["route"]);var task=(Task)type.GetMethod("Notify",F).Invoke(surface,new object[]{"VWinAdminRouteChanged",Json.Serialize(Bootstrap())});}else if(action=="managed-wrapper"){CheckManagedWrapper(Convert.ToString(command["path"]));}else if(action=="visibility"){if(Convert.ToBoolean(command["visible"]))window.Show();else window.Hide();}else if(action=="dispose-admin"){adminBody.Child=null;((IDisposable)surface).Dispose();}else if(action=="reopen-admin"){if(adminBody.Child!=null)throw new InvalidOperationException("Dispose the existing fixture surface first.");surface=Activator.CreateInstance(type,F,null,new object[]{(Func<string,string[],Task<object>>)Dispatch,(Action<string>)(message=>{failure=message;SaveProof();})},null);if(args.Length>4)type.GetField("PresentationMode",F).SetValue(surface,args[4]=="popup"?1:args[4]=="child"?0:-1);reopens++;adminBody.Child=(UIElement)surface;}else if(action=="close"){window.Close();}}}SaveProof();};timer.Start();app.Run(window);return 0;
 }catch(Exception error){if(folder!=null)File.WriteAllText(Path.Combine(folder,"probe-error.txt"),error.ToString());Console.Error.WriteLine(error);return 1;}}
 static void SynchronizationContextInstall(){System.Threading.SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(Dispatcher.CurrentDispatcher));}
 struct Rect{public int Left,Top,Right,Bottom;}
 delegate bool Callback(IntPtr hwnd,IntPtr data);
 [DllImport("user32.dll")]static extern IntPtr GetWindow(IntPtr hwnd,uint command);
 [DllImport("user32.dll")]static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
 [DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr hwnd);
 [DllImport("user32.dll")]static extern bool EnumWindows(Callback callback,IntPtr data);
 [DllImport("user32.dll")]static extern bool EnumChildWindows(IntPtr parent,Callback callback,IntPtr data);
 [DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
 [DllImport("user32.dll")]static extern bool GetWindowRect(IntPtr hwnd,out Rect rect);
 [DllImport("user32.dll")]static extern uint GetDpiForWindow(IntPtr hwnd);
 [DllImport("user32.dll")]static extern bool IsChild(IntPtr parent,IntPtr child);
}
