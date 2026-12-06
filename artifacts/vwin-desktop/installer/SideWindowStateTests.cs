using System;
using System.Reflection;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
internal static class SideWindowStateTests {
 static int count;
 static BindingFlags flags=BindingFlags.Instance|BindingFlags.NonPublic;
 static object Read(object target,string name){return target.GetType().GetField(name,flags).GetValue(target);}
 static void Write(object target,string name,object value){target.GetType().GetField(name,flags).SetValue(target,value);}
 static void Invoke(object target,string name){target.GetType().GetMethod(name,flags).Invoke(target,null);}
 static string Bounds(object target){var b=target.GetType().GetMethod("GetBounds",flags).Invoke(target,null);return string.Join(",",new[]{b.GetType().GetField("Left").GetValue(b),b.GetType().GetField("Top").GetValue(b),b.GetType().GetField("Right").GetValue(b),b.GetType().GetField("Bottom").GetValue(b)});}
 static void Assert(bool value,string message){count++;if(!value)throw new Exception(message);}
 [STAThread] static int Main(string[] args){
 var assembly=Assembly.LoadFrom(args[0]);var type=assembly.GetType("GlassWidget");Assert(type.GetMethod("ToggleSideMaximize",flags)!=null,"Side maximize needs dedicated safe state path");
 var root=Activator.CreateInstance(type,flags,null,new object[]{false},null);
 foreach(var field in new[]{"assistant","schedule"}){
  var side=Activator.CreateInstance(type,flags,null,new object[]{true},null);Write(side,"workspace",root);Write(root,field,side);
  var host=(Window)Read(root,"window");var pane=(Window)Read(side,"window");new WindowInteropHelper(host).EnsureHandle();new WindowInteropHelper(pane).EnsureHandle();
  var anchor=field=="assistant"?"assistantAnchored":"scheduleAnchored";Write(root,anchor,true);
  var original=Bounds(side);
  Invoke(side,"ToggleSideMaximize");Assert((bool)Read(side,"sideMaximized"),field+" is maximized");Assert(!(bool)Read(root,anchor),field+" temporarily detached");Assert(pane.Owner==null && !pane.Topmost,field+" maximizes independently without Topmost");
  Assert(((Button)Read(side,"fullscreenButton")).Visibility==Visibility.Visible,field+" always exposes maximize/restore");
  if(field=="schedule") {var maximum=Bounds(side);Write(root,"scheduleRequested",true);type.GetMethod("SetRightPaneVideoOrientation",flags|BindingFlags.Public).Invoke(root,new object[]{false});Assert(Bounds(side)==maximum,"Media orientation does not shrink maximized pane");Write(root,"scheduleRequested",false);}
  Invoke(side,"ToggleSideMaximize");Assert(Bounds(side)==original,field+" restores exact prior native bounds");Assert(!(bool)Read(side,"sideMaximized") && (bool)Read(root,anchor),field+" restores prior anchor");Assert(Object.ReferenceEquals(pane.Owner,host),field+" restores owner stack");
  Write(root,anchor,false);Invoke(side,"ToggleSideMaximize");Invoke(side,"ToggleSideMaximize");Assert(!(bool)Read(root,anchor),field+" preserves detached state through restore");
  Invoke(side,"ToggleSideMaximize");Invoke(root,field=="assistant"?"ToggleAssistantAnchor":"ToggleScheduleAnchor");Assert(!(bool)Read(side,"sideMaximized") && (bool)Read(root,anchor),field+" anchor action restores then anchors");
  pane.Close();
 }
 ((Window)Read(root,"window")).Close();Console.WriteLine(count+" side-window state checks passed");return 0;
 }
}
