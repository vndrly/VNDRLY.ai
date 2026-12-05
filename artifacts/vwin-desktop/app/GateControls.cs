using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net;
using System.Speech.Recognition;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;

internal sealed class GateControlCommand
{
    public string Kind { get; private set; }
    public string Gate { get; private set; }
    public string Choice { get; private set; }

    internal GateControlCommand() { }
    internal GateControlCommand(string kind, string gate, string choice = null) { Kind = kind; Gate = gate; Choice = choice; }

    public static GateControlCommand Parse(string request)
    {
        var text = request.Trim().TrimEnd('.', '?', '!');
        text = Regex.Replace(text, @"^(?:(?:hey (?:ask\s*v|v)[, ]+)|(?:please ))+", "", RegexOptions.IgnoreCase);
        var lower = text.ToLowerInvariant();
        var exact = new Dictionary<string, string>
        {
            { "open gate controls", "open" }, { "show gate controls", "open" }, { "gate controls", "open" },
            { "confirm closure", "confirm-close" }, { "confirm close gate", "confirm-close" },
            { "confirm", "confirm-review" }, { "confirm the closure", "confirm-close" },
            { "yes close the gate", "confirm-close" }, { "yes mark it inactive", "confirm-close" },
            { "confirm activation", "confirm-activate" }, { "confirm assignment", "confirm-assign" },
            { "confirm assume watch", "confirm-assume" }, { "cancel review", "cancel" },
            { "back to map", "back" }, { "close gate controls", "back" }, { "read the review", "read" },
            { "check saved result", "receipt" }, { "retry original request", "retry" },
            { "close it", "close" }, { "make it inactive", "close" }, { "make it active", "activate" },
            { "reopen it", "activate" }, { "assume it", "assume" }
        };
        string kind;
        if (exact.TryGetValue(lower, out kind))
            return new GateControlCommand { Kind = kind };
        var readStatus = Regex.Match(text,
            @"^(?:(?:can|could|would) you )?(?:tell me|show(?: me)?|check|what(?:'s| is)) (?:the )?(?:(?:gate|8) )?status(?: (?:of |for |at |on )?(?:the )?(?<name>.+))?$",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        if (readStatus.Success)
            return new GateControlCommand { Kind = "status", Gate = readStatus.Groups["name"].Value };
        var statusQuestion = Regex.Match(text,
            @"^(?:(?:is|are)\s+(?:the\s+)?(?<name>.+?)\s+(?:inactive|active|closed|open)|(?:show(?: me)?|check|what(?:'s| is))\s+(?:the\s+)?(?:gate\s+)?status(?:\s+(?:of|for|at)\s+(?:the\s+)?(?<name>.+))?)$",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        if (statusQuestion.Success)
            return new GateControlCommand { Kind = "status", Gate = statusQuestion.Groups["name"].Value };
        var assign = Regex.Match(text, @"^assign (?:the )?(?:watch|gate watch|scheduled watch)(?: (?:at|for|on) (?<gate>.+?))?(?: to (?<person>.+))?$", RegexOptions.IgnoreCase);
        if (assign.Success)
            return new GateControlCommand { Kind = "assign", Gate = assign.Groups["gate"].Value, Choice = assign.Groups["person"].Value };
        var mark = Regex.Match(text,
            @"^(?:(?:can|could|would) you )?(?:(?:mark|set|change|make) (?:the )?)?(?<name>.+?)(?: (?:as|to))? (?<status>inactive|active)(?: please)?$",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        if (mark.Success && !lower.StartsWith("confirm ") && !lower.StartsWith("yes ") && !lower.StartsWith("do not ") &&
            !lower.StartsWith("don't ") && (lower.Contains(" as ") || lower.Contains(" to ") ||
            Regex.IsMatch(lower, @"^(?:(?:can|could|would) you )?(?:mark|set|change|make) ")))
        {
            var name = mark.Groups["name"].Value;
            if (name.Equals("it", StringComparison.OrdinalIgnoreCase) || name.Equals("this gate", StringComparison.OrdinalIgnoreCase))
                name = null;
            return new GateControlCommand { Kind = mark.Groups["status"].Value.Equals("inactive", StringComparison.OrdinalIgnoreCase) ? "close" : "activate", Gate = name };
        }
        var gate = Regex.Match(text, @"^(?<verb>close|deactivate|activate|reactivate|reopen|make) (?:(?:the )?gate(?: (?<name>.+?))?|(?<name>.+?))(?: and make it inactive| (?<status>inactive|active))?$", RegexOptions.IgnoreCase);
        if (gate.Success)
        {
            var verb = gate.Groups["verb"].Value.ToLowerInvariant();
            var status = gate.Groups["status"].Value.ToLowerInvariant();
            if (verb == "make" && status != "inactive" && status != "active")
                return null;
            // Generic words like "close map details" belong to map navigation.
            if (gate.Groups["name"].Value.Equals("map details", StringComparison.OrdinalIgnoreCase))
                return null;
            return new GateControlCommand { Kind = verb == "close" || verb == "deactivate" || status == "inactive" ? "close" : "activate",
                                            Gate = gate.Groups["name"].Value };
        }
        var assume = Regex.Match(text, @"^assume (?:the )?watch(?: (?:at|for|on) (?<gate>.+))?$", RegexOptions.IgnoreCase);
        if (assume.Success)
            return new GateControlCommand { Kind = "assume", Gate = assume.Groups["gate"].Value };
        var select = Regex.Match(text, @"^(?<kind>select gate|receiving gate|assign to) (?<choice>.+)$", RegexOptions.IgnoreCase);
        if (select.Success)
            return new GateControlCommand { Kind = select.Groups["kind"].Value.ToLowerInvariant(), Choice = select.Groups["choice"].Value };
        return null;
    }
}

internal sealed partial class WorkHubDesk
{
    private sealed class ControlGate
    {
        public Guid Id { get; set; }
        public int SiteId { get; set; }
        public string Site { get; set; }
        public string Name { get; set; }
        public bool Supervisor { get; set; }
        public bool Active { get; set; }
        public int? Version { get; set; }
        public string Label { get { return Site + " · " + Name; } }
        public string Display { get { return Label + (Active ? " · Active" : " · Inactive"); } }
    }

    private sealed class ReviewChoice
    {
        public string Id { get; set; }
        public string Name { get; set; }
        public int Member { get; set; }
        public int Worker { get; set; }
    }

    private sealed class Review
    {
        public string Kind;
        public ControlGate Gate;
        public string Detail, WatchId, Revision, Preparation, Shift;
        public int ShiftVersion;
        public List<ReviewChoice> Options;
    }

    private FrameworkElement gateControls, mapFrame;
    private ComboBox controlStation, reviewChoice;
    private Button closeControl, activateControl, assignControl, assumeControl, confirmControl, cancelControl, checkControl, retryControl;
    private TextBlock reviewTitle, reviewText;
    private List<ControlGate> controlGates = new List<ControlGate>();
    private Review gateReview;
    private GateOperation pendingGate;
    private bool refreshingControls, gateRetryReady;
    private bool gateMapNeedsRefresh;
    private Grammar controlGrammar;
    private string controlGrammarKey;

    private void InitializeGateControls()
    {
        gateControls = Find<FrameworkElement>("GateControlsPanel");
        mapFrame = Find<FrameworkElement>("MapFrame");
        controlStation = Find<ComboBox>("ControlStation");
        reviewChoice = Find<ComboBox>("GateReviewChoice");
        reviewTitle = Find<TextBlock>("GateReviewTitle");
        reviewText = Find<TextBlock>("GateReviewText");
        closeControl = Find<Button>("PrepareClose");
        activateControl = Find<Button>("PrepareActivate");
        assignControl = Find<Button>("PrepareAssign");
        assumeControl = Find<Button>("PrepareAssume");
        confirmControl = Find<Button>("ConfirmGateAction");
        cancelControl = Find<Button>("CancelGateAction");
        checkControl = Find<Button>("CheckGateAction");
        retryControl = Find<Button>("RetryGateAction");
        Bind("OpenGateControls", () => OpenGateControls());
        Bind("CloseGateControls", () => RunGateCommand(GateControlCommand.Parse("back to map")));
        Bind("PrepareClose", () => PrepareGate("close", ""));
        Bind("PrepareActivate", () => PrepareGate("activate", ""));
        Bind("PrepareAssign", () => PrepareGate("assign", ""));
        Bind("PrepareAssume", () => PrepareGate("assume", ""));
        Bind("ConfirmGateAction", () => ConfirmGateReview());
        Bind("CancelGateAction", () => RunGateCommand(GateControlCommand.Parse("cancel review")));
        Bind("CheckGateAction", () => CheckGateResult());
        Bind("RetryGateAction", () => RunGateCommand(GateControlCommand.Parse("retry original request")));
        controlStation.SelectionChanged += (sender, args) =>
        {
            if (!refreshingControls)
                RenderGateReview(null, StationDescription());
        };
        reviewChoice.SelectionChanged += (sender, args) =>
        {
            if (!refreshingControls)
                UpdateReviewText();
        };
    }

    private void HideGateControls()
    {
        gateControls.Visibility = Visibility.Collapsed;
        mapFrame.Visibility = Visibility.Visible;
        RenderGateReview(null, "");
    }

    private void ClearGateControls()
    {
        pendingGate = null;
        gateRetryReady = false;
        gateMapNeedsRefresh = false;
        controlGates.Clear();
        controlStation.ItemsSource = null;
        HideGateControls();
    }

    private ControlGate SelectedControlGate { get { return controlStation.SelectedItem as ControlGate; } }

    private bool AdminAt(ControlGate gate)
    {
        if (gate == null || !gate.Supervisor || desktopSession == null)
            return false;
        var membership = WorkHubApi.Number(desktopSession, "activeMembershipId");
        return WorkHubApi.Text(desktopSession, "role") == "admin" ||
            WorkHubApi.Rows(desktopSession, "availableMemberships").Any(row =>
                WorkHubApi.Number(row, "id") == membership && WorkHubApi.Text(row, "role") == "admin");
    }

    private string StationDescription()
    {
        var gate = SelectedControlGate;
        if (controlGates.Count == 0)
            return "VNDRLY did not return any gates for this account.";
        if (gate == null)
            return "Select a gate by name. AskV can then open the review for the actions available to your account.";
        return gate.Display + (AdminAt(gate) ? (gate.Version.HasValue ? "\nAdministrator controls available for this site." : "\nVNDRLY did not return the station version required to close or activate this gate.")
            : gate.Supervisor ? "\nSupervisor access for this site. Watch and staffing eligibility are checked by VNDRLY."
            : "\nUse Assume watch to see your current watch and handover eligibility.");
    }

    private async Task<string> OpenGateControls()
    {
        if (!gateMapBody.IsVisible && await LoadGateMap() == null)
            return null;
        if (!gateMapBody.IsVisible)
            return null;
        var scope = GateOperationJournal.Scope(desktopSession);
        pendingGate = GateOperationJournal.Load(scope);
        gateRetryReady = false;
        var selection = mapStation.SelectedItem as GateStation;
        var initialGate = SelectedControlGate != null ? (Guid?)SelectedControlGate.Id : selection == null ? (Guid?)null : selection.Id;
        if (!await RefreshControlGates(initialGate))
            return null;
        mapFrame.Visibility = Visibility.Collapsed;
        gateControls.Visibility = Visibility.Visible;
        return RenderGateReview(null, pendingGate == null ? StationDescription() :
            "A confirmed request is awaiting verification for " + pendingGate.Label + ". Check the saved result.");
    }

    private async Task<bool> RefreshControlGates(Guid? selected)
    {
        var data = await ScopedMapRead(api.GateSelectors);
        if (data == null)
            return false;
        var sites = WorkHubApi.Rows(data, "sites").ToDictionary(row => WorkHubApi.Number(row, "id"));
        var gates = new List<ControlGate>();
        foreach (var row in WorkHubApi.Rows(data, "gates"))
        {
            Guid id;
            Dictionary<string, object> site;
            var active = WorkHubApi.Get(row, "active");
            var version = WorkHubApi.Get(row, "version");
            var siteId = WorkHubApi.Number(row, "siteId");
            if (!Guid.TryParse(WorkHubApi.Text(row, "id"), out id) || !sites.TryGetValue(siteId, out site) ||
                !(active is bool))
                continue;
            gates.Add(new ControlGate { Id = id, Name = WorkHubApi.Text(row, "name"), SiteId = siteId,
                Site = WorkHubApi.Text(site, "name"), Supervisor = true.Equals(WorkHubApi.Get(site, "supervisor")),
                Active = (bool)active, Version = version as int? });
        }
        controlGates = gates.OrderBy(gate => gate.Site).ThenBy(gate => gate.Name).ToList();
        refreshingControls = true;
        controlStation.ItemsSource = controlGates;
        controlStation.SelectedItem = controlGates.FirstOrDefault(gate => gate.Id == selected);
        refreshingControls = false;
        return true;
    }

    private static string GateWords(string value)
    {
        return Regex.Replace(value.ToLowerInvariant(), @"[^\p{L}\p{N}]+", " ").Trim();
    }

    private ControlGate FindControlGate(string target)
    {
        var key = GateWords(target ?? "");
        if (key.Length == 0)
            return null;
        var matches = controlGates.Where(gate => key == GateWords(gate.Label) || key == GateWords(gate.Name) ||
                                                key == GateWords(gate.Name + " at " + gate.Site)).ToArray();
        if (matches.Length != 0)
            return matches.Length == 1 ? matches[0] : null;
        var words = MapSearchWords(target);
        var partial = controlGates.Where(gate => GateLabelContains(gate.Label, words)).ToArray();
        return partial.Length == 1 ? partial[0] : null;
    }

    private async Task<string> RunGateCommand(GateControlCommand command)
    {
        switch (command.Kind)
        {
            case "open": return await OpenGateControls();
            case "status": return await ReadGateStatus(command.Gate);
            case "back":
                HideGateControls();
                if (gateMapNeedsRefresh)
                {
                    gateMapNeedsRefresh = false;
                    return await LoadGateMap();
                }
                return "Back to the Gate Map.";
            case "cancel":
                return pendingGate == null ? RenderGateReview(null, "Review canceled. " + StationDescription()) :
                    "The request was already sent. Check the saved result.";
            case "read": return gateControls.IsVisible ? reviewText.Text : "Open Gate controls first.";
            case "receipt":
            case "retry":
                if (!gateControls.IsVisible)
                    await OpenGateControls();
                if (command.Kind == "receipt")
                    return await CheckGateResult();
                return gateRetryReady && pendingGate != null ? await SendGateOperation(pendingGate, true) :
                    "Check the saved result before retrying the original request.";
        }
        if (command.Kind.StartsWith("confirm-", StringComparison.Ordinal))
        {
            if (gateReview == null || !gateControls.IsVisible || (command.Kind != "confirm-review" && command.Kind != "confirm-" + ConfirmKind(gateReview.Kind)))
                return "There is no matching review to confirm.";
            return await ConfirmGateReview();
        }
        if (!gateControls.IsVisible && await OpenGateControls() == null)
            return null;
        if (pendingGate != null)
            return "Check the saved result for the previous gate request first.";
        if (command.Kind == "select gate" || !string.IsNullOrWhiteSpace(command.Gate))
        {
            var match = FindControlGate(command.Gate ?? command.Choice);
            if (match == null)
                return RenderGateReview(null, "Choose one specific authorized gate. Use the site and gate name if gates share a name.");
            controlStation.SelectedItem = match;
            if (command.Kind == "select gate")
                return RenderGateReview(null, StationDescription());
        }
        if (command.Kind == "receiving gate" || command.Kind == "assign to")
        {
            var expected = command.Kind == "receiving gate" ? "close" : "assign";
            if (gateReview == null || ConfirmKind(gateReview.Kind) != expected || !ChooseReviewOption(command.Choice))
                return "Choose one of the options shown in this review.";
            return reviewText.Text;
        }
        return await PrepareGate(command.Kind, command.Choice);
    }

    private async Task<string> ReadGateStatus(string target)
    {
        var selectedMapGate = mapStation.SelectedItem as GateStation;
        var selected = SelectedControlGate == null ? (Guid?)null : SelectedControlGate.Id;
        if (!await RefreshControlGates(selected))
            return null;
        var current = SelectedControlGate ?? (selectedMapGate == null ? null : controlGates.FirstOrDefault(gate => gate.Id == selectedMapGate.Id));
        var key = GateWords(target ?? "");
        if (key.Length == 0 || key == "gate" || key == "this gate" || key == "it")
            return current == null ? "Select a gate or include its name in your question." : current.Display + ".";
        var direct = FindControlGate(target);
        if (direct != null)
            return direct.Display + ".";
        var requested = MapSearchWords(target);
        var potentialGates = controlGates.Where(gate => GateLabelContains(gate.Label, requested)).ToArray();
        if (potentialGates.Length == 1)
            return potentialGates[0].Display + ".";
        if (potentialGates.Length > 1 && potentialGates.Select(gate => gate.SiteId).Distinct().Count() == 1 &&
            !potentialGates.Any(gate => GateLabelContains(gate.Name, requested)))
            return SummarizeSiteStatus(potentialGates, false);
        if (potentialGates.Length > 1)
            return "Which gate? " + string.Join(" · ", potentialGates.Take(5).Select(gate => gate.Label));
        var site = controlGates.Where(gate => key == GateWords(gate.Site)).ToArray();
        if (site.Length != 0)
            return SummarizeSiteStatus(site, false);

        // A near match only suggests a site for a read. Mutations require an exact gate.
        var words = key.Split(' ');
        var near = controlGates.GroupBy(gate => GateWords(gate.Site)).Where(group =>
        {
            var siteWords = group.Key.Split(' ');
            return words.Length >= 3 && words.Length == siteWords.Length &&
                   words.Where((word, index) => word == siteWords[index]).Count() == words.Length - 1;
        }).ToArray();
        if (near.Length == 1)
            return SummarizeSiteStatus(near[0].ToArray(), true);
        return "I couldn’t identify one authorized gate or site named “" + target + "”. Include the site and gate name.";
    }

    private static string SummarizeSiteStatus(ControlGate[] gates, bool suggested)
    {
        return (suggested ? "Closest matching site is " : "") + gates[0].Site + ". " +
            string.Join(" · ", gates.Select(gate => gate.Name + (gate.Active ? " is active" : " is inactive"))) + ".";
    }

    private async Task<string> PrepareGate(string kind, string choice)
    {
        if (pendingGate != null)
            return "Check the saved result for the previous gate request first.";
        var selected = SelectedControlGate;
        if (selected == null)
            return RenderGateReview(null, "Choose the exact gate first.");
        if (!await RefreshControlGates(selected.Id))
            return null;
        var gate = SelectedControlGate;
        if (gate == null)
            return RenderGateReview(null, "VNDRLY no longer shows this gate in the current account.");
        if (kind == "close" || kind == "activate")
            return await PrepareStatus(gate, kind);
        if (!gate.Active)
            return RenderGateReview(null, "Activate this gate before assigning or assuming a watch.");
        return kind == "assign" ? await PrepareAssignment(gate, choice) : await PrepareAssumption(gate);
    }

    private async Task<string> PrepareStatus(ControlGate gate, string kind)
    {
        if (!AdminAt(gate))
            return RenderGateReview(null, "Changing this gate’s operating status requires administrator access for this site.");
        if (!gate.Version.HasValue)
            return RenderGateReview(null, "VNDRLY did not return the station version required for this change.");
        var closing = kind == "close";
        if (closing != gate.Active)
            return RenderGateReview(null, gate.Label + (gate.Active ? " is already active." : " is already inactive."));
        if (!closing)
            return RenderGateReview(new Review { Kind = kind, Gate = gate,
                Detail = "Activate " + gate.Label + ". This opens the gate for staffing. A watch is a separate action." }, "");
        var data = await ScopedMapRead(() => api.GateActionRead(GateRoute(gate) + "activity/closure-options"));
        if (data == null)
            return null;
        var options = WorkHubApi.Rows(data, "gates").Select(row => new ReviewChoice
        {
            Id = WorkHubApi.Text(row, "id"), Name = WorkHubApi.Text(row, "name")
        }).Where(item => IsId(item.Id)).ToList();
        var automatic = options.FirstOrDefault(item => item.Id == WorkHubApi.Text(data, "defaultGateId"));
        options.Insert(0, new ReviewChoice { Id = automatic == null ? null : automatic.Id,
            Name = automatic == null ? "Automatic · no receiving gate" : "Automatic · " + automatic.Name, Member = -1 });
        var watch = ObjectField(data, "watch");
        return RenderGateReview(new Review { Kind = kind, Gate = gate, Options = options, WatchId = WorkHubApi.Text(watch, "id"),
            Detail = "Close " + gate.Label + " and make it inactive. " + (watch == null ? "No active watch is recorded."
                : "This ends the watch held by " + WorkHubApi.Text(watch, "operatorName") + ".") }, "");
    }

    private async Task<string> PrepareAssignment(ControlGate gate, string choice)
    {
        var data = await ScopedMapRead(api.GateWatches);
        if (data == null)
            return null;
        var watch = WorkHubApi.Rows(data, "watches").FirstOrDefault(row =>
            SameId(WorkHubApi.Text(row, "stationId"), gate.Id) && IsId(WorkHubApi.Text(row, "watchId")));
        if (watch == null)
            return await PrepareScheduledAssignment(gate, choice);
        if (!true.Equals(WorkHubApi.Get(watch, "canManage")))
            return RenderGateReview(null, "VNDRLY requires administrator access to transfer this active watch.");
        var available = await ScopedMapRead(() => api.GateActionRead(GateRoute(gate) + "watch/standers"));
        if (available == null)
            return null;
        var candidates = WorkHubApi.Rows(available, "operators").Select(row => new ReviewChoice {
            Name = WorkHubApi.Text(row, "name"), Member = WorkHubApi.Number(row, "membershipId"), Worker = WorkHubApi.Number(row, "userId")
        }).Where(item => item.Member > 0 && item.Worker > 0).ToList();
        return StageAssignment(new Review { Kind = "assign", Gate = gate, Options = candidates, WatchId = WorkHubApi.Text(watch, "watchId"),
            Detail = "Transfer the active watch at " + gate.Label + ". Current holder: " + WorkHubApi.Text(watch, "name") +
                     ". The new holder still needs to acknowledge the assignment." }, choice);
    }

    private async Task<string> PrepareScheduledAssignment(ControlGate gate, string choice)
    {
        if (!gate.Supervisor)
            return RenderGateReview(null, "VNDRLY requires site staffing authority to assign a scheduled watch.");
        var now = DateTimeOffset.Now;
        var calendar = await ScopedMapRead(() => api.Calendar(now.LocalDateTime.AddMinutes(-1), now.LocalDateTime.AddMinutes(1)));
        if (calendar == null)
            return null;
        var shifts = WorkHubApi.Rows(calendar, "shifts").Select(row => ObjectField(row, "item")).Where(row =>
            SameId(WorkHubApi.Text(row, "gateStationId"), gate.Id) && IsId(WorkHubApi.Text(row, "id")) &&
            WorkHubApi.Text(row, "milestoneStatus") != "cancelled" && WorkHubApi.Text(row, "milestoneStatus") != "completed" &&
            IsCurrentShift(row, now)).ToArray();
        if (shifts.Length != 1)
            return RenderGateReview(null, shifts.Length == 0
                ? "There is no active watch or current saved shift for this gate. An eligible operator can review and assume the watch."
                : "More than one saved shift is current for this gate. Select the exact shift in the staffing calendar.");
        var shift = shifts[0];
        var shiftId = WorkHubApi.Text(shift, "id");
        var roster = await ScopedMapRead(() => api.GateActionRead("work-hub/shifts/" + shiftId + "/staffing-candidates"));
        if (roster == null)
            return null;
        var coverage = ObjectField(roster, "coverage");
        var version = WorkHubApi.Number(roster, "shiftVersion");
        if (!SameId(WorkHubApi.Text(roster, "shiftId"), Guid.Parse(shiftId)) ||
            WorkHubApi.Number(roster, "siteId") != gate.SiteId || version <= 0 ||
            !Equals(WorkHubApi.Get(coverage, "assigned"), 0))
            return RenderGateReview(null, "The current shift already has staffing or its staffing couldn’t be verified. Review it in the staffing calendar.");
        if (WorkHubApi.Text(roster, "qualificationConfiguration") == "unknown")
            return RenderGateReview(null, "VNDRLY couldn’t verify the qualification requirements for this shift.");
        var candidates = WorkHubApi.Rows(roster, "candidates").Where(EligibleWorker).Select(row => new ReviewChoice {
            Name = WorkHubApi.Text(row, "name"), Worker = WorkHubApi.Number(row, "userId")
        }).Where(item => item.Worker > 0).ToList();
        return StageAssignment(new Review { Kind = "schedule", Gate = gate, Options = candidates, Shift = shiftId, ShiftVersion = version,
            Detail = "Assign the currently unstaffed scheduled shift at " + gate.Label + ", " + ReadTime(shift, "startsAt") + " to " +
                     ReadTime(shift, "endsAt") + ". The operator still needs to assume the watch." }, choice);
    }

    private static bool IsCurrentShift(Dictionary<string, object> shift, DateTimeOffset now)
    {
        DateTimeOffset start, end;
        return DateTimeOffset.TryParse(WorkHubApi.Text(shift, "startsAt"), out start) &&
               DateTimeOffset.TryParse(WorkHubApi.Text(shift, "endsAt"), out end) && start <= now && now < end;
    }

    private static bool EligibleWorker(Dictionary<string, object> row)
    {
        var eligibility = ObjectField(row, "eligibility");
        return true.Equals(WorkHubApi.Get(eligibility, "allowed")) &&
            false.Equals(WorkHubApi.Get(eligibility, "overrideRequired")) &&
            WorkHubApi.Text(row, "qualificationState") != "missing_or_unverified" &&
            WorkHubApi.Rows(row, "requirements").All(item => true.Equals(WorkHubApi.Get(item, "currentRecorded")) &&
                true.Equals(WorkHubApi.Get(item, "vendorVerified")));
    }

    private string StageAssignment(Review review, string selection)
    {
        if (review.Options.Count == 0)
            return RenderGateReview(null, "VNDRLY found no eligible watch standers for this review.");
        RenderGateReview(review, "");
        if (!string.IsNullOrWhiteSpace(selection) && !ChooseReviewOption(selection))
            reviewText.Text += "\nThat name didn’t match one eligible person. Select a name from the list.";
        return reviewText.Text;
    }

    private async Task<string> PrepareAssumption(ControlGate gate)
    {
        var state = await ScopedMapRead(() => api.GateActionRead(GateRoute(gate) + "state?purpose=assume"));
        if (state == null)
            return null;
        if (!StateMatchesGate(state, gate))
            return RenderGateReview(null, "VNDRLY returned a different gate or site. Select the gate again.");
        var active = ObjectField(state, "shift");
        var watch = active ?? ObjectField(state, "releasedWatch");
        if (active != null && WorkHubApi.Number(active, "operator_id") == WorkHubApi.Number(desktopSession, "userId"))
            return RenderGateReview(null, "VNDRLY already shows you as the current holder of this watch.");
        var prep = ObjectField(state, "preparation");
        var snapshot = ObjectField(state, "snapshot");
        var revision = WorkHubApi.Text(snapshot, "revision");
        if (revision.Length == 0 || revision.Length > 64)
            return RenderGateReview(null, "The current gate activity revision is unavailable. Refresh the review.");
        var kind = "assume";
        if (active != null && AdminAt(gate))
        {
            var watches = await ScopedMapRead(api.GateWatches);
            if (watches == null)
                return null;
            if (WorkHubApi.Rows(watches, "watches").Any(row => SameId(WorkHubApi.Text(row, "stationId"), gate.Id) &&
                WorkHubApi.Text(row, "watchId") == WorkHubApi.Text(active, "id") && true.Equals(WorkHubApi.Get(row, "canManage"))))
                kind = "assume-admin";
        }
        var notes = WorkHubApi.Text(prep, "notes");
        var facts = WorkHubApi.Rows(ObjectField(prep, "summary"), "facts").Select(row => WorkHubApi.Text(row, "text"));
        var items = WorkHubApi.Rows(ObjectField(prep, "snapshot"), "openItems").Where(row => WorkHubApi.Text(row, "status") == "open")
            .Select(row => WorkHubApi.Text(row, "text"));
        var current = WorkHubApi.Rows(snapshot, "facts").Select(row => WorkHubApi.Text(row, "text"));
        var details = "Assume the watch at " + gate.Label + ". " +
            (watch == null ? "No prior watch is recorded." : "Prior holder: " + WorkHubApi.Text(watch, "operator_name") + ".") +
            (prep == null ? "\nNo handover was prepared. Confirm to explicitly accept the watch without a prepared handover."
                : "\nSaved handover\n" + notes + "\n" + string.Join("\n", facts) + "\nOpen items\n" + string.Join("\n", items)) +
            "\nCurrent gate activity\n" + string.Join("\n", current);
        return RenderGateReview(new Review { Kind = kind, Gate = gate, Detail = details, Revision = revision,
            WatchId = WorkHubApi.Text(watch, "id"), Preparation = WorkHubApi.Text(prep, "id") }, "");
    }

    private static string GateRoute(ControlGate gate) { return "gate-change-over/" + gate.Id + "/"; }
    private static bool IsId(string id) { Guid value; return Guid.TryParse(id, out value) && value != Guid.Empty; }
    private static bool SameId(string value, Guid id) { Guid parsed; return Guid.TryParse(value, out parsed) && parsed == id; }
    private static bool StateMatchesGate(Dictionary<string, object> state, ControlGate gate)
    {
        return SameId(WorkHubApi.Text(ObjectField(state, "station"), "id"), gate.Id) &&
            WorkHubApi.Number(ObjectField(state, "site"), "id") == gate.SiteId;
    }

    private static string ConfirmKind(string kind)
    {
        if (kind == "schedule") return "assign";
        if (kind == "assume-admin") return "assume";
        return kind;
    }

    private static string ConfirmLabel(string kind)
    {
        switch (ConfirmKind(kind))
        {
            case "close": return "Confirm close gate";
            case "activate": return "Confirm activation";
            case "assign": return "Confirm assignment";
            default: return "Confirm assume watch";
        }
    }

    private string RenderGateReview(Review review, string message)
    {
        gateReview = review;
        refreshingControls = true;
        reviewChoice.ItemsSource = review == null ? null : review.Options;
        reviewChoice.SelectedIndex = review != null && review.Kind == "close" ? 0 : -1;
        refreshingControls = false;
        reviewTitle.Text = review == null ? "Gate controls" : ConfirmLabel(review.Kind).Replace("Confirm ", "Review ");
        reviewChoice.Visibility = review != null && review.Options != null ? Visibility.Visible : Visibility.Collapsed;
        confirmControl.Visibility = cancelControl.Visibility = review == null ? Visibility.Collapsed : Visibility.Visible;
        checkControl.Visibility = pendingGate == null ? Visibility.Collapsed : Visibility.Visible;
        retryControl.Visibility = pendingGate != null && gateRetryReady ? Visibility.Visible : Visibility.Collapsed;
        confirmControl.Content = review == null ? "Confirm" : ConfirmLabel(review.Kind);
        controlStation.IsEnabled = pendingGate == null && controlGates.Count > 0;
        var gate = SelectedControlGate;
        closeControl.IsEnabled = pendingGate == null && gate != null && gate.Active && gate.Version.HasValue && AdminAt(gate);
        activateControl.IsEnabled = pendingGate == null && gate != null && !gate.Active && gate.Version.HasValue && AdminAt(gate);
        assignControl.IsEnabled = pendingGate == null && gate != null && gate.Active && gate.Supervisor;
        assumeControl.IsEnabled = pendingGate == null && gate != null && gate.Active;
        if (review == null)
            reviewText.Text = message;
        else
            UpdateReviewText();
        return reviewText.Text;
    }

    private void UpdateReviewText()
    {
        if (gateReview == null)
            return;
        var choice = reviewChoice.SelectedItem as ReviewChoice;
        var ready = gateReview.Options == null || choice != null;
        confirmControl.IsEnabled = ready;
        var detail = gateReview.Detail;
        if (gateReview.Kind == "close" && choice != null)
            detail += choice.Id == null ? "\nCoverage: no receiving gate." : "\nCoverage: " + choice.Name + ".";
        if (ConfirmKind(gateReview.Kind) == "assign")
            detail += choice == null ? "\nChoose an eligible person." : "\nAssign to " + choice.Name + ".";
        if (ready)
            detail += "\nSay “" + ConfirmLabel(gateReview.Kind) + "” or select the confirmation button.";
        reviewText.Text = detail;
    }

    private bool ChooseReviewOption(string name)
    {
        if (gateReview == null || gateReview.Options == null)
            return false;
        var key = GateWords(name);
        var matches = gateReview.Options.Where(option => GateWords(option.Name) == key ||
            (option.Member == -1 && key == "automatic")).ToArray();
        if (matches.Length != 1)
            return false;
        reviewChoice.SelectedItem = matches[0];
        return true;
    }

    private async Task<string> ConfirmGateReview()
    {
        var review = gateReview;
        if (review == null || pendingGate != null || !gateControls.IsVisible ||
            SelectedControlGate == null || review.Gate.Id != SelectedControlGate.Id)
            return "Open a specific gate review first.";
        var selected = reviewChoice.SelectedItem as ReviewChoice;
        if (review.Options != null && selected == null)
            return "Select the review option first.";
        var operation = BuildOperation(review, selected);
        if (operation == null)
            return RenderGateReview(null, "VNDRLY couldn’t verify all of the details for this action. Open a fresh review.");
        return await SendGateOperation(operation, false);
    }

    private GateOperation BuildOperation(Review review, ReviewChoice choice)
    {
        var operation = new GateOperation
        {
            Label = review.Gate.Label, Station = review.Gate.Id.ToString(), Kind = review.Kind,
            Scope = GateOperationJournal.Scope(desktopSession), Shift = review.Shift,
            OperationId = Guid.NewGuid().ToString(), Version = review.Gate.Version.GetValueOrDefault()
        };
        var body = new Dictionary<string, object> { { "operationId", operation.OperationId } };
        switch (review.Kind)
        {
            case "close":
            case "activate":
                body.Add("active", review.Kind == "activate");
                body.Add("expectedVersion", review.Gate.Version);
                if (review.Kind == "close")
                {
                    if (choice == null || (!string.IsNullOrEmpty(review.WatchId) && !IsId(review.WatchId)))
                        return null;
                    body.Add("expectedWatchId", NullIfBlank(review.WatchId));
                    body.Add("expectedReceivingGateId", choice.Id);
                    if (choice.Member != -1)
                        body.Add("receivingGateId", choice.Id);
                }
                break;
            case "assign":
                if (choice == null || choice.Member <= 0 || !IsId(review.WatchId))
                    return null;
                body.Add("expectedShiftId", review.WatchId);
                body.Add("action", "assign");
                body.Add("targetMembershipId", choice.Member);
                operation.Worker = choice.Worker;
                break;
            case "schedule":
                if (choice == null || choice.Worker <= 0 || !IsId(review.Shift))
                    return null;
                body.Add("expectedVersion", review.ShiftVersion);
                body.Add("assigneeUserIds", new[] { choice.Worker });
                operation.Worker = choice.Worker;
                operation.Version = review.ShiftVersion;
                break;
            case "assume":
            case "assume-admin":
                if (string.IsNullOrEmpty(review.Revision) ||
                    (!string.IsNullOrEmpty(review.WatchId) && !IsId(review.WatchId)) ||
                    (!string.IsNullOrEmpty(review.Preparation) && !IsId(review.Preparation)))
                    return null;
                if (review.Kind == "assume-admin")
                {
                    if (!IsId(review.WatchId))
                        return null;
                    body.Add("expectedShiftId", review.WatchId);
                    body.Add("action", "assume");
                }
                else
                {
                    body.Add("source", "web");
                    body.Add("expectedWatchId", NullIfBlank(review.WatchId));
                }
                body.Add("acknowledged", true);
                body.Add("preparationId", NullIfBlank(review.Preparation));
                body.Add("reviewedRevision", review.Revision);
                body.Add("allowUnprepared", string.IsNullOrEmpty(review.Preparation));
                operation.Worker = WorkHubApi.Number(desktopSession, "userId");
                break;
            default: return null;
        }
        operation.Body = body;
        return operation;
    }

    private static string NullIfBlank(string value)
    {
        return string.IsNullOrWhiteSpace(value) ? null : value;
    }

    private async Task<bool> CheckOperationScope(GateOperation operation)
    {
        var current = await api.Session();
        if (SameCompany(current, desktopSession) && GateOperationJournal.Scope(current) == operation.Scope)
            return true;
        ClearSession();
        authStatus.Text = "The VNDRLY company changed. Return to the original account to check this request.";
        return false;
    }

    private async Task<string> SendGateOperation(GateOperation operation, bool retry)
    {
        if (!await CheckOperationScope(operation))
            return null;
        GateOperationJournal.Save(operation);
        pendingGate = operation;
        gateRetryReady = false;
        RenderGateReview(null, retry ? "Retrying the original confirmed request…" : "Sending the confirmed request…");
        try
        {
            await api.GateActionSave(operation.Path, operation.Body);
        }
        catch (WorkHubRequestException error)
        {
            var status = (int)error.Status;
            if (status == 400 || status == 401 || status == 403 || status == 404 || status == 409 || status == 422)
            {
                if (!retry)
                {
                    GateOperationJournal.Clear(operation);
                    pendingGate = null;
                    return RenderGateReview(null, status == 409
                        ? "The gate, watch, or staffing changed. Open a fresh review."
                        : "VNDRLY declined this request. Refresh the gate and review your current access.");
                }
            }
        }
        catch (System.Net.Http.HttpRequestException) { }
        catch (TaskCanceledException) { }
        return await CheckGateResult();
    }

    private async Task<string> CheckGateResult()
    {
        var operation = pendingGate;
        if (operation == null)
            return "There is no outstanding gate request.";
        gateRetryReady = false;
        try
        {
            if (!await CheckOperationScope(operation))
                return null;
            var result = await api.GateActionRead(operation.Receipt);
            var receipt = ObjectField(result, "receipt");
            if (receipt == null)
            {
                if (result.ContainsKey("receipt") && result["receipt"] == null)
                    gateRetryReady = true;
                return RenderGateReview(null, "No saved result has been verified for this request." +
                    (gateRetryReady ? " You can check again or retry the same confirmed request." : " Check again before retrying."));
            }
            if (!ReceiptMatches(operation, receipt))
                return RenderGateReview(null, "The saved result didn’t match the reviewed request. Keep this request open for verification.");
            var stateMatches = await ReadCurrentGateOutcome(operation, receipt);
            if (stateMatches == null)
                return RenderGateReview(null, "The request was recorded. The current gate state is still being verified.");
            GateOperationJournal.Clear(operation);
            pendingGate = null;
            if (operation.Kind == "activate" || operation.Kind == "close")
                gateMapNeedsRefresh = true;
            var resultText = stateMatches.Value ? OutcomeMessage(operation, receipt) :
                "VNDRLY recorded the confirmed action at " + operation.Label + ". The current record differs from that receipt.";
            return RenderGateReview(null, resultText);
        }
        catch (WorkHubRequestException)
        {
            return RenderGateReview(null, "The saved result is still unverified. Check again from this account.");
        }
        catch (System.Net.Http.HttpRequestException)
        {
            return RenderGateReview(null, "Connection interrupted. Check the saved result before retrying.");
        }
        catch (TaskCanceledException)
        {
            return RenderGateReview(null, "The result check timed out. Check the saved result before retrying.");
        }
    }

    private static bool ReceiptMatches(GateOperation op, Dictionary<string, object> receipt)
    {
        if (op.Kind == "schedule")
            return SameId(WorkHubApi.Text(receipt, "shiftId"), Guid.Parse(op.Shift)) &&
                WorkHubApi.Text(receipt, "operationId") == op.OperationId &&
                WorkHubApi.Number(receipt, "previousVersion") == op.Version &&
                AssignedTo(receipt, op.Worker);
        if (!SameId(WorkHubApi.Text(receipt, "stationId"), Guid.Parse(op.Station)))
            return false;
        if (op.Kind == "close" || op.Kind == "activate")
            return Equals(WorkHubApi.Get(receipt, "active"), op.Kind == "activate") &&
                WorkHubApi.Number(receipt, "version") == op.Version + 1 &&
                (op.Kind != "close" || Equals(WorkHubApi.Get(receipt, "endedWatchId"), WorkHubApi.Get(op.Body, "expectedWatchId")) &&
                 Equals(WorkHubApi.Get(ObjectField(receipt, "receivingGate"), "id"), WorkHubApi.Get(op.Body, "expectedReceivingGateId")));
        if (op.Kind == "assign" || op.Kind == "assume-admin")
            return WorkHubApi.Text(receipt, "operationId") == op.OperationId &&
                WorkHubApi.Text(receipt, "action") == WorkHubApi.Text(op.Body, "action") &&
                WorkHubApi.Text(receipt, "expectedShiftId") == WorkHubApi.Text(op.Body, "expectedShiftId") &&
                WorkHubApi.Number(receipt, "workerUserId") == op.Worker;
        // Self-assumption receipt lookup is scoped to the authenticated actor,
        // station and operation ID by the existing Gate API.
        return op.Kind == "assume";
    }

    private static bool AssignedTo(Dictionary<string, object> receipt, int worker)
    {
        var rows = WorkHubApi.Get(receipt, "assigneeUserIds") as System.Collections.IEnumerable;
        return rows != null && rows.Cast<object>().SequenceEqual(new object[] { worker });
    }

    private async Task<bool?> ReadCurrentGateOutcome(GateOperation op, Dictionary<string, object> receipt)
    {
        var station = Guid.Parse(op.Station);
        if (op.Kind == "close" || op.Kind == "activate")
        {
            if (!await RefreshControlGates(station))
                return null;
            var gate = SelectedControlGate;
            return gate != null && gate.Active == (op.Kind == "activate") && gate.Version == WorkHubApi.Number(receipt, "version");
        }
        if (op.Kind == "schedule")
        {
            var shift = Guid.Parse(op.Shift);
            var current = await ScopedMapRead(() => api.GateActionRead("work-hub/shifts/" + shift + "/staffing-candidates"));
            if (current == null)
                return null;
            return SameId(WorkHubApi.Text(current, "shiftId"), shift) &&
                WorkHubApi.Number(current, "shiftVersion") == WorkHubApi.Number(receipt, "resultingVersion");
        }
        var state = await ScopedMapRead(() => api.GateState(station));
        if (state == null)
            return null;
        var currentWatch = ObjectField(state, "shift");
        var savedId = WorkHubApi.Text(receipt, "watchId");
        if (string.IsNullOrEmpty(savedId)) savedId = WorkHubApi.Text(receipt, "incoming_shift_id");
        if (string.IsNullOrEmpty(savedId)) savedId = WorkHubApi.Text(receipt, "source_legacy_shift_id");
        return SameId(WorkHubApi.Text(ObjectField(state, "station"), "id"), station) &&
            WorkHubApi.Number(currentWatch, "operator_id") == op.Worker &&
            (string.IsNullOrEmpty(savedId) || WorkHubApi.Text(currentWatch, "id") == savedId);
    }

    private static string OutcomeMessage(GateOperation op, Dictionary<string, object> receipt)
    {
        if (op.Kind == "close")
        {
            var receiving = ObjectField(receipt, "receivingGate");
            return op.Label + " is inactive. " + (receiving == null ? "No receiving gate." :
                "Coverage transferred to " + WorkHubApi.Text(receiving, "name") + ".");
        }
        if (op.Kind == "activate") return op.Label + " is active.";
        if (op.Kind == "assign") return "Watch assigned to " + WorkHubApi.Text(receipt, "workerName") + " at " + op.Label + ".";
        if (op.Kind == "schedule") return "Scheduled staffing assignment saved at " + op.Label + ". The watch is still awaiting assumption.";
        return "Watch assumption saved at " + op.Label + ".";
    }

    private static string ShortGateName(string site, string gate)
    {
        var numbered = Regex.Match(site ?? "", @"^(?<first>[^ ]+) .+ (?<number>[0-9]+)$");
        return numbered.Success ? numbered.Groups["first"].Value + " " + numbered.Groups["number"].Value + " " + gate : "";
    }

    private void RefreshGateControlGrammar()
    {
        var names = controlGates.SelectMany(gate => new[] { gate.Name, gate.Name + " at " + gate.Site, gate.Site + " " + gate.Name, ShortGateName(gate.Site, gate.Name) })
            .Concat(mapGates.SelectMany(gate => new[] { gate.Name, gate.Name + " at " + gate.SiteName, gate.SiteName + " " + gate.Name, ShortGateName(gate.SiteName, gate.Name) }))
            .SelectMany(name => new[] { name, SpokenGateName(name) })
            .Where(name => !string.IsNullOrWhiteSpace(name) && name.Length <= 100)
            .Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(name => name).Take(80).ToArray();
        var choices = gateReview == null || gateReview.Options == null ? new string[0] :
            gateReview.Options.Select(item => item.Name).Where(name => !string.IsNullOrWhiteSpace(name) && name.Length <= 100)
                .Distinct(StringComparer.OrdinalIgnoreCase).Take(80).ToArray();
        var key = string.Join("\n", names) + "|" + string.Join("\n", choices) + "|" + (gateReview == null ? "" : gateReview.Kind);
        if (key == controlGrammarKey)
            return;
        if (controlGrammar != null)
        {
            recognizer.UnloadGrammar(controlGrammar);
            controlGrammar = null;
        }
        var builders = new List<GrammarBuilder>();
        if (names.Length > 0)
        {
            var commands = new GrammarBuilder { Culture = recognizer.RecognizerInfo.Culture };
            commands.Append(new Choices("select gate", "close gate", "activate gate", "reactivate gate", "assume watch at", "assign watch at"));
            commands.Append(new Choices(names));
            builders.Add(commands);
            var mark = new GrammarBuilder { Culture = recognizer.RecognizerInfo.Culture };
            mark.Append(new Choices("mark", "set", "make"));
            mark.Append(new Choices(names));
            mark.Append(new Choices("inactive", "as inactive", "active", "as active"));
            builders.Add(mark);
        }
        if (choices.Length > 0)
        {
            var commands = new GrammarBuilder { Culture = recognizer.RecognizerInfo.Culture };
            commands.Append(gateReview.Kind == "close" ? "receiving gate" : "assign to");
            commands.Append(new Choices(choices));
            builders.Add(commands);
        }
        if (builders.Count > 0)
        {
            var phrases = new GrammarBuilder { Culture = recognizer.RecognizerInfo.Culture };
            phrases.Append(new Choices(builders.ToArray()));
            controlGrammar = new Grammar(phrases) { Priority = 24 };
            recognizer.LoadGrammar(controlGrammar);
        }
        controlGrammarKey = key;
    }
}
