using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Interop;
using System.Windows.Threading;
class CornerNativeHostProbe {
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
[StructLayout(LayoutKind.Sequential)]struct Margins{public int L,R,T,B;} [DllImport("dwmapi.dll")]static extern int DwmExtendFrameIntoClientArea(IntPtr h,ref Margins m);[UnmanagedFunctionPointer(CallingConvention.Winapi)]delegate IntPtr WindowProc(IntPtr h,uint m,IntPtr w,IntPtr l);
[StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]struct WindowClass{public uint Style;public WindowProc Proc;public int ClassExtra,WindowExtra;public IntPtr Instance,Icon,Cursor,Background;public string Menu,Name;}
[DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern ushort RegisterClass(ref WindowClass c);
[DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern IntPtr CreateWindowEx(uint ex,string cls,string title,uint style,int x,int y,int w,int h,IntPtr parent,IntPtr menu,IntPtr instance,IntPtr param);
[DllImport("user32.dll")]static extern IntPtr DefWindowProc(IntPtr h,uint m,IntPtr w,IntPtr l);
[DllImport("user32.dll")]static extern bool DestroyWindow(IntPtr h);
static WindowProc proc=DefWindowProc;static IntPtr native,child;static string output;static Window back,panel;static int mode;static DispatcherTimer timer;
[STAThread]static void Main(string[] args){output=args[0];var app=new Application();back=new Window{Title="Isolated corner probe background",WindowStyle=WindowStyle.None,ResizeMode=ResizeMode.NoResize,Left=80,Top=80,Width=640,Height=480,Topmost=true,ShowInTaskbar=false};var canvas=new Canvas{Background=Brushes.White};for(int y=0;y<480;y+=8)for(int x=0;x<640;x+=8)canvas.Children.Add(new System.Windows.Shapes.Rectangle{Width=4,Height=4,Fill=Brushes.Black,Margin=new Thickness(x,y,0,0)});back.Content=canvas;back.Show();RegisterNative();ShowPanel();timer=new DispatcherTimer{Interval=TimeSpan.FromSeconds(1)};timer.Tick+=(s,e)=>{Capture();if(panel!=null)panel.Close();if(native!=IntPtr.Zero){DestroyWindow(native);native=IntPtr.Zero;}mode++;if(mode==2){timer.Stop();back.Close();app.Shutdown();}else ShowPanel();};timer.Start();app.Run();}
static void RegisterNative(){var c=new WindowClass{Proc=proc,Name="VwinCornerNativeProbe"};Console.WriteLine("Registered="+RegisterClass(ref c));}
static void AccentOn(IntPtr h){var a=new Accent{State=3};var c=new Composition{Attribute=19,Size=Marshal.SizeOf(typeof(Accent))};c.Data=Marshal.AllocHGlobal(c.Size);Marshal.StructureToPtr(a,c.Data,false);Console.WriteLine("Accent="+SetWindowCompositionAttribute(h,ref c));Marshal.FreeHGlobal(c.Data);}
static void ShowPanel(){native=CreateWindowEx(0x00000008,"VwinCornerNativeProbe","Native rounded host",0x90000000,160,160,400,300,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero);Console.WriteLine("Native="+native);SetWindowRgn(native,CreateRoundRectRgn(0,0,401,301,64,64),true);if(mode==0)AccentOn(native);else{child=CreateWindowEx(0,"VwinCornerNativeProbe","Native child backdrop",0x50000000,0,0,400,300,native,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero);AccentOn(child);}}static void Capture(){var q=CreateRoundRectRgn(0,0,1,1,0,0);Console.WriteLine("after Show mode "+mode+" regionType="+GetWindowRgn(native,q)+" cornerInside="+PtInRegion(q,0,0));DeleteObject(q);var p=back.PointToScreen(new Point(0,0));using(var b=new System.Drawing.Bitmap(640,480))using(var g=System.Drawing.Graphics.FromImage(b)){g.CopyFromScreen((int)p.X,(int)p.Y,0,0,new System.Drawing.Size(640,480));b.Save(System.IO.Path.Combine(output,"corner-mode-"+mode+".png"));}}
}
