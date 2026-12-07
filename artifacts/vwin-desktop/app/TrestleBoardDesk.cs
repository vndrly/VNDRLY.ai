using System;
using System.Globalization;
using System.Linq;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Media;
using Microsoft.Web.WebView2.Wpf;

internal sealed partial class WorkHubDesk
{
    private FrameworkElement rightProjection;
    private FrameworkElement mediaPlayerProjection;
    private Action closeRightProjection;
    private string trestleDataContext;

    private object[] TrestleConversationContext()
    {
        if (string.IsNullOrEmpty(trestleDataContext)) return recentAskVTurns.ToArray();
        return new[] { AskVNavigationIntent.Message("assistant", "Current displayed Trestle Board projection: " + trestleDataContext) }
            .Concat(recentAskVTurns).ToArray();
    }

    private Task OpenTrestleBoard()
    {
        CloseAdmin();
        ShowMap(false);
        calendarBody.Visibility = Visibility.Collapsed;
        var board = Find<FrameworkElement>("TrestleBoard");
        board.Visibility = Visibility.Visible;
        deskTitle.Text = "Workspace";
        deskStatus.Text = "";
        UpdateWorkspaceShortcuts();
        RefreshWorkspaceSummary(desktopSession);
        RefreshMarketBulletin();
        return Task.CompletedTask;
    }

    private int workspaceSummaryVersion;

    private Task ClearDisplayedWorkspace()
    {
        DismissMarketBulletin();
        ResetWebWorkspace(false);
        ClearTrestleBoard();
        return OpenTrestleBoard();
    }

    private async void RefreshWorkspaceSummary(Dictionary<string,object> session)
    {
        var version = ++workspaceSummaryVersion;
        try { await ReadWorkspaceSummary(session,version); }
        catch (Exception)
        {
            if (!closed && ReferenceEquals(session,desktopSession) && version == workspaceSummaryVersion)
                Find<WrapPanel>("TrestleSummary").Children.Clear();
        }
    }

    private async Task ReadWorkspaceSummary(Dictionary<string,object> session,int version)
    {
        var summary = Find<WrapPanel>("TrestleSummary");
        if (summary.Children.Count == 0)
            summary.Children.Add(new TextBlock { Text = "Loading workspace summary…" });
        var calls = ReadUnreadFeed("calls?filter=missed");
        var chats = ReadUnreadFeed("channels");
        var voicemail = ReadUnreadFeed("voicemail");
        var office = CanOpenAdminWorkspace();
        var tickets = office ? ReadTrestleSummary(api.TrestleTicketSummary) : Task.FromResult<Dictionary<string, object>>(null);
        var invoices = office ? ReadTrestleSummary(() => api.TrestleInvoiceCount("overdue")) : Task.FromResult<Dictionary<string, object>>(null);
        await Task.WhenAll(calls, chats, voicemail, tickets, invoices);
        if (closed || !ReferenceEquals(session, desktopSession) || version != workspaceSummaryVersion) return;
        summary.Children.Clear();
        AddTrestleTile(summary, "Missed calls", calls.Result == null ? null : (int?)WorkHubApi.Rows(calls.Result,"items").Count(),
            () => OpenCommunications("missed"));
        AddTrestleTile(summary, "Unread chats", chats.Result == null ? null : (int?)WorkHubApi.Rows(chats.Result,"items")
            .Count(row => IsDirectChat(row) && WorkHubApi.Number(row,"unreadCount") > 0), () => OpenCommunications("chats"));
        AddTrestleTile(summary, "Unheard voicemail", voicemail.Result == null ? null : (int?)WorkHubApi.Rows(voicemail.Result,"items")
            .Count(row => WorkHubApi.Text(row,"readAt").Length == 0), () => OpenCommunications("voicemail"));
        if (office)
        {
            AddTrestleTile(summary, "Tickets pending approval", tickets.Result == null ? null : (int?)WorkHubApi.Number(tickets.Result,"pendingApproval"),
                () => OpenWebWorkspace("/tickets?status=submitted", "Admin"));
            AddTrestleTile(summary, "Overdue invoices", invoices.Result == null ? null : (int?)WorkHubApi.Number(invoices.Result,"count"),
                () => OpenWebWorkspace("/invoices?status=overdue", "Admin"));
        }
    }

    private async Task<Dictionary<string, object>> ReadTrestleSummary(Func<Task<Dictionary<string, object>>> read)
    {
        try { return await ScopedMapRead(read); }
        catch (WorkHubRequestException) { return null; }
        catch (System.Net.Http.HttpRequestException) { return null; }
        catch (TaskCanceledException) { return null; }
    }

    private void AddTrestleTile(Panel row, string label, int? count, Func<Task> open)
    {
        var tile = StaffButton((count.HasValue ? count.ToString() : "Unavailable") + " · " + label, open);
        tile.Margin = new Thickness(0, 0, 8, 8);
        row.Children.Add(tile);
    }

    private void ClearTrestleBoard()
    {
        ++marketBulletinVersion;
        Find<Panel>("WorkspaceMarketBulletin").Children.Clear();
        CloseRightProjection();
        CloseWorkspaceVideoResults();
        Find<Panel>("TrestleSummary").Children.Clear();
        trestleDataContext = null;
        Find<Panel>("TrestleProjection").Children.Clear();
        Find<FrameworkElement>("TrestleBoard").Visibility = Visibility.Collapsed;
    }

    private async Task<object> CheckPaidHoursAvailability()
    {
        var vendor = WorkHubApi.Number(desktopSession,"vendorId");
        var partner = WorkHubApi.Number(desktopSession,"partnerId");
        var type = vendor > 0 ? "vendor" : "partner";
        var id = vendor > 0 ? vendor : partner;
        if (id <= 0) return new { ok = false, message = "Choose a company before checking payroll." };
        var finance = await ReadTrestleSummary(() => api.CommunicationsRead("finance?orgType=" + type + "&orgId=" + id));
        if (finance == null || !true.Equals(WorkHubApi.Get(ObjectField(finance,"permissions"),"payrollView")))
            return new { ok = false, message = "The signed-in account could not verify company payroll." };
        if (!true.Equals(WorkHubApi.Get(ObjectField(finance,"providers"),"payroll")))
            return new { ok = false, message = "VNDRLY has no payroll settlement provider for this company. Recorded workday hours show time worked, but cannot verify hours paid." };
        return new { ok = false, message = "The finance read does not expose settled hours by payment month." };
    }

    private async Task<object> ReadCompanyWorkedHours(Dictionary<string,object> args)
    {
        var range = new CalendarRange(DateTime.Today,CalendarView.Month);
        var from = range.Start;
        var to = range.End;
        var startText = WorkHubApi.Text(args,"from");
        var endText = WorkHubApi.Text(args,"to");
        if ((startText.Length > 0 || endText.Length > 0) &&
            (!DateTime.TryParseExact(startText,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out from) ||
             !DateTime.TryParseExact(endText,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out to)))
            return new { ok = false, message = "Provide both ends of the workday date range." };
        if (to <= from || (to - from).TotalDays > 366)
            return new { ok = false, message = "Choose a workday range up to one year." };
        var groupBy = WorkHubApi.Text(args,"groupBy");
        var all = await ReadTrestleSummary(() => api.CompanyWorkedHours(from,to));
        if (!(WorkHubApi.Get(all,"employees") is System.Collections.IList))
            return new { ok = false, message = "Company workday totals are unavailable for your sign-in or this period." };
        var people = WorkHubApi.Rows(all,"employees").Where(row => WorkedMilliseconds(row,"milliseconds") > 0).ToArray();
        var total = WorkedMilliseconds(all,"totalMilliseconds");
        if (people.Sum(row => WorkedMilliseconds(row,"milliseconds")) != total)
            return new { ok = false, message = "The source workday totals did not reconcile." };
        var points = new List<Dictionary<string,object>>();
        if (groupBy == "month")
        {
            var start = from;
            while (start < to)
            {
                var boundary = new DateTime(start.Year,start.Month,1).AddMonths(1);
                var end = boundary < to ? boundary : to;
                var month = start == from && end == to ? all :
                    await ReadTrestleSummary(() => api.CompanyWorkedHours(start,end));
                if (month == null) return new { ok = false, message = "A month of recorded time could not be verified." };
                points.Add(WorkdayChartPoint(start.ToString("MMM yyyy"),WorkedMilliseconds(month,"totalMilliseconds")));
                start = end;
            }
        }
        else if (groupBy == "worker")
        {
            foreach (var person in people)
                points.Add(WorkdayChartPoint(WorkHubApi.Text(person,"name"),WorkedMilliseconds(person,"milliseconds")));
        }
        else points.Add(WorkdayChartPoint("Recorded workday hours",total));
        if (true.Equals(WorkHubApi.Get(args,"chart")) && points.Count > 0 && points.Count <= 24)
            await ProjectTrestleBoard(new Dictionary<string,object> {
                { "title","Recorded workday hours" }, { "kind","chart" }, { "unit","Hours worked, not payroll payments" }, { "values",points }
            });
        return new { ok = true, workers = people.Length, hours = Math.Round(total / 3600000d,2),
            from = from.ToString("yyyy-MM-dd"), through = to.AddDays(-1).ToString("yyyy-MM-dd"),
            breakdown = points.Take(24), breakdownTruncated = points.Count > 24 };
    }

    private static long WorkedMilliseconds(Dictionary<string,object> row,string field)
    {
        var value = WorkHubApi.Get(row,field);
        return value == null ? 0 : Convert.ToInt64(value,CultureInfo.InvariantCulture);
    }

    private static Dictionary<string,object> WorkdayChartPoint(string label,long milliseconds)
    {
        return new Dictionary<string,object> { { "label",label }, { "value",Math.Round(milliseconds / 3600000d,2) } };
    }

    private async Task<object> ChartGateCrossings(Dictionary<string,object> args)
    {
        var target = WorkHubApi.Text(args,"target");
        DateTime from, to;
        if (!DateTime.TryParseExact(WorkHubApi.Text(args,"from"),"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out from) ||
            !DateTime.TryParseExact(WorkHubApi.Text(args,"to"),"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out to) ||
            to <= from || (to - from).TotalDays > 31)
            return new { ok = false, message = "Provide a date range of up to 31 days." };
        var directory = await ScopedMapRead(api.GateStations);
        if (directory == null) return new { ok = false, message = "Could not load the authorized Gate directory." };
        var previous = mapGates;
        GateStation gate;
        bool wholeSite;
        try { mapGates = GateStation.FromResponse(directory); gate = ResolveGate(target,out wholeSite); }
        finally { mapGates = previous; }
        if (gate == null) return new { ok = false, message = "I couldn't uniquely match the requested station. Ask which authorized gate the user means." };
        var station = wholeSite ? Guid.Empty : gate.Id;
        if (!wholeSite && station == Guid.Empty) return new { ok = false, message = "The selected station has no saved ID." };
        var report = await ScopedMapRead(() => api.GateCrossings(gate.SiteId,station,from,to));
        if (!(WorkHubApi.Get(report,"rows") is System.Collections.IList))
            return new { ok = false, message = "Could not verify crossings from the Gate Log." };
        var rows = WorkHubApi.Rows(report,"rows").ToArray();
        if (rows.Length >= 25000) return new { ok = false, message = "The report hit its record limit. Use a shorter date range." };
        var dates = Enumerable.Range(0,(to-from).Days).Select(offset => from.AddDays(offset)).ToArray();
        var arrivals = dates.ToDictionary(day=>day, day=>0);
        var departures = dates.ToDictionary(day=>day, day=>0);
        foreach (var row in rows)
        {
            var entryGate = WorkHubApi.Text(row,"gateStationId");
            var exitGate = WorkHubApi.Text(ObjectField(row,"checkOutGpsEvidence"),"gateStationId");
            if (exitGate.Length == 0) exitGate = entryGate;
            if (wholeSite || string.Equals(entryGate,station.ToString(),StringComparison.OrdinalIgnoreCase))
                CountGateEvent(arrivals,WorkHubApi.Text(row,"checkInTime"));
            if (wholeSite || string.Equals(exitGate,station.ToString(),StringComparison.OrdinalIgnoreCase))
                CountGateEvent(departures,WorkHubApi.Text(row,"checkOutTime"));
        }
        var points = dates.SelectMany(day => new[] {
            new Dictionary<string,object> { { "label",day.ToString("MMM d") + " check-ins" }, { "value",arrivals[day] } },
            new Dictionary<string,object> { { "label",day.ToString("MMM d") + " check-outs" }, { "value",departures[day] } }
        }).ToArray();
        var title = (wholeSite ? gate.SiteName : gate.Label) + " · Gate Log crossings";
        await ProjectTrestleBoard(new Dictionary<string,object> {
            { "title",title }, { "kind","chart" }, { "unit","Recorded crossings, local time" }, { "values",points }
        }, 62);
        return new { ok = true, title, checkIns = arrivals.Values.Sum(), checkOuts = departures.Values.Sum(), records = rows.Length };
    }

    private static void CountGateEvent(Dictionary<DateTime,int> days,string timestamp)
    {
        DateTimeOffset time;
        if (DateTimeOffset.TryParse(timestamp,CultureInfo.InvariantCulture,DateTimeStyles.None,out time) &&
            days.ContainsKey(time.LocalDateTime.Date))
            days[time.LocalDateTime.Date]++;
    }

    private async Task<object> ProjectTrestleBoard(Dictionary<string,object> args, int maxValues = 24)
    {
        var title = WorkHubApi.Text(args,"title").Trim();
        var kind = WorkHubApi.Text(args,"kind");
        var unit = WorkHubApi.Text(args,"unit").Trim();
        var rows = WorkHubApi.Rows(args,"values").Take(maxValues + 1).ToArray();
        if (title.Length == 0 || title.Length > 160 || unit.Length > 40 || rows.Length < 1 || rows.Length > maxValues ||
            (kind != "chart" && kind != "table"))
            return new { ok = false, message = "Provide a title and up to 24 labeled values." };
        var data = new List<Tuple<string,double>>();
        foreach (var row in rows)
        {
            var label = WorkHubApi.Text(row,"label").Trim();
            var number = WorkHubApi.Get(row,"value");
            double parsed;
            if (label.Length == 0 || label.Length > 96 || number == null || number is bool || number is string ||
                !double.TryParse(Convert.ToString(number,CultureInfo.InvariantCulture),NumberStyles.Float,CultureInfo.InvariantCulture,out parsed)
                || double.IsInfinity(parsed) || double.IsNaN(parsed) || Math.Abs(parsed) > 1e14)
                return new { ok = false, message = "Each value needs a short label and a finite numeric value." };
            data.Add(Tuple.Create(label,parsed));
        }
        var card = new StackPanel { Margin = new Thickness(8) };
        card.Children.Add(new TextBlock { Text = title, FontSize = 19, FontWeight = FontWeights.SemiBold,
            TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0,0,0,8) });
        if (unit.Length > 0) card.Children.Add(new TextBlock { Text = unit, Margin = new Thickness(0,0,0,5) });
        var scale = Math.Max(1e-12,data.Max(item => Math.Abs(item.Item2)));
        foreach (var item in data)
        {
            var line = new Grid { Margin = new Thickness(0,2,0,3) };
            line.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(2,GridUnitType.Star) });
            line.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(3,GridUnitType.Star) });
            var label = new TextBlock { Text = item.Item1, TextWrapping = TextWrapping.Wrap };
            var value = new TextBlock { Text = item.Item2.ToString("0.##"), HorizontalAlignment = HorizontalAlignment.Right };
            Grid.SetColumn(value,1);
            line.Children.Add(label);
            line.Children.Add(value);
            card.Children.Add(line);
            if (kind != "chart") continue;
            var signed = new Grid { Height = 10, Margin = new Thickness(0,0,0,6) };
            var hasNegative = data.Any(sample => sample.Item2 < 0);
            if (hasNegative)
            {
                signed.ColumnDefinitions.Add(new ColumnDefinition());
                signed.ColumnDefinitions.Add(new ColumnDefinition());
            }
            var bar = new Border { CornerRadius = new CornerRadius(3), Height = 8,
                HorizontalAlignment = item.Item2 < 0 ? HorizontalAlignment.Right : HorizontalAlignment.Left };
            bar.SetResourceReference(Border.BackgroundProperty,"ControlFocusBrush");
            Grid.SetColumn(bar, hasNegative && item.Item2 >= 0 ? 1 : 0);
            signed.SizeChanged += (sender,eventArgs) => bar.Width = signed.ActualWidth *
                (hasNegative ? .5 : 1) * (Math.Abs(item.Item2)/scale);
            signed.Children.Add(bar);
            card.Children.Add(signed);
        }
        CloseWorkspaceVideoResults();
        var projection = Find<Panel>("TrestleProjection");
        projection.Children.Clear();
        var surface = new Border { Child = card, CornerRadius = new CornerRadius(12), Background = CalendarPreviewBrush, Padding = new Thickness(8) };
        projection.Children.Add(surface);
        trestleDataContext = new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(new { title, kind, unit, values = data });
        await OpenTrestleBoard();
        return new { ok = true, message = "Displayed " + title + " in the Workspace." };
    }

    private bool mediaRetracted;
    private readonly Dictionary<FrameworkElement,Action> parkedMedia = new Dictionary<FrameworkElement,Action>();

    private bool IsLiveMedia(FrameworkElement view)
    {
        return view != null && (spotifyPane != null && spotifyPane.View == view ||
            youtubeMedia != null && youtubeMedia.View == view);
    }

    private void ToggleMediaPane(FrameworkElement view)
    {
        if (rightProjection == view)
        {
            if (workspaceWidget.RestoreMinimizedDaySchedule()) return;
            mediaRetracted = !mediaRetracted;
            if (mediaRetracted) workspaceWidget.HideDaySchedule();
            else workspaceWidget.ShowDaySchedule();
            return;
        }
        Action cleanup;
        if (!parkedMedia.TryGetValue(view,out cleanup)) return;
        parkedMedia.Remove(view);
        ShowRightProjection("Media",null,view,cleanup);

    }

    private void DisposeParkedMedia()
    {
        var cleanups = parkedMedia.Values.ToArray();
        parkedMedia.Clear();
        foreach (var cleanup in cleanups) if (cleanup != null) cleanup();
    }

    private void ShowRightProjection(string title, string heading, FrameworkElement content, Action onClose = null)
    {
        CloseCalendarSchedule();
        if (IsLiveMedia(rightProjection))
        {
            parkedMedia[rightProjection] = closeRightProjection;
            calendarScheduleContent.Children.Remove(rightProjection);
            rightProjection = null;
            closeRightProjection = null;
            workspaceWidget.HideDaySchedule();
        }
        else CloseRightProjection();
        mediaRetracted = false;
        rightProjection = content;
        closeRightProjection = onClose;
        content.Margin = new Thickness(8,0,8,8);
        Grid.SetRow(content,1);
        calendarScheduleContent.Children.Add(content);
        calendarScheduleDate.Text = heading;
        calendarScheduleDate.Visibility = heading == null ? Visibility.Collapsed : Visibility.Visible;
        workspaceWidget.SetRightPaneTitle(title);
        workspaceWidget.ShowDaySchedule();
        RefreshHeaderPaneActiveState();
    }

    private void CloseWorkspaceRightPane()
    {
        if (rightProjection != null)
        {
            var closedMedia = rightProjection == mediaPlayerProjection;
            CloseRightProjection();
            if (closedMedia)
            {
                CloseWorkspaceVideoResults();
                trestleDataContext = null;
                Find<Panel>("TrestleProjection").Children.Clear();
            }
        }
        else CloseCalendarSchedule();
    }

    private void CloseRightProjection()
    {
        if (rightProjection == null) return;
        if (rightProjection == mediaPlayerProjection) mediaPlayerProjection = null;
        calendarScheduleContent.Children.Remove(rightProjection);
        calendarScheduleDate.Visibility = Visibility.Visible;
        rightProjection = null;
        var onClose = closeRightProjection;
        closeRightProjection = null;
        workspaceWidget.HideDaySchedule();
        if (onClose != null) onClose();
        RefreshHeaderPaneActiveState();
    }

    private VideoProjection rightVideo;

    private sealed class VideoProjection
    {
        internal Grid View;
        internal StackPanel Participants;
        internal Button Camera;
        internal TextBlock Status;
        internal Action<bool> SendCamera;
        internal bool WantsCamera;
        internal bool? LocalPortrait;
        internal readonly System.Windows.Threading.DispatcherTimer Expiry = new System.Windows.Threading.DispatcherTimer { Interval = TimeSpan.FromSeconds(2) };
        internal readonly Dictionary<string,DateTime> LastFrame = new Dictionary<string,DateTime>();
        internal readonly Dictionary<string,Image> Remote = new Dictionary<string,Image>();
    }

    private VideoProjection CreateAudioProjection(TextBlock status,Action<bool> sendCamera,params Button[] buttons)
    {
        var surface = new Grid();
        surface.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        surface.RowDefinitions.Add(new RowDefinition());
        var header = new StackPanel();
        surface.Children.Add(header);
        var liveStatus = new TextBlock { TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0,0,0,10) };
        liveStatus.SetBinding(TextBlock.TextProperty, new System.Windows.Data.Binding("Text") { Source = status });
        header.Children.Add(liveStatus);
        var controls = new WrapPanel();
        foreach (var button in buttons)
        {
            button.Margin = new Thickness(0,0,5,5);
            controls.Children.Add(button);
        }
        var view = new VideoProjection
        {
            View = surface, Participants = new StackPanel(),
            Status = new TextBlock { TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0,0,0,6) },
            SendCamera = sendCamera
        };
        view.Camera = StaffButton("Camera on", () =>
        {
            view.WantsCamera = !view.WantsCamera;
            view.Status.Text = view.WantsCamera ? "Starting camera…" : "";
            view.SendCamera(view.WantsCamera);
            return Task.FromResult(true);
        });
        view.Camera.Margin = new Thickness(0,0,5,5);
        controls.Children.Add(view.Camera);
        header.Children.Add(controls);
        header.Children.Add(view.Status);
        var scroll = new ScrollViewer { Content = view.Participants, VerticalScrollBarVisibility = ScrollBarVisibility.Auto };
        Grid.SetRow(scroll,1);
        surface.Children.Add(scroll);
        return view;
    }

    private void ShowVideoProjection(string title,string heading,VideoProjection view)
    {
        ShowRightProjection(title,heading,view.View,() =>
        {
            view.Expiry.Stop();
            if (rightVideo == view) rightVideo = null;
            if (view.WantsCamera) view.SendCamera(false);
        });
        rightVideo = view;
        view.Expiry.Tick += (sender,args) =>
        {
            var cutoff = DateTime.UtcNow.AddSeconds(-4);
            foreach (var id in view.LastFrame.Where(frame => frame.Value < cutoff).Select(frame => frame.Key).ToArray())
                RemoveVideoTile(view,id);
        };
        view.Expiry.Start();
    }

    private static void RemoveVideoTile(VideoProjection view,string id)
    {
        Image tile;
        if (view.Remote.TryGetValue(id,out tile)) view.Participants.Children.Remove(tile);
        view.Remote.Remove(id);
        view.LastFrame.Remove(id);
    }

    private bool RenderVideoEvent(Dictionary<string,object> data,string expectedPane)
    {
        var op = WorkHubApi.Text(data,"op");
        if (op != "video-frame" && op != "video-ended" && op != "camera" && op != "video-shape") return false;
        var view = rightVideo;
        if (view == null || !string.Equals(rightVideoPane,expectedPane,StringComparison.Ordinal)) return true;
        if (op == "video-shape")
        {
            if (view.WantsCamera)
            {
                view.LocalPortrait = WorkHubApi.Text(data,"kind") == "portrait";
                workspaceWidget.SetRightPaneVideoOrientation(view.LocalPortrait.Value);
            }
            return true;
        }
        if (op == "camera")
        {
            var kind = WorkHubApi.Text(data,"kind");
            view.WantsCamera = kind == "on";
            view.Camera.Content = view.WantsCamera ? "Camera off" : "Camera on";
            view.Status.Text = kind == "unavailable" ? "Camera unavailable." : view.WantsCamera ? "Camera is on." : "";
            if (!view.WantsCamera)
            {
                view.LocalPortrait = null;
                var remote = view.Remote.Values.Select(remoteTile => remoteTile.Source).OfType<System.Windows.Media.Imaging.BitmapSource>().FirstOrDefault();
                if (remote != null) workspaceWidget.SetRightPaneVideoOrientation(remote.PixelHeight > remote.PixelWidth);
            }
            if (kind == "unavailable") view.SendCamera(false);
            return true;
        }
        var id = WorkHubApi.Text(data,"id");
        Image tile;
        if (op == "video-ended")
        {
            RemoveVideoTile(view,id);
            return true;
        }
        var encoded = WorkHubApi.Text(data,"payload");
        if (encoded.Length == 0 || encoded.Length > 180000) return true;
        try
        {
            var bitmap = new System.Windows.Media.Imaging.BitmapImage();
            using (var frame = new System.IO.MemoryStream(Convert.FromBase64String(encoded)))
            {
                bitmap.BeginInit();
                bitmap.CacheOption = System.Windows.Media.Imaging.BitmapCacheOption.OnLoad;
                bitmap.StreamSource = frame;
                bitmap.EndInit();
                bitmap.Freeze();
            }
            if (!view.Remote.TryGetValue(id,out tile))
            {
                if (view.Remote.Count >= 12) return true;
                tile = new Image { Stretch = Stretch.Uniform, Margin = new Thickness(0,0,0,8) };
                AutomationProperties.SetName(tile,"Participant video");
                view.Participants.Children.Add(tile);
                view.Remote[id] = tile;
            }
            var portrait = bitmap.PixelHeight > bitmap.PixelWidth;
            tile.MaxHeight = portrait ? 340 : 230;
            tile.Source = bitmap;
            if (!view.LocalPortrait.HasValue && ReferenceEquals(view.Remote.Values.First(),tile))
                workspaceWidget.SetRightPaneVideoOrientation(portrait);
            view.LastFrame[id] = DateTime.UtcNow;
        }
        catch (FormatException) { }
        catch (NotSupportedException) { }
        return true;
    }

    private string rightVideoPane;

    private async Task ShowCallProjection()
    {
        await OpenTrestleBoard();
        if (nativeCallId == null) return;
        var mute = StaffButton("Mute / unmute", async () =>
        {
            if (nativeCallWorker == null || nativeCallWorker.HasExited) return;
            nativeCallMuted = !nativeCallMuted;
            await nativeCallWorker.StandardInput.WriteLineAsync(nativeCallMuted ? "{\"Op\":\"mute\",\"Muted\":true}" : "{\"Op\":\"mute\",\"Muted\":false}");
            commsStatus.Text = nativeCallMuted ? "Microphone muted." : "Microphone on.";
        });
        var view = CreateAudioProjection(commsStatus, enabled => SendCameraCommand(nativeCallWorker,enabled), mute, StaffButton("End call", EndNativeCall));
        view.Camera.IsEnabled = nativeCallWorker != null;
        rightVideoPane = "Call";
        ShowVideoProjection("Call",nativeCallName,view);
    }

    private async Task ShowMeetingProjection(MeetingAudio audio)
    {
        await OpenTrestleBoard();
        if (!ReferenceEquals(meetingAudio,audio) || audio.Leaving) return;
        var view = CreateAudioProjection(meetingAudioStatus, enabled => SendCameraCommand(audio.Worker,enabled),
            StaffButton("Mute / unmute", () => ChangeMeetingMute(audio.Token != null)),
            StaffButton("Leave meeting", LeaveMeetingAudio));
        rightVideoPane = "Meeting";
        ShowVideoProjection("Meeting",audio.Title,view);
    }

    private static void SendCameraCommand(System.Diagnostics.Process worker,bool enabled)
    {
        if (worker == null) return;
        try
        {
            if (worker.HasExited) return;
            worker.StandardInput.WriteLine(enabled ? "{\"op\":\"camera\",\"enabled\":true}" : "{\"op\":\"camera\",\"enabled\":false}");
            worker.StandardInput.Flush();
        }
        catch (InvalidOperationException) { }
        catch (System.IO.IOException) { }
    }

    private static void StopMediaProcess(System.Diagnostics.Process worker)
    {
        try
        {
            if (worker.HasExited) return;
            worker.StandardInput.WriteLine("{\"op\":\"quit\"}");
            worker.StandardInput.Close();
            if (!worker.WaitForExit(1000)) worker.Kill();
        }
        catch (InvalidOperationException) { }
        catch (System.IO.IOException) { }
        catch (System.ComponentModel.Win32Exception) { }
        finally { worker.Dispose(); }
    }

    private int videoSearchVersion;

    private void CloseWorkspaceVideoResults()
    {
        videoSearchVersion++;
        var host = Find<ContentControl>("WorkspaceVideoResults");
        var browser = host.Content as WebView2CompositionControl;
        host.Content = null;
        host.Visibility = Visibility.Collapsed;
        Find<FrameworkElement>("WorkspaceProjectionScroll").Visibility = Visibility.Visible;
        if (browser != null) browser.Dispose();
    }

    private void ShowWorkspaceVideoResults(FrameworkElement results)
    {
        var host = Find<ContentControl>("WorkspaceVideoResults");
        host.Content = results;
        host.Visibility = Visibility.Visible;
        Find<FrameworkElement>("WorkspaceProjectionScroll").Visibility = Visibility.Collapsed;
    }

    private async Task<object> OpenTrestleVideo(Dictionary<string, object> args)
    {
        Uri url;
        var link = WorkHubApi.Text(args,"url").Trim();
        var id = Uri.TryCreate(link,UriKind.Absolute,out url) ? YouTubeVideoId(url) : null;
        if (id != null)
        {
            await OpenTrestleBoard();
            return await PlayWorkspaceVideo(id);
        }

        var query = WorkHubApi.Text(args,"query").Trim();
        var creator = WorkHubApi.Text(args,"creator").Trim();
        var count = Math.Min(25,WorkHubApi.Number(args,"latestCount"));
        if (query.Length == 0) query = creator;
        if (query.Length == 0 || query.Length > 300 || creator.Length > 300)
            return new { ok = false, message = "Provide a YouTube video or a search topic." };

        CloseWorkspaceVideoResults();
        var version = videoSearchVersion;
        await OpenTrestleBoard();
        if (closed || version != videoSearchVersion) return new { ok = false, message = "The Workspace changed." };
        if (count > 0 && creator.Length > 0 && await ShowLatestYouTubeUploads(creator,count,version))
            return new { ok = true, message = "Listed the creator’s latest published uploads in the Workspace. Choose a video to play it in Media." };
        return await BrowseYouTubeResults(query,count > 0,version);
    }


    private static readonly string YouTubePlayerViewScript = @"(() => {
        if (location.origin !== 'https://www.youtube.com' || location.pathname !== '/watch') return;
        if (document.getElementById('vwin-youtube-player-layout')) return;
        const style = document.createElement('style');
        style.id = 'vwin-youtube-player-layout';
        style.textContent = [
            'html, body { margin: 0 !important; overflow: hidden !important; background: black !important; }',
            'ytd-app, ytd-app #content, ytd-page-manager, ytd-watch-flexy, ytd-watch-flexy #columns,',
            'ytd-watch-flexy #primary, ytd-watch-flexy #primary-inner, ytd-watch-flexy #full-bleed-container { background: black !important; }',
            'ytd-app { --yt-spec-base-background: black !important; --yt-spec-raised-background: black !important; }',
            'ytd-masthead, ytd-mini-guide-renderer, #guide, ytd-watch-flexy #secondary,',
            'ytd-watch-flexy #below, ytd-watch-flexy #chat-container { display:none !important; }',
            'ytd-app #content, ytd-app #page-manager { margin:0 !important; padding:0 !important; }',
            'ytd-watch-flexy #player { position:fixed !important; inset:0 !important; width:100vw !important; height:100vh !important; z-index:2000 !important; background:black !important; }',
            'ytd-watch-flexy #player-container-outer, ytd-watch-flexy #player-container-inner, ytd-watch-flexy #player-container,',
            'ytd-watch-flexy #ytd-player, ytd-watch-flexy #movie_player { width:100% !important; height:100% !important; max-width:none !important; max-height:none !important; }',
            'ytd-watch-flexy .html5-video-container { width:100% !important; height:100% !important; }',
            'ytd-watch-flexy video.html5-main-video { inset:0 !important; width:100% !important; height:100% !important; object-fit:contain !important; }'
        ].join('\n');
        document.head.appendChild(style);
        window.dispatchEvent(new Event('resize'));
    })()";

    private YouTubeMediaPane youtubeMedia;

    private sealed class YouTubeMediaPane
    {
        internal DockPanel View;
        internal Button Account;
        internal TextBlock PlayerError;
        internal ContentControl PlayerSlot;
        internal StackPanel Results;
        internal WebView2CompositionControl Player;
        internal int SearchVersion;
        internal Action<bool> LayoutPlayer;
        internal bool Fullscreen;
    }

    private async void OpenWorkspaceYouTubePane()
    {
        if (youtubeMedia == null) await PlayWorkspaceVideo(null);
        else ToggleMediaPane(youtubeMedia.View);
    }

    private YouTubeMediaPane CreateYouTubeMediaPane()
    {
        var pane = new YouTubeMediaPane { View = new DockPanel(), Results = new StackPanel() };
        var header = new StackPanel();
        var source = new DockPanel { Margin = new Thickness(0,0,0,8) };
        pane.Account = new Button { Content = "Connect YouTube", IsEnabled = false };
        pane.Account.SetResourceReference(FrameworkElement.StyleProperty,"GlassButton");
        DockPanel.SetDock(pane.Account,Dock.Right);
        source.Children.Add(pane.Account);
        var identity = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
        var mark = new Border { Width = 20, Height = 14, CornerRadius = new CornerRadius(4), Margin = new Thickness(0,0,6,0),
            Background = new SolidColorBrush(Color.FromRgb(255,0,51)) };
        mark.Child = new System.Windows.Shapes.Path { Fill = Brushes.White, HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center, Data = Geometry.Parse("M 0,0 L 6,3.5 L 0,7 Z") };
        identity.Children.Add(mark);
        identity.Children.Add(new TextBlock { Text = "YouTube", FontWeight = FontWeights.SemiBold, VerticalAlignment = VerticalAlignment.Center });
        source.Children.Add(identity);
        header.Children.Add(source);

        var searchRow = new DockPanel { Margin = new Thickness(0,0,0,8) };
        var submit = new Button { Content = "Search", Height = 32, Padding = new Thickness(13,4,13,4), Margin = new Thickness(5,0,0,0) };
        submit.SetResourceReference(FrameworkElement.StyleProperty,"GlassButton");
        DockPanel.SetDock(submit,Dock.Right);
        searchRow.Children.Add(submit);
        var query = new TextBox { ToolTip = "Search YouTube videos", Height = 32, MinHeight = 32,
            Padding = new Thickness(13,0,13,0), VerticalContentAlignment = VerticalAlignment.Center };
        query.SetResourceReference(FrameworkElement.StyleProperty,"GlassInput");
        ApplyButtonInputBackground(query);
        AutomationProperties.SetName(query,"Search YouTube videos");
        searchRow.Children.Add(query);
        submit.Click += async (sender,args) => await SearchYouTubeMedia(pane,query.Text);
        query.KeyDown += async (sender,args) =>
        {
            if (args.Key != System.Windows.Input.Key.Enter) return;
            args.Handled = true;
            await SearchYouTubeMedia(pane,query.Text);
        };
        header.Children.Add(searchRow);
        pane.PlayerSlot = new ContentControl { Height = 200, Margin = new Thickness(0,0,0,8),
            HorizontalContentAlignment = HorizontalAlignment.Stretch, VerticalContentAlignment = VerticalAlignment.Stretch,
            Visibility = Visibility.Collapsed };
        header.Children.Add(pane.PlayerSlot);
        pane.PlayerError = new TextBlock { TextWrapping = TextWrapping.Wrap, Visibility = Visibility.Collapsed };
        header.Children.Add(pane.PlayerError);
        DockPanel.SetDock(header,Dock.Top);
        pane.View.Children.Add(header);
        var resultsScroll = new ScrollViewer { Content = pane.Results, VerticalScrollBarVisibility = ScrollBarVisibility.Visible,
            HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled, Padding = new Thickness(0),
            BorderThickness = new Thickness(0), Margin = new Thickness(0,0,-8,0),
            HorizontalContentAlignment = HorizontalAlignment.Stretch };
        pane.View.Children.Add(resultsScroll);
        pane.LayoutPlayer = visible =>
        {
            if (pane.Fullscreen)
            {
                source.Visibility = searchRow.Visibility = resultsScroll.Visibility = Visibility.Collapsed;
                pane.PlayerSlot.Height = Math.Max(1,pane.View.ActualHeight);
                pane.PlayerSlot.Margin = new Thickness(0);
            }
            else
            {
                source.Visibility = searchRow.Visibility = resultsScroll.Visibility = Visibility.Visible;
                pane.PlayerSlot.Height = visible ? Math.Max(160,Math.Min(pane.View.ActualWidth * 9 / 16,
                    Math.Max(160,pane.View.ActualHeight * .65))) : 1;
                pane.PlayerSlot.Margin = visible ? new Thickness(0,0,0,8) : new Thickness(0);
            }
        };
        pane.View.SizeChanged += (sender,args) => pane.LayoutPlayer(pane.PlayerSlot.Opacity > 0);
        pane.View.PreviewKeyDown += async (sender,args) =>
        {
            if (args.Key == System.Windows.Input.Key.Escape && pane.Fullscreen && pane.Player != null &&
                pane.Player.CoreWebView2 != null)
            {
                await pane.Player.CoreWebView2.ExecuteScriptAsync("document.exitFullscreen?.()");
                pane.Fullscreen = false;
                pane.LayoutPlayer(true);
            }
        };
        ShowRightProjection("Media",null,pane.View,() =>
        {
            if (youtubeMedia == pane) youtubeMedia = null;
            if (pane.Player != null) pane.Player.Dispose();
        });
        pane.View.Margin = new Thickness(8,0,8,8);
        youtubeMedia = pane;
        RefreshHeaderPaneActiveState();
        return pane;
    }

    private static string ReadYouTubeSearchKey()
    {
        var configured = Environment.GetEnvironmentVariable("YOUTUBE_API_KEY");
        if (!string.IsNullOrWhiteSpace(configured)) return configured;
        var path = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "VWIN","Media","youtube-search.dat");
        try
        {
            var encrypted = System.IO.File.ReadAllBytes(path);
            var key = System.Security.Cryptography.ProtectedData.Unprotect(encrypted,null,
                System.Security.Cryptography.DataProtectionScope.CurrentUser);
            try { return System.Text.Encoding.UTF8.GetString(key); }
            finally { Array.Clear(key,0,key.Length); }
        }
        catch (System.IO.IOException) { return null; }
        catch (UnauthorizedAccessException) { return null; }
        catch (System.Security.Cryptography.CryptographicException) { return null; }
    }

    private async Task SearchYouTubeMedia(YouTubeMediaPane pane,string input)
    {
        var query = input.Trim();
        if (youtubeMedia != pane || query.Length == 0) return;
        var version = ++pane.SearchVersion;
        pane.Results.Children.Clear();
        var status = new TextBlock { TextWrapping = TextWrapping.Wrap };
        pane.Results.Children.Add(status);
        var key = ReadYouTubeSearchKey();
        if (string.IsNullOrWhiteSpace(key))
        {
            status.Text = "YouTube search is unavailable. V/WIN has no YouTube Data API key.";
            return;
        }
        status.Text = "Searching YouTube…";
        try
        {
            var url = "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=15&q=" + Uri.EscapeDataString(query);
            string json;
            using (var request = new System.Net.Http.HttpRequestMessage(System.Net.Http.HttpMethod.Get,url))
            {
                request.Headers.Add("X-Goog-Api-Key",key);
                using (var response = await YouTubeHttp.SendAsync(request))
                {
                    response.EnsureSuccessStatusCode();
                    json = await response.Content.ReadAsStringAsync();
                }
            }
            if (youtubeMedia != pane || pane.SearchVersion != version) return;
            var data = new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<Dictionary<string,object>>(json);
            foreach (var row in WorkHubApi.Rows(data,"items"))
            {
                var id = WorkHubApi.Text(ObjectField(row,"id"),"videoId");
                if (!IsYouTubeVideoId(id)) continue;
                var snippet = ObjectField(row,"snippet");
                var title = System.Net.WebUtility.HtmlDecode(WorkHubApi.Text(snippet,"title"));
                var channel = System.Net.WebUtility.HtmlDecode(WorkHubApi.Text(snippet,"channelTitle"));
                var result = StaffButton(title,async () => { await PlayWorkspaceVideo(id,true); });
                result.Content = new TextBlock { Text = string.IsNullOrEmpty(channel) ? title : title + "\n" + channel, TextWrapping = TextWrapping.Wrap };
                result.HorizontalContentAlignment = HorizontalAlignment.Left;
                result.HorizontalAlignment = HorizontalAlignment.Stretch;
                result.Padding = new Thickness(10,7,10,7);
                result.Margin = new Thickness(0,0,0,5);
                pane.Results.Children.Add(result);
            }
            if (pane.Results.Children.Count > 1) pane.Results.Children.Remove(status);
            else status.Text = "No videos found.";
        }
        catch (Exception error)
        {
            if (!(error is System.Net.Http.HttpRequestException || error is TaskCanceledException ||
                error is ArgumentException || error is InvalidOperationException)) throw;
            if (youtubeMedia == pane && pane.SearchVersion == version) status.Text = "YouTube search could not load results.";
        }
    }

    private async Task<object> PlayWorkspaceVideo(string id,bool fromMediaSearch = false)
    {
        var pane = youtubeMedia ?? CreateYouTubeMediaPane();
        var player = new WebView2CompositionControl { AllowExternalDrop = false, DefaultBackgroundColor = System.Drawing.Color.Black };
        if (pane.Player != null) pane.Player.Dispose();
        pane.Player = player;
        var content = pane.View;
        var status = pane.PlayerError;
        status.Visibility = Visibility.Collapsed;
        const string label = "Connect YouTube";
        var signIn = pane.Account;
        signIn.IsEnabled = false;
        signIn.Content = "Checking YouTube account…";
        if (pane.PlayerSlot.Tag is RoutedEventHandler) signIn.Click -= (RoutedEventHandler)pane.PlayerSlot.Tag;
        var showVideo = id != null;
        pane.LayoutPlayer(showVideo);
        pane.PlayerSlot.Opacity = showVideo ? 1 : 0;
        pane.PlayerSlot.Margin = showVideo ? new Thickness(0,0,0,8) : new Thickness(0);
        pane.PlayerSlot.Visibility = Visibility.Visible;
        pane.PlayerSlot.Content = player;
        if (showVideo && !fromMediaSearch) mediaPlayerProjection = content;
        else if (fromMediaSearch) mediaPlayerProjection = null;
        Func<bool> currentPlayer = () => youtubeMedia == pane && pane.Player == player;
        try
        {
            var environment = await YouTubeEnvironment();
            if (!currentPlayer()) return new { ok = false, message = "The media pane was closed." };
            await player.EnsureCoreWebView2Async(environment);
            if (!currentPlayer()) return new { ok = false, message = "The media pane was closed." };
            var browser = player.CoreWebView2;
            browser.Settings.AreHostObjectsAllowed = false;
            browser.ContainsFullScreenElementChanged += (sender,args) =>
            {
                if (!currentPlayer()) return;
                pane.Fullscreen = browser.ContainsFullScreenElement;
                pane.LayoutPlayer(showVideo);
            };
            const string playerPage = "https://vndrly.ai/vwin/youtube-player";
            var watchUrl = showVideo ? "https://www.youtube.com/watch?v=" + id + (fromMediaSearch ? "&autoplay=1" : "") : "https://www.youtube.com/";
            bool signedIn = false;
            Func<Uri,bool> isPlaybackPage = page => showVideo ? IsYouTubeWatchPage(page,id) : IsYouTubeSignInReturn(page) && page.AbsolutePath == "/";
            var signingIn = false;
            var useWatchPlayer = false;
            browser.AddWebResourceRequestedFilter(playerPage,Microsoft.Web.WebView2.Core.CoreWebView2WebResourceContext.Document);
            browser.WebResourceRequested += (sender,args) =>
            {
                if (args.Request.Uri != playerPage) return;
                var body = new System.IO.MemoryStream(System.Text.Encoding.UTF8.GetBytes(YouTubeSdkPage(id,fromMediaSearch)));
                args.Response = environment.CreateWebResourceResponse(body,200,"OK","Content-Type: text/html; charset=utf-8");
            };
            browser.WebMessageReceived += (sender,args) =>
            {
                if (!currentPlayer() || signingIn || args.Source != playerPage || browser.Source != playerPage) return;
                if (args.TryGetWebMessageAsString() != "player-unavailable") return;
                useWatchPlayer = true;
                browser.Navigate(watchUrl);
            };
            Action<string> setStatus = message =>
            {
                status.Text = message;
                status.Visibility = message.Length == 0 ? Visibility.Collapsed : Visibility.Visible;
            };
            Action returnToVideo = () =>
            {
                signingIn = false;
                signIn.Content = label;
                pane.LayoutPlayer(showVideo);
                pane.PlayerSlot.Opacity = showVideo ? 1 : 0;
                browser.Navigate(watchUrl);
            };
            RoutedEventHandler accountClick = async (sender,args) =>
            {
                if (signingIn)
                {
                    setStatus("");
                    returnToVideo();
                    return;
                }
                if (signedIn)
                {
                    signIn.IsEnabled = false;
                    try
                    {
                        foreach (var origin in new[] { "https://www.youtube.com/", "https://accounts.google.com/" })
                            foreach (var cookie in await browser.CookieManager.GetCookiesAsync(origin))
                            {
                                if (!currentPlayer()) return;
                                browser.CookieManager.DeleteCookie(cookie);
                            }
                        signedIn = false;
                        returnToVideo();
                    }
                    catch (InvalidOperationException) { if (currentPlayer()) setStatus("YouTube could not disconnect."); }
                    finally { if (currentPlayer()) signIn.IsEnabled = true; }
                    return;
                }
                signingIn = true;
                pane.PlayerSlot.Height = 360;
                pane.PlayerSlot.Opacity = 1;
                useWatchPlayer = false;
                signIn.Content = "Back to video";
                setStatus("");
                browser.Navigate("https://accounts.google.com/ServiceLogin?service=youtube&continue=" + Uri.EscapeDataString(watchUrl));
            };
            pane.PlayerSlot.Tag = accountClick;
            signIn.Click += accountClick;
            browser.NavigationStarting += (sender,args) =>
            {
                if (!signingIn && args.Uri == playerPage) return;
                Uri destination;
                if (Uri.TryCreate(args.Uri,UriKind.Absolute,out destination) &&
                    (isPlaybackPage(destination) || signingIn && IsGoogleYouTubeSignInPage(destination))) return;
                args.Cancel = true;
                if (signingIn) setStatus("The sign-in redirect was blocked. Use Back to video to return.");
            };
            browser.DOMContentLoaded += async (sender,args) =>
            {
                Uri current;
                if (!currentPlayer() || !Uri.TryCreate(browser.Source,UriKind.Absolute,out current) ||
                    !isPlaybackPage(current)) return;
                try { await browser.ExecuteScriptAsync(YouTubePlayerViewScript); }
                catch (InvalidOperationException) { }
            };
            browser.NavigationCompleted += async (sender,args) =>
            {
                if (!currentPlayer()) return;
                if (!args.IsSuccess)
                {
                    if (args.WebErrorStatus != Microsoft.Web.WebView2.Core.CoreWebView2WebErrorStatus.OperationCanceled)
                        setStatus(signingIn ? "Google sign-in could not load." : "YouTube could not load this video.");
                    return;
                }
                Uri current;
                if (!Uri.TryCreate(browser.Source,UriKind.Absolute,out current)) return;
                if (!isPlaybackPage(current))
                {
                    if (signingIn && IsYouTubeSignInReturn(current)) returnToVideo();
                    return;
                }
                signingIn = false;
                pane.LayoutPlayer(showVideo);
                pane.PlayerSlot.Opacity = showVideo ? 1 : 0;
                setStatus("");
                try
                {
                    await browser.ExecuteScriptAsync(YouTubePlayerViewScript);
                    const string accountStatus = @"(() => {
                        if (location.origin !== 'https://www.youtube.com') return null;
                        if (window.ytcfg?.get('LOGGED_IN') === true ||
                            document.querySelector('ytd-masthead #avatar-btn')) return true;
                        const signIn = document.querySelector('ytd-masthead a[href*=""accounts.google.com""],ytd-masthead a[href*=""ServiceLogin""]');
                        return signIn && window.ytcfg?.get('LOGGED_IN') === false ? false : null;
                    })()";
                    for (var attempt = 0; attempt < 20 && currentPlayer() && !signingIn; attempt++)
                    {
                        var accountState = await browser.ExecuteScriptAsync(accountStatus);
                        if (!currentPlayer() || signingIn) return;
                        if (accountState == "true" || accountState == "false" && attempt == 19)
                        {
                            signedIn = accountState == "true";
                            signIn.Content = signedIn ? "Disconnect YouTube" : label;
                            signIn.IsEnabled = true;
                            if (showVideo && !signedIn && !useWatchPlayer) browser.Navigate(playerPage);
                            return;
                        }
                        await Task.Delay(500);
                    }
                }
                catch (InvalidOperationException) { }
            };
            browser.NewWindowRequested += (sender,args) =>
            {
                args.Handled = true;
                Uri destination;
                if (signingIn && Uri.TryCreate(args.Uri,UriKind.Absolute,out destination) &&
                    IsGoogleYouTubeSignInPage(destination)) browser.Navigate(destination.AbsoluteUri);
            };
            browser.PermissionRequested += (sender,args) => args.State = Microsoft.Web.WebView2.Core.CoreWebView2PermissionState.Deny;
            signIn.IsEnabled = false;
            browser.Navigate(watchUrl);
            return new { ok = true, message = showVideo ? "Opened the selected video in Media." : "YouTube is open in Media." };
        }
        catch (Exception)
        {
            if (currentPlayer()) { status.Text = "The YouTube player could not load."; status.Visibility = Visibility.Visible; }
            return new { ok = false, message = "The YouTube media pane could not open." };
        }
    }

    private static string YouTubeSdkPage(string id,bool autoplay)
    {
        return @"<!doctype html><html><head><meta charset='utf-8'>
<meta name='referrer' content='strict-origin-when-cross-origin'>
<style>html,body,iframe{width:100%;height:100%;margin:0;border:0;background:#000;display:block}</style>
</head><body><iframe id='youtube' title='YouTube video player'
src='https://www.youtube.com/embed/" + id + (autoplay ? "?autoplay=1&amp;" : "?") + @"enablejsapi=1&amp;origin=https%3A%2F%2Fvndrly.ai&amp;playsinline=1'
allow='autoplay; encrypted-media; fullscreen; picture-in-picture' allowfullscreen></iframe>
<script>
let ready = false;
const unavailable = () => chrome.webview.postMessage('player-unavailable');
window.onYouTubeIframeAPIReady = () => {
    window.vwinYouTubePlayer = new YT.Player('youtube', {events:{
        onReady: () => { ready = true; },
        onError: unavailable
    }});
};
window.setTimeout(() => { if (!ready) unavailable(); }, 12000);
</script><script src='https://www.youtube.com/iframe_api' onerror='unavailable()'></script></body></html>";
    }

    private static bool IsYouTubeWatchPage(Uri address,string id)
    {
        return address.Host == "www.youtube.com" && address.AbsolutePath == "/watch" && YouTubeVideoId(address) == id;
    }

    private static bool IsGoogleYouTubeSignInPage(Uri address)
    {
        if (address.Scheme != "https" || !address.IsDefaultPort || address.UserInfo.Length != 0) return false;
        return address.Host == "accounts.google.com" || address.Host == "myaccount.google.com" ||
            address.Host == "accounts.youtube.com" || address.Host == "consent.youtube.com" ||
            address.Host == "consent.google.com" || IsAllowedVideoPage(address);
    }

    private static bool IsYouTubeSignInReturn(Uri address)
    {
        if (!IsAllowedVideoPage(address)) return false;
        var path = address.AbsolutePath;
        return path == "/" || path == "/watch";
    }


    private async Task<object> BrowseYouTubeResults(string query, bool exactUploadsUnavailable, int version)
    {
        if (closed || version != videoSearchVersion) return new { ok = false, message = "The Workspace changed." };
        var results = new WebView2CompositionControl { AllowExternalDrop = false, DefaultBackgroundColor = System.Drawing.Color.FromArgb(28,36,46) };
        ShowWorkspaceVideoResults(results);
        try
        {
            var environment = await YouTubeEnvironment();
            if (closed || version != videoSearchVersion) return new { ok = false, message = "The Workspace changed." };
            await results.EnsureCoreWebView2Async(environment);
            if (closed || version != videoSearchVersion) return new { ok = false, message = "The Workspace changed." };
            var browser = results.CoreWebView2;
            browser.Settings.AreHostObjectsAllowed = false;
            browser.PermissionRequested += (sender,args) => args.State = Microsoft.Web.WebView2.Core.CoreWebView2PermissionState.Deny;
            var search = "https://www.youtube.com/results?search_query=" + Uri.EscapeDataString(query);
            browser.NavigationStarting += async (sender,args) =>
            {
                Uri destination;
                if (!Uri.TryCreate(args.Uri,UriKind.Absolute,out destination) || !IsAllowedVideoPage(destination))
                {
                    args.Cancel = true;
                    return;
                }
                var selected = YouTubeVideoId(destination);
                if (selected == null) return;
                args.Cancel = true;
                if (version == videoSearchVersion && args.IsUserInitiated) await PlayWorkspaceVideo(selected);
            };
            browser.SourceChanged += async (sender,args) =>
            {
                Uri destination;
                if (args.IsNewDocument || version != videoSearchVersion || !Uri.TryCreate(browser.Source,UriKind.Absolute,out destination)) return;
                var selected = YouTubeVideoId(destination);
                if (selected == null) return;
                if (browser.CanGoBack) browser.GoBack();
                else browser.Navigate(search);
                await PlayWorkspaceVideo(selected);
            };
            browser.NewWindowRequested += async (sender,args) =>
            {
                args.Handled = true;
                Uri destination;
                if (!args.IsUserInitiated || version != videoSearchVersion || !Uri.TryCreate(args.Uri,UriKind.Absolute,out destination)) return;
                var selected = YouTubeVideoId(destination);
                if (selected != null) await PlayWorkspaceVideo(selected);
            };
            browser.Navigate(search);
            return new { ok = true, message = exactUploadsUnavailable
                ? "YouTube results are in the Workspace. I couldn’t verify the creator’s exact latest uploads."
                : "YouTube results are in the Workspace. Choose a video to open it in Media." };
        }
        catch (Exception)
        {
            if (version == videoSearchVersion) CloseWorkspaceVideoResults();
            return new { ok = false, message = "YouTube results could not open in the Workspace." };
        }
    }

    private static Task<Microsoft.Web.WebView2.Core.CoreWebView2Environment> YouTubeEnvironment()
    {
        var profile = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"VWIN","Media");
        return Microsoft.Web.WebView2.Core.CoreWebView2Environment.CreateAsync(null,profile);
    }

    private static string YouTubeVideoId(Uri url)
    {
        if (!IsAllowedVideoPage(url)) return null;
        var parts = url.AbsolutePath.Split(new[] { '/' },StringSplitOptions.RemoveEmptyEntries);
        var id = url.Host == "youtu.be" && parts.Length == 1 ? parts[0] :
            url.AbsolutePath == "/watch" ? System.Web.HttpUtility.ParseQueryString(url.Query)["v"] :
            parts.Length == 2 && (parts[0] == "shorts" || parts[0] == "live" || parts[0] == "embed") ? parts[1] : null;
        return IsYouTubeVideoId(id) ? id : null;
    }

    private static readonly System.Net.Http.HttpClient YouTubeHttp = new System.Net.Http.HttpClient
    {
        Timeout = TimeSpan.FromSeconds(12)
    };

    private async Task<bool> ShowLatestYouTubeUploads(string creator,int count,int version)
    {
        try
        {
            var channelId = await ResolveYouTubeChannel(creator);
            if (channelId == null || version != videoSearchVersion) return false;

            // YouTube publishes its public channel updates as Atom.
            var xml = await YouTubeHttp.GetStringAsync("https://www.youtube.com/feeds/videos.xml?channel_id=" + channelId);
            var feed = new System.Xml.XmlDocument { XmlResolver = null };
            feed.LoadXml(xml);
            var namespaces = new System.Xml.XmlNamespaceManager(feed.NameTable);
            namespaces.AddNamespace("atom","http://www.w3.org/2005/Atom");
            namespaces.AddNamespace("yt","http://www.youtube.com/xml/schemas/2015");
            var channel = feed.SelectSingleNode("/atom:feed/atom:title",namespaces);
            var uploads = feed.SelectNodes("/atom:feed/atom:entry",namespaces).Cast<System.Xml.XmlNode>()
                .Where(entry => entry.SelectSingleNode("yt:videoId",namespaces) != null && entry.SelectSingleNode("atom:title",namespaces) != null && entry.SelectSingleNode("atom:published",namespaces) != null)
                .Select(entry => new
                {
                    Id = entry.SelectSingleNode("yt:videoId",namespaces).InnerText,
                    Title = entry.SelectSingleNode("atom:title",namespaces).InnerText,
                    Published = DateTimeOffset.Parse(entry.SelectSingleNode("atom:published",namespaces).InnerText,CultureInfo.InvariantCulture)
                })
                .Where(entry => IsYouTubeVideoId(entry.Id) && entry.Published <= DateTimeOffset.UtcNow)
                .OrderByDescending(entry => entry.Published).Take(count).ToArray();
            if (uploads.Length != count || channel == null || closed || version != videoSearchVersion) return false;

            var list = new StackPanel();
            list.Children.Add(new TextBlock { Text = channel.InnerText + " · Latest " + uploads.Length + " on YouTube",
                FontWeight = FontWeights.SemiBold, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0,0,0,8) });
            foreach (var upload in uploads)
            {
                var row = StaffButton(upload.Title, async () => { await PlayWorkspaceVideo(upload.Id); });
                row.HorizontalContentAlignment = HorizontalAlignment.Left;
                row.Content = new TextBlock { Text = upload.Title + "\n" + upload.Published.ToLocalTime().ToString("MMM d, yyyy"),
                    TextWrapping = TextWrapping.Wrap };
                AutomationProperties.SetName(row,upload.Title);
                row.Margin = new Thickness(0,0,0,6);
                list.Children.Add(row);
            }
            ShowWorkspaceVideoResults(new ScrollViewer { Content = list, VerticalScrollBarVisibility = ScrollBarVisibility.Auto });
            return true;
        }
        catch (System.Net.Http.HttpRequestException) { return false; }
        catch (TaskCanceledException) { return false; }
        catch (FormatException) { return false; }
        catch (System.Xml.XmlException) { return false; }
        catch (InvalidOperationException) { return false; }
    }

    private static async Task<string> ResolveYouTubeChannel(string creator)
    {
        Uri channelUrl;
        if (Uri.TryCreate(creator,UriKind.Absolute,out channelUrl) && IsAllowedVideoPage(channelUrl))
        {
            var segments = channelUrl.AbsolutePath.Split(new[] { '/' },StringSplitOptions.RemoveEmptyEntries);
            if (segments.Length >= 2 && segments[0] == "channel" && IsYouTubeChannelId(segments[1])) return segments[1];
            if (segments.Length >= 1 && segments[0].StartsWith("@",StringComparison.Ordinal))
                creator = Uri.UnescapeDataString(segments[0]);
        }
        if (IsYouTubeChannelId(creator)) return creator;
        var key = ReadYouTubeSearchKey();
        if (string.IsNullOrWhiteSpace(key)) return null;
        var byHandle = creator.StartsWith("@",StringComparison.Ordinal);
        var endpoint = byHandle ? "channels?part=id&forHandle=" : "search?part=snippet&type=channel&maxResults=10&q=";
        var url = "https://www.googleapis.com/youtube/v3/" + endpoint + Uri.EscapeDataString(creator);
        using (var request = new System.Net.Http.HttpRequestMessage(System.Net.Http.HttpMethod.Get,url))
        {
            request.Headers.Add("X-Goog-Api-Key",key);
            using (var response = await YouTubeHttp.SendAsync(request))
            {
                response.EnsureSuccessStatusCode();
                var json = new System.Web.Script.Serialization.JavaScriptSerializer();
                var data = json.Deserialize<Dictionary<string,object>>(await response.Content.ReadAsStringAsync());
                var ids = WorkHubApi.Rows(data,"items").Where(row => byHandle ||
                    string.Equals(WorkHubApi.Text(ObjectField(row,"snippet"),"title"),creator,StringComparison.OrdinalIgnoreCase))
                    .Select(row => byHandle ? WorkHubApi.Text(row,"id") : WorkHubApi.Text(ObjectField(row,"id"),"channelId"))
                    .Where(IsYouTubeChannelId).Distinct().ToArray();
                return ids.Length == 1 ? ids[0] : null;
            }
        }
    }

    private static bool IsYouTubeChannelId(string id)
    {
        return id != null && System.Text.RegularExpressions.Regex.IsMatch(id,@"\AUC[A-Za-z0-9_-]{22}\z");
    }

    private static bool IsYouTubeVideoId(string id)
    {
        return id != null && System.Text.RegularExpressions.Regex.IsMatch(id,@"\A[A-Za-z0-9_-]{11}\z");
    }
    private static bool IsAllowedVideoPage(Uri url)
    {
        return url.Scheme == "https" && url.IsDefaultPort && url.UserInfo.Length == 0 &&
            (url.Host == "www.youtube.com" || url.Host == "youtube.com" || url.Host == "m.youtube.com" || url.Host == "youtu.be");
    }
}


