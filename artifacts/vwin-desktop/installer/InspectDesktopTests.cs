using System;
using System.IO;
using System.Reflection;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Markup;

internal static class InspectDesktopTests
{
    static int count;
    static void Assert(bool pass,string text) { count++; if(!pass)throw new Exception(text); }
    [STAThread]
    static int Main(string[] args)
    {
        var assembly=Assembly.LoadFrom(Path.GetFullPath(args[0]));
        var version=(string)assembly.GetType("DesktopUpdatePolicy").GetField("CurrentVersion",BindingFlags.NonPublic|BindingFlags.Static).GetRawConstantValue();
        Assert(version==args[1],"App version must match package version");
        Window window;
        using(var stream=assembly.GetManifestResourceStream("GlassWindow.xaml")) window=(Window)XamlReader.Load(stream);
        var minimize=(Button)window.FindName("MinimizeButton");
        Assert(minimize!=null,"Minimize control exists");
        var fullscreen=(Button)window.FindName("FullscreenButton");
        var title=(StackPanel)minimize.Parent;
        Assert(title.Children.IndexOf(minimize)+1==title.Children.IndexOf(fullscreen),"Minimize sits immediately beside fullscreen");
        var updater=(Button)window.FindName("VwinUpdateButton");
        var updaterType=assembly.GetType("DesktopUpdates");
        var controller=Activator.CreateInstance(updaterType,BindingFlags.Instance|BindingFlags.NonPublic,null,new object[]{window,updater},null);
        var render=updaterType.GetMethod("RenderRelease",BindingFlags.Instance|BindingFlags.NonPublic);
        render.Invoke(controller,new object[]{null});
        Assert(!updater.IsEnabled && ((SolidColorBrush)updater.Background).Color==Color.FromArgb(34,0,0,0),"Current version is inset and uncolored");
        var release=assembly.CreateInstance("DesktopRelease",true);
        release.GetType().GetProperty("version").SetValue(release,"2026.12.06.1",null);
        render.Invoke(controller,new[]{release});
        Assert(updater.IsEnabled && Object.ReferenceEquals(updater.Background,window.FindResource("ControlFocusBrush")),"Available update uses the brand brush");
        ((IDisposable)controller).Dispose();
        var input=(TextBox)window.FindName("AskText");
        var padding=input.Padding; var font=input.FontSize;
        assembly.GetType("WorkHubDesk").GetMethod("ApplyButtonInputBackground",BindingFlags.NonPublic|BindingFlags.Static).Invoke(null,new object[]{input});
        Assert(Object.ReferenceEquals(input.Background,window.FindResource("GlassButtonBackground")),"Input shares the actual button brush");
        Assert(Object.ReferenceEquals(input.FindResource("FieldFocusBrush"),input.Background),"Focused input keeps button background");
        Assert(input.Padding==padding && input.FontSize==font,"Background-only change preserves padding and font");
        var bar=(Grid)window.FindName("VwinUpdateBar"); var composer=(Grid)window.FindName("Composer");
        Assert(Grid.GetRow(bar)<Grid.GetRow(composer),"Update control is above AskV input");
        var voice=(Button)window.FindName("Voice");
        var send=(Button)window.FindName("Send");
        Assert(voice.Width==32 && voice.Height==32,"Mic matches the regular web Back button size");
        Assert(voice.VerticalAlignment==VerticalAlignment.Center && input.VerticalAlignment==VerticalAlignment.Center && send.VerticalAlignment==VerticalAlignment.Center,"Composer controls share a center line");
        Assert(((SolidColorBrush)voice.Foreground).Color==Colors.White,"Mic icon is white");
        voice.ApplyTemplate();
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
