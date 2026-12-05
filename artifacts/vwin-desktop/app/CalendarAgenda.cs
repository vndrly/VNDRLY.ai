using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.RegularExpressions;

internal enum CalendarView { Day, Week, Month }

internal sealed class CalendarRange
{
    public readonly DateTime Anchor;
    public readonly DateTime Start;
    public readonly DateTime End;
    public readonly CalendarView View;

    public CalendarRange(DateTime date, CalendarView view = CalendarView.Day)
    {
        Anchor = date.Date;
        View = view;
        Start = view == CalendarView.Month ? Anchor.AddDays(1 - Anchor.Day)
            : view == CalendarView.Week ? Anchor.AddDays(-(int)Anchor.DayOfWeek) : Anchor;
        End = view == CalendarView.Month ? Start.AddMonths(1) : Start.AddDays(view == CalendarView.Week ? 7 : 1);
    }

    public CalendarRange Step(int amount)
    {
        return new CalendarRange(View == CalendarView.Month ? Anchor.AddMonths(amount)
            : Anchor.AddDays(View == CalendarView.Week ? amount * 7 : amount), View);
    }

    public string Heading
    {
        get
        {
            if (View == CalendarView.Month) return Start.ToString("MMMM yyyy");
            if (View == CalendarView.Day) return Start.ToString("dddd, MMMM d, yyyy");
            var last = End.AddDays(-1);
            return Start.ToString(Start.Year == last.Year ? "MMM d" : "MMM d, yyyy") + " – " + last.ToString("MMM d, yyyy");
        }
    }

    public static CalendarRange FromRequest(string request, DateTime today, DateTime? selected = null)
    {
        var text = request.ToLowerInvariant().Replace('’', '\'').Trim().TrimEnd('?', '!', '.');
        if (Regex.IsMatch(text, @"\b(add|create|move|reschedule|schedule a|cancel|delete|book|invite|change|send|edit|update|remove|set up)\b"))
            return null;
        var viewName = Regex.Match(text, @"\b(day|daily|week|weekly|month|monthly)\s+(?:calendar\s+)?view\b");
        var calendarWords = Regex.IsMatch(text, @"\b(calendar|agenda|schedule|events)\b|^(what(?:'s| is) on|what do i have)\b");
        var dateNavigation = Regex.IsMatch(text, @"^(?:(?:please |let me |can i |could you )?(?:show|see|look at|open)(?: me)? |(?:go|switch|jump) to )(?:(?:the|my) )?(?:next|last|this) (?:week|month)$");
        var month = Regex.Match(text, @"\b(january|february|march|april|may|june|july|august|september|october|november|december)(?:\s+([0-9]{1,2})(?:st|nd|rd|th)?)?(?:(?:,\s*|\s+)(20[0-9]{2}))?\b");
        var monthNavigation = month.Success && Regex.IsMatch(text, @"^(?:show(?: me)?|let me see|go to|jump to|open)\s+" + Regex.Escape(month.Value) + "$");
        if (!calendarWords && !viewName.Success && !dateNavigation && !monthNavigation)
            return null;

        var view = CalendarView.Day;
        if (Regex.IsMatch(text, @"\b(?:week|weekly)\b")) view = CalendarView.Week;
        if (Regex.IsMatch(text, @"\b(?:month|monthly)\b|\b(?:full|entire|whole)\s+(?:(?:work hub|work|company)\s+)?calendar\b"))
            view = CalendarView.Month;
        if (viewName.Success && viewName.Groups[1].Value.StartsWith("da", StringComparison.Ordinal)) view = CalendarView.Day;

        var iso = Regex.Match(text, @"\b20\d{2}-\d{2}-\d{2}\b");
        DateTime date;
        if (iso.Success && DateTime.TryParseExact(iso.Value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out date))
            return new CalendarRange(DateTime.SpecifyKind(date, today.Kind), view);
        if (month.Success && (month.Groups[1].Value != "may" || monthNavigation || month.Groups[2].Success || month.Groups[3].Success || Regex.IsMatch(text, @"\b(?:in|for|of) may\b")))
        {
            int m = Array.FindIndex(CultureInfo.InvariantCulture.DateTimeFormat.MonthNames,
                name => string.Equals(name, month.Groups[1].Value, StringComparison.OrdinalIgnoreCase)) + 1;
            int day = month.Groups[2].Success ? int.Parse(month.Groups[2].Value, CultureInfo.InvariantCulture) : 1;
            int year = month.Groups[3].Success ? int.Parse(month.Groups[3].Value, CultureInfo.InvariantCulture) : today.Year;
            if (day < 1 || day > DateTime.DaysInMonth(year, m)) return null;
            return new CalendarRange(DateTime.SpecifyKind(new DateTime(year, m, day), today.Kind), month.Groups[2].Success ? view : CalendarView.Month);
        }
        if (Regex.IsMatch(text, @"\btomorrow\b")) return new CalendarRange(today.AddDays(1), view);
        if (Regex.IsMatch(text, @"\byesterday\b")) return new CalendarRange(today.AddDays(-1), view);
        if (Regex.IsMatch(text, @"\btoday\b")) return new CalendarRange(today, view);
        var relative = Regex.Match(text, @"\b(next|last|previous|this|current) (month|week)\b");
        if (relative.Success)
        {
            var movement = relative.Groups[1].Value == "next" ? 1 : relative.Groups[1].Value == "last" || relative.Groups[1].Value == "previous" ? -1 : 0;
            return new CalendarRange(today, view).Step(movement);
        }
        var weekday = Regex.Match(text, @"\b(?:(next)\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b");
        DayOfWeek target;
        if (weekday.Success && Enum.TryParse(weekday.Groups[2].Value, true, out target))
        {
            var offset = ((int)target - (int)today.DayOfWeek + 7) % 7;
            return new CalendarRange(today.AddDays(offset == 0 && weekday.Groups[1].Success ? 7 : offset), view);
        }
        if (viewName.Success) return new CalendarRange(selected ?? today, view);
        if (Regex.IsMatch(text.TrimEnd(), @"\b(?:calendar|agenda|schedule)\b") && !Regex.IsMatch(text, @"\b(?:when|where|what time|how many)\b"))
            return new CalendarRange(today, view);
        return null;
    }
}

internal sealed class CalendarEntry
{
    public string Title { get; private set; }
    public string When { get; private set; }
    public string Details { get; private set; }
    public string Kind { get; private set; }
    public DateTime LocalStart { get { return Start.LocalDateTime; } }
    private DateTimeOffset Start;
    private DateTimeOffset? End;

    public bool OccursOn(DateTime date)
    {
        return LocalStart < date.AddDays(1) && (End.HasValue ? End.Value.LocalDateTime > date : LocalStart >= date);
    }

    public static List<CalendarEntry> FromResponse(Dictionary<string, object> response, CalendarRange range)
    {
        if (new[] { "shifts", "tasks", "meetings" }.Any(key => !(WorkHubApi.Get(response, key) is System.Collections.IList)))
            throw new InvalidOperationException("VNDRLY did not return a Work Hub calendar.");
        var entries = new List<CalendarEntry>();
        foreach (var wrap in WorkHubApi.Rows(response, "shifts"))
        {
            var item = WorkHubApi.Get(wrap, "item") as Dictionary<string, object>;
            Add(entries, range, "Shift", item, item, "startsAt", "endsAt",
                WorkHubApi.Text(item, "location"), WorkHubApi.Text(item, "notes"));
        }
        foreach (var wrap in WorkHubApi.Rows(response, "tasks"))
        {
            var item = WorkHubApi.Get(wrap, "item") as Dictionary<string, object>;
            var gate = WorkHubApi.Get(item, "gateHopper") as Dictionary<string, object>;
            var completed = WorkHubApi.Text(gate, "completedAt");
            Add(entries, range, "Task", item, string.IsNullOrEmpty(completed) ? item : gate,
                string.IsNullOrEmpty(completed) ? "dueAt" : "completedAt", "",
                WorkHubApi.Text(item, "siteName"), WorkHubApi.Text(item, "description"));
        }
        foreach (var wrap in WorkHubApi.Rows(response, "meetings"))
        {
            var item = WorkHubApi.Get(wrap, "item") as Dictionary<string, object>;
            var meeting = WorkHubApi.Get(item, "meeting") as Dictionary<string, object>;
            var occurrence = WorkHubApi.Get(item, "occurrence") as Dictionary<string, object>;
            var runtime = WorkHubApi.Get(occurrence, "runtime") as Dictionary<string, object>;
            var location = WorkHubApi.Text(occurrence, "location");
            Add(entries, range, "Meeting", meeting, occurrence, "startsAt", "endsAt",
                string.IsNullOrEmpty(location) ? WorkHubApi.Text(runtime, "location") : location,
                WorkHubApi.Text(meeting, "agenda"));
        }
        return entries.OrderBy(entry => entry.Start).ThenBy(entry => entry.Title).ToList();
    }

    private static void Add(List<CalendarEntry> entries, CalendarRange range, string kind,
                            Dictionary<string, object> titleData, Dictionary<string, object> timeData,
                            string startKey, string endKey, params string[] details)
    {
        DateTimeOffset start, end;
        if (!DateTimeOffset.TryParse(WorkHubApi.Text(timeData, startKey), CultureInfo.InvariantCulture, DateTimeStyles.None, out start))
            return;
        var hasEnd = DateTimeOffset.TryParse(WorkHubApi.Text(timeData, endKey), CultureInfo.InvariantCulture, DateTimeStyles.None, out end);
        if (start.LocalDateTime >= range.End || (hasEnd ? end.LocalDateTime <= range.Start : start.LocalDateTime < range.Start))
            return;
        var title = WorkHubApi.Text(titleData, "title");
        var status = WorkHubApi.Text(timeData, "status").Replace('_', ' ');
        var format = range.End > range.Start.AddDays(1) || start.LocalDateTime.Date != range.Start ? "ddd, MMM d · h:mm tt" : "h:mm tt";
        var when = kind + "  ·  " + start.LocalDateTime.ToString(format);
        if (hasEnd)
            when += " – " + end.LocalDateTime.ToString(end.LocalDateTime.Date != start.LocalDateTime.Date ? "ddd, MMM d · h:mm tt" : "h:mm tt");
        if (!string.IsNullOrEmpty(status))
            when += "  ·  " + status;
        var description = string.Join(Environment.NewLine, details.Where(detail => !string.IsNullOrWhiteSpace(detail)));
        entries.Add(new CalendarEntry
        {
            Title = string.IsNullOrWhiteSpace(title) ? kind : title,
            When = when,
            Details = string.IsNullOrEmpty(description) ? when : description,
            Kind = kind, Start = start, End = hasEnd ? (DateTimeOffset?)end : null
        });
    }
}
