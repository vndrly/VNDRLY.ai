using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Speech.Recognition;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;

internal sealed partial class WorkHubDesk
{
    internal Task CheckForDesktopUpdate() { return desktopUpdates.Check(); }
    private readonly WorkHubApi api = new WorkHubApi();
    private readonly Window window;
    private readonly DesktopUpdates desktopUpdates;
    private readonly FrameworkElement authScroll, loginPanel, companyPanel, calendarPanel, composer;
    private readonly TextBox username, askText;
    private readonly PasswordBox password;
    private readonly ComboBox companyChoice;
    private readonly TextBlock companyName, authStatus, deskStatus, calendarHeading;
    private readonly Image companyLogo;
    private readonly DatePicker dayPicker;
    private readonly Button voice, workspaceBack, workHubPages, officeWorkspaceShortcut, headerCalendarShortcut, gateWorkspaceShortcut, gateWorkHubShortcut;
    private readonly Stack<WorkspaceVisit> workspaceHistory = new Stack<WorkspaceVisit>();
    private WorkspaceVisit lastWorkspace;
    private bool restoringWorkspace;

    private sealed class WorkspaceVisit
    {
        internal string Key;
        internal Func<Task> Restore;
    }
    private readonly FrameworkElement calendarNavigation, calendarBody, gateMapBody;
    private readonly TextBlock deskTitle, mapDetail;
    private readonly ComboBox mapStation;
    private readonly Canvas gatePins;
    private readonly Image mapBackground;
    private readonly Dictionary<GateStation, Button> mapMarkers = new Dictionary<GateStation, Button>();
    private CalendarRange displayedRange = new CalendarRange(DateTime.Today, CalendarView.Month);
    private Dictionary<string, object> desktopSession;
    private bool busy, choosingDate, listening, awaitingRecognition, closed;
    private SpeechRecognitionEngine recognizer;
    private Grammar namedLocationGrammar;

    public WorkHubDesk(Window window, Window assistantWindow, Action showAssistant, Action hideAssistant, GlassWidget workspaceWidget)
    {
        this.window = window;
        this.assistantWindow = assistantWindow;
        this.showAssistant = showAssistant;
        this.hideAssistant = hideAssistant;
        ((FrameworkElement)assistantWindow.FindName("VwinUpdateBar")).Visibility = Visibility.Visible;
        desktopUpdates = new DesktopUpdates(window, (Button)assistantWindow.FindName("VwinUpdateButton"), (Button)window.FindName("SignInUpdateButton"));
        transcriptMessages = (StackPanel)assistantWindow.FindName("TranscriptMessages");
        transcriptScroll = (ScrollViewer)assistantWindow.FindName("TranscriptScroll");
        transcriptStatus = (TextBlock)assistantWindow.FindName("TranscriptStatus");
        InitializeTranscriptTools();
        retryVoice = (Button)assistantWindow.FindName("RetryVoice");
        retryVoice.Click += async (sender, args) => await Run(RetryVoiceRecording);
        assistantLogo = (Image)assistantWindow.FindName("CompanyLogo");
        ((TextBlock)assistantWindow.FindName("CompanyName")).Visibility = Visibility.Collapsed;
        assistantLogo.Width = 66;
        assistantLogo.Height = 33;
        assistantLogo.Margin = new Thickness(0);
        assistantLogo.Clip = null;
        assistantLogo.Stretch = Stretch.Uniform;
        AutomationProperties.SetName(assistantLogo, "AskV");
        assistantLogo.Source = LoadAskVLogo(null);
        assistantLogo.Visibility = Visibility.Visible;
        ((FrameworkElement)assistantWindow.FindName("AuthScroll")).Visibility = Visibility.Collapsed;
        ((FrameworkElement)assistantWindow.FindName("AskVTranscript")).Visibility = Visibility.Visible;
        authScroll = Find<FrameworkElement>("AuthScroll");
        loginPanel = Find<FrameworkElement>("LoginPanel");
        companyPanel = Find<FrameworkElement>("CompanyPanel");
        calendarPanel = Find<FrameworkElement>("CalendarPanel");
        composer = (FrameworkElement)assistantWindow.FindName("Composer");
        username = Find<TextBox>("Username");
        password = Find<PasswordBox>("Password");
        askText = (TextBox)assistantWindow.FindName("AskText");
        ApplyButtonInputBackground(askText);
        companyChoice = Find<ComboBox>("CompanyChoice");
        companyName = Find<TextBlock>("CompanyName");
        companyLogo = Find<Image>("CompanyLogo");
        var vndrlyLogo = LoadDesktopBitmap("VndrlyLogo.png", 64);
        Find<Image>("SignInLogo").Source = vndrlyLogo;
        companyLogo.Source = vndrlyLogo;
        companyLogo.Visibility = Visibility.Visible;
        ConfigureWorkspaceHeaderButtons(window);
        window.SizeChanged += (sender, args) => ConfigureWorkspaceHeaderButtons(window);
        Find<Button>("WorkspaceYouTube").Click += (sender,args) => OpenWorkspaceYouTubePane();
        Find<Button>("WorkspaceSpotify").Click += async (sender,args) =>
        {
            if (spotifyPane == null) await OpenSpotifyPane();
            else ToggleMediaPane(spotifyPane.View);
        };
        authStatus = Find<TextBlock>("AuthStatus");
        deskStatus = Find<TextBlock>("DeskStatus");
        calendarHeading = Find<TextBlock>("CalendarHeading");
        calendarItems = Find<Panel>("CalendarItems");
        calendarPager = Find<FrameworkElement>("CalendarPager");
        calendarPage = Find<TextBlock>("CalendarPage");
        previousCalendarPage = Find<Button>("PreviousCalendarPage");
        nextCalendarPage = Find<Button>("NextCalendarPage");
        previousCalendarPage.Click += (sender, args) => StepCalendarPage(-1);
        nextCalendarPage.Click += (sender, args) => StepCalendarPage(1);
        calendarDayArea = Find<FrameworkElement>("CalendarDayArea");
        calendarDayArea.SizeChanged += (sender, args) => LayoutCalendarDay();
        calendarOverview = Find<FrameworkElement>("CalendarOverview");
        calendarWeekdays = Find<System.Windows.Controls.Primitives.UniformGrid>("CalendarWeekdays");
        calendarDates = Find<System.Windows.Controls.Primitives.UniformGrid>("CalendarDates");
        calendarDates.SizeChanged += (sender, args) => LayoutCalendarGrid();
        calendarWeek = Find<Button>("CalendarWeek");
        calendarMonth = Find<Button>("CalendarMonth");
        dayPicker = Find<DatePicker>("CalendarDate");
        voice = (Button)assistantWindow.FindName("Voice");
        voice.Resources["VndrlySphereMask"] = new ImageBrush(LoadDesktopBitmap("VndrlySphereMask.png", 96));
        calendarNavigation = Find<FrameworkElement>("CalendarNavigation");
        calendarBody = Find<FrameworkElement>("CalendarBody");
        calendarWorkspaceFrame = Find<FrameworkElement>("WorkspaceContent");
        calendarScheduleColumn = Find<ColumnDefinition>("CalendarScheduleColumn");
        this.workspaceWidget = workspaceWidget;
        calendarScheduleContent = Find<Grid>("CalendarScheduleContent");
        ((Grid)calendarBody).Children.Remove(calendarScheduleContent);
        workspaceWidget.ConfigureDaySchedule(calendarScheduleContent, Find<Border>("CalendarScheduleDock"),
            calendarScheduleColumn, Find<Button>("CloseCalendarSchedule"), CloseWorkspaceRightPane);
        calendarScheduleDate = Find<TextBlock>("CalendarScheduleDate");
        workHubPages = Find<Button>("CalendarWorkHubPages");
        workHubPages.Click += async (sender, args) => await OpenNativeWorkHubPages();
        calendarOnlyControls = new FrameworkElement[] { calendarMonth, calendarWeek, Find<Button>("PreviousDay"),
            Find<Button>("Today"), Find<Button>("NextDay"), dayPicker };
        Find<Button>("CloseCalendarSchedule").Click += (sender, args) => CloseWorkspaceRightPane();
        calendarBody.IsVisibleChanged += (sender, args) => LayoutCalendarControls();
        InitializeStaffing();
        calendarPanel.SizeChanged += (sender, args) => LayoutCalendarControls();
        gateMapBody = Find<FrameworkElement>("GateMapBody");
        deskTitle = Find<TextBlock>("DeskTitle");
        mapDetail = Find<TextBlock>("MapDetail");
        mapStation = Find<ComboBox>("MapStation");
        gatePins = Find<Canvas>("GatePins");
        mapBackground = Find<Image>("MapBackground");
        InitializeMapControls();
        InitializeGateControls();
        InitializeCommunications();
        InitializeMailboxArtwork();
        InitializeIncomingMedia();

        Bind("SignIn", Login);
        Bind("SelectCompany", SelectCompany);
        Bind("SignOut", SignOut);
        Bind("CancelSession", SignOut);
        ((Button)assistantWindow.FindName("Send")).Click += async (sender, args) => await Run(SubmitTyped);
        ((Button)assistantWindow.FindName("Send")).Loaded += (sender,args) => ((Button)sender).Dispatcher.BeginInvoke(new Action(()=>CenterOriginalSendText((Button)sender)));
        assistantWindow.Dispatcher.BeginInvoke(System.Windows.Threading.DispatcherPriority.Loaded,new Action(()=>CenterOriginalSendText((Button)assistantWindow.FindName("Send"))));
        workspaceBack = Find<Button>("WorkspaceBack");
        Bind("CloseEmbeddedWorkspace", OpenTrestleBoard);
        Bind("ClearWorkspace", ClearDisplayedWorkspace);
        officeWorkspaceShortcut = Find<Button>("OfficeWorkspaceShortcut");
        headerCalendarShortcut = Find<Button>("HeaderCalendarShortcut");
        gateWorkspaceShortcut = Find<Button>("GateWorkspaceShortcut");
        Bind("GateWorkspaceShortcut", () => OpenWebWorkspace("/site-security", "Gate"));
        gateWorkHubShortcut = Find<Button>("GateWorkHubShortcut");
        Bind("GateWorkHubShortcut", () => OpenWebWorkspace("/work-hub", "Work Hub"));
        Bind("HeaderCalendarShortcut", () => LoadCalendar(displayedRange));
        Bind("OfficeWorkspaceShortcut", () => CurrentPagesArea() == "Admin"
            ? OpenWebWorkspace("/work-hub", "Work Hub")
            : CanOpenAdminWorkspace() ? OpenWebWorkspace("/?workspace=standard", "Admin") : Task.FromResult<object>(null));
        Bind("WorkspaceBack", GoBackInWorkspace);
        var assistantToggle = Find<Button>("ShowAssistant");
        var signOutButton = Find<Button>("SignOut");
        var dock = Find<FrameworkElement>("AssistantDock");
        calendarPanel.IsVisibleChanged += (sender, args) =>
        {
            assistantToggle.Visibility = signOutButton.Visibility =
                calendarPanel.IsVisible ? Visibility.Visible : Visibility.Collapsed;
        };
        assistantToggle.Click += (sender, args) =>
        {
            if (assistantWindow.IsVisible && assistantWindow.WindowState == WindowState.Minimized) {
                assistantWindow.WindowState = WindowState.Normal;
                return;
            }
            if (assistantWindow.IsVisible || dock.IsVisible)
            {
                StopVoice();
                this.hideAssistant();
                return;
            }
            this.showAssistant();
            var host = Window.GetWindow(askText);
            if (host != null) host.Activate();
            askText.Focus();
        };
        calendarBody.IsVisibleChanged += (sender, args) => UpdateWorkspaceShortcuts();
        communicationsPanel.IsVisibleChanged += (sender, args) => UpdateWorkspaceShortcuts();
        assistantWindow.IsVisibleChanged += (sender, args) =>
        {
            if (!assistantWindow.IsVisible && Window.GetWindow(askText) != window) StopVoice();
        };
        Bind("PreviousDay", () => LoadCalendar(displayedRange.Step(-1)));
        Bind("Today", () => LoadCalendar(new CalendarRange(DateTime.Today, displayedRange.View)));
        Bind("NextDay", () => LoadCalendar(displayedRange.Step(1)));
        Bind("CalendarWeek", () => SwitchCalendarView(CalendarView.Week));
        Bind("CalendarMonth", () => SwitchCalendarView(CalendarView.Month));
        password.KeyDown += async (sender, e) =>
        {
            if (e.Key != Key.Enter)
                return;
            e.Handled = true;
            await Run(Login);
        };
        askText.PreviewKeyDown += async (sender, e) =>
        {
            if (e.Key != Key.Enter || Keyboard.Modifiers.HasFlag(ModifierKeys.Shift))
                return;
            e.Handled = true;
            await Run(SubmitTyped);
        };
        dayPicker.SelectedDateChanged += async (sender, args) =>
        {
            if (!choosingDate && dayPicker.SelectedDate.HasValue)
                await Run(async () =>
                {
                    var date = dayPicker.SelectedDate.Value.Date;
                    if (displayedRange.View == CalendarView.Day)
                    {
                        await LoadCalendar(new CalendarRange(date));
                        return;
                    }
                    if (date < displayedRange.Start || date >= displayedRange.End)
                        await LoadCalendar(new CalendarRange(date, displayedRange.View));
                    if (displayedEntries != null)
                        OpenCalendarSchedule(date, displayedEntries.Where(entry => entry.OccursOn(date)).ToArray());
                });
        };
        voice.Click += (sender, args) => {
            if (VoicemailMicrophoneBusy) { ShowStatus("Finish voicemail recording before starting Ask V."); return; }
            ToggleVoice();
        };
        window.Loaded += RestoreLastSignIn;
        window.Closed += (sender, args) =>
        {
            ResetAdmin();
            closed = true;
            desktopUpdates.Dispose();
            incomingMediaPoll.Stop();
            alertSounds.Stop();
            commsPulse.Stop();
            inboxSearchDebounce.Stop();
            CloseVoicemailComposer();
            StopVoice();
            StopMeetingWorker(meetingAudio);
            StopVoicemail();
            StopNativeCallWorker();
            if (recognizer != null)
                recognizer.Dispose();
            StopSpeech();
            ResetWebWorkspace();
            api.Dispose();
        };
        InitializeHeaderPaneActiveState();
    }

    private T Find<T>(string name) where T : class { return (T)window.FindName(name); }

    private static void ConfigureWorkspaceHeaderButtons(Window host)
    {
        var items = new[] { new[] { "ShowAssistant", "Ask V" }, new[] { "WorkspaceYouTube", "YouTube" }, new[] { "WorkspaceSpotify", "Spotify" } };
        double widest = 0;
        foreach (var item in items) {
            var button = (Button)host.FindName(item[0]);
            if (!button.Resources.Contains("VwinHeaderWidth")) {
                var original = new Button { Content = item[1], Style = (Style)host.FindResource("GlassButton"), FontFamily = button.FontFamily, FontSize = button.FontSize };
                original.Measure(new Size(Double.PositiveInfinity, Double.PositiveInfinity));
                button.Resources["VwinHeaderWidth"] = original.DesiredSize.Width;
                button.Resources["VwinHeaderHeight"] = original.DesiredSize.Height;
            }
            widest = Math.Max(widest, (double)button.Resources["VwinHeaderWidth"]);
        }
        foreach (var item in items) {
            var button = (Button)host.FindName(item[0]);
            button.Width = widest + 6;
            button.Height = (double)button.Resources["VwinHeaderHeight"];
            button.Padding = new Thickness(3, 0, 3, 0);
            var content = button.Content as StackPanel;
            if (content != null && content.Children.Count > 1) {
                var compact = host.ActualWidth > 0 && host.ActualWidth < 510;
                content.Children[1].Visibility = compact ? Visibility.Collapsed : Visibility.Visible;
                if (compact) button.Width = 32;
            }
        }
        var actualWidth = host.ActualWidth > 0 ? host.ActualWidth : host.Width;
        var pillWidth = actualWidth < 510 ? 32 : widest + 6;
        ((TextBlock)host.FindName("CompanyName")).MaxWidth = Math.Max(0, actualWidth - 164 - 33 - 14 - 10 - 3 * pillWidth);
    }

    private static void ApplyButtonInputBackground(Control input)
    {
        input.SetResourceReference(Control.BackgroundProperty, "GlassButtonBackground");
        // Media search is created before it joins the themed window. Resolve
        // its focus brush only when that resource is available in the tree.
        Action resolve = () => {
            var brush = input.TryFindResource("GlassButtonBackground") as Brush;
            if (brush != null) input.Resources["FieldFocusBrush"] = brush;
        };
        resolve();
        input.Loaded += (sender, args) => resolve();
    }

    private static BitmapImage LoadDesktopBitmap(string resource, int width)
    {
        using (var stream = typeof(WorkHubDesk).Assembly.GetManifestResourceStream(resource))
        {
            var image = new BitmapImage();
            image.BeginInit(); image.CacheOption = BitmapCacheOption.OnLoad;
            image.StreamSource = stream; image.DecodePixelWidth = width;
            image.EndInit(); image.Freeze(); return image;
        }
    }

    private async void RestoreLastSignIn(object sender, RoutedEventArgs args)
    {
        window.Loaded -= RestoreLastSignIn;
        await Run(async () =>
        {
            authStatus.Text = "Checking the last VNDRLY sign-in…";
            var session = await api.RestoreDesktopSession();
            if (closed)
                return;
            authStatus.Text = "";
            if (session != null)
                await ShowSession(session, true);
        });
    }

    private void Bind(string button, Func<Task> operation)
    {
        Find<Button>(button).Click += async (sender, args) => await Run(operation);
    }

    private async Task Run(Func<Task> action)
    {
        if (busy || closed)
            return;
        var previousWorkspace = CaptureWorkspace();
        var previousSession = desktopSession;
        busy = true;
        RenderIncomingMedia();
        authScroll.IsEnabled = calendarPanel.IsEnabled = composer.IsEnabled = retryVoice.IsEnabled = false;
        try
        {
            await action();
        }
        catch (WorkHubRequestException error)
        {
            if (error.Status == HttpStatusCode.Unauthorized)
            {
                bool expired = api.HasSession;
                ClearSession();
                authStatus.Text = expired ? "Your VNDRLY session expired. Sign in again." : "Check your VNDRLY username and password.";
            }
            else
            {
                ShowStatus(error.Status == HttpStatusCode.Forbidden
                    ? "VNDRLY did not grant access for this account or company."
                    : "VNDRLY could not complete the request. Please try again.");
            }
        }
        catch (Exception)
        {
            if (!closed)
                ShowStatus("Could not complete the request. Check your connection and try again.");
        }
        finally
        {
            var currentWorkspace = CaptureWorkspace();
            if (!restoringWorkspace && previousSession != null && ReferenceEquals(desktopSession, previousSession))
                RecordWorkspaceVisit(previousWorkspace, currentWorkspace);
            lastWorkspace = currentWorkspace;
            restoringWorkspace = false;
            workspaceBack.IsEnabled = workspaceHistory.Count > 0;
            busy = false;
            RenderIncomingMedia();
            isTranscriptRequest = false;
            currentAskVQuestion = null;
            authScroll.IsEnabled = calendarPanel.IsEnabled = composer.IsEnabled = retryVoice.IsEnabled = true;
        }
    }

    private WorkspaceVisit CaptureWorkspace()
    {
        if (desktopSession == null || calendarPanel.Visibility != Visibility.Visible) return null;
        if (WebWorkspaceOpen)
        {
            var source = webView.Source;
            if (!IsVndrlyWebUri(source) || source.AbsolutePath == "/login") return null;
            var path = source.PathAndQuery + source.Fragment;
            var area = webArea ?? AreaForPath(source.AbsolutePath);
            return new WorkspaceVisit { Key = "web:" + path, Restore = () => OpenWebWorkspace(path, area) };
        }
        if (StaffingIsOpen)
            return new WorkspaceVisit { Key = "staffing", Restore = OpenStaffing };
        if (communicationsPanel.Visibility == Visibility.Visible)
        {
            var mode = commsMode ?? "chats";
            var item = commsList.SelectedItem as CommsItem;
            var id = item == null ? "" : item.Id;
            return new WorkspaceVisit { Key = "communications:" + mode, Restore = async () =>
            {
                await OpenCommunications(mode, false);
                if (string.IsNullOrEmpty(id)) return;
                var selected = commsList.Items.OfType<CommsItem>().FirstOrDefault(row => row.Id == id);
                if (selected == null) return;
                commsList.SelectedItem = selected;
                await LoadCommunicationsItem(selected);
            }};
        }
        if (gateMapBody.Visibility == Visibility.Visible)
        {
            var gate = mapStation.SelectedItem as GateStation;
            return new WorkspaceVisit { Key = "gate map", Restore = async () =>
            {
                if (await LoadGateMap() == null || gate == null) return;
                var selected = mapGates.FirstOrDefault(station => station.Id == gate.Id);
                if (selected != null) SelectGatePosition(selected);
            }};
        }
        if (Find<FrameworkElement>("TrestleBoard").Visibility == Visibility.Visible)
            return new WorkspaceVisit { Key = "trestle", Restore = OpenTrestleBoard };
        if (calendarBody.Visibility != Visibility.Visible) return null;
        var range = displayedRange;
        var selectedDay = scheduleDate;
        return new WorkspaceVisit { Key = "calendar", Restore = async () =>
        {
            if (await LoadCalendar(range) != null && selectedDay.HasValue)
                OpenCalendarSchedule(selectedDay.Value, displayedEntries.Where(entry => entry.OccursOn(selectedDay.Value)).ToArray());
        }};
    }

    private void RecordWorkspaceVisit(WorkspaceVisit previous, WorkspaceVisit current)
    {
        if (previous != null && current != null && previous.Key != current.Key)
            workspaceHistory.Push(previous);
    }

    private void RecordEmbeddedNavigation()
    {
        if (busy || !WebWorkspaceOpen || lastWorkspace == null || !lastWorkspace.Key.StartsWith("web:", StringComparison.Ordinal))
            return;
        var current = CaptureWorkspace();
        if (current == null || WebTicketPageKey(current.Key)) return;
        RecordWorkspaceVisit(lastWorkspace, current);
        lastWorkspace = current;
        workspaceBack.IsEnabled = workspaceHistory.Count > 0;
    }

    private async Task GoBackInWorkspace()
    {
        if (workspaceHistory.Count == 0) return;
        restoringWorkspace = true;
        var visit = workspaceHistory.Peek();
        await visit.Restore();
        var current = CaptureWorkspace();
        if (current != null && current.Key == visit.Key && workspaceHistory.Count > 0)
            workspaceHistory.Pop();
    }

    private void ShowStatus(string text)
    {
        if (isTranscriptRequest) TranscriptReply(text, false);
        if (calendarPanel.Visibility == Visibility.Visible)
            deskStatus.Text = text;
        else
            authStatus.Text = text;
    }

    private async Task Login()
    {
        var loginName = username.Text.Trim();
        if (string.IsNullOrEmpty(loginName) || password.SecurePassword.Length == 0)
        {
            authStatus.Text = "Enter your VNDRLY username and password.";
            return;
        }
        authStatus.Text = "Signing in…";
        var login = api.SignIn(loginName, password.Password);
        password.Clear();
        await login;
        await ShowSession(await api.Session());
    }

    private async Task ShowSession(Dictionary<string, object> session, bool restored = false)
    {
        authStatus.Text = "";
        if (true.Equals(WorkHubApi.Get(session, "mustChangePassword")))
        {
            await api.SignOut();
            ClearSession();
            authStatus.Text = "Your VNDRLY account requires a password change before desktop access.";
            return;
        }
        var memberships = WorkHubApi.Rows(session, "availableMemberships").Select(row => new Membership(row)).ToArray();
        var activeId = WorkHubApi.Number(session, "activeMembershipId");
        var active = memberships.FirstOrDefault(company => company.Id == activeId);
        if (true.Equals(WorkHubApi.Get(session, "requiresContextChoice")) ||
            (!restored && memberships.Length > 1 && companyPanel.Visibility != Visibility.Visible))
        {
            loginPanel.Visibility = Visibility.Collapsed;
            companyPanel.Visibility = Visibility.Visible;
            companyChoice.ItemsSource = memberships;
            companyChoice.SelectedItem = active ?? memberships.FirstOrDefault();
            return;
        }
        var sessionNotice = "";
        if (!restored)
        {
            try { api.RememberDesktopSession(session); }
            catch (IOException) { sessionNotice = "Windows couldn’t save this session for the next launch."; }
            catch (UnauthorizedAccessException) { sessionNotice = "Windows couldn’t save this session for the next launch."; }
            catch (System.Security.Cryptography.CryptographicException) { sessionNotice = "Windows couldn’t protect this session for the next launch."; }
        }
        await OpenCalendar(session, active);
        if (sessionNotice.Length != 0 && desktopSession == session)
            deskStatus.Text = deskStatus.Text + " " + sessionNotice;
    }

    private async Task SelectCompany()
    {
        var membership = companyChoice.SelectedItem as Membership;
        if (membership == null)
        {
            authStatus.Text = "Select a company to continue.";
            return;
        }
        var current = await api.Session();
        if (true.Equals(WorkHubApi.Get(current, "requiresContextChoice")) ||
            WorkHubApi.Number(current, "activeMembershipId") != membership.Id)
            await api.SwitchCompany(membership.Id);
        var verified = await api.Session();
        if (true.Equals(WorkHubApi.Get(verified, "requiresContextChoice")) ||
            WorkHubApi.Number(verified, "activeMembershipId") != membership.Id)
        {
            authStatus.Text = "VNDRLY could not confirm the selected company.";
            return;
        }
        await ShowSession(verified);
    }

    private Task OpenCalendar(Dictionary<string, object> session, Membership active)
    {
        var vendorId = WorkHubApi.Number(session, "vendorId");
        var partnerId = WorkHubApi.Number(session, "partnerId");
        if (desktopSession != null && !SameCompany(desktopSession, session))
        {
            ResetWebWorkspace();
            ClearTranscriptArchive();
            recentAskVTurns.Clear();
            liveAskV = new AskVLiveWorkspace.Conversation();
        }
        desktopSession = session;
        RestoreCurrentConversation();
        Find<FrameworkElement>("WorkspaceMediaButtons").Visibility = Visibility.Visible;
        companyName.Text = active != null ? active.Company : "VNDRLY";
        authScroll.Visibility = Visibility.Collapsed;
        calendarPanel.Visibility = composer.Visibility = Visibility.Visible;
        showAssistant();
        var calendar = OpenTrestleBoard();
        var brand = ApplyBrand(vendorId, partnerId, session);
        incomingMediaPoll.Start();
        commsPulse.Start();
        ResetCalendarNotice();
        CompleteWorkspaceStartup(session, Task.WhenAll(calendar, brand, CheckCommunicationsUnread(), CheckCalendarChanges(), WarmCommunicationsCache()));
        return Task.CompletedTask;
    }

    private async void CompleteWorkspaceStartup(Dictionary<string, object> session, Task refresh)
    {
        try { await refresh; }
        catch (Exception)
        {
            if (!closed && ReferenceEquals(session,desktopSession) && Find<FrameworkElement>("TrestleBoard").IsVisible)
                ShowStatus("Could not finish refreshing the Workspace.");
        }
    }

    private async Task ApplyBrand(int vendorId, int partnerId, Dictionary<string, object> session)
    {
        if (vendorId == 0 && partnerId == 0)
            return;
        try
        {
            var brand = await api.Brand(vendorId, partnerId);
            if (desktopSession != session || closed)
                return;
            var name = WorkHubApi.Text(brand, "name");
            if (!string.IsNullOrWhiteSpace(name))
                companyName.Text = name;
            var primary = WorkHubApi.Text(brand, "brandPrimaryColor");
            if (System.Text.RegularExpressions.Regex.IsMatch(primary, "^#[0-9a-fA-F]{6}$"))
            {
                var color = (Color)ColorConverter.ConvertFromString(primary);
                voice.Background = new SolidColorBrush(color);
                voice.Foreground = Brushes.White;
                SetCompanyAccent(color);
            }
            var image = await api.CompanyLogo(WorkHubApi.Text(brand, "logoSquareUrl"));
            if (image != null && desktopSession == session && !closed)
            {
                using (var stream = new MemoryStream(image))
                {
                    var logo = new BitmapImage();
                    logo.BeginInit();
                    logo.StreamSource = stream;
                    logo.CacheOption = BitmapCacheOption.OnLoad;
                    logo.DecodePixelWidth = 100;
                    logo.EndInit();
                    companyLogo.Source = logo;
                    companyLogo.Visibility = Visibility.Visible;
                }
            }
        }
        catch (HttpRequestException)
        {
            // A missing logo or brand must not block the authenticated calendar.
        }
        catch (WorkHubRequestException) { }
        catch (NotSupportedException) { }
        catch (FileFormatException) { }
        catch (TaskCanceledException) { }
    }

    private static ImageSource LoadAskVLogo(Color? primary)
    {
        using (var asset = typeof(WorkHubDesk).Assembly.GetManifestResourceStream("AskV_Colorize.png"))
        {
            var bitmap = new BitmapImage();
            bitmap.BeginInit();
            bitmap.StreamSource = asset;
            bitmap.CacheOption = BitmapCacheOption.OnLoad;
            bitmap.DecodePixelWidth = 264;
            bitmap.EndInit();

            var source = new FormatConvertedBitmap(bitmap, PixelFormats.Bgra32, null, 0);
            var stride = source.PixelWidth * 4;
            var pixels = new byte[stride * source.PixelHeight];
            source.CopyPixels(pixels, stride, 0);
            var exterior = FindLogoExterior(pixels, source.PixelWidth, source.PixelHeight);
            for (var offset = 0; offset < pixels.Length; offset += 4)
            {
                if (primary.HasValue)
                {
                    var tint = primary.Value;
                    var shade = pixels[offset];
                    pixels[offset] = TintAskVChannel(tint.B, shade);
                    pixels[offset + 1] = TintAskVChannel(tint.G, shade);
                    pixels[offset + 2] = TintAskVChannel(tint.R, shade);
                }
                if (exterior[offset / 4]) continue;
                var alpha = pixels[offset + 3];
                pixels[offset] = (byte)((pixels[offset] * alpha + 46 * (255 - alpha)) / 255);
                pixels[offset + 1] = (byte)((pixels[offset + 1] * alpha + 36 * (255 - alpha)) / 255);
                pixels[offset + 2] = (byte)((pixels[offset + 2] * alpha + 28 * (255 - alpha)) / 255);
                pixels[offset + 3] = 255;
            }
            var logo = BitmapSource.Create(source.PixelWidth, source.PixelHeight, 96, 96,
                PixelFormats.Bgra32, null, pixels, stride);
            logo.Freeze();
            return logo;
        }
    }

    private static bool[] FindLogoExterior(byte[] pixels, int width, int height)
    {
        var exterior = new bool[width * height];
        var pending = new Queue<int>();
        Action<int> visit = index =>
        {
            if (exterior[index] || pixels[index * 4 + 3] >= 128) return;
            exterior[index] = true;
            pending.Enqueue(index);
        };
        for (var x = 0; x < width; x++)
        {
            visit(x);
            visit((height - 1) * width + x);
        }
        for (var y = 1; y < height - 1; y++)
        {
            visit(y * width);
            visit(y * width + width - 1);
        }
        while (pending.Count > 0)
        {
            var index = pending.Dequeue();
            if (index % width > 0) visit(index - 1);
            if (index % width < width - 1) visit(index + 1);
            if (index >= width) visit(index - width);
            if (index < exterior.Length - width) visit(index + width);
        }
        return exterior;
    }

    private static byte TintAskVChannel(byte value, byte shade)
    {
        if (shade <= 128) return (byte)(value * shade / 128);
        return (byte)(value + (255 - value) * (shade - 128) / 127);
    }

    private static string LocalBrandPreview()
    {
        try {
            var file = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VNDRLY", "VWIN-brand-preview.txt");
            var value = File.Exists(file) ? File.ReadAllText(file).Trim() : "";
            return System.Text.RegularExpressions.Regex.IsMatch(value, "^#[0-9a-fA-F]{6}$") ? value : null;
        } catch (IOException) { return null; } catch (UnauthorizedAccessException) { return null; }
    }
    private void SetCompanyAccent(Color? primary)
    {
        var preview = LocalBrandPreview();
        if (preview != null) { primary = (Color)ColorConverter.ConvertFromString(preview); voice.Background = new SolidColorBrush(primary.Value); }
        var color = primary ?? Color.FromRgb(90, 148, 232);
        assistantLogo.Source = LoadAskVLogo(primary);
        var smokePane = GlassWidget.GlassPreview("smoke");
        var paneGlow = smokePane ? Color.FromRgb(150, 150, 150) : color;
        SetAccentBrush("WindowEdgeBrush", smokePane ? Color.FromArgb(135, 165, 165, 165) : primary.HasValue ? Shade(color, 135) : Color.FromArgb(170, 150, 189, 243));
        SetAccentBrush("MapEdgeBrush", primary.HasValue ? Shade(color, 125) : Color.FromArgb(120, 157, 192, 221));
        SetAccentBrush("ControlEdgeBrush", primary.HasValue ? Shade(color, 112) : Color.FromArgb(105, 148, 185, 234));
        SetAccentBrush("SpotifyBrandBrush",color);
        SetAccentBrush("CompanyBrandBrush",color);
        SetAccentBrush("ControlFocusBrush", primary.HasValue ? Shade(color, 205) : Color.FromArgb(180, 187, 221, 247));
        SetAccentBrush("FieldFocusBrush", MixFieldColor(color, 8));
        SetAccentBrush("SelectionBrush", MixFieldColor(color, 29));
        SetAccentBrush("TranscriptUserBrush", Shade(color, 181));
        SetAccentBrush("TranscriptAssistantBrush", Color.FromArgb(210, 70, 76, 83));
        var shadow = (System.Windows.Media.Effects.DropShadowEffect)Find<Border>("Pane").Effect;
        shadow.Color = paneGlow;
        workspaceWidget.SetScheduleShadow(paneGlow);
        ((System.Windows.Media.Effects.DropShadowEffect)((Border)assistantWindow.FindName("Pane")).Effect).Color = paneGlow;
    }

    private void SetAccentBrush(string key, Color color)
    {
        var brush = new SolidColorBrush(color);
        brush.Freeze();
        window.Resources[key] = assistantWindow.Resources[key] = brush;
        workspaceWidget.SetScheduleResource(key, brush);
    }

    private static Color Shade(Color color, byte alpha)
    {
        return Color.FromArgb(alpha, color.R, color.G, color.B);
    }

    private static Color MixFieldColor(Color color, int percent)
    {
        return Color.FromRgb((byte)((48 * (100 - percent) + color.R * percent) / 100),
                             (byte)((50 * (100 - percent) + color.G * percent) / 100),
                             (byte)((54 * (100 - percent) + color.B * percent) / 100));
    }

    private async Task SignOut()
    {
        StopVoice();
        await LeaveMeetingAudio();
        if (nativeCallId != null) await EndNativeCall();
        await api.SignOut();
        ClearSession();
    }

    private void ClearSession()
    {
        ResetAdmin();
        DisposeParkedMedia();
        StopVoice();
        StopSpeech();
        hideAssistant();
        ClearRecoverableRecording();
        ClearTranscriptArchive();
        recentAskVTurns.Clear();
        liveAskV = new AskVLiveWorkspace.Conversation();
        transcriptStatus.Text = "";
        CloseStaffing();
        ResetWebWorkspace();
        ClearGateControls();
        ClearCommunications();
        ClearIncomingMedia();
        api.ForgetSession();
        desktopSession = null;
        Find<FrameworkElement>("WorkspaceMediaButtons").Visibility = Visibility.Collapsed;
        ClearTrestleBoard();
        ResetCalendarNotice();
        workspaceHistory.Clear();
        lastWorkspace = null;
        workspaceBack.IsEnabled = false;
        companyChoice.ItemsSource = null;
        authStatus.Text = deskStatus.Text = askText.Text = calendarHeading.Text = "";
        CloseCalendarSchedule();
        displayedEntries = null;
        visibleCalendarCells.Clear();
        calendarItems.Children.Clear();
        calendarDates.Children.Clear();
        ResetMap();
        ShowMap(false);
        companyLogo.Source = null;
        companyLogo.Visibility = Visibility.Collapsed;
        companyName.Text = "V/WIN";
        voice.ClearValue(Control.BackgroundProperty);
        voice.ClearValue(Control.ForegroundProperty);
        SetCompanyAccent(null);
        authScroll.Visibility = loginPanel.Visibility = Visibility.Visible;
        companyPanel.Visibility = calendarPanel.Visibility = composer.Visibility = Visibility.Collapsed;
    }

    private async Task<string> LoadCalendar(CalendarRange range)
    {
        var session = desktopSession;
        if (!calendarBody.IsVisible || WebWorkspaceOpen || AdminIsOpen)
        {
            ShowMap(false);
            calendarHeading.Text = range.Heading;
            RenderCalendar(range,new List<CalendarEntry>());
            deskStatus.Text = "Loading calendar…";
        }
        // Verify server authority before and after reading, so a company switch in
        // another client cannot relabel a different calendar with this brand.
        var before = await api.Session();
        var data = await api.Calendar(range.Start, range.End);
        var after = await api.Session();
        if (closed || !ReferenceEquals(session,desktopSession)) return null;
        if (!SameCompany(before, after) || !SameCompany(desktopSession, before))
        {
            ClearSession();
            authStatus.Text = "The active VNDRLY company changed. Sign in to continue.";
            return null;
        }
        var entries = CalendarEntry.FromResponse(data, range);
        ShowMap(false);
        displayedRange = range;
        calendarHeading.Text = range.Heading;
        RenderCalendar(range, entries);
        calendarChanged = false;
        UpdateCalendarNotice();
        choosingDate = true;
        dayPicker.SelectedDate = range.Anchor;
        choosingDate = false;
        var summary = entries.Count == 0 ? "No calendar items in this range."
            : entries.Count == 1 ? "1 calendar item." : entries.Count + " calendar items.";
        deskStatus.Text = summary + "  " + TimeZoneInfo.Local.DisplayName;
        return summary;
    }

    private static bool SameCompany(Dictionary<string, object> left, Dictionary<string, object> right)
    {
        return new[] { "userId", "activeMembershipId", "vendorId", "partnerId", "role" }
            .All(key => Equals(WorkHubApi.Get(left, key), WorkHubApi.Get(right, key)));
    }

    private Task SubmitTyped()
    {
        if (string.IsNullOrWhiteSpace(askText.Text))
            return Task.FromResult(false);
        StopVoice();
        ClearRecoverableRecording();
        return Submit(askText.Text, false);
    }

    private async Task Submit(string request, bool spoken)
    {
        if (string.IsNullOrWhiteSpace(request))
            return;
        isTranscriptRequest = true;
        currentAskVQuestion = request;
        if (!spoken) AddTranscript("You · typed", request);
        var web = System.Text.RegularExpressions.Regex.Match(request.Trim(),
            @"^(?:(?:open|show me) (?:the page )?)?(?<url>https?://[^\s]+)$",
            System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        if (web.Success)
        {
            askText.Clear();
            TranscriptReply("Open in your browser\n" + web.Groups["url"].Value, spoken);
            return;
        }
        var staffingWasOpen = StaffingIsOpen || WebWorkspaceOpen;
        var interpreted = await TryAskVNavigation(request);
        if (interpreted != null)
        {
            askText.Clear();
            if (!StaffingIsOpen && !WebWorkspaceOpen && !staffingWasOpen) deskStatus.Text = interpreted;
            TranscriptReply(interpreted, spoken);
            return;
        }
        if (desktopSession == null || closed) return;

        // Existing offline controls remain available if the interpreter cannot connect.
        var audioCommand = MeetingAudioCommand(request);
        if (audioCommand != null)
        {
            await RunMeetingAudioCommand(audioCommand);
            askText.Clear();
            TranscriptReply(meetingAudioStatus.Text, spoken);
            return;
        }
        if (communicationsPanel.IsVisible && commsMode == "polls" && IsPollCommand(request))
        {
            await RunPollCommand(request);
            askText.Clear();
            TranscriptReply(commsStatus.Text, spoken);
            return;
        }
        var communications = CommunicationsRequest(request);
        if (communications != null)
        {
            await OpenCommunications(communications);
            askText.Clear();
            TranscriptReply(communications == "live meetings" ? "Opened the live meeting view." : commsStatus.Text, spoken);
            return;
        }
        var gateCommand = GateControlCommand.Parse(request);
        if (gateCommand != null)
        {
            var result = await RunGateCommand(gateCommand);
            askText.Clear();
            if (!string.IsNullOrWhiteSpace(result) && (!gateControls.IsVisible || result != reviewText.Text))
                deskStatus.Text = result;
            TranscriptReply(result, spoken);
            return;
        }
        var range = CalendarRange.FromRequest(request, DateTime.Today, displayedRange.Anchor);
        var mapCommand = GateMapCommand.Parse(request);
        if (mapCommand == null && range == null && (gateMapBody.IsVisible ||
            System.Text.RegularExpressions.Regex.IsMatch(request, @"\b[0-9]{2,}\b")))
            mapCommand = GateMapCommand.Parse(request, true);
        if (mapCommand != null)
        {
            var result = await ExecuteMapCommand(mapCommand);
            askText.Clear();
            if (result != null)
                deskStatus.Text = result;
            TranscriptReply(result, spoken);
            return;
        }
        if (range == null)
        {
            deskStatus.Text = "AskV couldn’t interpret that request right now. Your words are still in the text box.";
            TranscriptReply(deskStatus.Text, spoken);
            return;
        }
        var summary = await ReadAskVCalendar(range);
        askText.Clear();
        TranscriptReply(summary, spoken);
    }

    private AskVLiveWorkspace.Conversation liveAskV = new AskVLiveWorkspace.Conversation();

    private async Task<string> TryAskVNavigation(string request)
    {
        var session = desktopSession;
        if (session == null || request.Length > 2000) return null;
        AskVNavigationIntent intent = null;
#if VWIN_TEST
        var fixture = Environment.GetEnvironmentVariable("VWIN_TEST_INTENT_FILE");
        if (string.IsNullOrEmpty(fixture)) return null;
        var serializer = new System.Web.Script.Serialization.JavaScriptSerializer();
        intent = AskVNavigationIntent.ReadCompleted(serializer.DeserializeObject(File.ReadAllText(fixture)) as Dictionary<string,object>, serializer);
#else
        deskStatus.Text = "AskV is interpreting your request…";
        transcriptStatus.Text = deskStatus.Text;
        var gate = mapStation.SelectedItem as GateStation;
        var context = new
        {
            company = companyName.Text,
            view = WebWorkspaceOpen ? "embedded workspace " + WebWorkspacePath : StaffingIsOpen ? "staffing" : calendarBody.IsVisible ? "calendar" : gateControls.IsVisible ? "gate controls" :
                gateMapBody.IsVisible ? "gate map" : communicationsPanel.IsVisible ? "communications" : "workspace",
            staffingDraft = StaffingVoiceContext(),
            viewBeforeStaffing = StaffingIsOpen ? staffingReturnTitle : null,
            selectedGate = gateControls.IsVisible && SelectedControlGate != null ? SelectedControlGate.Label : gate == null ? null : gate.Label,
            communications = communicationsPanel.IsVisible ? commsMode : null,
            selectedCommunication = communicationsPanel.IsVisible && commsList.SelectedItem is CommsItem ? ((CommsItem)commsList.SelectedItem).Title : null,
            pendingReview = gateControls.IsVisible && gateReview != null ? gateReview.Kind :
                communicationsPanel.IsVisible && commsMode == "polls" && commsReview != null ? "poll" : null,
            webReview = webReview != null && webReview.Presented && webReview.Expires > DateTime.UtcNow ? webReview.Summary : null,
            sharedReview = liveAskV.Pending != null && liveAskV.Pending.Presented && liveAskV.Pending.Expires > DateTime.UtcNow ? liveAskV.Pending.Summary : null,
            meetingAudio = meetingAudio != null && meetingAudio.Admitted
        };
        try { intent = await AskVNavigationIntent.Resolve(api, request, displayedRange, context, recentAskVTurns); }
        catch (WorkHubRequestException error) { if (error.Status == HttpStatusCode.Unauthorized) throw; }
        catch (HttpRequestException) { }
        catch (OperationCanceledException) { }
        catch (System.Net.WebSockets.WebSocketException) { }
        catch (InvalidOperationException) { }
        catch (ArgumentException) { }
        if (!closed) transcriptStatus.Text = "";
#endif
        if (AskVLiveWorkspace.IsCompanyWorkedHoursRequest(request)) intent = AskVNavigationIntent.LiveRequest();
        if (intent == null && System.Text.RegularExpressions.Regex.IsMatch(request,
            @"\b(trestle board|whiteboard|chart|graph|plot|youtube|worked hours|logged hours)\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase))
            intent = AskVNavigationIntent.LiveRequest();
        if (intent == null || closed || !ReferenceEquals(session, desktopSession)) return null;
        if (intent.Action == "clarify")
            return intent.Target.Length == 0 ? "What would you like me to open or check?" : intent.Target;

        if (!SameCompany(session, await api.Session()))
        {
            ClearSession();
            authStatus.Text = "The active VNDRLY company changed. Sign in to continue.";
            return null;
        }

#if VWIN_TEST
        if (intent.Action == "live" && intent.Choice == "fixture browser control")
        {
            var reviewBefore = webReview;
            var result = await OperateWebWorkspace(serializer.DeserializeObject(intent.Target) as Dictionary<string, object>);
            if (webReview != null && webReview != reviewBefore) webReview.Presented = true;
            return WorkHubApi.Text(serializer.DeserializeObject(serializer.Serialize(result)) as Dictionary<string, object>, "message");
        }
#endif
        if (intent.Action == "workspace open")
        {
            var opened = await OpenWebWorkspace(intent.Target, intent.Choice == "Admin" && intent.Target == "/" ? "Admin" : null);
            var json = new System.Web.Script.Serialization.JavaScriptSerializer();
            return WorkHubApi.Text(json.DeserializeObject(json.Serialize(opened)) as Dictionary<string, object>, "message");
        }
        if (intent.Action == "workspace confirm") return await ConfirmWebReview();
        if (intent.Action == "workspace cancel") { webReview = null; return "Canceled the workspace review."; }
        if (intent.Action == "workspace close") { await ClearDisplayedWorkspace(); return "Cleared the Workspace."; }
        if (intent.Action == "staffing open")
        {
            await OpenWebWorkspace("/field-employees", "Admin");
            return "Opened Employees in Admin.";
        }
        if (intent.Action.StartsWith("staffing ", StringComparison.Ordinal))
        {
            CloseWebWorkspace();
            return await ExecuteStaffingIntent(intent);
        }
        if (intent.Action == "live" || intent.Action == "unsupported")
        {
            transcriptStatus.Text = "Checking VNDRLY…";
            try
            {
                var vendor = WorkHubApi.Number(session, "vendorId");
                var priorWebReview = webReview;
                var liveAnswer = await AskVLiveWorkspace.Run(api, request, TrestleConversationContext(), liveAskV.Id,
                    intent.Choice == "workday" ? "/work-hub/askv" : WebWorkspacePath ?? (calendarBody.IsVisible ? "/work-hub/calendar" : communicationsPanel.IsVisible ? "/work-hub/chat" : gateMapBody.IsVisible ? "/gate/map" : "/work-hub"),
                    () => ScopedMapRead(api.GateSelectors), companyName.Text,
                    vendor > 0 ? (Func<Task<Dictionary<string, object>>>)(() => ScopedMapRead(() => api.PeopleAccess(vendor))) : null,
                    liveAskV, intentToApply => ApplyAskVClientIntent(session, intentToApply),
                    vendor > 0 ? (Func<Task<Dictionary<string, object>>>)(() => ScopedMapRead(() => api.ManagedSubcontractors(vendor))) : null);
                if (!closed && ReferenceEquals(session, desktopSession) && webReview != null && webReview != priorWebReview)
                {
                    webReview.Presented = true;
                    return webReview.Summary + "\nReview the page and confirm if this is correct.";
                }
                return !closed && ReferenceEquals(session, desktopSession)
                    ? liveAnswer ?? "I couldn’t verify an answer in VNDRLY." : null;
            }
            catch (HttpRequestException) { return "I couldn’t reach VNDRLY for that request."; }
            catch (OperationCanceledException) { return "The VNDRLY lookup timed out."; }
            catch (System.Net.WebSockets.WebSocketException) { return "The AskV connection dropped during the lookup."; }
            finally { if (!closed) transcriptStatus.Text = ""; }
        }

        CloseWebWorkspace();
        if (StaffingIsOpen) CloseStaffing();
        if (intent.Action.StartsWith("calendar ", StringComparison.Ordinal))
        {
            CalendarRange range;
            if (intent.Action == "calendar next" || intent.Action == "calendar previous")
                range = displayedRange.Step(intent.Action == "calendar next" ? 1 : -1);
            else
            {
                CalendarView view;
                DateTime date;
                if (!Enum.TryParse(intent.Action.Substring(9), true, out view) ||
                    !DateTime.TryParseExact(intent.Target, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture,
                        System.Globalization.DateTimeStyles.None, out date) || date.Year < 1900 || date.Year > 2200)
                    return "Which day or date range would you like to see?";
                range = new CalendarRange(DateTime.SpecifyKind(date, DateTimeKind.Local), view);
            }
            return await ReadAskVCalendar(range);
        }

        if (intent.Action.StartsWith("comms ", StringComparison.Ordinal))
        {
            await OpenCommunications(intent.Action.Substring(6));
            if (intent.Target.Length > 0 && (commsMode == "chats" || commsMode == "channels") && communicationsPanel.IsVisible)
            {
                var matches = commsList.Items.OfType<CommsItem>().Where(item =>
                    string.Equals(item.Title, intent.Target, StringComparison.OrdinalIgnoreCase)).ToArray();
                if (matches.Length == 0)
                    matches = commsList.Items.OfType<CommsItem>().Where(item =>
                        item.Title.IndexOf(intent.Target, StringComparison.OrdinalIgnoreCase) >= 0).ToArray();
                if (matches.Length != 1) return "Which conversation did you mean?";
                commsList.SelectedItem = matches[0];
                await LoadCommunicationsItem(matches[0]);
                return "Opened " + matches[0].Title + ".";
            }
            return commsStatus.Text;
        }
        if (intent.Action == "call start") return await AskToCall(intent.Target);
        if (intent.Action == "call end")
        {
            if (nativeCallId == null) return "There is no active V/WIN call.";
            await EndNativeCall();
            return commsStatus.Text;
        }
        if (intent.Action == "voicemail play")
        {
            await PlaySelectedVoicemail(intent.Target);
            return commsStatus.Text;
        }
        if (intent.Action == "meeting join") return await JoinRequestedMeeting(intent.Target);
        if (intent.Action.StartsWith("meeting ", StringComparison.Ordinal))
        {
            await RunMeetingAudioCommand(intent.Action.Substring(8));
            return meetingAudioStatus.Text;
        }
        if (intent.Action.StartsWith("poll ", StringComparison.Ordinal))
        {
            if (!communicationsPanel.IsVisible || commsMode != "polls")
                return "Which poll would you like to open?";
            var command = intent.Action == "poll select" ? "vote for " + intent.Target :
                intent.Action == "poll review" ? "review my ballot" : "submit reviewed ballot";
            if (intent.Action == "poll select" && intent.Target.Length == 0)
                return "Which answer would you like to choose?";
            await RunPollCommand(command);
            return commsStatus.Text;
        }
        if (intent.Action == "status") return await ReadGateStatus(intent.Target);
        switch (intent.Action)
        {
            case "gate controls": return await OpenGateControls();
            case "review close": case "review activate": case "review assign": case "review assume":
                return await RunGateCommand(new GateControlCommand(intent.Action.Substring(7), intent.Target, intent.Choice));
            case "select gate": case "receiving gate":
                return await RunGateCommand(new GateControlCommand(intent.Action, "", intent.Target));
            case "read gate review":
                return gateReview != null && gateControls.IsVisible ? reviewText.Text : "There’s no Gate review open.";
            case "cancel gate review":
                return await RunGateCommand(new GateControlCommand("cancel", ""));
            case "confirm gate review":
                return await ConfirmGateReview();
            case "check gate result":
                return await RunGateCommand(new GateControlCommand("receipt", ""));
        }
        return await ExecuteMapCommand(new GateMapCommand(intent.Action, intent.Target));
    }

    private async Task<object> ApplyAskVClientIntent(Dictionary<string, object> session, Dictionary<string, object> intent)
    {
        if (closed || !ReferenceEquals(session, desktopSession) || !SameCompany(session, await api.Session()))
            return new { ok = false, message = "The active VNDRLY company changed." };
        var arguments = WorkHubApi.Get(intent, "arguments") as Dictionary<string, object>;
        var name = WorkHubApi.Text(intent, "name");
        var screen = WorkHubApi.Text(arguments, "screen");
        if (GateIntentRouting.UsesWeb(name, WorkHubApi.Text(arguments, "form"), screen,
            WorkHubApi.Text(arguments, "controlId"), WebWorkspacePath == "/gate/map" || WebWorkspacePath == "/gate"))
            return await ApplyWebGateIntent(intent);
        if (name == "check_vndrly_paid_hours") return await CheckPaidHoursAvailability();
        if (name == "read_vndrly_worked_hours") return await ReadCompanyWorkedHours(arguments);
        if (name == "chart_vndrly_gate_crossings") return await ChartGateCrossings(arguments);
        if (name == "project_trestle_board") return await ProjectTrestleBoard(arguments);
        if (name == "open_trestle_video") return await OpenTrestleVideo(arguments);
        if (name == "control_spotify_media") return await ControlSpotify(arguments);
        if (name == "open_trestle_board") { await OpenTrestleBoard(); return new { ok = true }; }
        if (name == "operate_vndrly_workspace") return await OperateWebWorkspace(arguments);
        if (name == "focus_control" && WebWorkspaceOpen)
            return await FocusWebControl(WorkHubApi.Text(arguments, "controlId"), WorkHubApi.Text(arguments, "value"));
        if (name == "start_ticket_entry" || name == "launch_scanner")
            return await OpenWebWorkspace(WorkHubApi.Text(arguments, "path"));
        if (name == "open_screen")
        {
            if (screen == "field-employees")
            {
                return await OpenWebWorkspace("/field-employees", "Admin");
            }
            if (screen == "work-hub-calendar")
            {
                var summary = await LoadCalendar(displayedRange);
                return new { ok = summary != null, message = summary };
            }
            if (screen == "work-hub-channels" || screen == "work-hub-meetings")
            {
                if (WorkHubApi.Number(arguments, "id") > 0 || WorkHubApi.Text(arguments, "itemId").Length > 0)
                    return await OpenWebWorkspace(WorkHubApi.Text(arguments, "path"));
                await OpenCommunications(screen == "work-hub-channels" ? "channels" : "meetings");
                return new { ok = communicationsPanel.IsVisible, message = commsStatus.Text };
            }
            if (screen == "gate-map" || screen == "gate-dashboard" || screen == "gate-log")
            {
                if (screen == "gate-log" && (WorkHubApi.Text(arguments, "from").Length > 0 ||
                    WorkHubApi.Text(arguments, "to").Length > 0 || WorkHubApi.Text(arguments, "search").Length > 0 ||
                    WorkHubApi.Number(arguments, "page") > 1 ||
                    new[] { "recordType", "range" }.Any(key => WorkHubApi.Text(arguments, key) != "" &&
                        WorkHubApi.Text(arguments, key) != (key == "range" ? "current_shift" : "all"))))
                    return await OpenWebWorkspace(WorkHubApi.Text(arguments, "path"));
                if (screen == "gate-dashboard") return await OpenWebWorkspace(WorkHubApi.Text(arguments, "path"));
                if (await LoadGateMap() == null)
                    return new { ok = false, message = "VNDRLY did not open the Gate Map." };
                Guid stationId;
                int siteId = WorkHubApi.Number(arguments, "siteId");
                var stationRequested = Guid.TryParse(WorkHubApi.Text(arguments, "stationId"), out stationId);
                var gate = stationRequested ? mapGates.FirstOrDefault(item => item.Id == stationId) :
                    siteId > 0 ? mapGates.FirstOrDefault(item => item.SiteId == siteId) : mapStation.SelectedItem as GateStation;
                if ((stationRequested || siteId > 0) && gate == null)
                    return new { ok = false, message = "The requested gate or site was not available in the authorized map." };
                if (gate != null) SelectGatePosition(gate);
                if (screen == "gate-log" && gate != null)
                {
                    var log = await ShowGateRecords(gate, true);
                    return new { ok = log != null, message = log };
                }
                if (screen == "gate-dashboard")
                    return AskVScreenLink(arguments, "The map is open. Site Security contains entry, Site Log, shift history, watch and handoff.");
                var reveal = WorkHubApi.Text(arguments, "reveal");
                if (reveal == "staff") await ShowLayer("staff");
                if (reveal == "equipment") return AskVScreenLink(arguments, "This map view does not have the requested equipment overlay.");
                if (WorkHubApi.Number(arguments, "staffUserId") > 0 || WorkHubApi.Text(arguments, "equipmentId").Length > 0)
                    return AskVScreenLink(arguments, "V/WIN did not focus that individual map target.");
                if (gate != null && stationRequested) await FocusGate(gate);
                return new { ok = true, message = "The Gate Map is open." };
            }
        }
        if (name == "open_screen") return await OpenWebWorkspace(WorkHubApi.Text(arguments, "path"));
        return new { ok = false, message = "This VNDRLY control has no desktop action handler." };
    }

    private static object AskVScreenLink(Dictionary<string, object> arguments, string message)
    {
        var path = WorkHubApi.Text(arguments, "path");
        Uri link;
        if (path.StartsWith("/", StringComparison.Ordinal) &&
            Uri.TryCreate(new Uri("https://vndrly.ai"), path, out link) &&
            link.Scheme == Uri.UriSchemeHttps && link.Host == "vndrly.ai")
            return new { ok = false, message, url = link.AbsoluteUri };
        return new { ok = false, message };
    }

    private async Task<string> ReadAskVCalendar(CalendarRange range)
    {
        deskStatus.Text = "Opening the Work Hub calendar…";
        var summary = await LoadCalendar(range);
        return summary == null ? null : range.Heading + ". " + summary;
    }


    private void ShowMap(bool active)
    {
        CloseAdmin();
        CloseWebWorkspace();
        if (StaffingIsOpen) CloseStaffing();
        Find<FrameworkElement>("TrestleBoard").Visibility = Visibility.Collapsed;
        deskTitle.Text = active ? "Gate Map" : "Work Hub Calendar";
        communicationsPanel.Visibility = Visibility.Collapsed;
        gateMapBody.Visibility = active ? Visibility.Visible : Visibility.Collapsed;
        calendarBody.Visibility = active ? Visibility.Collapsed : Visibility.Visible;
        UpdateWorkspaceShortcuts();
        if (!active)
        {
            HideGateControls();
            CloseMapDetails();
            mapRefresh.Stop();
        }
    }

    private void ResetMap()
    {
        peopleCameraFitted = false;
        mapGates = new List<GateStation>();
        mapStation.ItemsSource = null;
        gatePins.Children.Clear();
        mapMarkers.Clear();
        mapBackground.Source = null;
        mapDetail.Text = "";
        ClearMapCamera();
    }

    private async Task<string> LoadGateMap()
    {
        var before = await api.Session();
        var map = await api.GateStations();
        var after = await api.Session();
        if (!SameCompany(before, after) || !SameCompany(desktopSession, before))
        {
            ClearSession();
            authStatus.Text = "The active VNDRLY company changed. Sign in to continue.";
            return null;
        }

        var stations = GateStation.FromResponse(map);
        var mapped = stations.Where(station => station.Position.HasValue).ToArray();
        ResetMap();
        HideGateControls();
        mapGates = stations;
        ShowMap(true);
        gateMapBody.UpdateLayout();
        var summary = stations.Count == 1 ? "1 authorized gate station." : stations.Count + " authorized gate stations.";
        if (mapped.Length == 0)
        {
            deskStatus.Text = summary + (stations.Count > 0 ? " No saved coordinates to map." : "");
            mapStation.ItemsSource = stations;
            return summary;
        }
        var camera = new GateMapCamera(mapped.Select(station => station.Position.Value), MapViewportSize);
        mapCamera = camera;
        foreach (var station in mapped)
        {
            var marker = CreateMapMarker(station.Label, "G");
            AutomationProperties.SetName(marker, station.Label);
            SetMarkerPosition(marker, station.Position.Value);
            marker.Click += async (sender, args) => await Run(async () =>
            {
                mapStation.SelectedItem = station;
                await ShowGateDetails(station);
            });
            mapMarkers.Add(station, marker);
            gatePins.Children.Add(marker);
        }
        mapStation.ItemsSource = stations;
        mapStation.SelectedItem = mapped[0];
        deskStatus.Text = summary;
        CameraChanged();
        RefreshPeopleOnMap(desktopSession);
        return summary;
    }

    private bool refreshingMapPeople;
    private DateTime nextMapPeopleRefresh;

    private async void RefreshPeopleOnMap(Dictionary<string,object> session)
    {
        if (session == null || !ReferenceEquals(session,desktopSession) || !gateMapBody.IsVisible || mapHistoryInstant.HasValue || !staffLayerEnabled ||
            refreshingMapPeople || DateTime.UtcNow < nextMapPeopleRefresh) return;
        refreshingMapPeople = true;
        nextMapPeopleRefresh = DateTime.UtcNow.AddSeconds(30);
        try { await ShowLayer("staff",false); }
        catch (System.Net.Http.HttpRequestException) { }
        catch (WorkHubRequestException) { }
        catch (TaskCanceledException) { }
        finally { refreshingMapPeople = false; }
    }

    private void SelectMapStation()
    {
        var selected = mapStation.SelectedItem as GateStation;
        mapDetail.Text = selected == null ? "" : selected.Label + " · " + selected.LocationSource;
        foreach (var entry in mapMarkers)
        {
            var active = entry.Key == selected;
            entry.Value.Background = active ? voice.Background : new SolidColorBrush(Color.FromRgb(28, 64, 86));
            Panel.SetZIndex(entry.Value, active ? 1 : 0);
        }
    }

    private void StartWindowsVoice()
    {
        if (awaitingRecognition || closed)
            return;
        try
        {
            StopSpeech();
            if (recognizer == null)
            {
                recognizer = BuildRecognizer();
                recognizer.SpeechDetected += (sender, args) => window.Dispatcher.InvokeAsync(() =>
                {
                    if (listening && !closed)
                        VoiceStatus("Heard you. Recognizing your request…");
                });
                recognizer.RecognizeCompleted += (sender, result) => window.Dispatcher.InvokeAsync(async () =>
                {
                    awaitingRecognition = false;
                    if (!closed)
                        recognizer.SetInputToNull();
                    if (!listening || closed)
                        return;
                    SetListening(false);
                    if (result.Cancelled || result.Error != null || result.Result == null)
                    {
                        VoiceStatus("AskV didn’t catch that. Try again or type your request.");
                        AddTranscript("AskV", transcriptStatus.Text);
                    }
                    else
                        await Run(() => SubmitRecognizedSpeech(result.Result));
                });
            }
            RefreshNamedLocationGrammar();
            RefreshGateControlGrammar();
            SetSpeechInput(recognizer);
            SetListening(true);
            awaitingRecognition = true;
            recognizer.RecognizeAsync(RecognizeMode.Single);
            VoiceStatus("Listening…");
        }
        catch (Exception)
        {
            awaitingRecognition = false;
            SetListening(false);
            VoiceStatus("Windows speech input or the microphone is unavailable. You can type your request.");
        }
    }

    private static void SetSpeechInput(SpeechRecognitionEngine engine)
    {
#if VWIN_TEST
        var fixture = Environment.GetEnvironmentVariable("VWIN_TEST_SPEECH_FILE");
        if (!string.IsNullOrEmpty(fixture))
        {
            engine.SetInputToWaveFile(fixture);
            return;
        }
#endif
        engine.SetInputToDefaultAudioDevice();
    }

    private async Task SubmitRecognizedSpeech(RecognitionResult result)
    {
        var text = result.Text;
        AddTranscript("You · voice heard", text);
        var command = GateControlCommand.Parse(text);
        var map = GateMapCommand.Parse(text, true);
        bool wholeSite;
        var isUnresolvedMap = map != null && !string.IsNullOrWhiteSpace(map.Target) &&
            mapGates.Count > 0 && ResolveGate(map.Target, out wholeSite) == null;
        var isUnresolvedGate = command != null && !string.IsNullOrWhiteSpace(command.Gate) &&
            gateControls.IsVisible && FindControlGate(command.Gate) == null;
        if (isUnresolvedGate || isUnresolvedMap || (command == null && map == null && CommunicationsRequest(text) == null && MeetingAudioCommand(text) == null && !IsPollCommand(text) &&
            CalendarRange.FromRequest(text, DateTime.Today) == null))
        {
            try
            {
                var audio = result.Audio;
                if (audio != null)
                using (var wave = new MemoryStream())
                {
                    audio.WriteToWaveStream(wave);
                    if (wave.Length > 0 && wave.Length <= 4 * 1024 * 1024)
                    {
                        VoiceStatus("Checking the spoken request with AskV…");
                        var transcript = AskVSpeechRecognition.UsableTranscript(await api.TranscribeAskV(wave.ToArray()));
                        if (!string.IsNullOrWhiteSpace(transcript))
                        {
                            var resolved = GateControlCommand.Parse(transcript);
                            if ((resolved != null && (resolved.Kind.StartsWith("confirm-", StringComparison.Ordinal) ||
                                resolved.Kind == "retry")) ||
                                transcript.Trim().TrimEnd('.', '?', '!').Equals("submit reviewed ballot", StringComparison.OrdinalIgnoreCase))
                            {
                                VoiceStatus("Say the confirmation phrase shown in the review or select the confirmation button.");
                                TranscriptReply(deskStatus.Text, false);
                                return;
                            }
                            if (!string.Equals(text, transcript, StringComparison.OrdinalIgnoreCase))
                                AddTranscript("AskV · interpreted as", transcript);
                            text = transcript;
                        }
                    }
                }
            }
            catch (HttpRequestException) { }
            catch (WorkHubRequestException) { }
            catch (TaskCanceledException) { }
            catch (InvalidOperationException) { }
        }
        if (!closed)
        {
            askText.Text = text;
            await Submit(text, true);
        }
    }

    internal static SpeechRecognitionEngine BuildRecognizer()
    {
        var installed = SpeechRecognitionEngine.InstalledRecognizers().FirstOrDefault(item => item.Culture.TwoLetterISOLanguageName == "en");
        if (installed == null)
            throw new InvalidOperationException("An English Windows speech recognizer is required.");
        var engine = new SpeechRecognitionEngine(installed);
        var phrases = new GrammarBuilder { Culture = installed.Culture };
        phrases.Append(new Choices("gate map", "show me the gate map", "show the gate map", "open the gate map", "open gate map",
                                   "go the gate", "go to the gate", "open gate", "open the gate", "go to the gate map",
                                   "check gate status", "is this gate active", "who's on watch", "who is on watch", "who's on site", "who is on site",
                                   "zoom in", "zoom out", "pan left", "pan right", "pan up", "pan down", "fit all gates",
                                   "show satellite", "show streets", "close map details", "show gate details",
                                   "show staff", "hide staff", "show saved pins", "show tracked vehicles", "show the gate log", "show gate log",
                                   "open communications", "show my email", "open chats", "open channels", "show calls", "show meetings",
                                   "do I have any missed calls", "any urgent emails", "join meeting in progress", "take poll",
                                   "review my ballot", "submit reviewed ballot",
                                   "join meeting audio", "join selected meeting", "mute meeting microphone", "unmute meeting microphone", "leave meeting", "leave meeting audio",
                                   "open gate controls", "close gate", "activate gate", "assume watch", "assign watch",
                                   "close it", "make it inactive", "make it active", "reopen it", "assume it",
                                   "confirm", "confirm the closure", "yes close the gate", "yes mark it inactive",
                                   "confirm close gate", "confirm activation", "confirm assignment", "confirm assume watch",
                                   "cancel review", "check saved result", "retry original request", "read the review",
                                   "show today's calendar", "show tomorrow's calendar", "show yesterday's calendar",
                                   "show this week's calendar", "show next week's calendar", "open work hub calendar",
                                   "show my calendar", "show today's schedule", "show tomorrow's schedule"));
        engine.LoadGrammar(new Grammar(phrases) { Priority = 20 });
        engine.LoadGrammar(new DictationGrammar());
        engine.InitialSilenceTimeout = TimeSpan.FromSeconds(7);
        engine.EndSilenceTimeout = TimeSpan.FromMilliseconds(750);
        return engine;
    }

    private void StopVoice()
    {
        if (!listening)
            return;
        SetListening(false);
        var capture = voiceCapture;
        voiceCapture = null;
        if (capture != null)
        {
            try { if (!capture.HasExited) capture.Kill(); }
            catch (InvalidOperationException) { }
            catch (System.ComponentModel.Win32Exception) { }
        }
        else if (recognizer != null && awaitingRecognition)
            recognizer.RecognizeAsyncCancel();
    }

    private void SetListening(bool active)
    {
        listening = active;
        voice.Tag = active ? "listening" : null;
        transcriptStatus.Text = active ? "Listening…" : "";
        voice.Content = active ? "Stop" : "AskV";
        AutomationProperties.SetName(voice, active ? "Stop listening" : "Speak to AskV");
    }

    private sealed class Membership
    {
        public int Id { get; private set; }
        public string Label { get; private set; }
        public string Company { get; private set; }
        public Membership(Dictionary<string, object> row)
        {
            Id = WorkHubApi.Number(row, "id");
            Company = WorkHubApi.Text(row, "orgName");
            var role = WorkHubApi.Text(row, "role");
            Label = string.IsNullOrWhiteSpace(role) ? Company : Company + " · " + role.Replace('_', ' ');
        }
    }
}
