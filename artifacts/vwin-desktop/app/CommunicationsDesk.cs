using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Linq;
using System.Net;
using System.Net.Mail;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Automation;
using System.Windows.Media.Animation;
using System.Windows.Threading;

internal sealed partial class WorkHubDesk
{
    private sealed class CommsItem : INotifyPropertyChanged
    {
        private string title,subheading;
        public string Title { get { return title; } set { title=value;MailChanged("Title"); } }
        public string Subheading { get { return subheading; } set { subheading=value;MailChanged("Subheading"); } }
        public Dictionary<string, object> Fields { get; set; }
        public CommsItem Account { get; set; }
        private bool mailSelected,mailStarred,mailFlagged;
        public event PropertyChangedEventHandler PropertyChanged;
        private void MailChanged(string name){var handler=PropertyChanged;if(handler!=null)handler(this,new PropertyChangedEventArgs(name));}
        public bool MailSelected { get { return mailSelected; } set { if(mailSelected==value)return;mailSelected=value;MailChanged("MailSelected"); } }
        public bool CanSelectMail { get; set; }
        public bool MailStarred { get { return mailStarred; } set { if(mailStarred==value)return;mailStarred=value;MailChanged("MailStarred"); } }
        public bool MailFlagged { get { return mailFlagged; } set { if(mailFlagged==value)return;mailFlagged=value;MailChanged("MailFlagged"); } }
        public string MailDate { get; set; }
        public string MailSubject { get; set; }
        public string MailSender { get; set; }
        public Visibility MailItemVisibility { get { return Account != null ? Visibility.Visible : Visibility.Collapsed; } }
        public bool IsVoicemailItem { get { return Fields!=null && Fields.ContainsKey("senderUserId") && Fields.ContainsKey("durationMs"); } }
        public bool IsCallItem { get { return IsVoicemailItem || CommunicationsListRules.IsCall(Fields); } }
        public GridLength CallLeft {get {return new GridLength(IsOutgoingCall?1:4,GridUnitType.Star);}}
        public GridLength CallRight {get {return new GridLength(IsOutgoingCall?4:1,GridUnitType.Star);}}
        public int CallColumn {get {return IsOutgoingCall?1:0;}}
        public string CallIcon {get {return IsVoicemailItem?"▷":IsOutgoingCall?"↗":"↙";}}
        public System.Windows.Media.Brush CallBackground {get {return (System.Windows.Media.Brush)new System.Windows.Media.BrushConverter().ConvertFromString(IsOutgoingCall?"#178EA0":"#505C69");}}
        public string ConversationDate {get {return ReadTime(Fields,"lastMessageAt");}}
        public string ConversationPreview {get {return WorkHubApi.Text(Fields,"lastMessagePreview");}}
        public System.Windows.Media.Brush ConversationBackground {get {return (System.Windows.Media.Brush)new System.Windows.Media.BrushConverter().ConvertFromString(IsConversationItem?(WorkHubApi.Number(Fields,"unreadCount")>0?"#285B66":"#343F4D"):"Transparent");}}
        public bool IsOutgoingCall { get { return CommunicationsListRules.Outgoing(Fields); } }
        public Visibility CallItemVisibility { get { return IsCallItem ? Visibility.Visible : Visibility.Collapsed; } }
        public bool IsConversationItem { get { return Fields!=null && Fields.ContainsKey("unreadCount") && Fields.ContainsKey("contextKind"); } }
        public Visibility ConversationItemVisibility { get { return IsConversationItem ? Visibility.Visible : Visibility.Collapsed; } }
        public string ConversationUnreadText { get { return WorkHubApi.Number(Fields,"unreadCount")+" unread"; } }
        public void NotifyConversationMetadata() { MailChanged("ConversationUnreadText");MailChanged("ConversationDate");MailChanged("ConversationPreview");MailChanged("ConversationBackground");MailChanged("Title");MailChanged("Subheading"); }
        public Visibility OtherItemVisibility { get { return Account == null && !IsCallItem && !IsConversationItem ? Visibility.Visible : Visibility.Collapsed; } }
        public string Id { get { return WorkHubApi.Text(Fields, "id"); } }
    }

    private sealed class CommsReview
    {
        public string Path, Title, Detail, OperationId, Scope, Context;
        public object Payload;
        public bool Attempted;
    }

    private FrameworkElement communicationsPanel, commsCompose, mailFields;
    private TextBlock commsTitle, commsBody, commsStatus;
    private TextBox commsTo, commsSubject, commsDraft;
    private ComboBox commsAccount;
    private ListBox commsList;
    private StackPanel commsChoices, commsMessages;
    private Button openComms, newMail, reviewComms, confirmComms;
    private string commsMode, replyId, mailComposeMode = "new";
    private Dictionary<string, object> commsPoll;
    private CommsReview commsReview;
    private bool updatingComms;
    private readonly DispatcherTimer commsPulse = new DispatcherTimer { Interval = TimeSpan.FromSeconds(5) };
    private readonly Dictionary<string, int> unreadChatCounts = new Dictionary<string, int>();
    private bool unheardVoicemail, readingUnread;
    private readonly HashSet<string> openedCampaigns=new HashSet<string>();
    private DateTime nextUnreadRead = DateTime.MinValue;
    private int unreadRevision;

    private async Task<Dictionary<string, object>> ReadUnreadFeed(string path)
    {
        try { return await api.CommunicationsRead(path); }
        catch (HttpRequestException) { return null; }
        catch (WorkHubRequestException) { return null; }
        catch (TaskCanceledException) { return null; }
    }

    private async Task CheckCommunicationsUnread()
    {
        var session = desktopSession;
        if (session == null || readingUnread || closed || DateTime.UtcNow < nextUnreadRead) return;
        readingUnread = true;
        nextUnreadRead = DateTime.UtcNow.AddSeconds(15);
        var revision = unreadRevision;
        try
        {
            var channels = ReadUnreadFeed("channels");
            var voicemail = ReadUnreadFeed("voicemail");
            var messageAlerts = CheckMessageAlerts();
            await Task.WhenAll(channels, voicemail, messageAlerts);
            if (closed || !ReferenceEquals(desktopSession, session) || revision != unreadRevision) return;
            if (channels.Result != null)
            {
                unreadChatCounts.Clear();
                foreach (var row in WorkHubApi.Rows(channels.Result, "items"))
                {
                    var id = WorkHubApi.Text(row, "id");
                    var count = WorkHubApi.Number(row, "unreadCount");
                    if (count > 0 && IsId(id)) unreadChatCounts[id] = count;
                }
            }
            if (voicemail.Result != null)
                unheardVoicemail = WorkHubApi.Rows(voicemail.Result, "items").Any(row => string.IsNullOrEmpty(WorkHubApi.Text(row, "readAt")));
            UpdateUnreadLabels();
        }
        finally { readingUnread = false; }
    }

    private void UpdateUnreadLabels()
    {
        var chats = Find<Button>("CommsChats");
        var voicemail = Find<Button>("CommsVoicemail");
        var hasChats = unreadChatCounts.Count > 0;
        AutomationProperties.SetItemStatus(openComms, hasChats && unheardVoicemail ? "Unread chats and voicemail"
            : hasChats ? "Unread chats" : unheardVoicemail ? "Unheard voicemail" : "");
        AutomationProperties.SetItemStatus(chats, hasChats ? "Unread chats" : "");
        AutomationProperties.SetItemStatus(voicemail, unheardVoicemail ? "Unheard voicemail" : "");
    }

    private void RefreshCommunicationsTabState()
    {
        if(communicationsPanel==null)return;
        var mode=commsMode=="urgent"?"email":commsMode=="missed"?"calls":commsMode;
        foreach(var pair in new[]{new[]{"CommsChannels","channels"},new[]{"CommsChats","chats"},new[]{"CommsEmail","email"},
            new[]{"CommsVoicemail","voicemail"},new[]{"CommsCalls","calls"},new[]{"CommsMeetings","meetings"},new[]{"CommsLiveMeetings","live meetings"},new[]{"CommsPolls","polls"}})
            HeaderPaneActiveState.Apply(Find<Button>(pair[0]),communicationsPanel.IsVisible&&mode==pair[1]);
    }

    private void PulseCommunicationsUnread()
    {
        if (!SystemParameters.ClientAreaAnimation) return;
        PulseCallRowsUnread();
        var hasChats = unreadChatCounts.Count > 0;
        if (hasChats || unheardVoicemail) PulseUnreadControl(openComms);
        if (hasChats) PulseUnreadControl(Find<Button>("CommsChats"));
        if (unheardVoicemail) PulseUnreadControl(Find<Button>("CommsVoicemail"));
        if(incomingCall!=null){PulseUnreadControl(Find<Button>("CommsCalls"));PulseUnreadControl(incomingMediaShortcut);}
        Dictionary<string,object> feed;
        if(communicationsCache.TryGetValue("live-meetings",out feed)&&WorkHubApi.Rows(feed,"meetings").Any(IsLiveMeeting)){PulseUnreadControl(Find<Button>("CommsLiveMeetings"));PulseUnreadControl(meetingLiveAction);}
        if(communicationsCache.TryGetValue("form-campaigns",out feed)&&WorkHubApi.Rows(feed,"campaigns").Any(x=>!openedCampaigns.Contains(FirstText(x,"campaignId","id"))&&!true.Equals(WorkHubApi.Get(x,"completed"))&&WorkHubApi.Text(ObjectField(x,"state"),"status")=="published"))PulseUnreadControl(Find<Button>("CommsPolls"));
        if(communicationsCache.Where(x=>x.Key.Contains("/messages")).Any(x=>WorkHubApi.Rows(x.Value,"items").Any(row=>false.Equals(WorkHubApi.Get(row,"isRead"))||true.Equals(WorkHubApi.Get(row,"unread")))))PulseUnreadControl(Find<Button>("CommsEmail"));
        if(unreadChatCounts.Count>0){Dictionary<string,object> channels;if(communicationsCache.TryGetValue("channels",out channels)&&WorkHubApi.Rows(channels,"items").Any(x=>!IsDirectChat(x)&&WorkHubApi.Number(x,"unreadCount")>0))PulseUnreadControl(Find<Button>("CommsChannels"));}
        if (!communicationsPanel.IsVisible) return;
        foreach (var item in commsList.Items.OfType<CommsItem>())
        {
            if (unreadChatCounts.ContainsKey(item.Id)||(item.IsVoicemailItem&&string.IsNullOrEmpty(WorkHubApi.Text(item.Fields,"readAt"))))
                PulseUnreadControl(commsList.ItemContainerGenerator.ContainerFromItem(item) as ListBoxItem);
        }
    }

    private static void PulseUnreadControl(UIElement control)
    {
        if (control == null || !control.IsVisible) return;
        control.BeginAnimation(UIElement.OpacityProperty, new DoubleAnimation(1, .73, TimeSpan.FromMilliseconds(500))
        {
            AutoReverse = true,
            FillBehavior = FillBehavior.Stop,
            EasingFunction = new SineEase()
        });
    }

    private void ResetCommunicationsUnread()
    {
        commsPulse.Stop();
        unreadChatCounts.Clear();
        unheardVoicemail = false;
        nextUnreadRead = DateTime.MinValue;
        unreadRevision++;
        UpdateUnreadLabels();
    }

    private const string ConnectorBase = "connectors/accounts";

    private static string CommunicationsRequest(string text)
    {
        var request = text.ToLowerInvariant().Replace('’', '\'').Trim().TrimEnd('?', '.', '!');
        if (Regex.IsMatch(request, @"^(?:(?:do i have |are there |show (?:me )?|let me see )?(?:any |my )?missed calls|did i miss (?:any |a )?calls?)$")) return "missed";
        if (Regex.IsMatch(request, @"^(?:do i have |are there |show (?:me )?|let me see )?(?:any |my )?(?:urgent|important) (?:emails?|mail)$")) return "urgent";
        if (Regex.IsMatch(request, @"^(?:show|open) (?:the |a )?(?:meeting in progress|live meetings?)$")) return "live meetings";
        if (Regex.IsMatch(request, @"^(?:take|open|show) (?:my |a |the )?polls?$")) return "polls";
        var match = Regex.Match(request, @"^(?:open|show)(?: me)?(?: my| the)? (communications|chats|channels|calls|email|emails|meetings)$");
        if (!match.Success) return null;
        var area = match.Groups[1].Value;
        return area == "communications" ? "chats" : area == "emails" ? "email" : area;
    }

    private static bool IsPollCommand(string text)
    {
        return Regex.IsMatch(text.Trim().TrimEnd('.', '?', '!'), @"^(?:vote for .+|review my ballot|submit reviewed ballot)$",
                             RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    }

    private async Task RunPollCommand(string text)
    {
        var command = text.Trim().TrimEnd('.', '?', '!');
        if (command.Equals("submit reviewed ballot", StringComparison.OrdinalIgnoreCase))
        {
            if (commsReview != null && commsReview.Context == "polls" && !commsReview.Attempted)
                await SaveCommunicationsReview();
            else
                commsStatus.Text = "Review your ballot before submitting.";
            return;
        }
        if (command.Equals("review my ballot", StringComparison.OrdinalIgnoreCase))
        {
            ReviewCommunications();
            return;
        }
        var label = command.Substring("vote for ".Length).Trim();
        var matches = commsChoices.Children.OfType<System.Windows.Controls.Primitives.ToggleButton>()
            .Where(choice => string.Equals(Convert.ToString(choice.Content), label, StringComparison.OrdinalIgnoreCase)).ToArray();
        if (matches.Length != 1)
        {
            commsStatus.Text = "Say the exact answer shown on the ballot.";
            return;
        }
        matches[0].IsChecked = true;
        commsStatus.Text = "Selected " + label + ". Say “review my ballot” to review your choices.";
    }

    private void InitializeCommunications()
    {
        InitializeMeetingAudio();
        communicationsPanel = Find<FrameworkElement>("CommunicationsPanel");
        communicationsPanel.IsVisibleChanged += (sender,args) => RefreshCommunicationsTabState();
        commsCompose = Find<FrameworkElement>("CommsCompose");
        mailFields = Find<FrameworkElement>("CommsMailFields");
        commsTitle = Find<TextBlock>("CommsTitle");
        commsBody = Find<TextBlock>("CommsBody");
        commsStatus = Find<TextBlock>("CommsStatus");
        commsTo = Find<TextBox>("CommsTo");
        commsSubject = Find<TextBox>("CommsSubject");
        commsDraft = Find<TextBox>("CommsDraft");
        ApplyButtonInputBackground(commsDraft);
        commsMessages = Find<StackPanel>("CommsMessages");
        commsAccount = Find<ComboBox>("CommsAccount");
        commsList = Find<ListBox>("CommsList");
        commsChoices = Find<StackPanel>("CommsChoices");
        openComms = Find<Button>("OpenCommunications");
        newMail = Find<Button>("CommsNewMail");
        reviewComms = Find<Button>("CommsReviewMessage");
        Find<Button>("CommsInlineSubmit").Click += async (sender,args) => { if(ConversationMode)await Run(SendFromCommunicationsComposer); };
        commsDraft.TextChanged += (sender,args) => UpdateCommunicationsComposerState();
        commsDraft.PreviewKeyDown += async (sender,args) => {
            if(ConversationMode&&args.Key==System.Windows.Input.Key.Enter&&(System.Windows.Input.Keyboard.Modifiers&System.Windows.Input.ModifierKeys.Shift)==0){
                args.Handled=true;if(Find<Button>("CommsInlineSubmit").IsEnabled)await Run(SendFromCommunicationsComposer);
            }
        };
        confirmComms = Find<Button>("CommsConfirmMessage");
        InitializeMailboxPaging();
        InitializeInboxTools();
        InitializeCallCreation();
        InitializeConversationManagement();
        InitializePollCreation();
        InitializeCommunicationsListTools();
        ApplyButtonInputBackground(Find<TextBox>("CommsMailSearch"));
        commsPulse.Tick += async (sender, args) =>
        {
            RefreshPeopleOnMap(desktopSession);
            PulseCommunicationsUnread();
            if (calendarChanged && SystemParameters.ClientAreaAnimation) PulseUnreadControl(headerCalendarShortcut);
            await Task.WhenAll(CheckCommunicationsUnread(), CheckCalendarChanges(),WarmCommunicationsCache());
        };
        Bind("OpenCommunications", () => communicationsPanel.IsVisible && !WebWorkspaceOpen && !StaffingIsOpen
            ? Task.FromResult(false) : OpenCommunications("chats"));
        Bind("CommsChannels", () => OpenCommunications("channels"));
        Bind("CommsChats", () => OpenCommunications("chats"));
        Bind("CommsEmail", () => OpenCommunications("email"));
        Bind("CommsCalls", () => OpenCommunications("calls"));
        Bind("CommsVoicemail", () => OpenCommunications("voicemail"));
        Bind("CommsMeetings", () => OpenCommunications("meetings"));
        Bind("CommsLiveMeetings", JoinLiveMeetingFromList);
        Bind("CommsPolls", () => OpenCommunications("polls", false));
        Bind("CommsRefresh", () => OpenCommunications(commsMode ?? "chats"));
        Bind("CommsConfirmMessage", SaveCommunicationsReview);
        reviewComms.Click += async (sender, args) => { if(ConversationMode)await Run(SubmitConversationMessage);else if(commsMode=="polls"){ReviewCommunications();if(commsReview!=null)await Run(SaveCommunicationsReview);}else ReviewCommunications(); };
        newMail.Click += (sender, args) => StartMail(false);
        Find<Button>("CommsMessageReply").Click += (sender,args) => StartMail(true);
        Find<Button>("CommsMessageForward").Click += (sender,args) => StartForwardMail();
        Bind("CommsMessageAttachments",ShowEmailAttachments);
        commsList.SelectionChanged += async (sender, args) =>
        {
            if(!updatingComms)UpdateMailboxPaging();
            if (!updatingComms && !busy && commsList.SelectedItem is CommsItem)
                await Run(() => LoadCommunicationsItem((CommsItem)commsList.SelectedItem));
        };
        commsAccount.SelectionChanged += async (sender, args) =>
        {
            if (!updatingComms && !busy && commsAccount.SelectedItem is CommsItem)
                await Run(() => LoadMailbox((CommsItem)commsAccount.SelectedItem));
        };
    }

    private void ClearCommunications()
    {
        ++conversationFormGeneration;conversationSubmissions.Clear();
        ClearAvailableTranscript();
        ClearCallCreation();
        ClearPollCreation();
        ResetCommunicationsListTools();
        CloseVoicemailComposer();
        ClearMeetingCreation();
        ResetMailboxPaging();
        if (desktopSession != null)
            foreach (var path in new[] { "channels","voicemail","calls?filter=all","calls?filter=missed","live-meetings","form-campaigns",ConnectorBase })
            {
                try { System.IO.File.Delete(CommunicationsCacheFile(path)); }
                catch (System.IO.IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        foreach (var path in communicationsCache.Keys.ToArray())
        {
            try { System.IO.File.Delete(CommunicationsCacheFile(path)); }
            catch (System.IO.IOException) { }
            catch (UnauthorizedAccessException) { }
        }
        communicationsCache.Clear();
        communicationsRefresh.Clear();
        nextCommunicationsWarm = DateTime.MinValue;
        StopNativeCallWorker();
        ResetCommunicationsUnread();
        var audio = meetingAudio;
        meetingAudio = null;
        if (audio != null) audio.Leaving = true;
        StopMeetingWorker(audio);
        meetingAudioStatus.Text = "";
        commsReview = null;
        commsMode = null;
        updatingComms = true;
        commsList.ItemsSource = commsAccount.ItemsSource = null;
        updatingComms = false;
        ResetCommunicationsDetail();
        communicationsPanel.Visibility = Visibility.Collapsed;
    }

    private void ResetCommunicationsDetail()
    {
        CloseConversationWebTools();
        ++conversationFormGeneration;
        UpdateConversationControls();
        commsDraft.IsReadOnly=false;
        ClearAvailableTranscript();
        StopVoicemail();
        selectedLiveMeeting = null;
        if (meetingAudio == null) meetingAudioStatus.Text = "";
        ShowMeetingAudioControls();
        commsTitle.Text = commsBody.Text = "";
        commsBody.Visibility = Visibility.Visible;
        commsMessages.Children.Clear();
        commsMessages.Visibility = Visibility.Collapsed;
        Find<FrameworkElement>("CommsMessageHeader").Visibility = Visibility.Collapsed;
        Find<FrameworkElement>("CommsMailFrom").Visibility = Visibility.Collapsed;
        commsTo.Clear();
        commsSubject.Clear();
        commsDraft.Clear();
        commsChoices.Children.Clear();
        commsPoll = null;
        replyId = null;
        mailComposeMode = "new";
        commsCompose.Visibility = mailFields.Visibility = reviewComms.Visibility = confirmComms.Visibility = Visibility.Collapsed;
        Find<Button>("CommsInlineSubmit").Visibility = Visibility.Collapsed;
        reviewComms.Content = ConversationMode ? "Submit" : "Review message";
        confirmComms.Content = "Send confirmed message";
    }

    private async Task OpenCommunications(string mode, bool autoOpenPoll = true)
    {
        ShowMap(false);
        calendarBody.Visibility = Visibility.Collapsed;
        communicationsPanel.Visibility = Visibility.Visible;
        deskTitle.Text = "Communications";
        deskStatus.Text = "";
        if (PresentPendingMeetingCreation()||PresentPendingPollCreation()) return;
        commsMode = mode;
        ConfigureCallRowsLayout();
        Find<Button>("CommsVoicemail").Visibility=(mode=="calls"||mode=="missed"||mode=="voicemail")?Visibility.Visible:Visibility.Collapsed;
        UpdateConversationControls();
        UpdatePollCreationButton();
        if(communicationsLoadedMode!=commsMode)ResetCommunicationsListTools();
        Find<Button>("CommsNewCall").Visibility=(mode=="calls"||mode=="missed")?Visibility.Visible:Visibility.Collapsed;
        RefreshCommunicationsTabState();
        ResetMailboxPaging();
        ResetCommunicationsDetail();
        commsList.ItemsSource = null;
        commsAccount.Visibility = newMail.Visibility = Visibility.Collapsed;
        commsStatus.Text = "Loading " + mode + "…";
        if (commsReview != null && commsReview.Attempted)
        {
            PresentPendingReview();
            return;
        }
        commsReview = null;
        if (mode == "email" || mode == "urgent")
        {
            await OpenMailAccounts(mode);
            return;
        }

        Dictionary<string, object> response;
        IEnumerable<CommsItem> items;
        switch (mode)
        {
            case "voicemail":
                response = await ReadCommunications("voicemail");
                if (response == null) return;
                await ReadCallRowFavorites();
                items = WorkHubApi.Rows(response, "items").Select(row => CommsRecord(row, WorkHubApi.Text(row, "senderName"),
                    (WorkHubApi.Text(row, "readAt").Length == 0 ? "New voicemail · " : "Voicemail · ") + ReadTime(row, "createdAt")));
                break;
            case "calls":
            case "missed":
                response = await ReadCommunications("calls?filter=" + (mode == "missed" ? "missed" : "all"));
                if (response == null) return;
                var callRows=WorkHubApi.Rows(response,"items").ToArray();
                var voiceRows=await ReadCommunications("voicemail");
                await ReadCallRowFavorites();
                items = callRows.Select(row => CommsRecord(row,
                    FirstText(row, true.Equals(WorkHubApi.Get(row, "incoming")) ? "callerName" : "recipientName", "title"),
                    WorkHubApi.Text(row, "status").Replace('_', ' ') + " · " + ReadTime(row, "createdAt")))
                    .Concat(WorkHubApi.Rows(voiceRows,"items").Select(row=>CommsRecord(row,WorkHubApi.Text(row,"senderName"),"Voicemail · "+ReadTime(row,"createdAt"))));
                break;
            case "meetings":
                response = await ReadCommunications("calendar?kind=meetings&start=1970-01-01T00:00:00.000Z&end=2100-01-01T00:00:00.000Z");
                if (response == null) return;
                var meetingCalls = await ReadCommunications("calls?filter=all");
                if (meetingCalls == null) return;
                var callOccurrences = new HashSet<string>(WorkHubApi.Rows(meetingCalls,"items").Select(row=>WorkHubApi.Text(row,"occurrenceId")));
                items = WorkHubApi.Rows(response, "meetings").Select(row => ObjectField(row, "item"))
                    .Where(item=>!callOccurrences.Contains(WorkHubApi.Text(ObjectField(item,"occurrence"),"id")))
                    .Select(item => CommsRecord(item, WorkHubApi.Text(ObjectField(item, "meeting"), "title"),
                        ReadTime(ObjectField(item, "occurrence"), "startsAt") + " · " +
                        WorkHubApi.Text(ObjectField(item, "occurrence"), "status").Replace('_', ' ')));
                break;
            case "live meetings":
                response = await ReadCommunications("live-meetings");
                if (response == null) return;
                items = WorkHubApi.Rows(response, "meetings").Where(IsLiveMeeting).Select(item =>
                    CommsRecord(item, WorkHubApi.Text(item, "title"),
                        WorkHubApi.Text(item, "hostName") + " · " + WorkHubApi.Number(item, "connectedCount") + " connected"));
                break;
            case "polls":
                response = await ReadCommunications("form-campaigns");
                if (response == null) return;
                items = WorkHubApi.Rows(response, "campaigns").Where(row => (WorkHubApi.Text(row, "kind") == "poll" || WorkHubApi.Text(row,"kind")=="acknowledgement") &&
                    IsId(WorkHubApi.Text(row, "instanceId")) && !true.Equals(WorkHubApi.Get(row, "completed")) &&
                    WorkHubApi.Text(ObjectField(row, "state"), "status") == "published")
                    .Select(row => CommsRecord(row, WorkHubApi.Text(row, "title"), ReadTime(ObjectField(row, "state"), "deadline")));
                break;
            default:
                response = await ReadCommunications("channels");
                if (response == null) return;
                items = WorkHubApi.Rows(response, "items").Where(row => (mode == "chats") == IsDirectChat(row))
                    .Select(row => CommsRecord(row, WorkHubApi.Text(row, "name"),
                        WorkHubApi.Text(row, "lastMessageAuthorName")));
                break;
        }
        var available = items.ToList();
        SetCommsItems(available, mode);
        AddMeetingCreationControls();UpdatePollCreationButton();
        if(ConversationMode){await RestoreLastConversation(available);return;}
        if (available.Count == 1 && ((mode == "polls" && autoOpenPoll) || mode == "live meetings"))
        {
            updatingComms = true;
            commsList.SelectedItem = available[0];
            updatingComms = false;
            await LoadCommunicationsItem(available[0]);
        }
    }

    private readonly Dictionary<string,Dictionary<string,object>> communicationsCache = new Dictionary<string,Dictionary<string,object>>();
    private readonly Dictionary<string,Task<Dictionary<string,object>>> communicationsRefresh = new Dictionary<string,Task<Dictionary<string,object>>>();
    private DateTime nextCommunicationsWarm;
    private Dictionary<string,object> communicationsCacheSession;

    private void ScopeCommunicationsCache()
    {
        if (ReferenceEquals(communicationsCacheSession,desktopSession)) return;
        communicationsCacheSession = desktopSession;
        communicationsCache.Clear();
        communicationsRefresh.Clear();
        nextCommunicationsWarm = DateTime.MinValue;
    }


    private string CommunicationsCacheFile(string path)
    {
        var scope = string.Join("/",new[] { "userId","activeMembershipId","vendorId","partnerId","role" }
            .Select(key => Convert.ToString(WorkHubApi.Get(desktopSession,key))));
        using (var sha = System.Security.Cryptography.SHA256.Create())
        {
            var hash = BitConverter.ToString(sha.ComputeHash(System.Text.Encoding.UTF8.GetBytes(scope + "/" + path))).Replace("-","");
            return System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"VWIN","CommunicationsCache",hash + ".dat");
        }
    }

    private async Task WarmCommunicationsCache()
    {
        ScopeCommunicationsCache();
        if (desktopSession == null || closed || DateTime.UtcNow < nextCommunicationsWarm) return;
        nextCommunicationsWarm = DateTime.UtcNow.AddSeconds(20);
        var accountsTask = RefreshCommunicationsCache(ConnectorBase);
        var lists = Task.WhenAll(new[] { "channels","voicemail","calls?filter=all","calls?filter=missed","live-meetings","form-campaigns" }
            .Select(path => RefreshCommunicationsCache(path)));
        var accounts = await accountsTask;
        if (accounts != null)
            await Task.WhenAll(WorkHubApi.Rows(accounts,"accounts").Where(row => WorkHubApi.Text(row,"status") == "connected" &&
                new[] { "gmail","outlook" }.Contains(WorkHubApi.Text(row,"provider")))
                .Select(row => RefreshCommunicationsCache(MailSearchPath(CommsRecord(row,WorkHubApi.Text(row,"label"),""),false))));
        await lists;
    }

    private Task<Dictionary<string,object>> RefreshCommunicationsCache(string path)
    {
        Task<Dictionary<string,object>> pending;
        if (communicationsRefresh.TryGetValue(path,out pending)) return pending;
        pending = RefreshCommunicationsCacheCore(path);
        communicationsRefresh[path] = pending;
        return pending;
    }

    private async Task<Dictionary<string,object>> RefreshCommunicationsCacheCore(string path)
    {
        var session = desktopSession;
        var file = CommunicationsCacheFile(path);
        try
        {
            var result = await api.CommunicationsRead(path);
            if (closed || !ReferenceEquals(session,desktopSession)) return null;
            communicationsCache[path] = result;
            try
            {
                var json = new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(result);
                var bytes = System.Text.Encoding.UTF8.GetBytes(json);
                var protectedBytes = System.Security.Cryptography.ProtectedData.Protect(bytes,null,System.Security.Cryptography.DataProtectionScope.CurrentUser);
                System.IO.Directory.CreateDirectory(System.IO.Path.GetDirectoryName(file));
                System.IO.File.WriteAllBytes(file,protectedBytes);
                Array.Clear(bytes,0,bytes.Length);
            }
            catch (System.IO.IOException) { }
            catch (UnauthorizedAccessException) { }
            catch (System.Security.Cryptography.CryptographicException) { }
            if (path == "channels" && communicationsPanel.IsVisible && (commsMode == "chats" || commsMode == "channels") && commsList.SelectedItem == null)
                SetCommsItems(WorkHubApi.Rows(result,"items").Where(row => (commsMode == "chats") == IsDirectChat(row))
                    .Select(row => CommsRecord(row,WorkHubApi.Text(row,"name"),WorkHubApi.Text(row,"lastMessageAuthorName"))).ToList(),commsMode);
            if(path=="channels" && ConversationMode)
                foreach(var row in WorkHubApi.Rows(result,"items"))
                {
                    var item=commsList.Items.Cast<CommsItem>().FirstOrDefault(value=>value.Id==WorkHubApi.Text(row,"id"));
                    if(item==null)continue;
                    item.Title=WorkHubApi.Text(row,"name");item.Subheading=WorkHubApi.Text(row,"lastMessageAuthorName");
                    item.Fields["name"]=item.Title;item.Fields["unreadCount"]=WorkHubApi.Number(row,"unreadCount");item.Fields["lastMessageAt"]=WorkHubApi.Text(row,"lastMessageAt");item.Fields["lastMessagePreview"]=WorkHubApi.Text(row,"lastMessagePreview").Replace("\n"," ").Replace("\r"," ");item.NotifyConversationMetadata();
                }
            var selectedConversation=commsList.SelectedItem as CommsItem;
            if(ConversationMode&&selectedConversation!=null&&path=="channels/"+selectedConversation.Id+"/messages?limit=50")RenderConversationMessages(result);
            // Mailbox pages are refreshed explicitly with their own provider cursor.
            // A background page-one cache refresh must not replace another page.
            return result;
        }
        catch (WorkHubRequestException) { return null; }
        catch (HttpRequestException) { return null; }
        catch (TaskCanceledException) { return null; }
        finally { if (ReferenceEquals(session,desktopSession)) communicationsRefresh.Remove(path); }
    }

    private async Task<Dictionary<string, object>> ReadCommunications(string path)
    {
        ScopeCommunicationsCache();
        if (desktopSession == null) return null;
        var cacheable = path.StartsWith("channels/",StringComparison.Ordinal) && path.Contains("/messages?") || path.StartsWith(ConnectorBase + "/",StringComparison.Ordinal) && path.Contains("/messages?folder=") || new[] { "channels","voicemail","calls?filter=all","calls?filter=missed","live-meetings","form-campaigns",ConnectorBase }.Contains(path);
        if (cacheable)
        {
            Dictionary<string,object> cached;
            if (!communicationsCache.TryGetValue(path,out cached))
            {
                try
                {
                    var bytes = System.IO.File.ReadAllBytes(CommunicationsCacheFile(path));
                    var plain = System.Security.Cryptography.ProtectedData.Unprotect(bytes,null,System.Security.Cryptography.DataProtectionScope.CurrentUser);
                    try { cached = new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<Dictionary<string,object>>(System.Text.Encoding.UTF8.GetString(plain)); }
                    finally { Array.Clear(plain,0,plain.Length); }
                    communicationsCache[path] = cached;
                }
                catch (System.IO.IOException) { }
                catch (UnauthorizedAccessException) { }
                catch (System.Security.Cryptography.CryptographicException) { }
                catch (ArgumentException) { }
            }
            var refresh = RefreshCommunicationsCache(path);
            if (cached != null) return cached;
            return await refresh;
        }
        try { return await ScopedMapRead(() => api.CommunicationsRead(path)); }
        catch (WorkHubRequestException error)
        {
            if (error.Status == HttpStatusCode.Unauthorized && communicationsPanel.IsVisible)
            {
                commsStatus.Text = "This Communications connection requires sign-in or reconnection.";
                return null;
            }
            throw;
        }
    }

    private static bool IsDirectChat(Dictionary<string, object> row)
    {
        return WorkHubApi.Text(row, "contextKind") == "chat" && !WorkHubApi.Text(row, "contextId").StartsWith("group:", StringComparison.Ordinal);
    }

    private static bool IsLiveMeeting(Dictionary<string, object> row)
    {
        var status = WorkHubApi.Text(row, "status");
        return status == "live" || status == "in_progress" || status == "active";
    }

    private static CommsItem CommsRecord(Dictionary<string, object> row, string title, string subheading)
    {
        return new CommsItem { Fields = row, Title = string.IsNullOrWhiteSpace(title) ? "(Untitled)" : title, Subheading = subheading };
    }

    private static string FirstText(Dictionary<string, object> row, params string[] keys)
    {
        return keys.Select(key => WorkHubApi.Text(row, key)).FirstOrDefault(text => !string.IsNullOrWhiteSpace(text)) ?? "";
    }

    private void SetCommsItems(List<CommsItem> items, string section)
    {
        if(CaptureCommunicationsListItems(items,section))return;
        updatingComms = true;
        commsList.ItemsSource = items;
        updatingComms = false;
        UpdateConversationControls();
        if(ConversationMode){commsStatus.Text="";return;}
        commsStatus.Text = (commsMode=="email"||commsMode=="urgent")&&loadedMailbox!=null ? "" : items.Count == 0 ? "No " + section + " found in this view." : items.Count + " · " + section;
    }

    private async Task OpenMailAccounts(string mode)
    {
        var data = await ReadCommunications(ConnectorBase);
        if (data == null) return;
        var accounts = WorkHubApi.Rows(data, "accounts").Where(row => WorkHubApi.Text(row, "status") == "connected" &&
            new[] { "gmail", "outlook" }.Contains(WorkHubApi.Text(row, "provider")) && !string.IsNullOrWhiteSpace(WorkHubApi.Text(row, "id")))
            .Select(row => CommsRecord(row, WorkHubApi.Text(row, "label"), "")).ToArray();
        if (accounts.Length == 0)
        {
            updatingComms = true;
            commsAccount.ItemsSource = null;
            updatingComms = false;
            commsStatus.Text = "Connect a Gmail or Outlook mailbox in VNDRLY to use email.";
            return;
        }
        var prior = commsAccount.SelectedItem as CommsItem;
        var selected = accounts.FirstOrDefault(account => prior != null && account.Id == prior.Id) ?? accounts[0];
        updatingComms = true;
        commsAccount.ItemsSource = accounts;
        commsAccount.SelectedItem = selected;
        updatingComms = false;
        commsAccount.Visibility = Visibility.Visible;
        newMail.Visibility = Visibility.Visible;
        if (mode == "urgent" && accounts.Length > 1)
        {
            var inboxes = await Task.WhenAll(accounts.Select(async account => new
            {
                Account = account, Data = await ReadCommunications(MailSearchPath(account, true))
            }));
            var merged = inboxes.Where(inbox => inbox.Data != null)
                .SelectMany(inbox => MailRows(inbox.Account, inbox.Data)).ToList();
            ResetMailboxPaging();
            SetCommsItems(merged, "important messages");
            if (inboxes.Any(inbox => inbox.Data == null))
                commsStatus.Text = "Some connected inboxes couldn’t be checked. " + merged.Count + " important messages found.";
            return;
        }
        await LoadMailbox(selected);
    }

    private async Task LoadMailbox(CommsItem account)
    {
        await LoadMailboxPage(account,0);
    }

    private static string MailSearchPath(CommsItem account, bool urgent)
    {
        var gmail = WorkHubApi.Text(account.Fields, "provider") == "gmail";
        var folder = gmail ? (urgent ? "IMPORTANT" : "INBOX") : "inbox";
        return Mailbox(account) + "/messages?folder=" + folder + "&limit=50" +
            (urgent && !gmail ? "&q=" + Uri.EscapeDataString("importance:high") : "");
    }

    private static IEnumerable<CommsItem> MailRows(CommsItem account, Dictionary<string, object> data)
    {
        foreach (var row in WorkHubApi.Rows(data, "items"))
        {
            var item = CommsRecord(row, WorkHubApi.Text(row, "subject"),
                WorkHubApi.Text(row, "from") + " · " + ReadTime(row, "date"));
            item.Account = account;
            item.MailStarred = true.Equals(WorkHubApi.Get(row,"starred"));
            item.MailFlagged = true.Equals(WorkHubApi.Get(row,"flagged")) ||
                (WorkHubApi.Text(account.Fields,"provider")=="outlook" && item.MailStarred);
            item.MailDate = ReadTime(row,"date");
            item.MailSubject = WorkHubApi.Text(row,"subject");
            var sender = WorkHubApi.Text(row,"from");
            try { var address = new MailAddress(sender); sender = string.IsNullOrWhiteSpace(address.DisplayName) ? address.Address : address.DisplayName; }
            catch (FormatException) { }
            item.MailSender = string.IsNullOrWhiteSpace(sender) ? "Unknown sender" : sender;
            yield return item;
        }
    }

    private static string Mailbox(CommsItem account) { return ConnectorBase + "/" + Uri.EscapeDataString(account.Id); }

    private async Task LoadCommunicationsItem(CommsItem item)
    {
        if (PresentPendingMeetingCreation()||PresentPendingPollCreation()) return;
        if (commsReview != null && commsReview.Attempted) { PresentPendingReview(); return; }
        commsReview = null;
        ResetCommunicationsDetail();
        AddMeetingCreationControls();
        commsTitle.Text = item.Title;
        RememberConversation(item);
        switch (commsMode)
        {
            case "voicemail":
                if(IsCallRowsMode){ExpandCallRow(item,item);return;}
                commsBody.Text = item.Subheading;
                BuildVoicemailPresentation(item);
                AddAvailableTranscriptControls(item);
                return;
            case "calls":
            case "missed":
                if(IsCallRowsMode){ExpandCallRow(item,item.IsVoicemailItem?item:null);return;}
                if(item.IsVoicemailItem){BuildVoicemailPresentation(item);AddAvailableTranscriptControls(item);return;}
                commsBody.Text = item.Subheading + "\n" + (true.Equals(WorkHubApi.Get(item.Fields, "incoming")) ? "Incoming call" : "Outgoing call");
                AddCallLogActions(item);
                AddAvailableTranscriptControls(item);
                return;
            case "live meetings":
                var occurrence = WorkHubApi.Text(item.Fields, "occurrenceId");
                if (!IsId(occurrence)) return;
                var lobby = await ReadCommunications("live-meetings/" + occurrence);
                if (lobby == null) return;
                var live = ObjectField(lobby, "meeting");
                commsBody.Text = "Host: " + WorkHubApi.Text(live, "hostName") + "\n" +
                    WorkHubApi.Number(live, "connectedCount") + " connected · " +
                    (true.Equals(WorkHubApi.Get(live, "canEnter")) ? "Room access available" : "Host admission required") +
                    "\n" + WorkHubApi.Text(live, "agenda");
                if (true.Equals(WorkHubApi.Get(live, "canEnter")))
                    selectedLiveMeeting = occurrence;
                AddAvailableTranscriptControls(item);
                ShowMeetingAudioControls();
                if(enterLiveMeeting&&!string.IsNullOrEmpty(selectedLiveMeeting)){enterLiveMeeting=false;await StartMeetingAudio();}
                return;
            case "meetings":
                var meeting = ObjectField(item.Fields, "meeting");
                commsBody.Text = item.Subheading + "\n" + WorkHubApi.Text(meeting, "agenda") +
                    "\n\nOpen live meetings to join an active room.";
                AddAvailableTranscriptControls(item);
                return;
            case "polls":
                await LoadPoll(item);
                return;
            case "email":
            case "urgent":
                var account = item.Account ?? commsAccount.SelectedItem as CommsItem;
                if (account == null || string.IsNullOrWhiteSpace(item.Id)) return;
                var mailSession = desktopSession;
                var message = await ReadCommunications(Mailbox(account) + "/messages/" + Uri.EscapeDataString(item.Id));
                if (message == null || closed || !ReferenceEquals(mailSession,desktopSession) || !ReferenceEquals(commsList.SelectedItem,item)) return;
                item.Fields = message;
                commsBody.Text = "";
                BuildEmailPresentation(item, account, message);
                UpdateMailboxPaging();
                return;
            default:
                if (!IsId(item.Id)) return;
                var result = await ReadCommunications("channels/" + item.Id + "/messages?limit=50");
                if (result == null || commsList.SelectedItem!=item) return;
                var messages = RenderConversationMessages(result);
                var latest=messages.LastOrDefault();
                if(latest!=null){item.Subheading=WorkHubApi.Text(latest,"authorName");item.Fields["lastMessagePreview"]=WorkHubApi.Text(latest,"body").Replace("\r"," ").Replace("\n"," ");item.Fields["lastMessageAt"]=WorkHubApi.Text(latest,"createdAt");item.NotifyConversationMetadata();}
                UpdateConversationRecipients(item);
                commsCompose.Visibility = Visibility.Visible;
                reviewComms.Visibility = Visibility.Collapsed;
                Find<Button>("CommsInlineSubmit").Visibility = Visibility.Visible;
                UpdateCommunicationsComposerState();
                reviewComms.Content="Submit";
                CommsReview pending;
                if(conversationSubmissions.TryGetValue(GateOperationJournal.Scope(desktopSession)+":"+item.Id,out pending)){commsDraft.Text=pending.Detail;commsDraft.IsReadOnly=true;}
                if (ConversationMode && (unreadChatCounts.ContainsKey(item.Id) || WorkHubApi.Number(item.Fields, "unreadCount") > 0))
                {
                    var lastMessage = messages.LastOrDefault();
                    var lastMessageId = WorkHubApi.Text(lastMessage, "id");
                    if (IsId(lastMessageId))
                    {
                        await api.CommunicationsSend("channels/" + item.Id + "/read-cursor",
                            new { lastMessageId }, HttpMethod.Put);
                        unreadRevision++;
                        unreadChatCounts.Remove(item.Id);
                        item.Fields["unreadCount"] = 0;
                        item.NotifyConversationMetadata();
                        UpdateUnreadLabels();
                    }
                }
                return;
        }
    }

    private async Task LoadPoll(CommsItem item)
    {
        openedCampaigns.Add(FirstText(item.Fields,"campaignId","id"));
        var id = WorkHubApi.Text(item.Fields, "instanceId");
        if (!IsId(id)) return;
        var poll = await ReadCommunications("form-campaigns/instances/" + id);
        if (poll == null) return;
        var config = ObjectField(poll, "config");
        var pollState = ObjectField(poll, "state");
        commsBody.Text = WorkHubApi.Text(config, "question") + "\n" + WorkHubApi.Text(config, "description") +
            "\nCloses " + ReadTime(pollState, "deadline");
        if (!true.Equals(WorkHubApi.Get(poll, "canSubmit")))
        {
            commsStatus.Text = "This ballot is available for review.";
            return;
        }
        commsPoll = poll;
        if(WorkHubApi.Text(config,"kind")=="acknowledgement"){
            commsBody.Text=WorkHubApi.Text(config,"policyText");var acknowledge=ConversationCheck("I acknowledge this policy","acknowledge");commsChoices.Children.Add(acknowledge);reviewComms.Content="Submit";reviewComms.Visibility=Visibility.Visible;return;
        }
        var single = WorkHubApi.Number(config, "maxSelections") <= 1;
        foreach (var choice in WorkHubApi.Rows(config, "choices"))
        {
            var idValue = WorkHubApi.Text(choice, "id");
            var text = WorkHubApi.Text(choice, "label");
            if (idValue.Length == 0 || text.Length == 0) continue;
            System.Windows.Controls.Primitives.ToggleButton itemChoice =
                single ? (System.Windows.Controls.Primitives.ToggleButton)new RadioButton { GroupName = "VWinBallot" } : new CheckBox();
            itemChoice.Content = text;
            itemChoice.Tag = idValue;
            itemChoice.Margin = new Thickness(0, 4, 0, 4);
            commsChoices.Children.Add(itemChoice);
        }
        reviewComms.Content = "Submit";
        reviewComms.Visibility = Visibility.Visible;
    }

    private void StartMail(bool reply)
    {
        if (PresentPendingMeetingCreation()||PresentPendingPollCreation()) return;
        if (commsReview != null && commsReview.Attempted) { PresentPendingReview(); return; }
        var item = commsList.SelectedItem as CommsItem;
        if (reply && (item == null || string.IsNullOrWhiteSpace(item.Id))) return;
        commsReview = null;
        confirmComms.Visibility = Visibility.Collapsed;
        commsCompose.Visibility = mailFields.Visibility = reviewComms.Visibility = Visibility.Visible;
        commsTo.Text = reply ? WorkHubApi.Text(item.Fields, "from") : "";
        if(reply)try { commsTo.Text=new MailAddress(commsTo.Text).Address; } catch(FormatException) { }
        var subject = reply ? WorkHubApi.Text(item.Fields, "subject") : "";
        commsSubject.Text = reply && !subject.StartsWith("Re:", StringComparison.OrdinalIgnoreCase) ? "Re: " + subject : subject;
        replyId = reply ? item.Id : null;
        mailComposeMode = reply ? "reply" : "new";
        commsDraft.Clear();
        commsDraft.Focus();
    }

    private static object CommsEnvelope(string operation, string type, int owner, object payload, int? version = null)
    {
        return new { operationId = operation, owner = new { type, id = owner },
            context = new { kind = "organization", id = owner }, expectedVersion = version, payloadVersion = 1, payload };
    }

    private void ReviewCommunications()
    {
        if (PresentPendingMeetingCreation()||PresentPendingPollCreation()) return;
        if (commsReview != null && commsReview.Attempted) { PresentPendingReview(); return; }
        var item = commsList.SelectedItem as CommsItem;
        var account = replyId != null && item != null && item.Account != null ? item.Account : commsAccount.SelectedItem as CommsItem;
        var review = new CommsReview { OperationId = Guid.NewGuid().ToString(), Scope = GateOperationJournal.Scope(desktopSession) };
        if (commsMode == "polls")
        {
            if (item == null || commsPoll == null) return;
            var selections = commsChoices.Children.OfType<System.Windows.Controls.Primitives.ToggleButton>()
                .Where(choice => choice.IsChecked == true).ToArray();
            if (selections.Length == 0) { commsStatus.Text = "Choose an answer first."; return; }
            var max = WorkHubApi.Number(ObjectField(commsPoll, "config"), "maxSelections");
            if (max <= 0 || selections.Length > max) { commsStatus.Text = "Select at most " + max + " choices."; return; }
            var version = WorkHubApi.Number(commsPoll, "version");
            if (version <= 0) return;
            var partner = WorkHubApi.Number(desktopSession, "partnerId");
            var owner = partner > 0 ? partner : WorkHubApi.Number(desktopSession, "vendorId");
            if (owner <= 0) return;
            review.Path = "form-campaigns/instances/" + WorkHubApi.Text(item.Fields, "instanceId") + "/respond";
            review.Title = "Review ballot · " + item.Title;
            review.Detail = string.Join("\n", selections.Select(choice => Convert.ToString(choice.Content)));
            object ballot=WorkHubApi.Text(ObjectField(commsPoll,"config"),"kind")=="acknowledgement"?(object)new {acknowledged=true}:new {choices=selections.Select(choice=>(string)choice.Tag).ToArray()};
            review.Payload = CommsEnvelope(review.OperationId, partner > 0 ? "partner" : "vendor", owner,ballot,version);
        }
        else if (commsMode == "email" || commsMode == "urgent")
        {
            if (account == null || string.IsNullOrWhiteSpace(commsDraft.Text) || string.IsNullOrWhiteSpace(commsSubject.Text))
            { commsStatus.Text = "Enter a recipient, subject, and message."; return; }
            string[] recipients;
            try { recipients = commsTo.Text.Split(new[] { ';', ',' }, StringSplitOptions.RemoveEmptyEntries)
                .Select(address => new MailAddress(address.Trim()).Address).Distinct(StringComparer.OrdinalIgnoreCase).ToArray(); }
            catch (FormatException) { commsStatus.Text = "Enter valid email addresses separated by semicolons."; return; }
            if (recipients.Length == 0) { commsStatus.Text = "Enter an email recipient."; return; }
            review.Path = Mailbox(account) + "/mail";
            review.Title = "Review email · " + commsSubject.Text;
            review.Detail = "From " + account.Title + "\nTo " + string.Join(", ", recipients) + "\n\n" + commsDraft.Text;
            if(mailComposeMode=="forward"&&item!=null)
            {
                var attachments=WorkHubApi.Rows(item.Fields,"attachments").Select(row=>WorkHubApi.Text(row,"name")).ToArray();
                review.Detail += "\n\nOriginal attachments: "+(attachments.Length==0?"None":string.Join(", ",attachments));
            }
            var mail = new Dictionary<string, object>
                { { "to", recipients }, { "cc", new string[0] }, { "bcc", new string[0] }, { "subject", commsSubject.Text },
                  { "text", commsDraft.Text }, { "attachments", new object[0] }, { "mode", mailComposeMode } };
            if (replyId != null)
                mail.Add("replyId", replyId);
            review.Payload = new { operationId = review.OperationId, draft = false, mail };
        }
        else
        {
            if (item == null || !IsId(item.Id) || string.IsNullOrWhiteSpace(commsDraft.Text))
            { commsStatus.Text = "Choose a conversation and enter a message."; return; }
            var ownerType = WorkHubApi.Text(item.Fields, "ownerOrgType");
            var owner = WorkHubApi.Number(item.Fields, "ownerOrgId");
            if (owner <= 0 || (ownerType != "vendor" && ownerType != "partner")) return;
            review.Path = "channels/" + item.Id + "/messages";
            review.Title = "Review message · " + item.Title;
            review.Detail = commsDraft.Text;
            review.Payload = CommsEnvelope(review.OperationId, ownerType, owner, new { body = commsDraft.Text, mentionUserIds = new int[0] });
        }
        review.Context = commsMode;
        commsReview = review;
        PresentPendingReview();
    }

    private void PresentPendingReview()
    {
        if (commsReview == null) return;
        commsMessages.Visibility = Visibility.Collapsed;
        Find<FrameworkElement>("CommsMessageHeader").Visibility = Visibility.Collapsed;
        Find<FrameworkElement>("CommsMailFrom").Visibility = Visibility.Collapsed;
        commsTitle.Text = commsReview.Title;
        commsBody.Text = commsReview.Detail;
        commsStatus.Text = commsReview.Attempted ? "Delivery is unverified. Retry uses the same operation." : "Review the exact content before confirming.";
        commsCompose.Visibility = reviewComms.Visibility = newMail.Visibility = Visibility.Collapsed;
        commsChoices.Children.Clear();
        confirmComms.Content = commsReview.Attempted ? "Retry original request" :
            commsReview.Path.EndsWith("/respond", StringComparison.Ordinal) ? "Submit reviewed ballot" : "Send confirmed message";
        confirmComms.Visibility = Visibility.Visible;
    }

    private async Task SaveCommunicationsReview()
    {
        var review = commsReview;
        if (review == null || !communicationsPanel.IsVisible || review.Scope != GateOperationJournal.Scope(desktopSession))
            return;
        var current = await api.Session();
        if(closed||!ReferenceEquals(review,commsReview)||review.Scope!=GateOperationJournal.Scope(desktopSession))return;
        if (!SameCompany(current, desktopSession))
        {
            ClearSession();
            authStatus.Text = "The VNDRLY company changed. Sign in again.";
            return;
        }
        review.Attempted = true;
        try
        {
            var response = await api.CommunicationsSend(review.Path, review.Payload);
            if (!review.Path.EndsWith("/mail", StringComparison.Ordinal) && WorkHubApi.Text(response, "operationId") != review.OperationId)
            { PresentPendingReview(); return; }
            if(review.Path.EndsWith("/mail",StringComparison.Ordinal)&&string.IsNullOrWhiteSpace(WorkHubApi.Text(response,"id")))
            { PresentPendingReview();commsStatus.Text="Mail delivery could not be verified. Check Sent before retrying the original request.";return; }
            commsReview = null;
            await OpenCommunications(review.Context, false);
            commsStatus.Text = review.Path.EndsWith("/respond", StringComparison.Ordinal) ? "Ballot response saved." : "Message submitted.";
        }
        catch (System.Net.Http.HttpRequestException) { PresentPendingReview(); }
        catch (System.Threading.Tasks.TaskCanceledException) { PresentPendingReview(); }
        catch (InvalidOperationException) { PresentPendingReview(); }
        catch (ArgumentException) { PresentPendingReview(); }
        catch (WorkHubRequestException error)
        {
            if ((int)error.Status < 500 && error.Status != HttpStatusCode.RequestTimeout &&
                error.Status != HttpStatusCode.Conflict && (int)error.Status != 429)
            {
                commsReview = null;
                confirmComms.Visibility = Visibility.Collapsed;
                commsStatus.Text = "VNDRLY declined the request. Refresh and review the current record.";
            }
            else
            {
                PresentPendingReview();
                if(error.Code=="delivery_unconfirmed_check_sent_before_retrying")
                    commsStatus.Text="Mail delivery is unconfirmed. Check Sent in your mail account; the original request is retained to prevent duplicate sends.";
            }
        }
    }
}
