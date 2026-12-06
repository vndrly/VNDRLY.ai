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
  t.GetMethod("ShowDaySchedule",f).Invoke(root,null);var media=t.GetField("schedule",f).GetValue(root);var get=t.GetMethod("GetBounds",f);var left=get.Invoke(side,null);var right=get.Invoke(media,null);if(!left.GetType().GetProperty("Width").GetValue(left,null).Equals(right.GetType().GetProperty("Width").GetValue(right,null)))throw new Exception("Conversation and media widths differ");if(!left.GetType().GetProperty("Height").GetValue(left,null).Equals(right.GetType().GetProperty("Height").GetValue(right,null)))throw new Exception("Conversation and media heights differ");((FrameworkElement)w.FindName("CalendarPanel")).Visibility=Visibility.Visible;
  s.Width=390;((FrameworkElement)s.FindName("AskVTranscript")).Visibility=Visibility.Visible;s.UpdateLayout();
  var newChat=(FrameworkElement)s.FindName("AskVNewConversation");var archiveList=(FrameworkElement)s.FindName("AskVArchiveList");var archive=(FrameworkElement)s.FindName("AskVArchive");var save=(FrameworkElement)s.FindName("AskVSavePdf");
  foreach(var iconButton in new[]{(Button)newChat,(Button)archive,(Button)save}){var icon=(System.Windows.Shapes.Path)iconButton.Content;if(iconButton.Padding.Left+iconButton.Padding.Right+icon.Width+iconButton.BorderThickness.Left+iconButton.BorderThickness.Right>iconButton.ActualWidth)throw new Exception("Conversation icon clipped by button padding");}
  var header=(FrameworkElement)newChat.Parent;var title=(FrameworkElement)((System.Windows.Controls.DockPanel)header.Parent).Children[1];
  if(newChat.TranslatePoint(new Point(0,0),s).Y!=save.TranslatePoint(new Point(0,0),s).Y||title.ActualWidth<title.DesiredSize.Width-1||save.TranslatePoint(new Point(save.ActualWidth,0),s).X>s.ActualWidth)throw new Exception("Conversation heading and four right-aligned controls do not fit standard pane");
  if(args.Length>1){var headerBitmap=new System.Windows.Media.Imaging.RenderTargetBitmap((int)s.ActualWidth,150,96,96,System.Windows.Media.PixelFormats.Pbgra32);headerBitmap.Render(s);var headerEncoder=new System.Windows.Media.Imaging.PngBitmapEncoder();headerEncoder.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(headerBitmap));using(var headerFile=System.IO.File.Create(args[1]))headerEncoder.Save(headerFile);}
  t.GetMethod("ToggleFullscreen",f).Invoke(root,null);
  var youtube=dt.GetMethod("CreateYouTubeMediaPane",f).Invoke(desk,null);
  var view=(FrameworkElement)youtube.GetType().GetField("View",f|BindingFlags.Public).GetValue(youtube);
  w.UpdateLayout();var dock=(FrameworkElement)w.FindName("CalendarScheduleDock");
  var point=view.TranslatePoint(new Point(0,0),dock);
  if(view.Margin.Left!=8||view.Margin.Right!=8||point.X<8||point.X+view.ActualWidth>dock.ActualWidth-7)throw new Exception("Maximize then YouTube must retain inset inside media dock");
  dt.GetMethod("ToggleMediaPane",f).Invoke(desk,new object[]{view});dt.GetMethod("ToggleMediaPane",f).Invoke(desk,new object[]{view});w.UpdateLayout();
  if(view.Margin.Left!=8||view.Margin.Right!=8)throw new Exception("Reopened YouTube lost media inset");
  t.GetField("closingWorkspace",f).SetValue(root,true);s.Close();w.Close();app.Shutdown();Console.WriteLine("Header conversation toggle and equal default side-pane dimensions passed with real handlers");return 0;
 }
}
