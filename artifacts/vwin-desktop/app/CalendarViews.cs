using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;

internal sealed partial class WorkHubDesk
{
    private sealed class CalendarCell
    {
        public DateTime Date;
        public CalendarEntry[] Entries;
        public StackPanel Content;
        public Button Button;
    }

    private readonly UniformGrid calendarWeekdays, calendarDates;
    private readonly FrameworkElement calendarOverview, calendarWorkspaceFrame;
    private readonly Panel calendarItems;
    private readonly FrameworkElement calendarPager, calendarDayArea;
    private readonly TextBlock calendarPage;
    private readonly Button previousCalendarPage, nextCalendarPage, calendarWeek, calendarMonth;
    private readonly ColumnDefinition calendarScheduleColumn;
    private readonly Grid calendarScheduleContent;
    private readonly GlassWidget workspaceWidget;
    private readonly TextBlock calendarScheduleDate;
    private readonly FrameworkElement[] calendarOnlyControls;
    private DateTime? scheduleDate;
    private CalendarEntry[] scheduleEntries;
    private readonly List<CalendarCell> visibleCalendarCells = new List<CalendarCell>();
    private List<CalendarEntry> displayedEntries;
    private int dayOffset, dayPageSize, previewLimit = -1;
    private bool compactCells, compactCalendarControls;

    private void LayoutCalendarControls()
    {
        var shortCalendar = calendarBody.IsVisible && window.ActualHeight < 400;
        calendarWorkspaceFrame.Margin = shortCalendar ? new Thickness(18, 47, 18, 16) : new Thickness(18, 57, 18, 22);
        deskStatus.TextWrapping = shortCalendar ? TextWrapping.NoWrap : TextWrapping.Wrap;
        deskStatus.TextTrimming = shortCalendar ? TextTrimming.CharacterEllipsis : TextTrimming.None;
        deskStatus.Margin = shortCalendar ? new Thickness(0, 2, 0, 2) : new Thickness(0, 6, 0, 5);
        var compact = calendarPanel.ActualWidth < 410 || window.ActualHeight < 415;
        if (compact == compactCalendarControls) return;
        compactCalendarControls = compact;
        var buttons = ((Panel)calendarNavigation).Children.OfType<Button>();
        foreach (var button in buttons)
        {
            if (compact)
            {
                button.MinHeight = 25;
                button.Padding = new Thickness(7, 2, 7, 2);
                button.FontSize = 12;
            }
            else
            {
                button.ClearValue(FrameworkElement.MinHeightProperty);
                button.ClearValue(Control.PaddingProperty);
                button.ClearValue(Control.FontSizeProperty);
            }
        }
        Find<Button>("PreviousDay").Content = compact ? "‹" : "Previous";
        Find<Button>("NextDay").Content = compact ? "›" : "Next";
        dayPicker.Width = compact ? 104 : 128;
        dayPicker.MinHeight = compact ? 30 : 36;
        calendarNavigation.Margin = new Thickness(0, 0, 0, compact ? 3 : 8);
        calendarHeading.FontSize = compact ? 14 : 17;
        foreach (var heading in calendarWeekdays.Children.OfType<TextBlock>())
            StyleCalendarWeekday(heading);
        previewLimit = -1;
        LayoutCalendarGrid();
    }

    private void StyleCalendarWeekday(TextBlock heading)
    {
        heading.FontSize = compactCalendarControls ? 11 : 14;
        heading.Margin = new Thickness(3, 0, 0, compactCalendarControls ? 2 : 4);
    }

    private Task SwitchCalendarView(CalendarView view)
    {
        return LoadCalendar(new CalendarRange(displayedRange.Anchor, view));
    }

    private void RenderCalendar(CalendarRange range, List<CalendarEntry> entries)
    {
        CloseCalendarSchedule();
        displayedEntries = entries;
        dayOffset = 0;
        var day = range.View == CalendarView.Day;
        calendarItems.Children.Clear();
        calendarDayArea.Visibility = day ? Visibility.Visible : Visibility.Collapsed;
        calendarOverview.Visibility = day ? Visibility.Collapsed : Visibility.Visible;
        calendarPager.Visibility = Visibility.Collapsed;
        visibleCalendarCells.Clear();
        calendarWeekdays.Children.Clear();
        calendarDates.Children.Clear();
        previewLimit = -1;

        foreach (var control in new[] { calendarWeek, calendarMonth })
        {
            var selected = (range.View == CalendarView.Month ? calendarMonth : range.View == CalendarView.Week ? calendarWeek : null) == control;
            if (selected) control.SetResourceReference(Control.BackgroundProperty, "SelectionBrush");
            else control.ClearValue(Control.BackgroundProperty);
            AutomationProperties.SetItemStatus(control, selected ? "Selected" : "");
        }

        if (day)
        {
            LayoutCalendarDay();
            return;
        }

        foreach (var heading in System.Globalization.CultureInfo.CurrentCulture.DateTimeFormat.AbbreviatedDayNames)
        {
            var label = new TextBlock { Text = heading, FontWeight = FontWeights.SemiBold, TextTrimming = TextTrimming.CharacterEllipsis };
            StyleCalendarWeekday(label);
            calendarWeekdays.Children.Add(label);
        }

        var month = range.View == CalendarView.Month;
        var first = month ? range.Start.AddDays(-(int)range.Start.DayOfWeek) : range.Start;
        var rows = month ? (int)Math.Ceiling((range.End - first).TotalDays / 7) : 1;
        calendarDates.Rows = rows;
        for (var offset = 0; offset < rows * 7; offset++)
        {
            var date = first.AddDays(offset);
            if (date < range.Start || date >= range.End)
            {
                calendarDates.Children.Add(new Border());
                continue;
            }
            var cell = BuildCalendarCell(date, entries.Where(entry => entry.OccursOn(date)).ToArray());
            visibleCalendarCells.Add(cell);
            calendarDates.Children.Add(cell.Button);
        }
        LayoutCalendarGrid();
    }

    private void LayoutCalendarGrid()
    {
        if (visibleCalendarCells.Count == 0 || !calendarOverview.IsVisible)
            return;
        var cellHeight = calendarDates.ActualHeight / calendarDates.Rows;
        var cellWidth = calendarDates.ActualWidth / calendarDates.Columns;
        var compact = cellHeight < 52 || cellWidth < 64;
        var limit = cellWidth < 53 ? 0 : Math.Max(0, (int)((cellHeight - 42) / 22));
        if (displayedRange.View == CalendarView.Month)
            limit = Math.Min(3, limit);
        if (limit == previewLimit && compact == compactCells)
            return;
        previewLimit = limit;
        compactCells = compact;
        foreach (var cell in visibleCalendarCells)
            RenderCalendarCell(cell);
    }

    private CalendarCell BuildCalendarCell(DateTime date, CalendarEntry[] entries)
    {
        var contents = new StackPanel { ClipToBounds = true };
        var cell = new Button { Content = contents, HorizontalContentAlignment = HorizontalAlignment.Stretch,
            VerticalContentAlignment = VerticalAlignment.Top, ClipToBounds = true,
            ToolTip = date.ToString("dddd, MMMM d") + " · " + entries.Length + (entries.Length == 1 ? " item" : " items") };
        cell.Style = (Style)window.FindResource("CalendarCell");
        AutomationProperties.SetName(cell, "Open " + date.ToString("dddd, MMMM d, yyyy"));
        if (date == DateTime.Today) cell.SetResourceReference(Control.BorderBrushProperty, "ControlFocusBrush");
        cell.Click += (sender, args) => OpenCalendarSchedule(date, entries);
        return new CalendarCell { Date = date, Entries = entries, Content = contents, Button = cell };
    }

    private void RenderCalendarCell(CalendarCell cell)
    {
        var month = displayedRange.View == CalendarView.Month;
        var contents = cell.Content;
        contents.Children.Clear();
        cell.Button.Padding = compactCells ? new Thickness(2, 0, 2, 0) : new Thickness(6, 4, 6, 4);
        cell.Button.Margin = new Thickness(0, 0, compactCells ? 2 : 4, compactCells ? 1 : 4);
        var header = month || compactCells ? cell.Date.Day.ToString() : cell.Date.ToString("MMM d");
        if (previewLimit == 0 && cell.Entries.Length > 0)
            header += " · " + cell.Entries.Length;
        contents.Children.Add(new TextBlock { Text = header, TextTrimming = TextTrimming.CharacterEllipsis,
            FontSize = compactCells ? 10 : 13, FontWeight = FontWeights.SemiBold,
            Margin = new Thickness(0, 0, 0, previewLimit == 0 ? 0 : 3) });

        foreach (var entry in cell.Entries.Take(previewLimit))
        {
            var text = month ? entry.Title : (entry.LocalStart.Date == cell.Date ? entry.LocalStart.ToString("h:mm tt") : "Continues") + " · " + entry.Title;
            contents.Children.Add(new Border { Child = new TextBlock { Text = text, TextTrimming = TextTrimming.CharacterEllipsis,
                FontSize = 11, LineHeight = 14 }, CornerRadius = new CornerRadius(5),
                Background = CalendarPreviewBrush, Padding = new Thickness(4, 2, 4, 2), Margin = new Thickness(0, 0, 0, 3) });
        }
        if (previewLimit > 0 && cell.Entries.Length > previewLimit)
            contents.Children.Add(new TextBlock { Text = "+" + (cell.Entries.Length - previewLimit) + " more",
                FontSize = 11, TextTrimming = TextTrimming.CharacterEllipsis });
    }

    private string[] lastCalendarDigest;
    private DateTime calendarDigestMonth, nextCalendarCheck;
    private bool calendarChanged, checkingCalendar;

    private async Task CheckCalendarChanges()
    {
        var session = desktopSession;
        var now = DateTime.UtcNow;
        if (session == null || checkingCalendar || closed || now < nextCalendarCheck) return;
        nextCalendarCheck = now.AddMinutes(1);
        checkingCalendar = true;
        var range = new CalendarRange(DateTime.Today, CalendarView.Month);
        try
        {
            var response = await api.Calendar(range.Start, range.Start.AddMonths(3));
            if (closed || !ReferenceEquals(session, desktopSession)) return;
            var digest = CalendarDigest(response);
            if (lastCalendarDigest != null && calendarDigestMonth == range.Start && !lastCalendarDigest.SequenceEqual(digest))
            {
                calendarChanged = !calendarBody.IsVisible || StaffingIsOpen || WebWorkspaceOpen;
                if (calendarChanged && headerCalendarShortcut.IsVisible) PulseUnreadControl(headerCalendarShortcut);
            }
            lastCalendarDigest = digest;
            calendarDigestMonth = range.Start;
            UpdateCalendarNotice();
        }
        catch (System.Net.Http.HttpRequestException) { }
        catch (WorkHubRequestException) { }
        catch (TaskCanceledException) { }
        catch (InvalidOperationException) { }
        finally { checkingCalendar = false; }
    }

    private static string[] CalendarDigest(Dictionary<string,object> response)
    {
        var fingerprints = new List<string>();
        foreach (var kind in new[] { "shifts", "tasks", "meetings" })
        {
            if (!(WorkHubApi.Get(response, kind) is System.Collections.IList))
                throw new InvalidOperationException("Calendar summary did not include " + kind + ".");
            foreach (var row in WorkHubApi.Rows(response, kind))
            {
                var item = ObjectField(row, "item");
                if (item == null) continue;
                var occurrence = ObjectField(item, "occurrence") ?? item;
                var meeting = ObjectField(item, "meeting") ?? item;
                var fields = new[] { "id", "startsAt", "endsAt", "dueAt", "status", "location" };
                var fingerprint = fields.Select(key => Convert.ToString(WorkHubApi.Get(occurrence,key),System.Globalization.CultureInfo.InvariantCulture));
                fingerprints.Add(string.Join("\u001f", new[] { kind, WorkHubApi.Text(meeting,"title") }.Concat(fingerprint)));
            }
        }
        return fingerprints.OrderBy(value => value,StringComparer.Ordinal).ToArray();
    }

    private void UpdateCalendarNotice()
    {
        AutomationProperties.SetItemStatus(headerCalendarShortcut, calendarChanged ? "Calendar changed" : "");
    }

    private void ResetCalendarNotice()
    {
        lastCalendarDigest = null;
        nextCalendarCheck = DateTime.MinValue;
        calendarChanged = false;
        UpdateCalendarNotice();
    }

    private bool CanOpenAdminWorkspace()
    {
        var vendorRole = WorkHubApi.Text(desktopSession, "vendorRole");
        if (WorkHubApi.Text(desktopSession, "role") == "admin" || vendorRole == "office" || vendorRole == "both")
            return true;
        var activeId = WorkHubApi.Number(desktopSession, "activeMembershipId");
        return activeId > 0 && WorkHubApi.Rows(desktopSession, "availableMemberships").Any(membership =>
            WorkHubApi.Number(membership, "id") == activeId && WorkHubApi.Text(membership, "role") == "admin");
    }

    private void UpdateWorkspaceShortcuts()
    {
        var overlay = StaffingIsOpen || WebWorkspaceOpen || AdminIsOpen;
        // Transparent embedded pages show the window backdrop, not covered native content.
        foreach (var covered in new FrameworkElement[] { Find<FrameworkElement>("TrestleBoard"), calendarBody, gateMapBody, gateControls, communicationsPanel })
            covered.Opacity = WebWorkspaceOpen ? 0 : 1;
        var trestle = Find<FrameworkElement>("TrestleBoard").Visibility == Visibility.Visible;
        Find<Button>("CloseEmbeddedWorkspace").Visibility = overlay || !trestle ? Visibility.Visible : Visibility.Collapsed;
        var calendarActive = !overlay && calendarBody.Visibility == Visibility.Visible;
        var communicationsActive = !overlay && communicationsPanel.Visibility == Visibility.Visible;
        foreach (var control in calendarOnlyControls)
            control.Visibility = calendarActive ? Visibility.Visible : Visibility.Collapsed;
        var area = CurrentPagesArea();
        var inAdmin = area == "Admin";
        var inGate = area == "Gate";
        gateWorkspaceShortcut.Visibility = inGate ? Visibility.Collapsed : Visibility.Visible;
        gateWorkHubShortcut.Visibility = inGate ? Visibility.Visible : Visibility.Collapsed;
        headerCalendarShortcut.Visibility = calendarActive || communicationsActive ? Visibility.Collapsed : Visibility.Visible;
        officeWorkspaceShortcut.Content = inAdmin ? "Work Hub" : "Admin";
        officeWorkspaceShortcut.Visibility = inAdmin || CanOpenAdminWorkspace() ? Visibility.Visible : Visibility.Collapsed;
        workHubPages.Content = (area == "Gate" ? "Site Security" : area) + " pages ▾";
        AutomationProperties.SetName(workHubPages, (area == "Gate" ? "Site Security" : area) + " pages");
        workHubPages.Visibility = string.IsNullOrEmpty(area) ? Visibility.Collapsed : Visibility.Visible;
        if (!calendarActive) CloseCalendarSchedule();
    }

    private void OpenCalendarSchedule(DateTime date, CalendarEntry[] entries)
    {
        CloseRightProjection();
        workspaceWidget.SetRightPaneTitle("Day schedule");
        scheduleDate = date;
        scheduleEntries = entries;
        choosingDate = true;
        dayPicker.SelectedDate = date;
        choosingDate = false;
        dayOffset = 0;
        calendarItems.Children.Clear();
        calendarScheduleDate.Text = date.ToString("ddd, MMM d, yyyy");
        if (calendarDayArea.Parent != calendarScheduleContent)
        {
            ((Grid)calendarBody).Children.Remove(calendarDayArea);
            calendarScheduleContent.Children.Add(calendarDayArea);
        }
        calendarDayArea.Margin = new Thickness(8, 0, 6, 6);
        calendarDayArea.Visibility = Visibility.Visible;
        workspaceWidget.ShowDaySchedule();
        UpdateCalendarSelection();
        LayoutCalendarDay();
    }

    private void CloseCalendarSchedule()
    {
        if (!scheduleDate.HasValue) return;
        scheduleDate = null;
        scheduleEntries = null;
        workspaceWidget.HideDaySchedule();
        calendarDayArea.Visibility = Visibility.Collapsed;
        calendarScheduleContent.Children.Remove(calendarDayArea);
        ((Grid)calendarBody).Children.Add(calendarDayArea);
        calendarDayArea.Margin = new Thickness(0);
        calendarItems.Children.Clear();
        calendarPager.Visibility = Visibility.Collapsed;
        UpdateCalendarSelection();
    }

    private void UpdateCalendarSelection()
    {
        foreach (var cell in visibleCalendarCells)
        {
            if (cell.Date == scheduleDate)
                cell.Button.SetResourceReference(Control.BackgroundProperty, "SelectionBrush");
            else
                cell.Button.ClearValue(Control.BackgroundProperty);
            AutomationProperties.SetItemStatus(cell.Button, cell.Date == scheduleDate ? "Selected" : "");
        }
    }

    private static readonly Brush CalendarPreviewBrush = new SolidColorBrush(Color.FromArgb(170, 23, 39, 61));
    private const int DayEntryHeight = 47;

    private void LayoutCalendarDay()
    {
        var entries = scheduleEntries ?? (displayedRange.View == CalendarView.Day && displayedEntries != null ? displayedEntries.ToArray() : null);
        if (entries == null || !calendarItems.IsVisible)
            return;
        // Reserve a small footer only when the list needs pages. Use the whole
        // day panel height so showing the footer cannot change the page size.
        var available = calendarDayArea.ActualHeight;
        var fullPage = Math.Max(1, (int)(available / DayEntryHeight));
        var paged = entries.Length > fullPage;
        var capacity = paged ? Math.Max(1, (int)((available - 37) / DayEntryHeight)) : fullPage;
        var newOffset = Math.Min(dayOffset / capacity, Math.Max(0, (entries.Length - 1) / capacity)) * capacity;
        if (capacity == dayPageSize && newOffset == dayOffset && calendarItems.Children.Count > 0)
            return;
        dayOffset = newOffset;
        dayPageSize = capacity;
        calendarItems.Children.Clear();
        if (scheduleDate.HasValue && entries.Length == 0)
            calendarItems.Children.Add(new TextBlock { Text = "No calendar items.", TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 4, 0, 0) });
        foreach (var entry in entries.Skip(dayOffset).Take(capacity))
        {
            var content = new StackPanel();
            content.Children.Add(new TextBlock { Text = entry.Title, TextTrimming = TextTrimming.CharacterEllipsis, FontWeight = FontWeights.SemiBold });
            content.Children.Add(new TextBlock { Text = entry.When, TextTrimming = TextTrimming.CharacterEllipsis, FontSize = 11 });
            var card = new Button { Content = content, Height = DayEntryHeight - 3, Padding = new Thickness(8, 3, 8, 3),
                Margin = new Thickness(0, 0, 0, 3), HorizontalContentAlignment = HorizontalAlignment.Stretch,
                VerticalContentAlignment = VerticalAlignment.Center, Style = (Style)window.FindResource("CalendarCell") };
            AutomationProperties.SetName(card, entry.Title);
            card.Click += (sender, args) => ShowCalendarDetails(entry);
            calendarItems.Children.Add(card);
        }
        calendarPager.Visibility = paged ? Visibility.Visible : Visibility.Collapsed;
        calendarPage.Text = (dayOffset + 1) + "–" + Math.Min(dayOffset + capacity, entries.Length) + " of " + entries.Length;
        previousCalendarPage.IsEnabled = dayOffset > 0;
        nextCalendarPage.IsEnabled = dayOffset + capacity < entries.Length;
    }

    private void StepCalendarPage(int direction)
    {
        dayOffset += dayPageSize * direction;
        calendarItems.Children.Clear();
        LayoutCalendarDay();
    }

    private void ShowCalendarDetails(CalendarEntry entry)
    {
        var text = new TextBlock { Text = entry.Title + "\n" + entry.When + "\n\n" + entry.Details,
            TextWrapping = TextWrapping.Wrap, Foreground = Brushes.White };
        var card = new Border { Background = new SolidColorBrush(Color.FromRgb(24, 36, 52)), CornerRadius = new CornerRadius(12),
            Padding = new Thickness(12), Width = Math.Min(420, Math.Max(220, calendarBody.ActualWidth - 16)), Child = text };
        var popup = new Popup { PlacementTarget = calendarBody, Placement = PlacementMode.Center, StaysOpen = false,
            AllowsTransparency = true, Child = card };
        popup.IsOpen = true;
    }
}

