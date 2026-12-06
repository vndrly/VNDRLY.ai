using System;
using System.Reflection;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Threading;

internal static class HeaderPaneActiveStateTests
{
    private const BindingFlags F=BindingFlags.Instance|BindingFlags.NonPublic;
    private static Type deskType,widgetType,stateType;private static object desk,root,side;private static Window window,assistant;private static int checks;
    private static object Get(string name){return deskType.GetField(name,F).GetValue(desk);}
    private static void Call(object owner,string method,params object[] args){owner.GetType().GetMethod(method,F|BindingFlags.Public).Invoke(owner,args);Pump();}
    private static void Pump(){var frame=new DispatcherFrame();Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.Background,new Action(()=>frame.Continue=false));Dispatcher.PushFrame(frame);}
    private static void Check(bool good,string label){if(!good)throw new Exception(label);checks++;}
    private static Button Button(string name){return (Button)window.FindName(name);}
    private static bool Active(string name){var property=(DependencyProperty)stateType.GetField("IsActiveProperty",BindingFlags.Static|BindingFlags.NonPublic).GetValue(null);return (bool)Button(name).GetValue(property);}
    private static void States(bool ask,bool youtube,bool spotify,string label){Check(Active("ShowAssistant")==ask&&Active("WorkspaceYouTube")==youtube&&Active("WorkspaceSpotify")==spotify,label);}
    private static DockPanel Provider(string field,string nested)
    {
        var value=Activator.CreateInstance(deskType.GetNestedType(nested,BindingFlags.NonPublic));var view=new DockPanel();view.Children.Add(new TextBlock{Text="Synthetic "+nested});value.GetType().GetField("View",F|BindingFlags.Public).SetValue(value,view);deskType.GetField(field,F).SetValue(desk,value);return view;
    }
    [STAThread] public static int Main(string[] args)
    {
        var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(Dispatcher.CurrentDispatcher));
        var assembly=Assembly.LoadFrom(args[0]);widgetType=assembly.GetType("GlassWidget");deskType=assembly.GetType("WorkHubDesk");stateType=assembly.GetType("HeaderPaneActiveState");
        root=Activator.CreateInstance(widgetType,F,null,new object[]{false},null);side=Activator.CreateInstance(widgetType,F,null,new object[]{true},null);widgetType.GetField("assistant",F).SetValue(root,side);widgetType.GetField("workspace",F).SetValue(side,root);
        window=(Window)widgetType.GetField("window",F).GetValue(root);assistant=(Window)widgetType.GetField("window",F).GetValue(side);
        desk=Activator.CreateInstance(deskType,new object[]{window,assistant,(Action)Delegate.CreateDelegate(typeof(Action),root,widgetType.GetMethod("ShowAssistant",F)),(Action)Delegate.CreateDelegate(typeof(Action),root,widgetType.GetMethod("HideAssistant",F)),root});
        // Do not run app Main, restore auth, start media engines, or create sessions.
        window.Loaded-=(RoutedEventHandler)Delegate.CreateDelegate(typeof(RoutedEventHandler),desk,deskType.GetMethod("RestoreLastSignIn",F));window.Show();((FrameworkElement)Get("calendarPanel")).Visibility=Visibility.Visible;window.UpdateLayout();Pump();
        var names=new[]{"ShowAssistant","WorkspaceYouTube","WorkspaceSpotify"};var widths=Array.ConvertAll(names,n=>Button(n).Width);var heights=Array.ConvertAll(names,n=>Button(n).Height);var paddings=Array.ConvertAll(names,n=>Button(n).Padding);
        States(false,false,false,"All closed panels neutral");
        Call(root,"ShowAssistant");States(true,false,false,"Visible detached Ask V active");
        assistant.WindowState=WindowState.Minimized;Pump();States(false,false,false,"Minimized Ask V neutral");assistant.WindowState=WindowState.Normal;Pump();States(true,false,false,"Restored Ask V active");
        Call(root,"DockAssistant");Check(!assistant.IsVisible,"Actual Ask V docking hides floating host");States(true,false,false,"Docked Ask V active from real dock visibility");
        window.WindowState=WindowState.Minimized;Pump();States(false,false,false,"Minimized dock host neutral");window.WindowState=WindowState.Normal;Pump();States(true,false,false,"Restored dock host active");
        Call(root,"HideAssistant");States(false,false,false,"Closed docked Ask V neutral");Call(root,"UndockAssistant");
        var youtube=Provider("youtubeMedia","YouTubeMediaPane");var spotify=Provider("spotifyPane","SpotifyPane");Call(desk,"ShowRightProjection","Media",null,youtube,null);States(false,true,false,"Visible YouTube active only");
        var mediaHost=(Window)widgetType.GetProperty("DayScheduleHost",F|BindingFlags.Public).GetValue(root,null);mediaHost.WindowState=WindowState.Minimized;Pump();States(false,false,false,"Minimized media neutral");mediaHost.WindowState=WindowState.Normal;Pump();States(false,true,false,"Restored media active");
        Call(desk,"ShowRightProjection","Media",null,spotify,null);States(false,false,true,"Provider switch activates Spotify only");
        Call(desk,"ToggleMediaPane",spotify);States(false,false,false,"Retracted selected media neutral");Call(desk,"ToggleMediaPane",spotify);States(false,false,true,"Reopened selected media active");
        Call(root,"ToggleScheduleAnchor");States(false,false,true,"Detached media retains active current provider");
        Call(root,"ToggleFullscreen");States(false,false,true,"Fullscreen docked media active");Call(root,"ToggleFullscreen");States(false,false,true,"Undocked media remains active");
        Call(desk,"ShowRightProjection","Details","Synthetic details",new Border(),null);States(false,false,false,"Nonmedia projection leaves both media buttons neutral");
        Call(desk,"CloseRightProjection");States(false,false,false,"Closed right pane neutral");
        for(int i=0;i<names.Length;i++){Check(Button(names[i]).Width==widths[i]&&Button(names[i]).Height==heights[i]&&Button(names[i]).Padding==paddings[i],names[i]+" dimensions/padding unchanged");Check(ReferenceEquals(Button(names[i]).Background,window.FindResource("GlassButtonBackground")),names[i]+" neutral background restored");}
        Call(root,"ShowAssistant");Check(ReferenceEquals(Button("ShowAssistant").Background,window.FindResource("SelectionBrush")),"Active uses existing brand selection brush");
        var face=(Border)Button("ShowAssistant").Template.FindName("Face",Button("ShowAssistant"));Check(ReferenceEquals(face.BorderBrush,window.FindResource("ControlFocusBrush")),"Active edge uses existing brand focus brush");
        Call(root,"HideAssistant");Check(ReferenceEquals(face.BorderBrush,window.FindResource("ControlEdgeBrush")),"Neutral edge restores original template resource");Call(root,"ShowAssistant");
        var newBrush=new SolidColorBrush(Colors.DarkSlateBlue);window.Resources["SelectionBrush"]=newBrush;Pump();Check(ReferenceEquals(Button("ShowAssistant").Background,newBrush),"Active background follows live brand resource updates");
        var comms=(FrameworkElement)Get("communicationsPanel");comms.Visibility=Visibility.Visible;Pump();
        var tabs=new[]{new[]{"CommsChannels","channels"},new[]{"CommsChats","chats"},new[]{"CommsEmail","email"},new[]{"CommsVoicemail","voicemail"},new[]{"CommsCalls","calls"},new[]{"CommsMeetings","meetings"},new[]{"CommsLiveMeetings","live meetings"},new[]{"CommsPolls","polls"}};
        foreach(var selected in tabs){deskType.GetField("commsMode",F).SetValue(desk,selected[1]);Call(desk,"RefreshCommunicationsTabState");foreach(var tab in tabs)Check(Active(tab[0])==(tab[0]==selected[0]),"Only the selected Communications tab is active");}
        comms.Visibility=Visibility.Collapsed;Pump();foreach(var tab in tabs)Check(!Active(tab[0]),"Hidden Communications tabs return to neutral");
        widgetType.GetField("closingWorkspace",F).SetValue(root,true);assistant.Close();window.Close();app.Shutdown();Console.WriteLine("Header active state: "+checks+" real WPF event/visibility checks passed with synthetic media views; no media engines, sessions, settings writes or network requests.");return 0;
    }
}
