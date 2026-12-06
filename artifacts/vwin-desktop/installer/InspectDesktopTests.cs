using System;
using System.IO;
using System.Reflection;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Markup;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;

internal static class InspectDesktopTests
{
    static int count;
    sealed class ManifestHandler : HttpMessageHandler {
        internal int Requests;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) {
            Requests++;
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{}") });
        }
    }
    static void Assert(bool pass,string text) { count++; if(!pass)throw new Exception(text); }
    [STAThread]
    static int Main(string[] args)
    {
        var assembly=Assembly.LoadFrom(Path.GetFullPath(args[0]));
        var version=(string)assembly.GetType("DesktopUpdatePolicy").GetField("CurrentVersion",BindingFlags.NonPublic|BindingFlags.Static).GetRawConstantValue();
        Assert(version==args[1],"App version must match package version");
        Window window;
        using(var stream=assembly.GetManifestResourceStream("GlassWindow.xaml")) window=(Window)XamlReader.Load(stream);
        assembly.GetType("WorkHubDesk").GetMethod("ConfigureWorkspaceHeaderButtons",BindingFlags.Static|BindingFlags.NonPublic).Invoke(null,new object[]{window});
        var header=(StackPanel)((Button)window.FindName("ShowAssistant")).Parent;
        var headerDock=(DockPanel)header.Parent;
        Assert(DockPanel.GetDock(header)==Dock.Left && headerDock.Children.IndexOf((TextBlock)window.FindName("CompanyName"))<headerDock.Children.IndexOf(header),"Header buttons sit immediately after the company label on the left");
        Assert(header.Children.IndexOf((Button)window.FindName("ShowAssistant"))==0 && header.Children.IndexOf((Button)window.FindName("WorkspaceYouTube"))==1 && header.Children.IndexOf((Button)window.FindName("WorkspaceSpotify"))==2,"Header order is Ask V, YouTube, Spotify");
        double widest=0;
        foreach(var label in new[]{"Ask V","YouTube","Spotify"}){var measure=new Button{Content=label,Style=(Style)window.FindResource("GlassButton")};measure.Measure(new Size(Double.PositiveInfinity,Double.PositiveInfinity));widest=Math.Max(widest,measure.DesiredSize.Width);}
        foreach(var item in new[]{new[]{"ShowAssistant","Ask V"},new[]{"WorkspaceYouTube","YouTube"},new[]{"WorkspaceSpotify","Spotify"}}) {
            var button=(Button)window.FindName(item[0]);
            var original=new Button{Content=item[1],Style=(Style)window.FindResource("GlassButton"),FontFamily=button.FontFamily,FontSize=button.FontSize};
            original.Measure(new Size(Double.PositiveInfinity,Double.PositiveInfinity));
            Assert(Math.Abs(button.Width-(widest+6))<.01 && Math.Abs(button.Height-original.DesiredSize.Height)<.01,"All header pills use the widest original button plus six pixels");
            Assert(((FrameworkElement)((StackPanel)button.Content).Children[0]).Width==16,"Header icons use the same readable size");
            ((StackPanel)button.Content).Measure(new Size(Double.PositiveInfinity,Double.PositiveInfinity));
            Assert(((StackPanel)button.Content).DesiredSize.Width<=button.Width-button.Padding.Left-button.Padding.Right-2+.1,"Icon and label fit inside the unchanged "+item[1]+" button (content="+((StackPanel)button.Content).DesiredSize.Width+", available="+(button.Width-button.Padding.Left-button.Padding.Right-2)+")");
        }
        var minimize=(Button)window.FindName("MinimizeButton");
        Assert(minimize!=null,"Minimize control exists");
        var fullscreen=(Button)window.FindName("FullscreenButton");
        var title=(StackPanel)minimize.Parent;
        Assert(title.Children.IndexOf(minimize)+1==title.Children.IndexOf(fullscreen),"Minimize sits immediately beside fullscreen");
        Assert(title.Children.IndexOf((Button)window.FindName("MediaMiniplayer"))<title.Children.IndexOf((Button)window.FindName("AnchorButton")) && title.Children.IndexOf((Button)window.FindName("AnchorButton"))<title.Children.IndexOf(minimize) && title.Children.IndexOf(fullscreen)+1==title.Children.IndexOf((Button)window.FindName("CloseButton")),"Every pane orders tools, anchor, minimize, maximize and close consistently");
        var updater=(Button)window.FindName("VwinUpdateButton");
        Assert(Math.Abs(updater.Opacity-.8)<.001,"Updater is twenty percent transparent without disabling clicks");
        var downloadIcon=(System.Windows.Shapes.Path)window.FindName("UpdateDownloadIcon");
        Assert(downloadIcon!=null && ((RotateTransform)downloadIcon.RenderTransform).Angle==-90,"Download uses the counterclockwise rotated arrow icon");
        var updaterType=assembly.GetType("DesktopUpdates");
        var controller=Activator.CreateInstance(updaterType,BindingFlags.Instance|BindingFlags.NonPublic,null,new object[]{window,updater},null);
        var render=updaterType.GetMethod("RenderRelease",BindingFlags.Instance|BindingFlags.NonPublic);
        render.Invoke(controller,new object[]{null});
        Assert(updater.IsEnabled && Object.ReferenceEquals(updater.Background,window.FindResource("WindowControlsBackground")) && Math.Abs(updater.Opacity-.8)<.001,"Current version shares the window frame and stays clickable at eighty percent opacity");
        var clientField = updaterType.GetField("client", BindingFlags.Instance|BindingFlags.NonPublic);
        ((HttpClient)clientField.GetValue(controller)).Dispose();
        var handler = new ManifestHandler();
        clientField.SetValue(controller, new HttpClient(handler));
        updater.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
        Assert(handler.Requests == 1 && updater.IsEnabled,"Clicking current-version button actually requests the manifest and stays usable");
        var release=assembly.CreateInstance("DesktopRelease",true);
        release.GetType().GetProperty("version").SetValue(release,"2026.12.06.1",null);
        render.Invoke(controller,new[]{release});
        Assert(updater.IsEnabled && Object.ReferenceEquals(updater.Background,window.FindResource("ControlFocusBrush")) && updater.Opacity==1,"Available update uses the full-opacity company brand brush");
        ((IDisposable)controller).Dispose();
        var waitReady=updaterType.GetMethod("WaitForPackageReady",BindingFlags.Static|BindingFlags.NonPublic);
        var acknowledgement=System.IO.Path.GetTempFileName();
        try {
            using(var worker=System.Diagnostics.Process.GetCurrentProcess()) {
                File.WriteAllText(acknowledgement,new string('b',64));
                var rejected=false;
                try { Task.Run(()=>((Task)waitReady.Invoke(null,new object[]{worker,acknowledgement,new string('a',64),20})).GetAwaiter().GetResult()).GetAwaiter().GetResult(); }
                catch(TimeoutException) { rejected=true; }
                Assert(rejected,"Wrong package-ready checksum never authorizes shutdown");
                File.WriteAllText(acknowledgement,new string('a',64));
                Task.Run(()=>((Task)waitReady.Invoke(null,new object[]{worker,acknowledgement,new string('a',64),1000})).GetAwaiter().GetResult()).GetAwaiter().GetResult();
                Assert(true,"Verified staged-package acknowledgement permits handoff");
            }
        } finally { File.Delete(acknowledgement); }
        var input=(TextBox)window.FindName("AskText");
        var padding=input.Padding; var font=input.FontSize;
        assembly.GetType("WorkHubDesk").GetMethod("ApplyButtonInputBackground",BindingFlags.NonPublic|BindingFlags.Static).Invoke(null,new object[]{input});
        Assert(Object.ReferenceEquals(input.Background,window.FindResource("GlassButtonBackground")),"Input shares the actual button brush");
        Assert(Object.ReferenceEquals(input.FindResource("FieldFocusBrush"),input.Background),"Focused input keeps button background");
        Assert(input.Padding==padding && input.FontSize==font,"Background-only change preserves padding and font");
        var detachedQuery = new TextBox();
        assembly.GetType("WorkHubDesk").GetMethod("ApplyButtonInputBackground",BindingFlags.NonPublic|BindingFlags.Static).Invoke(null,new object[]{detachedQuery});
        Assert(detachedQuery != null,"YouTube search can be themed before joining the window");
        detachedQuery.Resources["GlassButtonBackground"] = window.FindResource("GlassButtonBackground");
        detachedQuery.RaiseEvent(new RoutedEventArgs(FrameworkElement.LoadedEvent));
        Assert(Object.ReferenceEquals(detachedQuery.FindResource("FieldFocusBrush"),window.FindResource("GlassButtonBackground")),"YouTube search picks up the actual theme after attachment");
        var bar=(Grid)window.FindName("VwinUpdateBar"); var composer=(Grid)window.FindName("Composer");
        Assert(Grid.GetRow(bar)<Grid.GetRow(composer),"Update control is above AskV input");
        var voice=(Button)window.FindName("Voice");
        var send=(Button)window.FindName("Send");
        Assert(voice.Width>=48 && voice.Height>=48,"Mic surface is at least fifty percent larger than 32 pixels");
        Assert(bar.ColumnDefinitions[0].Width.Value==voice.Width && updater.HorizontalAlignment==HorizontalAlignment.Center,"Updater is centered over the talk button");
        Assert(voice.VerticalAlignment==VerticalAlignment.Center && input.VerticalAlignment==VerticalAlignment.Center && send.VerticalAlignment==VerticalAlignment.Center,"Composer controls share a center line");
        Assert(((SolidColorBrush)voice.Foreground).Color==Colors.White,"Mic icon is white");
        voice.ApplyTemplate();
        Assert(voice.Template.FindName("VoiceWaveform",voice) is System.Windows.Shapes.Path,"Talk button uses the selected waveform icon");
        var ring=(System.Windows.Shapes.Ellipse)voice.Template.FindName("ListeningRing",voice);
        Assert(ring!=null && ring.Visibility==Visibility.Collapsed,"Voice outline starts hidden");
        voice.Tag="listening";
        Assert(ring.Visibility==Visibility.Visible,"Listening shows the outline ring");
        voice.Tag=null;
        Assert(ring.Visibility==Visibility.Collapsed,"Finishing hides the outline ring");
        var logo=(Image)window.FindName("SignInLogo");
        Assert(logo!=null && logo.Width==32 && ((StackPanel)logo.Parent).Children.IndexOf(logo)==0,"Small logo is left of sign-in heading");
        Assert(assembly.GetManifestResourceStream("VndrlyLogo.png")!=null,"Canonical VNDRLY logo is embedded");
        window.Close();
        Console.WriteLine(count+" desktop component checks passed; app/package version "+version);return 0;
    }
}
