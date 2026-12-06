using System;
using System.Reflection;
using System.Windows;
using System.Windows.Interop;
internal static class AnchoredOwnershipTests {
 [System.Runtime.InteropServices.DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd,uint command);
 static int checks;
 static void Assert(bool condition,string message){checks++;if(!condition)throw new Exception(message);}
 [STAThread] static int Main(string[] args){
 var assembly=Assembly.LoadFrom(args[0]);var type=assembly.GetType("AnchoredWindowOwnership");Assert(type!=null,"Anchored panels must expose the ownership policy");
 var method=type.GetMethod("Apply",BindingFlags.Static|BindingFlags.NonPublic);
 var host=new Window();var pane=new Window();
 Action<bool> apply=anchored=>method.Invoke(null,new object[]{pane,host,anchored});
 apply(true);Assert(pane.Owner==null,"Do not attach to uninitialized host");
 new WindowInteropHelper(host).EnsureHandle();new WindowInteropHelper(pane).EnsureHandle();
 apply(true);Assert(Object.ReferenceEquals(pane.Owner,host),"Anchored media belongs to workspace stack");
 Assert(GetWindow(new WindowInteropHelper(pane).Handle,4)==new WindowInteropHelper(host).Handle,"Native media HWND shares workspace owner stack");
 Assert(!pane.Topmost && !host.Topmost,"Ownership never enables global Topmost");
 apply(true);Assert(Object.ReferenceEquals(pane.Owner,host),"Repeated placement remains anchored");
 apply(false);Assert(pane.Owner==null,"Detached media remains independent");
 Assert(GetWindow(new WindowInteropHelper(pane).Handle,4)==IntPtr.Zero,"Native detached HWND has no owner");
 apply(true);Assert(Object.ReferenceEquals(pane.Owner,host),"Reanchoring restores workspace ownership");
 pane.Close();host.Close();Console.WriteLine(checks+" WPF ownership checks passed");return 0;
 }
}
