using System;
using System.Collections.Generic;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
internal static class CornerBackdropLifecycleTests
{
    [DllImport("user32.dll",EntryPoint="GetWindowLongW")]static extern int GetWindowLong(IntPtr h,int index);[DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")]static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")]static extern IntPtr GetWindow(IntPtr h,uint command);
    [DllImport("user32.dll")]static extern IntPtr SendMessage(IntPtr h,uint message,IntPtr w,IntPtr l);
    static Window background;static readonly List<Window> panels=new List<Window>();
    static readonly List<ClippedGlassBackdrop> backdrops=new List<ClippedGlassBackdrop>();
    static readonly List<IntPtr> native=new List<IntPtr>();static string output;static int stage;
    static void Check(bool condition,string message){if(!condition)throw new Exception(message);Console.WriteLine("PASS "+message);}
    [STAThread]static int Main(string[] args)
    {
        output=args[0];var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};
        background=new Window{Left=80,Top=80,Width=640,Height=480,WindowStyle=WindowStyle.None,ResizeMode=ResizeMode.NoResize,ShowInTaskbar=false};
        var canvas=new Canvas{Background=Brushes.White};
        for(int y=0;y<480;y+=8)for(int x=0;x<640;x+=8)canvas.Children.Add(new System.Windows.Shapes.Rectangle{Width=4,Height=4,Fill=Brushes.Black,Margin=new Thickness(x,y,0,0)});
        background.Content=canvas;background.Show();
        for(int i=0;i<3;i++)
        {
            var w=new Window{Left=120+i*190,Top=160,Width=180,Height=240,MinWidth=100,WindowStyle=WindowStyle.None,ResizeMode=ResizeMode.NoResize,AllowsTransparency=true,Background=Brushes.Transparent,ShowInTaskbar=false,Topmost=true,Content=new Border{CornerRadius=new CornerRadius(32),BorderBrush=Brushes.Blue,BorderThickness=new Thickness(1),Child=new TextBlock{Text=new[]{"Conversation","Work Hub","Schedule"}[i],Margin=new Thickness(24),Foreground=Brushes.DarkBlue}}};
            if(i>0)w.Owner=panels[0];
            ClippedGlassBackdrop b=null;
            Action sync=()=>{if(b==null||PresentationSource.FromVisual(w)==null)return;var p=w.PointToScreen(new Point());b.Update((int)p.X,(int)p.Y,(int)w.ActualWidth,(int)w.ActualHeight,32,32,w.IsVisible&&w.WindowState!=WindowState.Minimized,w.Topmost);};
            w.SourceInitialized+=(s,e)=>{b=new ClippedGlassBackdrop(new WindowInteropHelper(w).Handle);backdrops.Add(b);native.Add((IntPtr)typeof(ClippedGlassBackdrop).GetField("handle",BindingFlags.NonPublic|BindingFlags.Instance).GetValue(b));HwndSource.FromHwnd(new WindowInteropHelper(w).Handle).AddHook(delegate(IntPtr h,int m,IntPtr wp,IntPtr lp,ref bool handled){if(m==0x47||m==0x2e0)sync();return IntPtr.Zero;});};
            w.IsVisibleChanged+=(s,e)=>sync();w.StateChanged+=(s,e)=>sync();w.Activated+=(s,e)=>sync();w.Closed+=(s,e)=>b.Dispose();
            panels.Add(w);w.Show();sync();
        }
        var timer=new DispatcherTimer{Interval=TimeSpan.FromMilliseconds(700)};
        timer.Tick+=(s,e)=>
        {
            try
            {
                if(stage==0){Capture("production-three-panels.png");for(int i=0;i<3;i++){Check(IsWindowVisible(native[i]),"panel "+i+" backdrop visible");Check(GetWindow(new WindowInteropHelper(panels[i]).Handle,2)==native[i],"panel "+i+" backdrop immediately behind content");Check(SendMessage(native[i],0x84,IntPtr.Zero,IntPtr.Zero).ToInt32()==-1,"panel "+i+" backdrop hit-test transparent");}panels[1].Width=200;panels[1].Left+=8;}
                else if(stage==1){Capture("production-resized.png");panels[0].WindowState=WindowState.Minimized;}
                else if(stage==2){for(int i=0;i<3;i++)Check(!IsWindowVisible(native[i]),"minimize hides backdrop "+i);panels[0].WindowState=WindowState.Normal;}
                else if(stage==3){for(int i=0;i<3;i++)Check(IsWindowVisible(native[i]),"restore shows backdrop "+i);panels[2].Hide();}
                else if(stage==4){Check(!IsWindowVisible(native[2]),"hide removes schedule backdrop");panels[2].Show();panels[1].Owner=null;panels[1].Activate();}
                else if(stage==5){Console.WriteLine("Detached owners backdrop="+GetWindow(native[1],4)+" content="+GetWindow(new WindowInteropHelper(panels[1]).Handle,4));Check(GetWindow(native[1],4)==GetWindow(new WindowInteropHelper(panels[1]).Handle,4),"detached backdrop shares native content owner");panels[1].Owner=panels[0];panels[1].Activate();var p=panels[1].PointToScreen(new Point());backdrops[1].Update((int)p.X,(int)p.Y,(int)panels[1].Width,(int)panels[1].Height,32,32,true,true);}
                else if(stage==6){Check(GetWindow(native[1],4)==new WindowInteropHelper(panels[0]).Handle,"anchored panel backdrop shares owner");var w=panels[0];var p=w.PointToScreen(new Point());backdrops[0].Update((int)p.X,(int)p.Y,(int)w.Width,(int)w.Height,0,0,true,true);}
                else if(stage==7){Capture("production-radius-zero.png");foreach(var w in panels)w.Topmost=false;foreach(var w in panels){var p=w.PointToScreen(new Point());backdrops[panels.IndexOf(w)].Update((int)p.X,(int)p.Y,(int)w.Width,(int)w.Height,32,32,true,false);}}else if(stage==8){foreach(var h in native)Check((GetWindowLong(h,-20)&8)==0,"backdrop leaves topmost band");Capture("production-restored-normal-band.png");}else{timer.Stop();panels[0].Close();foreach(var h in native)Check(!IsWindow(h),"closed backdrop HWND destroyed");background.Close();app.Shutdown();}
                stage++;
            }
            catch(Exception ex){Console.Error.WriteLine(ex);timer.Stop();foreach(var b in backdrops)b.Dispose();app.Shutdown(1);}
        };
        timer.Start();return app.Run();
    }
    static void Capture(string name){var p=background.PointToScreen(new Point());using(var bitmap=new System.Drawing.Bitmap(640,480))using(var g=System.Drawing.Graphics.FromImage(bitmap)){g.CopyFromScreen((int)p.X,(int)p.Y,0,0,new System.Drawing.Size(640,480));bitmap.Save(System.IO.Path.Combine(output,name));}}
}
