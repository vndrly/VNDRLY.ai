using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

internal static class Program
{
    private static Window window;
    private static Border pane, bevel;
    private static Border dragArea;
    private static Thumb resizeGrip;
    private static System.Windows.Shapes.Path fullscreenIcon;
    private static WebView2 view;
    private static GlassBackdrop backdrop;
    private static bool fullscreen;
    private static Rect restored;
    private static NativeRect resizeStart;
    private static Point resizeAnchor;
    private static ResourceSampler sampler;

    [STAThread]
    private static void Main()
    {
        var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
        using (var markup = File.OpenRead(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Window.xaml")))
            window = (Window)XamlReader.Load(markup);
        pane = (Border)window.FindName("Pane");
        bevel = (Border)window.FindName("Bevel");
        dragArea = (Border)window.FindName("DragArea");
        resizeGrip = (Thumb)window.FindName("ResizeGrip");
        fullscreenIcon = (System.Windows.Shapes.Path)window.FindName("FullscreenIcon");
        var host = (Grid)window.FindName("ContentHost");
        view = new WebView2();
        host.Children.Add(view);
        dragArea.MouseLeftButtonDown += (sender, args) => { if (args.ClickCount == 1 && !fullscreen) window.DragMove(); };
        ((Button)window.FindName("MinimizeButton")).Click += (sender, args) => window.WindowState = WindowState.Minimized;
        ((Button)window.FindName("FullscreenButton")).Click += (sender, args) => ToggleFullscreen();
        ((Button)window.FindName("CloseButton")).Click += (sender, args) => window.Close();
        window.PreviewKeyDown += (sender, args) =>
        {
            if (args.Key == Key.F11) ToggleFullscreen();
            else if (args.Key == Key.Escape && fullscreen) ToggleFullscreen();
        };
        resizeGrip.DragStarted += (sender, args) =>
        {
            resizeStart = GetBounds();
            resizeAnchor = resizeGrip.PointToScreen(Mouse.GetPosition(resizeGrip));
        };
        resizeGrip.DragDelta += (sender, args) => Resize();
        window.SourceInitialized += (sender, args) =>
        {
            try { backdrop = new GlassBackdrop(new WindowInteropHelper(window).Handle); }
            catch (Exception) { backdrop = null; }
            UpdateBackdrop();
        };
        window.LocationChanged += (sender, args) => UpdateBackdrop();
        window.SizeChanged += (sender, args) => UpdateBackdrop();
        window.StateChanged += (sender, args) => UpdateBackdrop();
        window.Closed += (sender, args) => { if (backdrop != null) backdrop.Dispose(); };
        sampler = new ResourceSampler();
        window.Loaded += async (sender, args) =>
        {
            var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VWinResourceMonitor", "WebView2");
            Directory.CreateDirectory(folder);
            var environment = await CoreWebView2Environment.CreateAsync(null, folder);
            await view.EnsureCoreWebView2Async(environment);
            view.DefaultBackgroundColor = System.Drawing.Color.Transparent;
            var page = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "www", "index.html");
            view.CoreWebView2.Navigate(new Uri(page).AbsoluteUri);
            var timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
            timer.Tick += (tickSender, tickArgs) =>
            {
                if (view.CoreWebView2 == null) return;
                view.CoreWebView2.PostWebMessageAsJson(sampler.Read());
            };
            timer.Start();
        };
        app.Run(window);
    }

    private static void ToggleFullscreen()
    {
        fullscreen = !fullscreen;
        if (fullscreen)
        {
            restored = new Rect(window.Left, window.Top, window.Width, window.Height);
            var area = SystemParameters.WorkArea;
            window.Left = area.Left;
            window.Top = area.Top;
            window.Width = area.Width;
            window.Height = area.Height;
        }
        else
        {
            window.Left = restored.Left;
            window.Top = restored.Top;
            window.Width = restored.Width;
            window.Height = restored.Height;
        }
        pane.CornerRadius = new CornerRadius(fullscreen ? 0 : 32);
        bevel.CornerRadius = new CornerRadius(fullscreen ? 0 : 29);
        pane.Effect.SetCurrentValue(System.Windows.Media.Effects.DropShadowEffect.OpacityProperty, fullscreen ? 0d : 0.27d);
        resizeGrip.Visibility = fullscreen ? Visibility.Collapsed : Visibility.Visible;
        fullscreenIcon.Data = Geometry.Parse(fullscreen
            ? "M 1,5 H 5 V 1 M 9,1 V 5 H 13 M 13,9 H 9 V 13 M 5,13 V 9 H 1"
            : "M 5,1 H 1 V 5 M 9,1 H 13 V 5 M 13,9 V 13 H 9 M 5,13 H 1 V 9");
        UpdateBackdrop();
    }

    private static void Resize()
    {
        if (fullscreen) return;
        var cursor = resizeGrip.PointToScreen(Mouse.GetPosition(resizeGrip));
        var source = PresentationSource.FromVisual(window);
        var scale = source.CompositionTarget.TransformToDevice;
        var width = Math.Max(window.MinWidth * scale.M11, resizeStart.Width + cursor.X - resizeAnchor.X);
        var height = Math.Max(window.MinHeight * scale.M22, resizeStart.Height + cursor.Y - resizeAnchor.Y);
        SetWindowPos(new WindowInteropHelper(window).Handle, IntPtr.Zero, resizeStart.Left, resizeStart.Top, (int)Math.Ceiling(width), (int)Math.Ceiling(height), 0x0014);
    }

    private static void UpdateBackdrop()
    {
        if (backdrop == null || PresentationSource.FromVisual(window) == null) return;
        var source = PresentationSource.FromVisual(window);
        var scale = source.CompositionTarget.TransformToDevice;
        var bounds = GetBounds();
        var radius = fullscreen ? 0 : 32;
        backdrop.Update(bounds.Left, bounds.Top, bounds.Width, bounds.Height, radius * scale.M11, radius * scale.M22,
            window.IsVisible && window.WindowState != WindowState.Minimized);
    }

    private static NativeRect GetBounds()
    {
        NativeRect bounds;
        GetWindowRect(new WindowInteropHelper(window).Handle, out bounds);
        return bounds;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct NativeRect
    {
        public int Left, Top, Right, Bottom;
        public int Width { get { return Right - Left; } }
        public int Height { get { return Bottom - Top; } }
    }

    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hwnd, out NativeRect bounds);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int width, int height, uint flags);
}

internal sealed class ResourceSampler
{
    private ulong idle, kernel, user;
    private readonly PerformanceCounter diskActive, diskRead, diskWrite;
    private readonly System.Collections.Generic.List<PerformanceCounter> netSent = new System.Collections.Generic.List<PerformanceCounter>();
    private readonly System.Collections.Generic.List<PerformanceCounter> netReceived = new System.Collections.Generic.List<PerformanceCounter>();
    private bool primed;

    internal ResourceSampler()
    {
        diskActive = Counter("PhysicalDisk", "% Disk Time", "_Total");
        diskRead = Counter("PhysicalDisk", "Disk Read Bytes/sec", "_Total");
        diskWrite = Counter("PhysicalDisk", "Disk Write Bytes/sec", "_Total");
        AddNetwork(netSent, "Bytes Sent/sec");
        AddNetwork(netReceived, "Bytes Received/sec");
        SampleCpu(out idle, out kernel, out user);
    }

    internal string Read()
    {
        ulong nextIdle, nextKernel, nextUser;
        SampleCpu(out nextIdle, out nextKernel, out nextUser);
        var total = (nextKernel + nextUser) - (kernel + user);
        var busy = total - ((nextIdle - idle));
        idle = nextIdle; kernel = nextKernel; user = nextUser;
        var cpu = total == 0 ? 0 : Math.Max(0, Math.Min(100, busy * 100d / total));
        var memory = new MemoryStatus { Length = (uint)Marshal.SizeOf(typeof(MemoryStatus)) };
        GlobalMemoryStatusEx(ref memory);
        var disk = Next(diskActive);
        var read = Next(diskRead);
        var write = Next(diskWrite);
        var sent = Next(netSent);
        var received = Next(netReceived);
        primed = true;
        int processes = 0, threads = 0, handles = 0;
        foreach (var process in Process.GetProcesses())
        {
            try
            {
                processes++;
                threads += process.Threads.Count;
                handles += process.HandleCount;
            }
            catch (Exception) { }
            finally { process.Dispose(); }
        }
        var name = "This PC";
        var mhz = "";
        try
        {
            using (var key = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0"))
            {
                if (key != null)
                {
                    name = Convert.ToString(key.GetValue("ProcessorNameString")) ?? name;
                    mhz = Convert.ToString(key.GetValue("~MHz")) ?? "";
                }
            }
        }
        catch (Exception) { }
        var uptime = TimeSpan.FromMilliseconds(GetTickCount64());
        var network = (sent + received) / 1048576d;
        return "{"
            + "\"cpuName\":\"" + Json(name.Trim()) + "\","
            + "\"cpu\":" + Num(cpu) + ","
            + "\"memory\":" + Num(memory.Load) + ","
            + "\"memoryUsed\":\"" + Json(Gigabytes(memory.TotalPhys - memory.AvailPhys)) + "\","
            + "\"memoryAvailable\":\"" + Json(Gigabytes(memory.AvailPhys)) + "\","
            + "\"memoryTotal\":\"" + Json(Gigabytes(memory.TotalPhys)) + "\","
            + "\"committed\":\"" + Json(Gigabytes(memory.TotalPage - memory.AvailPage)) + "\","
            + "\"disk\":" + Num(Math.Max(0, Math.Min(100, disk))) + ","
            + "\"diskRead\":\"" + Json(Rate(read)) + "\","
            + "\"diskWrite\":\"" + Json(Rate(write)) + "\","
            + "\"diskUsed\":\"" + Json(DiskUsed()) + "\","
            + "\"network\":" + Num(network) + ","
            + "\"networkLabel\":\"" + Json(Rate(sent + received)) + "\","
            + "\"netSend\":\"" + Json(Rate(sent)) + "\","
            + "\"netReceive\":\"" + Json(Rate(received)) + "\","
            + "\"processes\":" + processes + ","
            + "\"threads\":" + threads + ","
            + "\"handles\":" + handles + ","
            + "\"cores\":" + Environment.ProcessorCount + ","
            + "\"mhz\":\"" + Json(mhz) + "\","
            + "\"uptime\":\"" + ((int)uptime.TotalHours) + ":" + uptime.Minutes.ToString("00") + ":" + uptime.Seconds.ToString("00") + "\""
            + "}";
    }

    private float Next(PerformanceCounter counter)
    {
        if (counter == null) return 0;
        try { var value = counter.NextValue(); return primed ? value : 0; }
        catch (Exception) { return 0; }
    }

    private float Next(System.Collections.Generic.List<PerformanceCounter> counters)
    {
        float total = 0;
        foreach (var counter in counters) total += Next(counter);
        return total;
    }

    private static PerformanceCounter Counter(string category, string name, string instance)
    {
        try { return new PerformanceCounter(category, name, instance, true); }
        catch (Exception) { return null; }
    }

    private static void AddNetwork(System.Collections.Generic.List<PerformanceCounter> counters, string name)
    {
        try
        {
            var category = new PerformanceCounterCategory("Network Interface");
            foreach (var instance in category.GetInstanceNames())
            {
                if (instance.IndexOf("Loopback", StringComparison.OrdinalIgnoreCase) >= 0 ||
                    instance.IndexOf("isatap", StringComparison.OrdinalIgnoreCase) >= 0 ||
                    instance.IndexOf("Teredo", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                counters.Add(new PerformanceCounter("Network Interface", name, instance, true));
            }
        }
        catch (Exception) { }
    }

    private static string DiskUsed()
    {
        try
        {
            long total = 0, free = 0;
            foreach (var drive in DriveInfo.GetDrives())
            {
                if (!drive.IsReady || drive.DriveType != DriveType.Fixed) continue;
                total += drive.TotalSize;
                free += drive.AvailableFreeSpace;
            }
            if (total == 0) return "Unavailable";
            return Gigabytes((ulong)(total - free)) + " of " + Gigabytes((ulong)total);
        }
        catch (Exception) { return "Unavailable"; }
    }

    private static string Gigabytes(ulong bytes)
    {
        return (bytes / 1073741824d).ToString("0.0", CultureInfo.InvariantCulture) + " GB";
    }

    private static string Rate(double bytesPerSecond)
    {
        if (bytesPerSecond >= 1048576d) return (bytesPerSecond / 1048576d).ToString("0.0", CultureInfo.InvariantCulture) + " MB/s";
        if (bytesPerSecond >= 1024d) return (bytesPerSecond / 1024d).ToString("0.0", CultureInfo.InvariantCulture) + " KB/s";
        return bytesPerSecond.ToString("0", CultureInfo.InvariantCulture) + " B/s";
    }

    private static string Num(double value)
    {
        return value.ToString("0.0", CultureInfo.InvariantCulture);
    }

    private static string Json(string value)
    {
        return (value ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"");
    }

    private static void SampleCpu(out ulong idleTime, out ulong kernelTime, out ulong userTime)
    {
        long idleFile, kernelFile, userFile;
        GetSystemTimes(out idleFile, out kernelFile, out userFile);
        idleTime = (ulong)idleFile;
        kernelTime = (ulong)kernelFile;
        userTime = (ulong)userFile;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MemoryStatus
    {
        public uint Length, Load;
        public ulong TotalPhys, AvailPhys, TotalPage, AvailPage, TotalVirtual, AvailVirtual, AvailExtended;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GlobalMemoryStatusEx(ref MemoryStatus status);
    [DllImport("kernel32.dll")]
    private static extern ulong GetTickCount64();
}
