using System;
using System.IO;
using System.Diagnostics;
using System.Web.Script.Serialization;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Threading;
using System.Windows.Controls;
using System.Windows.Media;

internal sealed partial class WorkHubDesk
{
    private Process nativeCallWorker;
    private MeetingAudio nativeCallAudio;
    private readonly DesktopAlertSounds alertSounds = new DesktopAlertSounds();
    private bool nativeCallStarting;
    private string nativeCallId;
    private string nativeCallName;
    private bool nativeCallMuted;
    private bool pollingCall;
    private DispatcherTimer callWatch;

    private Button incomingMediaShortcut;
    private TextBlock incomingMediaLabel;
    private readonly DispatcherTimer incomingMediaPoll = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
    private CommsItem incomingCall, startingMeeting;
    private bool pollingIncomingMedia;
    private DateTime nextMeetingPoll;
    private System.Collections.Generic.Dictionary<string,object> incomingAlertPreferences;

    private void InitializeIncomingMedia()
    {
        incomingMediaShortcut = Find<Button>("IncomingMediaShortcut");
        incomingMediaLabel = Find<TextBlock>("IncomingMediaLabel");
        incomingMediaPoll.Tick += async (sender,args) => await RefreshIncomingMedia();
        Bind("IncomingMediaShortcut", AnswerIncomingMedia);
    }

    private void ClearIncomingMedia()
    {
        alertSounds.Stop();
        alertSessionStarted=DateTime.UtcNow;
        incomingAlertPreferences=null;
        incomingMediaPoll.Stop();
        incomingCall = startingMeeting = null;
        nextMeetingPoll = DateTime.MinValue;
        RenderIncomingMedia();
    }

    private async Task RefreshIncomingMedia()
    {
        var session = desktopSession;
        if (session == null || closed || pollingIncomingMedia) return;
        pollingIncomingMedia = true;
        try
        {
            var calls = ReadUnreadFeed("calls?filter=live");
            var preferences = ReadIncomingAlertPreferences();
            Task<System.Collections.Generic.Dictionary<string,object>> meetings = null;
            var now = DateTime.UtcNow;
            if (now >= nextMeetingPoll)
            {
                nextMeetingPoll = now.AddSeconds(9);
                meetings = ReadUnreadFeed("live-meetings");
            }
            var callResult = await calls;
            var soundPreferences = await preferences;
            if (closed || !ReferenceEquals(session,desktopSession)) return;
            incomingAlertPreferences = soundPreferences;
            incomingCall = SelectRingingCall(callResult);
            RenderIncomingMedia();
            if (meetings == null) return;
            var meetingResult = await meetings;
            if (closed || !ReferenceEquals(session,desktopSession)) return;
            startingMeeting = SelectLiveMeetingAlert(meetingResult);
            RenderIncomingMedia();
        }
        catch (InvalidOperationException) { }
        catch (ArgumentException) { }
        finally { pollingIncomingMedia = false; }
    }

        private async Task<System.Collections.Generic.Dictionary<string,object>> ReadIncomingAlertPreferences(){
        try{return await api.StaffingRead("notifications/preferences");}
        catch(System.Net.Http.HttpRequestException){return null;}
        catch(WorkHubRequestException){return null;}
        catch(TaskCanceledException){return null;}
        catch(InvalidOperationException){return null;}
    }

    private static CommsItem SelectRingingCall(System.Collections.Generic.Dictionary<string,object> data)
    {
        var row = WorkHubApi.Rows(data,"items").FirstOrDefault(item =>
            true.Equals(WorkHubApi.Get(item,"incoming")) && WorkHubApi.Text(item,"status") == "ringing" &&
            IsId(WorkHubApi.Text(item,"id")));
        if (row == null) return null;
        var caller = FirstText(row,"callerName","title");
        return CommsRecord(row, caller.Length == 0 ? "Unknown caller" : caller, "");
    }

    private static CommsItem SelectLiveMeetingAlert(System.Collections.Generic.Dictionary<string,object> data)
    {
        var row = WorkHubApi.Rows(data,"meetings").FirstOrDefault(item =>
            IsLiveMeeting(item) && IsId(WorkHubApi.Text(item,"occurrenceId")));
        return row == null ? null : CommsRecord(row,WorkHubApi.Text(row,"title"),"");
    }

    private void RenderIncomingMedia()
    {
        var call = nativeCallId == null ? incomingCall : null;
        var meeting = nativeCallId == null && meetingAudio == null ? startingMeeting : null;
        alertSounds.UpdateIncoming(call == null || !IncomingSoundAllowed(incomingAlertPreferences,false) ? null : call.Id,
            meeting == null || !IncomingSoundAllowed(incomingAlertPreferences,true) ? null : WorkHubApi.Text(meeting.Fields,"occurrenceId"));
        var label = call != null ? "Incoming call from " + call.Title
            : meeting != null ? "Meeting starting now · " + meeting.Title : "";
        if (incomingMediaLabel.Text != label)
        {
            incomingMediaLabel.Text = label;
            incomingMediaShortcut.ToolTip = label;
            System.Windows.Automation.AutomationProperties.SetName(incomingMediaShortcut,label);
        }
        incomingMediaShortcut.Visibility = label.Length == 0 ? System.Windows.Visibility.Collapsed : System.Windows.Visibility.Visible;
        incomingMediaShortcut.IsEnabled = !busy;
    }

    private async Task AnswerIncomingMedia()
    {
        alertSounds.Stop();
        if (nativeCallId != null) return;
        var call = incomingCall;
        if (call != null)
        {
            if (meetingAudio != null) { ShowStatus("Leave the current meeting before answering the call."); return; }
            await AcceptNativeCall(call);
            incomingCall = null;
            RenderIncomingMedia();
            return;
        }
        var meeting = startingMeeting;
        if (meeting == null || meetingAudio != null) return;
        var occurrence = WorkHubApi.Text(meeting.Fields,"occurrenceId");
        var data = await ReadCommunications("live-meetings/" + occurrence);
        var details = ObjectField(data,"meeting");
        if (!IsLiveMeeting(details) || !true.Equals(WorkHubApi.Get(details,"canEnter")))
        {
            await OpenCommunications("live meetings");
            return;
        }
        selectedLiveMeeting = occurrence;
        commsTitle.Text = meeting.Title;
        await StartMeetingAudio();
        RenderIncomingMedia();
    }

    private void AddCallLogActions(CommsItem item,Panel inlineHost=null)
    {
        var target=inlineHost??commsChoices;
        if (nativeCallId != null)
        {
            var mute = StaffButton(nativeCallMuted ? "Unmute" : "Mute", async () =>
            {
                if (nativeCallWorker == null || nativeCallWorker.HasExited) return;
                nativeCallMuted = !nativeCallMuted;
                await SetNativeCallMicrophone(!nativeCallMuted);
                await LoadCommunicationsItem(item);
            });
            mute.IsEnabled = nativeCallWorker != null;
            target.Children.Add(mute);
            target.Children.Add(StaffButton("End call", EndNativeCall));
            return;
        }

        var incoming = true.Equals(WorkHubApi.Get(item.Fields, "incoming"));
        if (incoming && WorkHubApi.Text(item.Fields, "status") == "ringing" && IsId(item.Id))
        {
            target.Children.Add(StaffButton("Answer call", () => AcceptNativeCall(item)));
            target.Children.Add(StaffButton("Decline", async () =>
            {
                await api.CommunicationsSend("calls/" + item.Id + "/respond", new { action = "decline" });
                await OpenCommunications("calls");
            }));
            return;
        }
        if (VoicemailDraftState.Eligible(WorkHubApi.Text(item.Fields,"status"),WorkHubApi.Number(item.Fields,"callerUserId"),WorkHubApi.Number(desktopSession,"userId")) && IsId(item.Id))
            target.Children.Add(StaffButton("Leave voicemail", () => OpenCallVoicemail(item)));
        var recipient = WorkHubApi.Number(item.Fields, incoming ? "callerUserId" : "recipientUserId");
        if (recipient > 0){
            target.Children.Add(StaffButton("Return Call", () => DialNativeCall(item.Title, recipient)));
            if(!VoicemailDraftState.Eligible(WorkHubApi.Text(item.Fields,"status"),WorkHubApi.Number(item.Fields,"callerUserId"),WorkHubApi.Number(desktopSession,"userId")))
                target.Children.Add(StaffButton("Leave Voicemail",()=>DialNativeCall(item.Title,recipient)));
        }
    }

    private string NativeCallProgram { get { return Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "V-WIN-Media.exe"); } }

    private async Task<string> AskToCall(string target)
    {
        if (string.IsNullOrWhiteSpace(target)) return "Who would you like to call?";
        if (target.Length > 100) return "What is the name of the person you want to call?";
        var contacts = await ReadCommunications("people?directory=calls&search=" + Uri.EscapeDataString(target.Trim()));
        if (contacts == null) return "I couldn't load the VNDRLY call directory.";
        var people = WorkHubApi.Rows(contacts, "items").ToArray();
        var exact = people.Where(person => string.Equals(FirstText(person, "displayName", "name"), target.Trim(), StringComparison.OrdinalIgnoreCase)).ToArray();
        if (exact.Length > 0) people = exact;
        if (people.Length != 1)
            return people.Length == 0 ? "I couldn't find that person in your VNDRLY call directory."
                : "I found more than one match. Who did you mean?";
        var selected = people[0];
        var recipient = WorkHubApi.Number(selected, "userId");
        if (recipient <= 0) recipient = WorkHubApi.Number(selected, "id");
        if (recipient <= 0) return "I couldn't resolve that VNDRLY contact.";
        if (!communicationsPanel.IsVisible || commsMode != "calls") await OpenCommunications("calls");
        await DialNativeCall(FirstText(selected, "displayName", "name"), recipient);
        return commsStatus.Text;
    }

    private async Task AcceptNativeCall(CommsItem item)
    {
        alertSounds.Stop();
        if(VoicemailMicrophoneBusy){ShowStatus("Finish voicemail recording before answering a call.");return;}
        if (!File.Exists(NativeCallProgram) || nativeCallId != null) return;
        if(nativeCallStarting)return;
        nativeCallStarting=true;
        try {
            await api.CommunicationsSend("calls/" + item.Id + "/respond", new { action = "accept" });
            await BeginNativeCall(item.Id, item.Title, "active");
        } finally { nativeCallStarting=false; }
    }

    private async Task<string> DialNativeCall(string title, int recipient, Guid? operationId = null)
    {
        if(voiceCapture!=null||listening){commsStatus.Text="Finish the current voice session before starting a call.";return null;}
        if(VoicemailMicrophoneBusy){commsStatus.Text="Finish voicemail recording before starting a call.";return null;}
        if (!File.Exists(NativeCallProgram))
        {
            commsStatus.Text = "The native audio worker is unavailable.";
            return null;
        }
        if (nativeCallId != null) return null;
        if (meetingAudio != null) { commsStatus.Text = "Leave meeting audio before starting a call."; return null; }
        if(nativeCallStarting)return null;
        var callSession=desktopSession;var callScope=GateOperationJournal.Scope(desktopSession);
        nativeCallStarting=true;
        try {
            var authority=await api.Session();
            if(!ReferenceEquals(callSession,desktopSession)||callScope!=GateOperationJournal.Scope(desktopSession)||!SameCompany(callSession,authority)){
                commsStatus.Text="The authoritative user or company changed. Sign in again before starting a call.";return null;
            }
            if(nativeCallId!=null||meetingAudio!=null||VoicemailMicrophoneBusy||voiceCapture!=null||listening){commsStatus.Text="Finish the current voice session before starting a call.";return null;}
            var call = await api.CommunicationsSend("calls", new { recipientUserId = recipient, operationId = operationId ?? Guid.NewGuid() });
            var id = WorkHubApi.Text(call, "id");
            if (!IsId(id)) throw new InvalidOperationException("VNDRLY did not return a call ID.");
            if(!ReferenceEquals(callSession,desktopSession)||callScope!=GateOperationJournal.Scope(desktopSession))return id;
            await BeginNativeCall(id, title, WorkHubApi.Text(call, "status"));
            return id;
        } finally { nativeCallStarting=false; }
    }

    private async Task BeginNativeCall(string id, string name, string status)
    {
        if (status != "active" && status != "ringing")
        {
            commsStatus.Text = "Call status: " + status.Replace('_', ' ') + ".";
            return;
        }
        nativeCallId = id;
        nativeCallName = name;
        nativeCallMuted = false;
        callWatch = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2) };
        callWatch.Tick += async (sender, args) => await RefreshNativeCall();
        callWatch.Start();
        var item = commsList.SelectedItem as CommsItem;
        if (item != null) await LoadCommunicationsItem(item);
        commsStatus.Text = status == "ringing" ? "Calling " + name + "…" : "Connecting audio…";
        if (status == "active") await RefreshNativeCall();
        await ShowCallProjection();
    }

    private async Task RefreshNativeCall()
    {
        var id = nativeCallId;
        if (pollingCall || id == null) return;
        pollingCall = true;
        bool failed = false;
        try
        {
            var reply = await api.CommunicationsRead("calls?callId=" + Uri.EscapeDataString(id));
            if (id != nativeCallId) return;
            var state = WorkHubApi.Text(WorkHubApi.Rows(reply, "items").FirstOrDefault(), "status");
            if (state == "ringing") return;
            if (state != "active")
            {
                StopNativeCallWorker();
                commsStatus.Text = string.IsNullOrEmpty(state) ? "Call ended." : "Call " + state.Replace('_', ' ') + ".";
                return;
            }
            if (nativeCallWorker == null) await ConnectNativeAudio(id);
            else await RefreshNativeCallAuthority();
        }
        catch (Exception) { failed = true; }
        finally { pollingCall = false; }
        if (!failed || id != nativeCallId) return;
        try { await EndNativeCall(); }
        catch (Exception) { }
        commsStatus.Text = "Call audio could not connect.";
    }

    private async Task ConnectNativeAudio(string id)
    {
        await BeginNativeCallAuthority(id);
        var access = await api.CommunicationsSend("calls/" + id + "/livekit", new { });
        if (id != nativeCallId) return;
        var worker = new Process
        {
            StartInfo = new ProcessStartInfo(NativeCallProgram, "--workhub-call")
            {
                UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardInput = true, RedirectStandardOutput = true
            },
            EnableRaisingEvents = true
        };
        worker.OutputDataReceived += (source, args) =>
        {
            if (args.Data == null) return;
            window.Dispatcher.BeginInvoke(new Action(async () =>
            {
                if (nativeCallWorker != worker) return;
                var message = new JavaScriptSerializer().Deserialize<System.Collections.Generic.Dictionary<string, object>>(args.Data);
                if (RenderVideoEvent(message,"Call")) return;
                var op = WorkHubApi.Text(message, "op");
                if (op == "transcription-pcm") { ReceiveNativeTranscription(nativeCallAudio,message); return; }
                if (op == "peer-audio") commsStatus.Text = "Voice call connected with " + nativeCallName + ".";
                if (op == "error" || op == "disconnected") await NativeAudioLost(worker);
            }));
        };
        worker.Exited += (source, args) => window.Dispatcher.BeginInvoke(new Action(async () => await NativeAudioLost(worker)));
        if (!worker.Start()) throw new InvalidOperationException("Could not start call audio.");
        nativeCallWorker = worker;
        nativeCallAudio.Worker=worker;
        if (rightVideoPane == "Call" && rightVideo != null) rightVideo.Camera.IsEnabled = true;
        worker.StandardInput.AutoFlush = true;
        worker.BeginOutputReadLine();
        await worker.StandardInput.WriteLineAsync(new JavaScriptSerializer().Serialize(new
        {
            url = WorkHubApi.Text(access, "url"), token = WorkHubApi.Text(access, "token"),
            until = new DateTimeOffset(nativeCallAudio.LeaseExpires).ToUnixTimeMilliseconds()
        }));
        SendMeetingMedia(nativeCallAudio,new {op="mute",muted=false,until=new DateTimeOffset(nativeCallAudio.LeaseExpires).ToUnixTimeMilliseconds()});
        await RefreshNativeCallAuthority();
        var item = commsList.SelectedItem as CommsItem;
        if (item != null && communicationsPanel.IsVisible && commsMode == "calls") await LoadCommunicationsItem(item);
        commsStatus.Text = "Connecting audio…";
    }

    private async Task NativeAudioLost(Process worker)
    {
        if (nativeCallWorker != worker) return;
        try { await EndNativeCall(); }
        catch (Exception) { }
        commsStatus.Text = "Call audio disconnected.";
    }

    private async Task EndNativeCall()
    {
        var id = nativeCallId;
        StopNativeCallWorker();
        if (id != null) await api.CommunicationsSend("calls/" + id + "/respond", new { action = "end" });
        if (communicationsPanel.IsVisible && commsMode == "calls") await OpenCommunications("calls");
        commsStatus.Text = "Call ended.";
    }

    private void StopNativeCallWorker()
    {
        var authority=nativeCallAudio;
        nativeCallAudio=null;
        if(authority!=null) { authority.Leaving=true; StopNativeTranscription(authority); ReleaseNativeCallAuthority(authority); }
        if (callWatch != null) callWatch.Stop();
        callWatch = null;
        var worker = nativeCallWorker;
        nativeCallWorker = null;
        nativeCallId = null;
        if (rightVideoPane == "Call" && rightVideo != null)
        {
            rightVideo.Camera.IsEnabled = false;
            rightVideo.WantsCamera = false;
            rightVideo.Status.Text = "";
        }
        if (worker == null) return;
        StopMediaProcess(worker);
    }

    private MediaPlayer voicemailPlayer;
    private string voicemailFile;

    private async Task<bool> PlaySelectedVoicemail(string sender)
    {
        if (commsMode != "voicemail" || !communicationsPanel.IsVisible)
            await OpenCommunications("voicemail");

        var messages = commsList.Items.OfType<CommsItem>();
        var item = string.IsNullOrWhiteSpace(sender) || string.Equals(sender, "latest", StringComparison.OrdinalIgnoreCase)
            ? commsList.SelectedItem as CommsItem ?? messages.FirstOrDefault()
            : messages.FirstOrDefault(message => message.Title.IndexOf(sender.Trim(), StringComparison.OrdinalIgnoreCase) >= 0);
        if (item == null)
        {
            ShowStatus("No matching voicemail.");
            return false;
        }

        updatingComms = true;
        try { commsList.SelectedItem = item; }
        finally { updatingComms = false; }
        await LoadCommunicationsItem(item);
        return await PlayVoicemail(item);
    }

    private async Task<bool> PlayVoicemail(CommsItem item)
    {
        if (!IsId(item.Id)) return false;
        StopVoicemail();
        var generation = voicemailState.Begin(item.Id);
        var audio = await ScopedMapRead(() => api.GetVoicemailAudio(item.Id));
        if (audio == null || !voicemailState.Owns(generation)) return false;
        item.Fields["readAt"]=DateTime.UtcNow.ToString("o");
        nextUnreadRead = DateTime.MinValue;
        await CheckCommunicationsUnread();
        if (!voicemailState.Owns(generation)) return false;
        voicemailFile = Path.Combine(Path.GetTempPath(), "VWIN-voicemail-" + Guid.NewGuid().ToString("N") + audio.Item2);
        try
        {
            File.WriteAllBytes(voicemailFile, audio.Item1);
            var player = new MediaPlayer();
            player.Volume=voicemailVolume==null?1:voicemailVolume.Value;
            voicemailPlayer = player;
            voicemailState.Playing = true;
            voicemailWatch = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(250) };
            voicemailWatch.Tick += (sender,args) => UpdateVoicemailPresentation();
            voicemailWatch.Start();
            UpdateVoicemailPresentation();
            player.MediaOpened += (sender, args) =>
            {
                if (voicemailPlayer == player) commsStatus.Text = "Playing voicemail from " + item.Title + ".";
            };
            player.MediaEnded += (sender, args) => { if (voicemailPlayer == player) StopVoicemail(); };
            player.MediaFailed += (sender, args) =>
            {
                if (voicemailPlayer != player) return;
                StopVoicemail();
                commsStatus.Text = "Windows could not play this voicemail format.";
            };
            player.Open(new Uri(voicemailFile));
            player.Play();
            return true;
        }
        catch
        {
            StopVoicemail();
            throw;
        }
    }

    private void StopVoicemail()
    {
        voicemailState.Reset();
        if (voicemailWatch != null) voicemailWatch.Stop();
        voicemailWatch = null;
        var player = voicemailPlayer;
        voicemailPlayer = null;
        UpdateVoicemailPresentation();
        if (player != null) player.Close();
        var file = voicemailFile;
        voicemailFile = null;
        if (file == null) return;
        try { File.Delete(file); }
        catch (IOException) { }
        if (commsStatus != null) commsStatus.Text = "Voicemail playback stopped.";
    }
}
