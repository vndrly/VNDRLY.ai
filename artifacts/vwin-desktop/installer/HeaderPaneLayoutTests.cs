using System;
using System.Reflection;
using System.Windows;
using System.Windows.Controls;
internal static class HeaderPaneLayoutTests {
 [STAThread] static int Main(string[] args) {
  var app=new Application();var a=Assembly.LoadFrom(args[0]);var f=BindingFlags.NonPublic|BindingFlags.Instance;
  var t=a.GetType("GlassWidget");var root=Activator.CreateInstance(t,f,null,new object[]{false},null);var side=Activator.CreateInstance(t,f,null,new object[]{true},null);
  t.GetField("assistant",f).SetValue(root,side);t.GetField("workspace",f).SetValue(side,root);t.GetField("assistantAnchored",f).SetValue(root,true);
  var w=(Window)t.GetField("window",f).GetValue(root);var s=(Window)t.GetField("window",f).GetValue(side);
  var show=(Action)Delegate.CreateDelegate(typeof(Action),root,t.GetMethod("ShowAssistant",f));var hide=(Action)Delegate.CreateDelegate(typeof(Action),root,t.GetMethod("HideAssistant",f));
  var dt=a.GetType("WorkHubDesk");var desk=Activator.CreateInstance(dt,new object[]{w,s,show,hide,root});
  w.Loaded-=(RoutedEventHandler)Delegate.CreateDelegate(typeof(RoutedEventHandler),desk,dt.GetMethod("RestoreLastSignIn",f));
  w.Show();w.UpdateLayout();var button=(Button)w.FindName("ShowAssistant");
  button.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));if(!s.IsVisible)throw new Exception("Header did not show conversation");
  button.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));if(s.IsVisible)throw new Exception("Header did not hide conversation");
  button.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));if(!s.IsVisible)throw new Exception("Header did not reopen conversation");
  t.GetMethod("ShowDaySchedule",f).Invoke(root,null);var media=t.GetField("schedule",f).GetValue(root);var get=t.GetMethod("GetBounds",f);var left=get.Invoke(side,null);var right=get.Invoke(media,null);if(!left.GetType().GetProperty("Width").GetValue(left,null).Equals(right.GetType().GetProperty("Width").GetValue(right,null)))throw new Exception("Conversation and media widths differ");if(!left.GetType().GetProperty("Height").GetValue(left,null).Equals(right.GetType().GetProperty("Height").GetValue(right,null)))throw new Exception("Conversation and media heights differ");t.GetField("closingWorkspace",f).SetValue(root,true);s.Close();w.Close();app.Shutdown();Console.WriteLine("Header conversation toggle and equal default side-pane dimensions passed with real handlers");return 0;
 }
}
