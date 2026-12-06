using System;
using System.ComponentModel;
using System.Numerics;
using System.Runtime.InteropServices;
using Windows.UI.Composition;

// A compositor clip must bound the backdrop itself. An HWND region only clips
// the WPF surface; the legacy full-window accent blur ignores that region.
internal sealed class ClippedGlassBackdrop : IDisposable
{
    private const string WindowClassName = "VNDRLY.VWIN.ClippedBackdrop";
    private static readonly WindowProcedure Procedure = WindowMessage;
    private static Compositor compositor;
    private static IntPtr dispatcherQueue;
    private static bool registered;
    private readonly IntPtr contentWindow;
    private IntPtr handle;
    private ICompositionTarget target;
    private SpriteVisual visual;
    private CompositionRoundedRectangleGeometry geometry;
    private bool disposed;

    internal ClippedGlassBackdrop(IntPtr contentWindow)
    {
        this.contentWindow = contentWindow;
        try
        {
            EnsureComposition();
            // NOREDIRECTIONBITMAP lets the clipped composition visual supply the
            // entire surface. TOOLWINDOW/NOACTIVATE keep it out of task switching.
            handle = CreateWindowEx(0x082000a0, WindowClassName, "V/WIN glass backdrop",
                0x80000000, 0, 0, 1, 1, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
            if (handle == IntPtr.Zero) throw new Win32Exception();
            IntPtr raw;
            ((ICompositorDesktopInterop)(object)compositor).CreateDesktopWindowTarget(handle, true, out raw);
            try { target = (ICompositionTarget)Marshal.GetObjectForIUnknown(raw); }
            finally { Marshal.Release(raw); }
            visual = compositor.CreateSpriteVisual();
            geometry = compositor.CreateRoundedRectangleGeometry();
            visual.Brush = compositor.CreateHostBackdropBrush();
            visual.Clip = compositor.CreateGeometricClip(geometry);
            target.Root = visual;
            EnableHostBackdrop();
        }
        catch
        {
            Dispose();
            throw;
        }
    }

    internal void Update(int left, int top, int width, int height,
                         double radiusX, double radiusY, bool visible, bool topmost)
    {
        if (disposed) return;
        if (!visible || width <= 0 || height <= 0)
        {
            ShowWindow(handle, 0);
            return;
        }
        visual.Size = new Vector2(width, height);
        geometry.Size = new Vector2(width, height);
        geometry.CornerRadius = new Vector2((float)radiusX, (float)radiusY);
        // Preserve the existing WPF ownership graph: each backdrop shares its
        // panel's owner and sits immediately behind that panel, never above it.
        var owner = GetWindow(contentWindow, 4); // GW_OWNER
        if (GetWindow(handle, 4) != owner) SetWindowOwner(handle, owner);
        var band = topmost ? new IntPtr(-1) : new IntPtr(-2);
        if (!SetWindowPos(handle, band, 0, 0, 0, 0, 0x0013)) throw new Win32Exception();
        if (!SetWindowPos(handle, contentWindow, left, top, width, height, 0x0050))
            throw new Win32Exception();
    }

    public void Dispose()
    {
        if (disposed) return;
        disposed = true;
        if (target != null) target.Root = null;
        if (visual != null) visual.Dispose();
        if (geometry != null) geometry.Dispose();
        var closeTarget = target as IDisposable;
        if (closeTarget != null) closeTarget.Dispose();
        target = null;
        if (handle != IntPtr.Zero) { DestroyWindow(handle); handle = IntPtr.Zero; }
    }

    private static void EnsureComposition()
    {
        if (compositor == null)
        {
            Marshal.ThrowExceptionForHR(CreateDispatcherQueueController(
                new QueueOptions { Size = 12, ThreadType = 2, ApartmentType = 2 }, out dispatcherQueue));
            compositor = new Compositor();
        }
        if (registered) return;
        var windowClass = new WindowClass { Procedure = Procedure, Name = WindowClassName };
        if (RegisterClass(ref windowClass) == 0) throw new Win32Exception();
        registered = true;
    }

    private void EnableHostBackdrop()
    {
        // Windows 11 exposes a documented opt-in. Windows 10 uses the existing
        // accent API's host-backdrop mode; the blur lives only on our clipped visual.
        int enabled = 1;
        if (DwmSetWindowAttribute(handle, 17, ref enabled, sizeof(int)) >= 0) return;
        var accent = new AccentPolicy { State = 5 };
        var data = new CompositionData { Attribute = 19, Size = Marshal.SizeOf(typeof(AccentPolicy)) };
        data.Data = Marshal.AllocHGlobal(data.Size);
        try
        {
            Marshal.StructureToPtr(accent, data.Data, false);
            if (!SetWindowCompositionAttribute(handle, ref data)) throw new Win32Exception();
        }
        finally { Marshal.FreeHGlobal(data.Data); }
    }

    private static IntPtr WindowMessage(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam)
    {
        if (message == 0x0084) return new IntPtr(-1); // HTTRANSPARENT
        if (message == 0x0021) return new IntPtr(3); // MA_NOACTIVATE
        return DefWindowProc(hwnd, message, wParam, lParam);
    }

    private static void SetWindowOwner(IntPtr hwnd, IntPtr owner)
    {
        if (IntPtr.Size == 8) SetWindowLongPtr(hwnd, -8, owner);
        else SetWindowLong(hwnd, -8, owner.ToInt32());
    }

    [StructLayout(LayoutKind.Sequential)] private struct QueueOptions { public int Size, ThreadType, ApartmentType; }
    [StructLayout(LayoutKind.Sequential)] private struct AccentPolicy { public int State, Flags, Color, Animation; }
    [StructLayout(LayoutKind.Sequential)] private struct CompositionData { public int Attribute; public IntPtr Data; public int Size; }
    [UnmanagedFunctionPointer(CallingConvention.Winapi)] private delegate IntPtr WindowProcedure(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WindowClass
    {
        public uint Style;
        public WindowProcedure Procedure;
        public int ClassExtra, WindowExtra;
        public IntPtr Instance, Icon, Cursor, Background;
        public string Menu, Name;
    }
    [ComImport, Guid("29E691FA-4567-4DCA-B319-D0F207EB6807"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ICompositorDesktopInterop { void CreateDesktopWindowTarget(IntPtr hwnd, [MarshalAs(UnmanagedType.Bool)] bool topmost, out IntPtr result); }
    [ComImport, Guid("A1BEA8BA-D726-4663-8129-6B5E7927FFA6"), InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]
    private interface ICompositionTarget { Windows.UI.Composition.Visual Root { get; set; } }
    [DllImport("CoreMessaging.dll")] private static extern int CreateDispatcherQueueController(QueueOptions options, out IntPtr controller);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern ushort RegisterClass(ref WindowClass windowClass);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern IntPtr CreateWindowEx(uint extendedStyle, string className, string title, uint style, int x, int y, int width, int height, IntPtr owner, IntPtr menu, IntPtr instance, IntPtr parameter);
    [DllImport("user32.dll")] private static extern IntPtr DefWindowProc(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] private static extern bool DestroyWindow(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hwnd, int command);
    [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr hwnd, uint command);
    [DllImport("user32.dll", SetLastError = true)] private static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW", SetLastError = true)] private static extern IntPtr SetWindowLongPtr(IntPtr hwnd, int index, IntPtr value);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongW", SetLastError = true)] private static extern int SetWindowLong(IntPtr hwnd, int index, int value);
    [DllImport("user32.dll", SetLastError = true)] private static extern bool SetWindowCompositionAttribute(IntPtr hwnd, ref CompositionData data);
    [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
}
