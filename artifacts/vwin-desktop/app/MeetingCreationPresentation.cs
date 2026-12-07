using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;

internal static class MeetingCreationRules
{
    internal static DateTimeOffset ScheduledStart(string date, string time, TimeZoneInfo zone)
    {
        DateTime local;
        if (!DateTime.TryParseExact(date + " " + time, "yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture,
            DateTimeStyles.None, out local) || zone.IsInvalidTime(local) || zone.IsAmbiguousTime(local))
            throw new ArgumentException("Enter a valid, unambiguous date and time (yyyy-MM-dd, HH:mm).");
        return new DateTimeOffset(local, zone.GetUtcOffset(local)).ToUniversalTime();
    }

    internal static Dictionary<string, object> Payload(bool now, string title, string agenda, string admission,
        int[] people, DateTimeOffset start, int minutes, string timezone, bool attendance)
    {
        title = (title ?? "").Trim();
        agenda = (agenda ?? "").Trim();
        if (title.Length == 0 || title.Length > 200 || agenda.Length > 50000)
            throw new ArgumentException("Enter a title (up to 200 characters) and an agenda up to 50,000 characters.");
        if (admission != "host_approval" && admission != "company_open") throw new ArgumentException("Choose who can join.");
        var ids = people.Distinct().OrderBy(id => id).ToArray();
        if (ids.Any(id => id <= 0) || ids.Length > (now ? 500 : 99)) throw new ArgumentException("Too many meeting invitees.");
        var payload = new Dictionary<string, object> { { "title", title }, { "agenda", agenda },
            { "admissionMode", admission }, { "participantUserIds", ids } };
        if (!now)
        {
            if (minutes < 1 || minutes > 1440) throw new ArgumentException("Duration must be 1–1440 minutes.");
            payload.Add("startsAt", start.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture));
            payload.Add("endsAt", start.AddMinutes(minutes).UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture));
            payload.Add("timezone", timezone);
            payload.Add("recordingAllowed", false);
            payload.Add("attendanceConfirmationRequired", attendance);
        }
        return payload;
    }

    internal static string CreatedId(Dictionary<string, object> response, string operation, bool now)
    {
        if (WorkHubApi.Text(response, "operationId") != operation || !(WorkHubApi.Get(response, "replayed") is bool))
            throw new InvalidOperationException("Meeting response did not match the submitted operation.");
        DateTimeOffset applied;
        if (!DateTimeOffset.TryParse(WorkHubApi.Text(response, "appliedAt"), out applied))
            throw new InvalidOperationException("Missing meeting save receipt.");
        var resource = WorkHubApi.Get(response, "resource") as Dictionary<string, object>;
        var row = WorkHubApi.Get(resource, now ? "meeting" : "occurrence") as Dictionary<string, object>;
        var id = WorkHubApi.Text(row, now ? "occurrenceId" : "id");
        Guid parsed;
        if (!Guid.TryParse(id, out parsed) || parsed == Guid.Empty) throw new InvalidOperationException("Missing saved meeting ID.");
        return id;
    }

    internal static bool MatchesSnapshot(Dictionary<string, object> observation, Dictionary<string, object> payload,
        string id, int actor, string ownerType, int owner)
    {
        var s = WorkHubApi.Get(observation, "snapshot") as Dictionary<string, object>;
        if (s == null || WorkHubApi.Number(observation, "actorUserId") != actor || !true.Equals(WorkHubApi.Get(observation, "canManage")) ||
            WorkHubApi.Text(s, "occurrenceId") != id || WorkHubApi.Number(s, "createdById") != actor ||
            WorkHubApi.Text(s, "ownerType") != ownerType || WorkHubApi.Number(s, "ownerId") != owner || WorkHubApi.Text(s, "status") != "scheduled") return false;
        foreach (var key in new[] { "title", "agenda", "timezone", "admissionMode" })
            if (WorkHubApi.Text(s, key) != WorkHubApi.Text(payload, key)) return false;
        foreach (var key in new[] { "startsAt", "endsAt" })
        {
            DateTimeOffset actual, expected;
            if (!DateTimeOffset.TryParse(WorkHubApi.Text(s,key), out actual) || !DateTimeOffset.TryParse(WorkHubApi.Text(payload,key), out expected) || actual != expected) return false;
        }
        if (true.Equals(WorkHubApi.Get(s,"attendanceConfirmationRequired")) != true.Equals(WorkHubApi.Get(payload,"attendanceConfirmationRequired"))) return false;
        var actualIds = WorkHubApi.Get(s,"participantUserIds") as System.Collections.IEnumerable;
        if (actualIds == null) return false;
        return actualIds.Cast<object>().Select(Convert.ToInt32).Distinct().OrderBy(x=>x).SequenceEqual(
            ((int[])payload["participantUserIds"]).Concat(new[]{actor}).Distinct().OrderBy(x=>x));
    }
}

#if !VWIN_MEETING_RULES_ONLY
internal sealed partial class WorkHubDesk
{
    private sealed class MeetingCreationAttempt
    {
        internal string Operation, Scope, OwnerType, Path;
        internal int Owner, Actor;
        internal bool Now, Attempted;
        internal Dictionary<string, object> Payload;
        internal object Body;
    }
    private Button meetingLiveAction;
    private bool enterLiveMeeting;
    private StackPanel meetingCreationForm;
    private TextBox meetingCreationTitle, meetingCreationAgenda, meetingCreationDate, meetingCreationTime, meetingCreationDuration;
    private ComboBox meetingCreationAdmission, meetingCreationZone;
    private CheckBox meetingCreationAttendance;
    private StackPanel meetingCreationPeople;
    private MeetingCreationAttempt meetingCreationAttempt;
    private readonly string[] meetingZoneNames = { "America/Chicago", "America/New_York", "America/Denver", "America/Los_Angeles", "Etc/UTC" };
    private readonly string[] meetingZoneWindows = { "Central Standard Time", "Eastern Standard Time", "Mountain Standard Time", "Pacific Standard Time", "UTC" };

    private bool CanCreateMeeting(bool now)
    {
        if (desktopSession == null || (now && (WorkHubApi.Number(desktopSession,"vendorId") <= 0 || WorkHubApi.Number(desktopSession,"partnerId") > 0))) return false;
        var active = WorkHubApi.Number(desktopSession,"activeMembershipId");
        return WorkHubApi.Text(desktopSession,"role") == "admin" || WorkHubApi.Rows(desktopSession,"availableMemberships")
            .Any(row => WorkHubApi.Number(row,"id") == active && WorkHubApi.Text(row,"role") == "admin");
    }

    // Called when the Meetings or Live Meetings area opens. Reuses the native action style.
    private void AddMeetingCreationControls()
    {
        if (commsMode != "meetings" && commsMode != "live meetings") return;
        var actions=new WrapPanel();
        if (CanCreateMeeting(true)) actions.Children.Add(StaffButton("Start a meeting now", () => StartMeetingCreation(true)));
        if (CanCreateMeeting(false)) actions.Children.Add(StaffButton("Schedule a meeting", () => StartMeetingCreation(false)));
        var live=StaffButton("Live now",JoinLiveMeetingFromList);meetingLiveAction=live;actions.Children.Add(live);
        if(commsMode=="live meetings" && commsList.Items.Count>0) PulseUnreadControl(live);
        commsChoices.Children.Add(actions);
    }

    private bool PresentPendingMeetingCreation()
    {
        if (meetingCreationAttempt == null || !meetingCreationAttempt.Attempted) return false;
        if (meetingCreationAttempt.Scope != GateOperationJournal.Scope(desktopSession)) { meetingCreationAttempt = null; return false; }
        PresentMeetingCreationReview();
        return true;
    }

    private void ClearMeetingCreation() { meetingCreationAttempt = null; meetingCreationForm = null; }

    private TextBox MeetingField(string label, string value, int max)
    {
        meetingCreationForm.Children.Add(new TextBlock { Text = label, Margin = new Thickness(0,5,0,2) });
        var box = new TextBox { Text = value, MaxLength = max, Margin = new Thickness(0,0,0,5) };
        box.Style=(Style)window.FindResource("GlassInput"); ApplyButtonInputBackground(box);
        meetingCreationForm.Children.Add(box);
        return box;
    }

    private async Task StartMeetingCreation(bool now)
    {
        if (PresentPendingMeetingCreation() || !CanCreateMeeting(now)) return;
        var session = desktopSession;
        var people = await api.CommunicationsRead("people");
        if (!ReferenceEquals(session,desktopSession) || closed) return;
        ResetCommunicationsDetail();
        meetingCreationAttempt = null;
        commsTitle.Text = now ? "Start meeting now" : "Schedule a meeting";
        commsBody.Text = "Choose company members to invite. Submit sends the invitations.";
        meetingCreationForm = new StackPanel();
        commsChoices.Children.Add(meetingCreationForm);
        meetingCreationTitle = MeetingField("Meeting title", "", 200);
        meetingCreationAgenda = MeetingField("Agenda (optional)", "", 50000);
        meetingCreationAgenda.AcceptsReturn = true; meetingCreationAgenda.MinHeight = 55;
        meetingCreationForm.Children.Add(new TextBlock { Text = "Who can join?" });
        meetingCreationAdmission = new ComboBox { ItemsSource = new[]{ "Host approval", "Company members" }, SelectedIndex = 0 };
        meetingCreationForm.Children.Add(meetingCreationAdmission);
        if (!now)
        {
            meetingCreationDate = MeetingField("Date (yyyy-MM-dd)", DateTime.Today.AddDays(1).ToString("yyyy-MM-dd"), 10);
            meetingCreationTime = MeetingField("Time (HH:mm, 24-hour)", "09:00", 5);
            meetingCreationForm.Children.Add(new TextBlock { Text = "Time zone" });
            meetingCreationZone = new ComboBox { ItemsSource = meetingZoneNames, SelectedIndex = 0 };
            meetingCreationForm.Children.Add(meetingCreationZone);
            meetingCreationDuration = MeetingField("Duration (minutes)", "60", 4);
            meetingCreationAttendance = new CheckBox { Content = "Require attendance confirmation", Margin = new Thickness(0,5,0,5) };
            meetingCreationForm.Children.Add(meetingCreationAttendance);
        }
        meetingCreationForm.Children.Add(new TextBlock { Text = "Invite company members (optional)", Margin = new Thickness(0,8,0,4) });
        meetingCreationPeople = new StackPanel();
        foreach (var person in WorkHubApi.Rows(people,"items").Where(p=>true.Equals(WorkHubApi.Get(p,"sameCompany")) && WorkHubApi.Number(p,"id")>0 && WorkHubApi.Number(p,"id") != WorkHubApi.Number(session,"userId")))
            meetingCreationPeople.Children.Add(new CheckBox { Content = WorkHubApi.Text(person,"displayName"), Tag = WorkHubApi.Number(person,"id"), Margin = new Thickness(0,2,0,2) });
        meetingCreationForm.Children.Add(new ScrollViewer { Content = meetingCreationPeople, MaxHeight = 150, VerticalScrollBarVisibility = ScrollBarVisibility.Auto });
        meetingCreationForm.Children.Add(StaffButton("Submit", () => ReviewMeetingCreation(now)));
        meetingCreationForm.Children.Add(StaffButton("Cancel", () => OpenCommunications(now ? "live meetings" : "meetings",false)));
        commsStatus.Text = "Complete the meeting details, then Submit.";
        ThemeCommunicationsForm(meetingCreationForm);
        meetingCreationTitle.Focus();
    }

    private async Task ReviewMeetingCreation(bool now)
    {
        try
        {
            if (!CanCreateMeeting(now)) return;
            int minutes = 60; DateTimeOffset start = DateTimeOffset.UtcNow;
            var zone = "";
            if (!now)
            {
                if (!int.TryParse(meetingCreationDuration.Text, out minutes)) throw new ArgumentException("Enter a duration in minutes.");
                var index = meetingCreationZone.SelectedIndex;
                if (index < 0) throw new ArgumentException("Choose a time zone.");
                zone = meetingZoneNames[index];
                start = MeetingCreationRules.ScheduledStart(meetingCreationDate.Text,meetingCreationTime.Text,TimeZoneInfo.FindSystemTimeZoneById(meetingZoneWindows[index]));
                if (start <= DateTimeOffset.UtcNow) throw new ArgumentException("Choose a future meeting time.");
            }
            var payload = MeetingCreationRules.Payload(now,meetingCreationTitle.Text,meetingCreationAgenda.Text,
                meetingCreationAdmission.SelectedIndex == 1 ? "company_open" : "host_approval",
                meetingCreationPeople.Children.OfType<CheckBox>().Where(p=>p.IsChecked == true).Select(p=>(int)p.Tag).ToArray(),start,minutes,zone,
                !now && meetingCreationAttendance.IsChecked == true);
            int partner = WorkHubApi.Number(desktopSession,"partnerId");
            var attempt = new MeetingCreationAttempt { Operation = Guid.NewGuid().ToString(), Scope = GateOperationJournal.Scope(desktopSession),
                OwnerType = partner > 0 ? "partner" : "vendor", Owner = partner > 0 ? partner : WorkHubApi.Number(desktopSession,"vendorId"),
                Actor = WorkHubApi.Number(desktopSession,"userId"), Now = now, Payload = payload, Path = now ? "live-meetings" : "meetings" };
            if (attempt.Owner <= 0 || attempt.Actor <= 0) throw new ArgumentException("A current company session is required.");
            attempt.Body = CommsEnvelope(attempt.Operation,attempt.OwnerType,attempt.Owner,payload);
            meetingCreationAttempt = attempt;
            await SaveMeetingCreation();
        }
        catch (ArgumentException error) { commsStatus.Text = error.Message; }
    }

    private void PresentMeetingCreationReview()
    {
        var a = meetingCreationAttempt;
        commsTitle.Text = "Meeting · " + WorkHubApi.Text(a.Payload,"title");
        var invites = meetingCreationPeople == null ? new string[0] : meetingCreationPeople.Children.OfType<CheckBox>()
            .Where(p=>((int[])a.Payload["participantUserIds"]).Contains((int)p.Tag)).Select(p=>Convert.ToString(p.Content)).ToArray();
        commsBody.Text = (a.Now ? "Start now" : WorkHubApi.Text(a.Payload,"startsAt") + " through " + WorkHubApi.Text(a.Payload,"endsAt") + "\n" + WorkHubApi.Text(a.Payload,"timezone")) +
            "\nAdmission: " + (WorkHubApi.Text(a.Payload,"admissionMode") == "host_approval" ? "Host approval" : "Company members") +
            "\nInvite: " + (invites.Length == 0 ? "No additional invitees" : string.Join(", ",invites)) +
            (!a.Now ? "\nAttendance confirmation: " + (true.Equals(WorkHubApi.Get(a.Payload,"attendanceConfirmationRequired")) ? "Required" : "Optional") : "") +
            "\n\n" + WorkHubApi.Text(a.Payload,"agenda");
        commsChoices.Children.Clear();
        commsCompose.Visibility = reviewComms.Visibility = confirmComms.Visibility = Visibility.Collapsed;
        commsChoices.Children.Add(StaffButton(a.Attempted ? "Retry original meeting request" : a.Now ? "Submit" : "Submit", SaveMeetingCreation));
        if (!a.Attempted)
            commsChoices.Children.Add(StaffButton("Edit details", () => { meetingCreationAttempt = null; commsChoices.Children.Clear(); commsChoices.Children.Add(meetingCreationForm); commsStatus.Text = "Edit details and submit again."; return Task.FromResult(false); }));
        commsStatus.Text = a.Attempted ? "Save is unverified. Retry keeps the same submitted request and operation ID." : "Confirm these details to create the meeting and send invitations.";
    }

    private async Task SaveMeetingCreation()
    {
        var a = meetingCreationAttempt;
        if (a == null || a.Scope != GateOperationJournal.Scope(desktopSession) || !communicationsPanel.IsVisible) return;
        var current = await api.Session();
        if (!SameCompany(current,desktopSession)) { ClearSession(); authStatus.Text = "The VNDRLY company changed. Sign in again."; return; }
        a.Attempted = true;
        bool responseReceived = false;
        try
        {
            var result = await api.CommunicationsSend(a.Path,a.Body);
            responseReceived = true;
            if (!ReferenceEquals(a,meetingCreationAttempt) || a.Scope != GateOperationJournal.Scope(desktopSession)) return;
            var id = MeetingCreationRules.CreatedId(result,a.Operation,a.Now);
            var saved = await api.CommunicationsRead(a.Now ? "live-meetings/" + id : "calendar-response/" + id + "/snapshot");
            if (!ReferenceEquals(a,meetingCreationAttempt) || a.Scope != GateOperationJournal.Scope(desktopSession)) return;
            var live = ObjectField(saved,"meeting");
            bool matches = a.Now ? WorkHubApi.Text(live,"occurrenceId") == id && WorkHubApi.Text(live,"title") == WorkHubApi.Text(a.Payload,"title") &&
                WorkHubApi.Text(live,"agenda") == WorkHubApi.Text(a.Payload,"agenda") && WorkHubApi.Text(live,"admissionMode") == WorkHubApi.Text(a.Payload,"admissionMode") &&
                WorkHubApi.Text(live,"status") == "live" && true.Equals(WorkHubApi.Get(live,"canManage")) :
                MeetingCreationRules.MatchesSnapshot(saved,a.Payload,id,a.Actor,a.OwnerType,a.Owner);
            if (!matches) throw new InvalidOperationException("The saved meeting could not be matched to the review.");
            ClearMeetingCreation();
            await OpenCommunications(a.Now ? "live meetings" : "meetings",false);
            commsStatus.Text = a.Now ? "Meeting started. Select the room to join audio." : "Meeting saved for the submitted schedule.";
        }
        catch (WorkHubRequestException error)
        {
            // Only a definitive rejection of the command allows a fresh review. A read failure after save stays uncertain.
            if (!ReferenceEquals(a,meetingCreationAttempt)) return;
            if (!responseReceived && (int)error.Status >= 400 && (int)error.Status < 500 &&
                error.Status != HttpStatusCode.RequestTimeout && (int)error.Status != 429)
            {
                meetingCreationAttempt = null;
                commsChoices.Children.Clear(); commsChoices.Children.Add(meetingCreationForm);
                commsStatus.Text = error.Code == "work_hub.scheduling_conflict" ? "This time conflicts with an existing meeting. Choose another time and submit again." :
                    "VNDRLY declined the request. Check the details and company permissions, then submit again.";
                return;
            }
            PresentMeetingCreationReview();
            commsStatus.Text = (int)error.Status < 500 && error.Status != HttpStatusCode.RequestTimeout ?
                "VNDRLY declined or could not verify this request. Retry the original request; company permissions and schedule conflicts are enforced by VNDRLY." :
                "Meeting save is unverified. Retry the original request.";
        }
        catch (System.Net.Http.HttpRequestException) { if (ReferenceEquals(a,meetingCreationAttempt)) PresentMeetingCreationReview(); }
        catch (TaskCanceledException) { if (ReferenceEquals(a,meetingCreationAttempt)) PresentMeetingCreationReview(); }
        catch (InvalidOperationException) { if (ReferenceEquals(a,meetingCreationAttempt)) PresentMeetingCreationReview(); }
    }
}
#endif
