using System;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
internal static class CornerActualWidgetTests
{
    static BindingFlags flags=BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public;
    static object main,assistant,schedule;static Window background;static string output;static int stage;
    static object Field(object o,string name){return o.GetType().GetField(name,flags).GetValue(o);}
    static void Set(object o,string name,object value){o.GetType().GetField(name,flags).SetValue(o,value);}
    static object Call(object o,string name,params object[] args){return o.GetType().GetMethod(name,flags).Invoke(o,args);}
    static Window Win(object o){return (Window)Field(o,"window");}
    static IntPtr Back(object o){return (IntPtr)Field(Field(o,"backdrop"),"handle");}
    static void Check(bool ok,string message){if(!ok)throw new Exception(message);Console.WriteLine("PASS "+message);}
    [DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")]static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")]static extern IntPtr GetWindow(IntPtr h,uint command);
    [DllImport("user32.dll")]static extern bool GetWindowRect(IntPtr h,out Bounds b);
    [StructLayout(LayoutKind.Sequential)]struct Bounds{public int L,T,R,B;}
    static void CheckPanel(object widget){Bounds a,b;GetWindowRect(new WindowInteropHelper(Win(widget)).Handle,out a);GetWindowRect(Back(widget),out b);Check(a.L==b.L&&a.T==b.T&&a.R==b.R&&a.B==b.B,Win(widget).Title+" backdrop bounds match");Check(GetWindow(new WindowInteropHelper(Win(widget)).Handle,2)==Back(widget),Win(widget).Title+" backdrop directly behind");}
    [STAThread]static int Main(string[] args)
    {
        output=args[1];var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};
        var assembly=Assembly.LoadFrom(args[0]);var type=assembly.GetType("GlassWidget",true);
        Func<bool,object> create=isAssistant=>Activator.CreateInstance(type,flags,null,new object[]{isAssistant},null);
        main=create(false);assistant=create(true);Set(main,"assistant",assistant);Set(assistant,"workspace",main);Set(main,"assistantAnchored",true);
        var w=Win(main);w.WindowStartupLocation=WindowStartupLocation.Manual;w.Left=450;w.Top=140;w.Width=400;w.Height=420;
        background=new Window{Left=80,Top=80,Width=1400,Height=680,WindowStyle=WindowStyle.None,ResizeMode=ResizeMode.NoResize,ShowInTaskbar=false};
        var canvas=new Canvas{Background=Brushes.White};for(int y=0;y<680;y+=8)for(int x=0;x<1400;x+=8)canvas.Children.Add(new System.Windows.Shapes.Rectangle{Width=4,Height=4,Fill=Brushes.Black,Margin=new Thickness(x,y,0,0)});background.Content=canvas;background.Show();
        Call(main,"ConfigureDaySchedule",new TextBlock{Text="Isolated schedule content"},w.FindName("CalendarScheduleDock"),w.FindName("CalendarScheduleColumn"),w.FindName("CloseCalendarSchedule"),(Action)(()=>{}));schedule=Field(main,"schedule");
        w.Show();Call(main,"ShowAssistant");Call(main,"ShowDaySchedule");
        var timer=new DispatcherTimer{Interval=TimeSpan.FromMilliseconds(800)};
        timer.Tick+=(s,e)=>{try{
            if(stage==0){foreach(var widget in new[]{main,assistant,schedule})CheckPanel(widget);Capture("actual-widgets-rounded.png");Call(main,"ToggleFullscreen");}
            else if(stage==1){Check((bool)Field(main,"fullscreen"),"actual fullscreen entered");Check(!IsWindowVisible(Back(assistant))&&!IsWindowVisible(Back(schedule)),"fullscreen docks side panels and hides their backdrops");CheckPanel(main);Call(main,"ToggleFullscreen");}
            else if(stage==2){Check(!(bool)Field(main,"fullscreen"),"actual fullscreen restored");foreach(var widget in new[]{main,assistant,schedule}){Check(IsWindowVisible(Back(widget)),"restored backdrop visible");CheckPanel(widget);}Capture("actual-widgets-restored.png");Call(main,"ToggleAssistantAnchor");}
            else if(stage==3){Check(!(bool)Field(main,"assistantAnchored"),"actual Conversation detached");CheckPanel(assistant);Call(main,"ToggleAssistantAnchor");Call(assistant,"ToggleSideMaximize");}
            else if(stage==4){Check((bool)Field(assistant,"sideMaximized"),"actual side maximize entered");CheckPanel(assistant);Call(assistant,"RestoreSideMaximize");}
            else if(stage==5){Check(!(bool)Field(assistant,"sideMaximized"),"actual side maximize restored");Check((bool)Field(main,"assistantAnchored"),"actual Conversation reanchored");CheckPanel(assistant);w.WindowState=WindowState.Minimized;}
            else if(stage==6){foreach(var widget in new[]{main,assistant,schedule})Check(!IsWindowVisible(Back(widget)),"actual minimize hides backdrop");w.WindowState=WindowState.Normal;}
            else if(stage==7){foreach(var widget in new[]{main,assistant,schedule})Check(IsWindowVisible(Back(widget)),"actual restore shows backdrop");Call(main,"ToggleScheduleAnchor");}
            else if(stage==8){Check(!(bool)Field(main,"scheduleAnchored"),"actual schedule detached");CheckPanel(schedule);Call(main,"ToggleScheduleAnchor");}
            else {timer.Stop();var handles=new[]{Back(main),Back(assistant),Back(schedule)};w.Close();foreach(var h in handles)Check(!IsWindow(h),"actual close destroys backdrop");background.Close();app.Shutdown();}stage++;
        }catch(Exception ex){Console.Error.WriteLine(ex);timer.Stop();foreach(var widget in new[]{main,assistant,schedule}){var backdrop=Field(widget,"backdrop") as IDisposable;if(backdrop!=null)backdrop.Dispose();}app.Shutdown(1);}};
        timer.Start();return app.Run();
    }
    static void Capture(string name){var p=background.PointToScreen(new Point());using(var bitmap=new System.Drawing.Bitmap(1400,680))using(var g=System.Drawing.Graphics.FromImage(bitmap)){g.CopyFromScreen((int)p.X,(int)p.Y,0,0,new System.Drawing.Size(1400,680));bitmap.Save(System.IO.Path.Combine(output,name));}}
}
