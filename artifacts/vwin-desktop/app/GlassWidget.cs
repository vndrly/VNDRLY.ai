using System;
using System.Net;
using Microsoft.Win32;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Documents;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Shapes;
using Screen = System.Windows.Forms.Screen;

internal sealed class GlassWidget
{
    internal Window DayScheduleHost { get { return schedule == null ? null : schedule.window; } }
    private const string ExpandIcon = "M 5,1 H 1 V 5 M 9,1 H 13 V 5 M 13,9 V 13 H 9 M 5,13 H 1 V 9";
    private const string RestoreIcon = "M 1,5 H 5 V 1 M 9,1 V 5 H 13 M 13,9 H 9 V 13 M 5,13 V 9 H 1";
    private const uint KeepZOrderAndActivation = 0x0014;
    private const int WindowPositionChanged = 0x0047;
    private const int WindowMoving = 0x0216;
    private const int WindowDpiChanged = 0x02e0;

    private readonly Window window;
    private readonly Border pane, bevel, dragArea, assistantDock, floatingAssistantHost;
    private readonly ColumnDefinition assistantDockColumn;
    private readonly Button fullscreenButton, anchorButton;
    private readonly Path fullscreenIcon;
    private readonly Thumb resizeGrip;
    private readonly System.Windows.Media.Effects.DropShadowEffect blueShadow;
    private bool fullscreen, closingWorkspace, assistantRequested, assistantAnchored;
    private bool sideMaximized, sideRestoreAnchored, assistantCloseWired;
    private NativeRect sideRestoreBounds;
    private GlassWidget workspace;
    private ClippedGlassBackdrop backdrop;
    private NativeRect? restoredAssistantBounds;
    private GlassWidget assistant, schedule;
    private FrameworkElement scheduleContent;
    private Border scheduleDock;
    private ColumnDefinition scheduleColumn;
    private Button dockedScheduleClose;
    private bool scheduleRequested, scheduleAnchored = true;
    private Action scheduleMiniplayerAction;
    private NativeRect? detachedScheduleBounds;
    private NativeRect? detachedVideoBounds;
    private int scheduleWidth;
    private bool? scheduleVideoPortrait;
    private NativeRect restoredBounds;
    private Size windowedSize;
    private NativeRect resizeStart;
    private Point resizeAnchor;

    [STAThread]
    public static void Main(string[] commandLine)
    {
        bool firstInstance;
        var user = System.Security.Principal.WindowsIdentity.GetCurrent().User.Value;
        using (var updateRequest = new System.Threading.EventWaitHandle(false, System.Threading.EventResetMode.AutoReset, "Local\\VNDRLY.VWIN.Update." + user))
        using (var instance = new System.Threading.Mutex(true, "Local\\VNDRLY.VWIN.Desktop." + user, out firstInstance))
        {
        if (!firstInstance)
        {
            if (Array.IndexOf(commandLine, "--check-update") >= 0) updateRequest.Set();
            foreach (var process in System.Diagnostics.Process.GetProcessesByName(System.Diagnostics.Process.GetCurrentProcess().ProcessName))
            {
                if (process.Id == System.Diagnostics.Process.GetCurrentProcess().Id || process.MainWindowHandle == IntPtr.Zero ||
                    process.SessionId != System.Diagnostics.Process.GetCurrentProcess().SessionId || !process.MainWindowTitle.StartsWith("V/WIN")) continue;
                ShowWindowAsync(process.MainWindowHandle, 9);
                SetForegroundWindow(process.MainWindowHandle);
                break;
            }
            return;
        }
        // The framework compiler's default application target otherwise
        // enables only the legacy SSL 3 and TLS 1.0 client protocols.
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        ServicePointManager.DefaultConnectionLimit = 12;
        var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
        var widget = new GlassWidget(false);
        widget.assistant = new GlassWidget(true);
        widget.assistant.workspace = widget;
        widget.assistantAnchored = true;
        widget.UpdateAssistantAnchor();
        widget.RestoreWindowSize();
        widget.window.Closing += (sender, args) => widget.SaveWindowSize();
        widget.assistant.anchorButton.Click += (sender, args) => widget.ToggleAssistantAnchor();
        var desk = new WorkHubDesk(widget.window, widget.assistant.window, widget.ShowAssistant, widget.HideAssistant, widget);
        var updateTimer = new System.Windows.Threading.DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
        updateTimer.Tick += async (sender, e) => { if (updateRequest.WaitOne(0)) { widget.ShowAssistant(); await desk.CheckForDesktopUpdate(); } };
        updateTimer.Start();
        if (Array.IndexOf(commandLine, "--check-update") >= 0) updateRequest.Set();
        app.Run(widget.window);
        updateTimer.Stop();
        instance.ReleaseMutex();
        }
    }

    internal static bool GlassPreview(string palette)
    {
        try {
            var file = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VNDRLY", "VWIN-glass-preview.txt");
            return System.IO.File.Exists(file) && System.IO.File.ReadAllText(file).Trim().Equals(palette, StringComparison.OrdinalIgnoreCase);
        } catch (System.IO.IOException) { return false; } catch (UnauthorizedAccessException) { return false; }
    }
    private GlassWidget(bool isAssistant)
    {
        using (var markup = typeof(GlassWidget).Assembly.GetManifestResourceStream("GlassWindow.xaml"))
        {
            if (GlassPreview("red") || GlassPreview("smoke")) {
                var xaml = new System.IO.StreamReader(markup).ReadToEnd();
                var blue = new[] { "#9D2E4561", "#70233147", "#85202B41", "#A433425D", "#64C7E7FF", "#1DADD5FF", "#00ADD5FF", "#287B96B5", "#7793B9DE", "#91DBEDFF", "#D5293F5D", "#AF19273B", "#51213247", "#F5223248", "#456D8CAC", "#6D8BAAC9" };
                var red = new[] { "#D0612E2E", "#BC472323", "#C0412020", "#D05D3333", "#64FFC7C7", "#1DFFADAD", "#00FFADAD", "#28B57B7B", "#77DE9393", "#91FFDBDB", "#D55D2929", "#AF3B1919", "#51472121", "#F5482222", "#45AC6D6D", "#6DC98B8B" };
                if (GlassPreview("smoke")) red = new[] { "#D0444444", "#BC2C2C2C", "#C0272727", "#D03D3D3D", "#64EEEEEE", "#1DCCCCCC", "#00CCCCCC", "#28969696", "#77B9B9B9", "#91EDEDED", "#D53B3B3B", "#AF262626", "#51313131", "#F5303030", "#45888888", "#6DAAAAAA" };
                for (var i = 0; i < blue.Length; i++) xaml = xaml.Replace(blue[i], red[i]);
                window = (Window)XamlReader.Parse(xaml);
            } else window = (Window)XamlReader.Load(markup);
        }

        pane = (Border)window.FindName("Pane");
        bevel = (Border)window.FindName("Bevel");
        dragArea = (Border)window.FindName("DragArea");
        assistantDock = (Border)window.FindName("AssistantDock");
        if (GlassPreview("smoke")) {
            assistantDock.Background = new SolidColorBrush(Color.FromArgb(54, 32, 32, 32));
            assistantDock.SetResourceReference(Border.BorderBrushProperty, "WindowEdgeBrush");
        }
        floatingAssistantHost = (Border)window.FindName("FloatingAssistantHost");
        assistantDockColumn = (ColumnDefinition)window.FindName("AssistantDockColumn");
        fullscreenButton = (Button)window.FindName("FullscreenButton");
        anchorButton = (Button)window.FindName("AnchorButton");
        fullscreenIcon = (Path)window.FindName("FullscreenIcon");
        resizeGrip = (Thumb)window.FindName("ResizeGrip");
        blueShadow = (System.Windows.Media.Effects.DropShadowEffect)pane.Effect;
        window.SourceInitialized += (sender, args) =>
        {
            HwndSource.FromHwnd(Handle).AddHook(OnNativeWindowMessage);
            backdrop = new ClippedGlassBackdrop(Handle);
            UpdateBackdropShape();
        };

        window.IsVisibleChanged += (sender, args) => UpdateBackdropShape();
        window.StateChanged += (sender, args) => UpdateBackdropShape();
        window.Activated += (sender, args) => UpdateBackdropShape();
        window.Closed += (sender, args) => { if (backdrop != null) backdrop.Dispose(); };

        fullscreenButton.Click += (sender, args) => ToggleFullscreen();
        ((Button)window.FindName("MinimizeButton")).Click += (sender, args) => window.WindowState = WindowState.Minimized;
        ((Button)window.FindName("CloseButton")).Click += (sender, args) => window.Close();
        if (isAssistant)
        {
            window.Title = "V/WIN AskV";
            window.ShowInTaskbar = false;
            window.ShowActivated = false;
            fullscreenButton.Visibility = Visibility.Visible;
            fullscreenButton.ToolTip = "Maximize window (F11)";
            AutomationProperties.SetName(fullscreenButton, "Maximize window");
            anchorButton.Visibility = Visibility.Visible;
        }
        if (!isAssistant)
        {
            floatingAssistantHost.Visibility = Visibility.Collapsed;
        }
        window.PreviewKeyDown += HandleKey;
        dragArea.MouseLeftButtonDown += (sender, args) =>
        {
            if (!fullscreen && !sideMaximized)
            {
                var anchored = workspace != null && (workspace.schedule == this ? workspace.scheduleAnchored : workspace.assistantAnchored);
                var dragHost = anchored ? workspace.window : window;
                dragHost.DragMove();
            }
        };
        resizeGrip.DragStarted += (sender, args) =>
        {
            resizeStart = GetBounds();
            resizeAnchor = resizeGrip.PointToScreen(Mouse.GetPosition(resizeGrip));
        };
        resizeGrip.DragDelta += (sender, args) => Resize();
    }

    private void ShowAssistant()
    {
        assistantRequested = true;
        if (closingWorkspace)
            return;
        if (fullscreen)
        {
            DockAssistant();
            return;
        }
        if (assistant.window.WindowState == WindowState.Minimized) {
            assistant.window.WindowState = WindowState.Normal;
            if (assistant.window.IsVisible) {
                if (assistant.sideMaximized) assistant.ApplySideMaximizedBounds();
                return;
            }
        }
        if (assistant.window.IsVisible) return;
        if (!assistantCloseWired)
        {
            assistantCloseWired = true;
            window.Closing += (sender, args) => closingWorkspace = true;
            assistant.window.Closing += (sender, args) =>
            {
                if (closingWorkspace)
                    return;
                args.Cancel = true;
                assistant.window.Hide();
            };
        }
        AnchoredWindowOwnership.Apply(assistant.window, window, assistantAnchored);
        assistant.UpdateBackdropShape();
        assistant.window.Show();
        if (assistant.sideMaximized) { assistant.ApplySideMaximizedBounds(); return; }
        if (!assistantAnchored && restoredAssistantBounds.HasValue)
        {
            var saved = restoredAssistantBounds.Value;
            restoredAssistantBounds = null;
            assistant.MoveWindow(saved.Left, saved.Top, saved.Width, saved.Height);
            return;
        }
        var display = Screen.FromHandle(Handle).WorkingArea;
        var device = PresentationSource.FromVisual(window).CompositionTarget.TransformToDevice;
        var width = StandardSidePaneWidth();
        var bounds = GetBounds();
        var sideHeight = Math.Min(display.Height, Math.Max(bounds.Height, (int)(480 * device.M22)));
        var top = Math.Max(display.Top, Math.Min(bounds.Top, display.Bottom - sideHeight));
        var gap = (int)Math.Round(10 * device.M11);
        var sideLeft = bounds.Left - width - gap;
        if (sideLeft < display.Left && !fullscreen)
        {
            sideLeft = display.Left;
            var deskLeft = sideLeft + width + gap;
            MoveWindow(deskLeft, top, Math.Min(bounds.Width, display.Right - deskLeft), sideHeight);
        }
        assistant.MoveWindow(Math.Max(sideLeft, display.Left), top, width, sideHeight);
        if (assistantAnchored) SyncAnchoredAssistant();
    }

    private void ToggleAssistantAnchor()
    {
        if (assistant.sideMaximized) {
            assistant.RestoreSideMaximize();
            assistantAnchored = true;
        } else assistantAnchored = !assistantAnchored;
        AnchoredWindowOwnership.Apply(assistant.window, window, assistantAnchored);
        assistant.UpdateBackdropShape();
        UpdateAssistantAnchor();
        if (!assistantAnchored) return;

        var bounds = GetBounds();
        var chat = assistant.GetBounds();
        var display = Screen.FromHandle(Handle).WorkingArea;
        var left = display.Left + chat.Width + AnchorGap;
        if (left <= display.Right - bounds.Width && bounds.Left < left)
            MoveWindow(left, bounds.Top, bounds.Width, bounds.Height);
        SyncAnchoredAssistant();
    }

    private void UpdateAssistantAnchor()
    {
        var action = assistantAnchored ? "Detach AskV" : "Anchor AskV";
        AutomationProperties.SetName(assistant.anchorButton, action);
        assistant.anchorButton.ToolTip = assistantAnchored ? "Detach AskV to move or resize it independently"
            : "Anchor AskV to the left and match the workspace height";
        if (assistantAnchored)
            assistant.anchorButton.SetResourceReference(Control.BackgroundProperty, "SelectionBrush");
        else
            assistant.anchorButton.ClearValue(Control.BackgroundProperty);
        assistant.resizeGrip.Visibility = assistantAnchored ? Visibility.Collapsed : Visibility.Visible;
    }

    private const string WindowPreferences = @"Software\VNDRLY\VWIN";

    private void RestoreWindowSize()
    {
        try
        {
            using (var settings = Registry.CurrentUser.OpenSubKey(WindowPreferences))
            {
                if (settings == null) return;
                var width = settings.GetValue("Width") as int?;
                var height = settings.GetValue("Height") as int?;
                var screen = SystemParameters.WorkArea;
                if (width.HasValue && width >= window.MinWidth)
                    window.Width = Math.Min(width.Value, screen.Width);
                if (height.HasValue && height >= window.MinHeight)
                    window.Height = Math.Min(height.Value, screen.Height);
            }
        }
        catch (System.Security.SecurityException) { }
        catch (UnauthorizedAccessException) { }
        catch (System.IO.IOException) { }
    }

    private void SaveWindowSize()
    {
        var size = fullscreen ? windowedSize : new Size(window.ActualWidth, window.ActualHeight);
        if (size.Width < window.MinWidth || size.Height < window.MinHeight) return;
        try
        {
            using (var settings = Registry.CurrentUser.CreateSubKey(WindowPreferences))
            {
                if (settings == null) return;
                settings.SetValue("Width", (int)Math.Round(size.Width), RegistryValueKind.DWord);
                settings.SetValue("Height", (int)Math.Round(size.Height), RegistryValueKind.DWord);
            }
        }
        catch (System.Security.SecurityException) { }
        catch (UnauthorizedAccessException) { }
        catch (System.IO.IOException) { }
    }

    private int AnchorGap
    {
        get { return (int)Math.Round(10 * HwndSource.FromHwnd(Handle).CompositionTarget.TransformToDevice.M11); }
    }

    private void SyncAnchoredAssistant()
    {
        if (!assistantAnchored || fullscreen || closingWorkspace || assistant == null || !assistant.window.IsVisible)
            return;
        var bounds = GetBounds();
        var chat = assistant.GetBounds();
        var left = bounds.Left - chat.Width - AnchorGap;
        if (chat.Left != left || chat.Top != bounds.Top || chat.Height != bounds.Height)
            assistant.MoveWindow(left, bounds.Top, chat.Width, bounds.Height);
    }

    private IntPtr OnNativeWindowMessage(IntPtr hwnd, int message, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        if (message == WindowPositionChanged || message == WindowDpiChanged)
        {
            UpdateBackdropShape();
            if (message == WindowDpiChanged)
                window.Dispatcher.BeginInvoke(System.Windows.Threading.DispatcherPriority.Loaded,
                    (Action)UpdateBackdropShape);
            SyncAnchoredAssistant();
            SyncAnchoredSchedule();
        }
        else if (message == WindowMoving && !fullscreen)
        {
            var hasLeft = assistantAnchored && assistant.window.IsVisible;
            var hasRight = scheduleRequested && scheduleAnchored && schedule.window.IsVisible;
            if (!hasLeft && !hasRight) return IntPtr.Zero;
            var move = (NativeRect)Marshal.PtrToStructure(lParam, typeof(NativeRect));
            var display = Screen.FromRectangle(System.Drawing.Rectangle.FromLTRB(move.Left, move.Top, move.Right, move.Bottom)).WorkingArea;
            var minLeft = hasLeft ? display.Left + assistant.GetBounds().Width + AnchorGap : display.Left;
            var maxLeft = display.Right - move.Width - (hasRight ? scheduleWidth + AnchorGap : 0);
            if (minLeft <= maxLeft)
            {
                var left = Math.Max(minLeft, Math.Min(move.Left, maxLeft));
                if (left != move.Left)
                {
                    move.Right += left - move.Left;
                    move.Left = left;
                    Marshal.StructureToPtr(move, lParam, false);
                    handled = true;
                    return new IntPtr(1);
                }
            }
        }
        return IntPtr.Zero;
    }

    internal void ConfigureDaySchedule(FrameworkElement content, Border dock, ColumnDefinition column, Button dockedClose, Action close)
    {
        scheduleContent = content;
        scheduleDock = dock;
        scheduleColumn = column;
        dockedScheduleClose = dockedClose;
        ((Grid)dock.Parent).ColumnDefinitions[0].Width = new GridLength(5, GridUnitType.Star);
        TextElement.SetForeground(content, Brushes.White);
        TextElement.SetFontSize(content, 14);

        schedule = new GlassWidget(true) { workspace = this };
        schedule.window.Title = "V/WIN Day schedule";
        window.StateChanged += (sender,args) =>
        {
            if (window.WindowState == WindowState.Minimized) schedule.window.Hide();
            else if (scheduleRequested) PlaceDaySchedule();
        };
        window.Closed += (sender,args) => schedule.window.Close();
        ((TextBlock)schedule.window.FindName("CompanyName")).Text = "Day schedule";
        ((FrameworkElement)schedule.window.FindName("AuthScroll")).Visibility = Visibility.Collapsed;
        schedule.floatingAssistantHost.Child = null;
        window.Closing += (sender, args) => closingWorkspace = true;
        schedule.window.Closing += (sender, args) =>
        {
            if (closingWorkspace) return;
            args.Cancel = true;
            close();
        };
        ((Button)schedule.window.FindName("MediaMiniplayer")).Click += (sender,args) => { if (scheduleMiniplayerAction != null) scheduleMiniplayerAction(); };
        schedule.anchorButton.Click += (sender, args) => ToggleScheduleAnchor();
        UpdateScheduleAnchor();
    }

    private void ToggleScheduleAnchor()
    {
        if (schedule.sideMaximized) {
            schedule.RestoreSideMaximize();
            scheduleAnchored = true;
        } else scheduleAnchored = !scheduleAnchored;
        AnchoredWindowOwnership.Apply(schedule.window, window, scheduleAnchored);
        schedule.UpdateBackdropShape();
        if (scheduleAnchored) {
            RememberDetachedScheduleBounds();
            if (schedule.window.IsVisible) FitAnchoredSchedule();
        }
        UpdateScheduleAnchor();
    }

    internal void SetRightPaneMiniplayer(Action action,bool compact = false)
    {
        scheduleMiniplayerAction = action;
        var button = (Button)schedule.window.FindName("MediaMiniplayer");
        button.Visibility = action == null ? Visibility.Collapsed : Visibility.Visible;
        var label = compact ? "Show playlists" : "Miniplayer";
        button.ToolTip = label;
        AutomationProperties.SetName(button,label);
    }

    internal void SetRightPaneTitle(string title)
    {
        scheduleVideoPortrait = null;
        schedule.window.Title = "V/WIN " + title;
        ((TextBlock)schedule.window.FindName("CompanyName")).Text = title;
        AutomationProperties.SetName(dockedScheduleClose, "Close " + title.ToLowerInvariant());
    }

    internal void SetRightPaneVideoOrientation(bool portrait)
    {
        if (scheduleVideoPortrait == portrait) return;
        scheduleVideoPortrait = portrait;
        if (!scheduleRequested || schedule.sideMaximized) return;
        if (fullscreen)
        {
            SetScheduleColumnWidth();
            return;
        }
        UpdateScheduleWidth();
        if (scheduleAnchored) FitAnchoredSchedule();
        else PlaceDetachedVideo(schedule.GetBounds());
    }

    private void SetScheduleColumnWidth()
    {
        var weight = !scheduleVideoPortrait.HasValue ? 2 : scheduleVideoPortrait.Value ? 1.8 : 2.75;
        scheduleColumn.Width = new GridLength(weight, GridUnitType.Star);
    }

    private void UpdateScheduleWidth()
    {
        var scale = PresentationSource.FromVisual(window).CompositionTarget.TransformToDevice.M11;
        scheduleWidth = !scheduleVideoPortrait.HasValue ? StandardSidePaneWidth()
            : (int)Math.Ceiling((scheduleVideoPortrait.Value ? 320 : 460) * scale);
    }

    private int StandardSidePaneWidth()
    {
        var scale = PresentationSource.FromVisual(window).CompositionTarget.TransformToDevice.M11;
        var display = Screen.FromHandle(Handle).WorkingArea;
        // Midpoint of the previous 430-DIP conversation and 350-DIP media defaults.
        return Math.Min((int)Math.Ceiling(390 * scale), display.Width / 2);
    }

    private int GetScheduleHeight(int workspaceHeight, int availableHeight)
    {
        if (!scheduleVideoPortrait.HasValue) return workspaceHeight;
        var scale = PresentationSource.FromVisual(window).CompositionTarget.TransformToDevice.M22;
        var height = scheduleVideoPortrait.Value ? 570 : 360;
        return Math.Min(availableHeight, (int)Math.Ceiling(height * scale));
    }

    private void PlaceDetachedVideo(NativeRect bounds)
    {
        var display = Screen.FromHandle(schedule.Handle).WorkingArea;
        var width = Math.Min(scheduleWidth, display.Width);
        var height = GetScheduleHeight(bounds.Height, display.Height);
        var left = Math.Max(display.Left, Math.Min(bounds.Left, display.Right - width));
        var top = Math.Max(display.Top, Math.Min(bounds.Top, display.Bottom - height));
        schedule.MoveWindow(left, top, width, height);
    }

    internal void SetScheduleResource(string key, Brush brush) { schedule.window.Resources[key] = brush; }
    internal void SetScheduleShadow(Color color) { schedule.blueShadow.Color = color; }

    internal bool RestoreMinimizedDaySchedule()
    {
        if (schedule == null || !scheduleRequested || schedule.window.WindowState != WindowState.Minimized) return false;
        schedule.window.WindowState = WindowState.Normal;
        if (schedule.sideMaximized) schedule.ApplySideMaximizedBounds();
        else if (scheduleAnchored) FitAnchoredSchedule();
        return true;
    }

    internal void ShowDaySchedule()
    {
        if (scheduleRequested) { RestoreMinimizedDaySchedule(); return; }
        scheduleRequested = true;
        PlaceDaySchedule();
    }

    internal void HideDaySchedule()
    {
        if (!scheduleRequested) return;
        scheduleRequested = false;
        SaveDetachedScheduleBounds();
        schedule.window.Hide();
        schedule.floatingAssistantHost.Child = null;
        scheduleDock.Child = null;
        scheduleDock.Visibility = Visibility.Collapsed;
        scheduleColumn.Width = new GridLength(0);
    }

    private void SaveDetachedScheduleBounds()
    {
        if (!scheduleAnchored && !schedule.sideMaximized && schedule.window.IsVisible) RememberDetachedScheduleBounds();
    }

    private void RememberDetachedScheduleBounds()
    {
        if (scheduleVideoPortrait.HasValue) detachedVideoBounds = schedule.GetBounds();
        else detachedScheduleBounds = schedule.GetBounds();
    }

    private void PlaceDaySchedule()
    {
        if (!scheduleRequested) return;
        if (fullscreen)
        {
            SaveDetachedScheduleBounds();
            schedule.window.Hide();
            schedule.floatingAssistantHost.Child = null;
            scheduleDock.Child = scheduleContent;
            scheduleDock.Visibility = dockedScheduleClose.Visibility = Visibility.Visible;
            SetScheduleColumnWidth();
            return;
        }

        scheduleDock.Child = null;
        scheduleDock.Visibility = dockedScheduleClose.Visibility = Visibility.Collapsed;
        scheduleColumn.Width = new GridLength(0);
        schedule.floatingAssistantHost.Child = scheduleContent;
        // Anchored media shares the workspace stack, just like Conversation.
        // Detaching restores independent window ordering and saved positioning.
        AnchoredWindowOwnership.Apply(schedule.window, window, scheduleAnchored);
        schedule.UpdateBackdropShape();
        if (schedule.window.WindowState == WindowState.Minimized) schedule.window.WindowState = WindowState.Normal;
        schedule.window.Show();
        if (schedule.sideMaximized) { schedule.ApplySideMaximizedBounds(); return; }
        UpdateScheduleWidth();
        if (scheduleAnchored) FitAnchoredSchedule();
        else if (scheduleVideoPortrait.HasValue) PlaceDetachedVideo(detachedVideoBounds ?? GetBounds());
        else if (detachedScheduleBounds.HasValue)
        {
            var bounds = detachedScheduleBounds.Value;
            schedule.MoveWindow(bounds.Left, bounds.Top, bounds.Width, bounds.Height);
        }
        else
        {
            var bounds = GetBounds();
            var display = Screen.FromHandle(Handle).WorkingArea;
            schedule.MoveWindow(Math.Min(bounds.Right + AnchorGap, display.Right - scheduleWidth),
                bounds.Top, scheduleWidth, bounds.Height);
        }
    }

    private void UpdateScheduleAnchor()
    {
        var label = scheduleAnchored ? "Detach day schedule" : "Anchor day schedule";
        AutomationProperties.SetName(schedule.anchorButton, label);
        schedule.anchorButton.ToolTip = label;
        if (scheduleAnchored) schedule.anchorButton.SetResourceReference(Control.BackgroundProperty, "SelectionBrush");
        else schedule.anchorButton.ClearValue(Control.BackgroundProperty);
        schedule.resizeGrip.Visibility = scheduleAnchored ? Visibility.Collapsed : Visibility.Visible;
    }

    private void FitAnchoredSchedule()
    {
        var bounds = GetBounds();
        var display = Screen.FromHandle(Handle).WorkingArea;
        var leftSpace = assistantAnchored && assistant.window.IsVisible ? assistant.GetBounds().Width + AnchorGap : 0;
        var minWidth = (int)Math.Ceiling(window.MinWidth * PresentationSource.FromVisual(window).CompositionTarget.TransformToDevice.M11);
        var width = Math.Max(minWidth, Math.Min(bounds.Width, display.Width - leftSpace - scheduleWidth - AnchorGap));
        var left = Math.Max(display.Left + leftSpace, Math.Min(bounds.Left, display.Right - scheduleWidth - AnchorGap - width));
        if (left != bounds.Left || width != bounds.Width)
            MoveWindow(left, bounds.Top, width, bounds.Height);
        SyncAnchoredSchedule();
    }

    private void SyncAnchoredSchedule()
    {
        if (!scheduleRequested || !scheduleAnchored || fullscreen || closingWorkspace || !schedule.window.IsVisible) return;
        var bounds = GetBounds();
        var side = schedule.GetBounds();
        var left = bounds.Right + AnchorGap;
        var display = Screen.FromHandle(Handle).WorkingArea;
        var height = GetScheduleHeight(bounds.Height, display.Height);
        var top = scheduleVideoPortrait.HasValue ? Math.Max(display.Top, Math.Min(bounds.Top, display.Bottom - height)) : bounds.Top;
        if (side.Left != left || side.Top != top || side.Height != height || side.Width != scheduleWidth)
            schedule.MoveWindow(left, top, scheduleWidth, height);
    }

    private void HideAssistant()
    {
        assistantRequested = false;
        assistant.window.Hide();
        assistantDock.Visibility = Visibility.Collapsed;
        assistantDockColumn.Width = new GridLength(0);
    }

    private void DockAssistant()
    {
        if (assistantDock.Child == null)
        {
            if (assistant.window.IsVisible)
                restoredAssistantBounds = assistant.GetBounds();
            var surface = assistant.floatingAssistantHost.Child;
            assistant.floatingAssistantHost.Child = null;
            assistantDock.Child = surface;
        }
        assistantDock.Visibility = Visibility.Visible;
        var scale = PresentationSource.FromVisual(window).CompositionTarget.TransformToDevice.M11;
        var screenWidth = Screen.FromHandle(Handle).Bounds.Width / scale;
        assistantDockColumn.Width = new GridLength(Math.Max(280, Math.Min(440, screenWidth * .27)));
        ((FrameworkElement)assistant.window.FindName("Composer")).Margin = new Thickness(0, 4, 0, 0);
        assistant.window.Hide();
    }

    private void UndockAssistant()
    {
        var surface = assistantDock.Child;
        if (surface != null)
        {
            assistantDock.Child = null;
            assistant.floatingAssistantHost.Child = surface;
        }
        assistantDock.Visibility = Visibility.Collapsed;
        assistantDockColumn.Width = new GridLength(0);
        ((FrameworkElement)assistant.window.FindName("Composer")).Margin = new Thickness(0, 4, 27, 0);
        if (assistantRequested) ShowAssistant();
    }

    private IntPtr Handle { get { return new WindowInteropHelper(window).Handle; } }

    private void HandleKey(object sender, KeyEventArgs args)
    {
        if (args.Key == Key.F11 || (args.Key == Key.Escape && (fullscreen || sideMaximized)))
        {
            if (!args.IsRepeat)
                ToggleFullscreen();
            args.Handled = true;
        }
    }

    private void ApplySideMaximizedBounds()
    {
        var area = Screen.FromHandle(Handle).WorkingArea;
        MoveWindow(area.Left, area.Top, area.Width, area.Height);
    }

    private void ToggleSideMaximize()
    {
        if (workspace == null) return;
        if (sideMaximized) { RestoreSideMaximize(); return; }
        sideRestoreBounds = GetBounds();
        var media = workspace.schedule == this;
        sideRestoreAnchored = media ? workspace.scheduleAnchored : workspace.assistantAnchored;
        sideMaximized = true;
        if (media) { workspace.scheduleAnchored = false; workspace.UpdateScheduleAnchor(); }
        else { workspace.assistantAnchored = false; workspace.UpdateAssistantAnchor(); }
        AnchoredWindowOwnership.Apply(window, workspace.window, false);
        UpdateBackdropShape();
        window.WindowState = WindowState.Normal;
        ApplySideMaximizedBounds();
        resizeGrip.Visibility = Visibility.Collapsed;
        fullscreenIcon.Data = Geometry.Parse(RestoreIcon);
        fullscreenButton.ToolTip = "Restore window (F11)";
        AutomationProperties.SetName(fullscreenButton, "Restore window");
    }

    private void RestoreSideMaximize()
    {
        if (!sideMaximized || workspace == null) return;
        sideMaximized = false;
        window.WindowState = WindowState.Normal;
        MoveWindow(sideRestoreBounds.Left, sideRestoreBounds.Top, sideRestoreBounds.Width, sideRestoreBounds.Height);
        var media = workspace.schedule == this;
        if (media) {
            workspace.scheduleAnchored = sideRestoreAnchored;
            if (window.IsVisible) workspace.UpdateScheduleWidth();
            workspace.UpdateScheduleAnchor();
        } else {
            workspace.assistantAnchored = sideRestoreAnchored;
            workspace.UpdateAssistantAnchor();
        }
        AnchoredWindowOwnership.Apply(window, workspace.window, sideRestoreAnchored);
        UpdateBackdropShape();
        if (sideRestoreAnchored && window.IsVisible) {
            if (media) workspace.FitAnchoredSchedule();
            else workspace.SyncAnchoredAssistant();
        }
        fullscreenIcon.Data = Geometry.Parse(ExpandIcon);
        fullscreenButton.ToolTip = "Maximize window (F11)";
        AutomationProperties.SetName(fullscreenButton, "Maximize window");
    }

    private void ToggleFullscreen()
    {
        if (workspace != null) { ToggleSideMaximize(); return; }
        if (assistant != null && assistant.sideMaximized) assistant.RestoreSideMaximize();
        if (schedule != null && schedule.sideMaximized) schedule.RestoreSideMaximize();
        var focus = Keyboard.FocusedElement as FrameworkElement;
        var composer = (FrameworkElement)assistant.window.FindName("Composer");
        var restoreComposerFocus = focus != null && composer.IsAncestorOf(focus);
        fullscreen = !fullscreen;
        if (!fullscreen)
        {
            window.Topmost = false;
            MoveWindow(restoredBounds.Left, restoredBounds.Top,
                       restoredBounds.Width, restoredBounds.Height);
            UndockAssistant();
        }
        else
        {
            windowedSize = new Size(window.ActualWidth, window.ActualHeight);
            restoredBounds = GetBounds();
            var display = Screen.FromHandle(Handle).Bounds;
            window.Topmost = true;
            MoveWindow(display.Left, display.Top, display.Width, display.Height);
            if (assistantRequested) DockAssistant();
        }

        PlaceDaySchedule();
        blueShadow.Opacity = fullscreen ? 0 : 0.27;
        pane.CornerRadius = new CornerRadius(fullscreen ? 0 : 32);
        bevel.CornerRadius = new CornerRadius(fullscreen ? 0 : 29);
        resizeGrip.Visibility = fullscreen ? Visibility.Collapsed : Visibility.Visible;
        dragArea.Visibility = fullscreen ? Visibility.Collapsed : Visibility.Visible;
        fullscreenIcon.Data = Geometry.Parse(fullscreen ? RestoreIcon : ExpandIcon);
        AutomationProperties.SetName(fullscreenButton, fullscreen ? "Exit fullscreen" : "Enter fullscreen");
        fullscreenButton.ToolTip = fullscreen ? "Exit fullscreen (Esc)" : "Enter fullscreen (F11)";
        window.UpdateLayout();
        UpdateBackdropShape();
        if (restoreComposerFocus && focus.IsVisible)
        {
            var host = Window.GetWindow(focus);
            if (host != null) host.Activate();
            focus.Focus();
        }
    }

    private void UpdateBackdropShape()
    {
        var source = PresentationSource.FromVisual(window);
        if (backdrop == null || source == null || Handle == IntPtr.Zero) return;
        var bounds = GetBounds();
        var scale = source.CompositionTarget.TransformToDevice;
        backdrop.Update(bounds.Left, bounds.Top, bounds.Width, bounds.Height,
            fullscreen ? 0 : 32 * scale.M11, fullscreen ? 0 : 32 * scale.M22,
            window.IsVisible && window.WindowState != WindowState.Minimized, window.Topmost);
    }

    private void Resize()
    {
        if (sideMaximized) return;
        var cursor = resizeGrip.PointToScreen(Mouse.GetPosition(resizeGrip));
        var scale = PresentationSource.FromVisual(window).CompositionTarget.TransformToDevice;
        var width = Math.Max(window.MinWidth * scale.M11, resizeStart.Width + cursor.X - resizeAnchor.X);
        if (scheduleRequested && scheduleAnchored)
        {
            var display = Screen.FromHandle(Handle).WorkingArea;
            width = Math.Max(window.MinWidth * scale.M11, Math.Min(width, display.Right - resizeStart.Left - scheduleWidth - AnchorGap));
        }
        var height = Math.Max(window.MinHeight * scale.M22, resizeStart.Height + cursor.Y - resizeAnchor.Y);
        MoveWindow(resizeStart.Left, resizeStart.Top, (int)Math.Ceiling(width), (int)Math.Ceiling(height));
    }

    private NativeRect GetBounds()
    {
        NativeRect bounds;
        if (!GetWindowRect(Handle, out bounds))
            throw new System.ComponentModel.Win32Exception();
        return bounds;
    }

    private void MoveWindow(int x, int y, int width, int height)
    {
        if (!SetWindowPos(Handle, IntPtr.Zero, x, y, width, height, KeepZOrderAndActivation))
            throw new System.ComponentModel.Win32Exception();
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct NativeRect
    {
        public int Left, Top, Right, Bottom;
        public int Width { get { return Right - Left; } }
        public int Height { get { return Bottom - Top; } }
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool GetWindowRect(IntPtr window, out NativeRect bounds);

    [DllImport("user32.dll")]
    private static extern bool ShowWindowAsync(IntPtr window, int command);

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr window);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetWindowPos(IntPtr window, IntPtr insertAfter,
                                             int x, int y, int width, int height, uint flags);

}
