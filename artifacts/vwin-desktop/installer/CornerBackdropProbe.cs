using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Interop;
using System.Windows.Threading;
class CornerBackdropProbe {
[StructLayout(LayoutKind.Sequential)] struct Accent {public int State,Flags,Color,Animation;}
[StructLayout(LayoutKind.Sequential)] struct Composition {public int Attribute;public IntPtr Data;public int Size;}
[StructLayout(LayoutKind.Sequential)] struct Blur {public uint Flags; [MarshalAs(UnmanagedType.Bool)]public bool Enable;public IntPtr Region;[MarshalAs(UnmanagedType.Bool)]public bool Transition;}
[DllImport("user32.dll")]static extern bool SetWindowCompositionAttribute(IntPtr h,ref Composition d);
[DllImport("user32.dll")]static extern int SetWindowRgn(IntPtr h,IntPtr r,bool redraw);
[DllImport("gdi32.dll")]static extern IntPtr CreateRoundRectRgn(int l,int t,int r,int b,int w,int h);
[DllImport("gdi32.dll")]static extern bool DeleteObject(IntPtr h);
[DllImport("dwmapi.dll")]static extern int DwmEnableBlurBehindWindow(IntPtr h,ref Blur b);
[DllImport("user32.dll")]static extern int GetWindowRgn(IntPtr h,IntPtr r);
[DllImport("gdi32.dll")]static extern bool PtInRegion(IntPtr r,int x,int y);
[StructLayout(LayoutKind.Sequential)]struct Margins{public int L,R,T,B;} [DllImport("dwmapi.dll")]static extern int DwmExtendFrameIntoClientArea(IntPtr h,ref Margins m);static string output;static Window back,panel;static int mode;static DispatcherTimer timer;
[STAThread]static void Main(string[] args){output=args[0];var app=new Application();back=new Window{Title="Isolated corner probe background",WindowStyle=WindowStyle.None,ResizeMode=ResizeMode.NoResize,Left=80,Top=80,Width=640,Height=480,Topmost=true,ShowInTaskbar=false};var canvas=new Canvas{Background=Brushes.White};for(int y=0;y<480;y+=8)for(int x=0;x<640;x+=8)canvas.Children.Add(new System.Windows.Shapes.Rectangle{Width=4,Height=4,Fill=Brushes.Black,Margin=new Thickness(x,y,0,0)});back.Content=canvas;back.Show();ShowPanel();timer=new DispatcherTimer{Interval=TimeSpan.FromSeconds(1)};timer.Tick+=(s,e)=>{Capture();panel.Close();mode++;if(mode==6){timer.Stop();back.Close();app.Shutdown();}else ShowPanel();};timer.Start();app.Run();}
static void ShowPanel(){panel=new Window{Title="Isolated blur mode "+mode,WindowStyle=WindowStyle.None,ResizeMode=ResizeMode.NoResize,AllowsTransparency=mode!=3,Background=Brushes.Transparent,Left=160,Top=160,Width=400,Height=300,Topmost=true,ShowInTaskbar=false,Content=new Border{CornerRadius=new CornerRadius(32),Background=new SolidColorBrush(Color.FromArgb(40,100,140,180))}};panel.SourceInitialized+=(s,e)=>{IntPtr h=new WindowInteropHelper(panel).Handle;var scale=PresentationSource.FromVisual(panel).CompositionTarget.TransformToDevice;int w=(int)Math.Round(400*scale.M11),height=(int)Math.Round(300*scale.M22),d=(int)Math.Round(64*scale.M11);if(mode==0)SetWindowRgn(h,CreateRoundRectRgn(0,0,w+1,height+1,d,d),true);if(mode==3){HwndSource.FromHwnd(h).CompositionTarget.BackgroundColor=Colors.Transparent;var margins=new Margins{L=-1,R=-1,T=-1,B=-1};DwmExtendFrameIntoClientArea(h,ref margins);SetWindowRgn(h,CreateRoundRectRgn(0,0,w+1,height+1,d,d),true);}var a=new Accent{State=mode==4?4:mode==5?5:3,Color=mode==4?0x01101010:0};var c=new Composition{Attribute=19,Size=Marshal.SizeOf(typeof(Accent))};c.Data=Marshal.AllocHGlobal(c.Size);Marshal.StructureToPtr(a,c.Data,false);SetWindowCompositionAttribute(h,ref c);Marshal.FreeHGlobal(c.Data);if(mode==1 || mode>=4)SetWindowRgn(h,CreateRoundRectRgn(0,0,w+1,height+1,d,d),true);if(mode==2){SetWindowRgn(h,CreateRoundRectRgn(0,0,w+1,height+1,d,d),true);var r=CreateRoundRectRgn(0,0,w+1,height+1,d,d);var b=new Blur{Flags=3,Enable=true,Region=r};Console.WriteLine("DWM result "+DwmEnableBlurBehindWindow(h,ref b));DeleteObject(r);}var query=CreateRoundRectRgn(0,0,1,1,0,0);Console.WriteLine("mode "+mode+" regionType="+GetWindowRgn(h,query)+" cornerInside="+PtInRegion(query,0,0));DeleteObject(query);};panel.Show();}
static void Capture(){var q=CreateRoundRectRgn(0,0,1,1,0,0);Console.WriteLine("after Show mode "+mode+" regionType="+GetWindowRgn(new WindowInteropHelper(panel).Handle,q)+" cornerInside="+PtInRegion(q,0,0));DeleteObject(q);var p=back.PointToScreen(new Point(0,0));using(var b=new System.Drawing.Bitmap(640,480))using(var g=System.Drawing.Graphics.FromImage(b)){g.CopyFromScreen((int)p.X,(int)p.Y,0,0,new System.Drawing.Size(640,480));b.Save(System.IO.Path.Combine(output,"corner-mode-"+mode+".png"));}}
}
