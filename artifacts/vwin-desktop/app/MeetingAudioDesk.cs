using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;

internal sealed partial class WorkHubDesk
{
    private sealed class MeetingAudio
    {
        internal string Occurrence, Title, Device, Connection, Token;
        internal int User, Cursor, Generation;
        internal bool Joining, Admitted, Leaving, ChangingMute;
        internal DateTime NextHeartbeat, NextRenewal;
        internal Process Worker;
        internal NativeTranscriptionStream Capture;
        internal Task CaptureClosing=Task.FromResult(true);
        internal Func<Task> FlushCapture;
        internal bool CaptureFailed, CaptureChanging;
        internal string CaptureMode;
        internal DateTime LeaseExpires;
        internal object Session;
        internal readonly TaskCompletionSource<bool> Ready = new TaskCompletionSource<bool>();
        internal readonly Dictionary<string, int> Peers = new Dictionary<string, int>();
        internal readonly HashSet<string> Connected = new HashSet<string>();
        internal readonly JavaScriptSerializer Json = new JavaScriptSerializer();
        internal string Path { get { return "meetings/" + Occurrence + "/"; } }
        internal string Query { get { return "deviceId=" + Device + "&connectionId=" + Connection; } }
        internal object Identity { get { return new { deviceId = Device, connectionId = Connection }; } }
        internal object Lease { get { return new { deviceId = Device, connectionId = Connection, token = Token, generation = Generation }; } }
    }

    private MeetingAudio meetingAudio;
    private bool joiningLiveFromList;
    private string selectedLiveMeeting;
    private Button joinMeetingAudio, muteMeetingAudio, leaveMeetingAudio;
    private TextBlock meetingAudioStatus;

    private async Task JoinLiveMeetingFromList()
    {
        if(joiningLiveFromList)return;
        if(meetingAudio!=null){RenderIncomingMedia();return;}
        joiningLiveFromList=true;
        var session=desktopSession;
        try
        {
            var feed=await api.CommunicationsRead("live-meetings");
            var calls=await api.CommunicationsRead("calls?filter=all");
            if(!ReferenceEquals(session,desktopSession)||closed)return;
            var callIds=new HashSet<string>(WorkHubApi.Rows(calls,"items").Select(row=>WorkHubApi.Text(row,"occurrenceId")));
            var meetings=WorkHubApi.Rows(feed,"meetings").Where(IsLiveMeeting).Where(row=>!callIds.Contains(WorkHubApi.Text(row,"occurrenceId"))).ToArray();
            var selected=commsList.SelectedItem as CommsItem;
            var selectedId=selected==null?null:WorkHubApi.Text(ObjectField(selected.Fields,"occurrence"),"id");
            var chosen=meetings.FirstOrDefault(row=>WorkHubApi.Text(row,"occurrenceId")==selectedId);
            if(chosen!=null||meetings.Length==1){await JoinLiveMeetingRecord(chosen??meetings[0],session);return;}
            if(meetings.Length==0){commsStatus.Text="No meeting is live right now.";return;}
            var menu=new ContextMenu();
            foreach(var row in meetings){var meeting=row;var option=new MenuItem{Header=WorkHubApi.Text(row,"title")};option.Click+=async(sender,args)=>await Run(()=>JoinLiveMeetingRecord(meeting,session));menu.Items.Add(option);}
            menu.PlacementTarget=meetingLiveAction??Find<Button>("CommsLiveMeetings");menu.IsOpen=true;
        }
        finally{joiningLiveFromList=false;}
    }

    private async Task JoinLiveMeetingRecord(Dictionary<string,object> meeting,object session)
    {
        if(!ReferenceEquals(session,desktopSession)||meetingAudio!=null)return;
        var id=WorkHubApi.Text(meeting,"occurrenceId");if(!IsId(id))return;
        var lobby=await api.CommunicationsRead("live-meetings/"+id);
        if(!ReferenceEquals(session,desktopSession)||closed)return;
        var live=ObjectField(lobby,"meeting");
        if(!IsLiveMeeting(live)||!true.Equals(WorkHubApi.Get(live,"canEnter"))){commsStatus.Text="This meeting is no longer live or requires host admission.";return;}
        selectedLiveMeeting=id;commsTitle.Text=WorkHubApi.Text(meeting,"title");
        await StartMeetingAudio();
        RenderIncomingMedia();
    }

    private void InitializeMeetingAudio()
    {
        joinMeetingAudio = Find<Button>("CommsJoinAudio");
        muteMeetingAudio = Find<Button>("CommsMuteAudio");
        leaveMeetingAudio = Find<Button>("CommsLeaveAudio");
        meetingAudioStatus = Find<TextBlock>("MeetingAudioStatus");
        Bind("CommsJoinAudio", StartMeetingAudio);
        Bind("CommsMuteAudio", () => ChangeMeetingMute(meetingAudio != null && meetingAudio.Token != null));
        Bind("CommsLeaveAudio", LeaveMeetingAudio);
    }

    private static string MeetingAudioCommand(string request)
    {
        var phrase = request.Trim().TrimEnd('.', '?', '!').ToLowerInvariant();
        switch (phrase)
        {
            case "join meeting audio": case "join selected meeting": return "join";
            case "mute meeting microphone": return "mute";
            case "unmute meeting microphone": return "unmute";
            case "leave meeting": case "leave meeting audio": return "leave";
            default: return null;
        }
    }

    private async Task RunMeetingAudioCommand(string action)
    {
        switch (action)
        {
            case "join": await StartMeetingAudio(); break;
            case "leave": await LeaveMeetingAudio(); break;
            case "mute": await ChangeMeetingMute(true); break;
            case "unmute": await ChangeMeetingMute(false); break;
        }
    }

    private async Task<string> JoinRequestedMeeting(string target)
    {
        if (meetingAudio != null) return meetingAudioStatus.Text;
        if (nativeCallId != null) return "End your voice call before joining meeting audio.";
        if (string.IsNullOrWhiteSpace(target) && !string.IsNullOrEmpty(selectedLiveMeeting) && communicationsPanel.IsVisible)
        {
            await StartMeetingAudio();
            return meetingAudioStatus.Text;
        }

        await OpenCommunications("live meetings");
        if (commsMode != "live meetings" || !communicationsPanel.IsVisible) return commsStatus.Text;
        var meetings = commsList.Items.OfType<CommsItem>().ToArray();
        if (meetings.Length == 0) return "There are no live meetings available to you.";
        var matches = string.IsNullOrWhiteSpace(target) ? meetings : meetings.Where(item =>
            item.Title.IndexOf(target.Trim(), StringComparison.OrdinalIgnoreCase) >= 0).ToArray();
        if (matches.Length != 1) return matches.Length == 0 ? "I couldn't find that live meeting." : "Which live meeting would you like to join?";
        if (!ReferenceEquals(commsList.SelectedItem, matches[0]) || string.IsNullOrEmpty(selectedLiveMeeting))
        {
            commsList.SelectedItem = matches[0];
            await LoadCommunicationsItem(matches[0]);
        }
        if (string.IsNullOrEmpty(selectedLiveMeeting)) return "This meeting requires host admission.";
        await StartMeetingAudio();
        return meetingAudioStatus.Text;
    }

    private void ShowMeetingAudioControls()
    {
        if (joinMeetingAudio == null) return;
        var audio = meetingAudio;
        joinMeetingAudio.Visibility = audio == null && selectedLiveMeeting != null ? Visibility.Visible : Visibility.Collapsed;
        muteMeetingAudio.Visibility = audio != null && audio.Admitted ? Visibility.Visible : Visibility.Collapsed;
        leaveMeetingAudio.Visibility = audio != null ? Visibility.Visible : Visibility.Collapsed;
        muteMeetingAudio.IsEnabled = audio != null && !audio.Leaving && !audio.ChangingMute;
        muteMeetingAudio.Content = audio != null && audio.Token != null ? "Mute mic" : "Unmute mic";
    }

    private void ReportMeetingAudio(string status)
    {
        meetingAudioStatus.Text = status;
        deskStatus.Text = status;
        ShowMeetingAudioControls();
    }

    private static string MeetingDeviceId(int userId)
    {
        using (var sha = SHA256.Create())
        {
            var hash = sha.ComputeHash(Encoding.UTF8.GetBytes("V/WIN:" + Environment.UserDomainName + ":" +
                Environment.UserName + ":" + Environment.MachineName + ":" + userId));
            return new Guid(hash.Take(16).ToArray()).ToString();
        }
    }

    private async Task StartMeetingAudio()
    {
        if(VoicemailMicrophoneBusy){ShowStatus("Finish voicemail recording before joining meeting audio.");return;}
        if (meetingAudio != null) return;
        var occurrence = selectedLiveMeeting;
        if (!IsId(occurrence))
        {
            ReportMeetingAudio("Select a live meeting with room access first.");
            return;
        }
        var program = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "V-WIN-Media.exe");
        if (!File.Exists(program))
        {
            ReportMeetingAudio("V/WIN’s audio component is missing.");
            return;
        }
        var audio = new MeetingAudio { Occurrence = occurrence, Title = commsTitle.Text, Connection = Guid.NewGuid().ToString(), Joining = true, Session=desktopSession };
        meetingAudio = audio;
        ReportMeetingAudio("Checking your microphone and speakers…");
        string failure = null;
        try
        {
            audio.User = WorkHubApi.Number(desktopSession, "userId");
            audio.Device = MeetingDeviceId(audio.User);
            var worker = new Process
            {
                StartInfo = new ProcessStartInfo(program) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true },
                EnableRaisingEvents = true
            };
            audio.Worker = worker;
            worker.OutputDataReceived += (sender, args) =>
            {
                if (args.Data != null && !window.Dispatcher.HasShutdownStarted)
                    window.Dispatcher.InvokeAsync((Action)(async () => await ReceiveMeetingMedia(audio, args.Data)));
            };
            worker.Exited += (sender, args) =>
            {
                if (!window.Dispatcher.HasShutdownStarted) window.Dispatcher.InvokeAsync((Action)(async () =>
                {
                    if (meetingAudio != audio || audio.Leaving) return;
                    audio.Ready.TrySetException(new InvalidOperationException("The native audio component closed."));
                    if (audio.Admitted) await EndMeetingAudio(audio, "The native audio component closed.");
                }));
            };
            if (!worker.Start()) throw new InvalidOperationException("Could not start native audio.");
            worker.BeginOutputReadLine();
            if (await Task.WhenAny(audio.Ready.Task, Task.Delay(5000)) != audio.Ready.Task)
                throw new InvalidOperationException("Windows audio devices did not respond.");
            await audio.Ready.Task;
            await CheckMeetingScope(audio);
            var lobby = await api.CommunicationsRead("live-meetings/" + audio.Occurrence);
            var meeting = ObjectField(lobby, "meeting");
            if (!true.Equals(WorkHubApi.Get(meeting, "canEnter")) || !IsLiveMeeting(meeting))
                throw new InvalidOperationException("This meeting requires host admission or has ended.");
            await api.CommunicationsSend("devices/register", new
            {
                deviceId = audio.Device, friendlyName = "V/WIN Desktop", deviceClass = "desktop",
                capabilities = new { microphone = true, speaker = true, fileSelection = false }
            });
            await MeetingHeartbeat(audio);
            if (audio.Leaving) return;
            var result = await api.CommunicationsSend(audio.Path + "join", audio.Identity);
            audio.Admitted = !string.IsNullOrEmpty(WorkHubApi.Text(result, "roomId"));
            if (audio.Leaving)
            {
                if (audio.Admitted) await api.CommunicationsSend(audio.Path + "leave", audio.Identity);
                return;
            }
            if (!audio.Admitted || true.Equals(WorkHubApi.Get(result, "authorizationRequired")) || WorkHubApi.Text(result, "participationMode") == "view_only")
                throw new InvalidOperationException("This meeting requires Work Hub participation authorization before audio can connect.");
            await CheckMeetingScope(audio);
            SendMeetingMedia(audio, new { op = "init", iceServers = WorkHubApi.Get(result, "iceServers") ?? new object[0] });
            ReportMeetingAudio("Opening audio for " + audio.Title + " · microphone muted");
            MonitorMeetingAudio(audio);
            await ShowMeetingProjection(audio);
        }
        catch (Exception ex)
        {
            failure = ex is InvalidOperationException ? ex.Message : "Could not connect to meeting audio.";
        }
        finally { audio.Joining = false; }
        if (failure != null) await EndMeetingAudio(audio, failure);
    }

    private async Task CheckMeetingScope(MeetingAudio audio)
    {
        var current = await api.Session();
        if (audio.Leaving || closed || desktopSession == null || !ReferenceEquals(audio.Session,desktopSession) || !SameCompany(desktopSession, current))
            throw new InvalidOperationException("The active VNDRLY company or meeting session changed.");
    }

    private Task<Dictionary<string, object>> MeetingHeartbeat(MeetingAudio audio)
    {
        audio.NextHeartbeat = DateTime.UtcNow.AddSeconds(15);
        return api.CommunicationsSend("devices/" + audio.Device + "/heartbeat", new
        {
            connectionId = audio.Connection, foreground = window.IsActive, microphonePermission = "granted",
            surface = new { path = "/work-hub/meetings/" + audio.Occurrence, entityType = "meeting", entityId = audio.Occurrence,
                            updatedAt = new DateTimeOffset(DateTime.UtcNow).ToUnixTimeMilliseconds() }
        });
    }

    private async void MonitorMeetingAudio(MeetingAudio audio)
    {
        var interrupted = false;
        try { await PollMeetingAudio(audio); }
        catch (Exception) { interrupted = true; }
        if (interrupted && !audio.Leaving && !closed)
            await EndMeetingAudio(audio, "The meeting audio connection was interrupted.");
    }

    private async Task PollMeetingAudio(MeetingAudio audio)
    {
        audio.Joining = false;
        while (!audio.Leaving && meetingAudio == audio)
        {
            if (DateTime.UtcNow >= audio.NextHeartbeat)
            {
                await CheckMeetingScope(audio);
                await MeetingHeartbeat(audio);
            }
            var state = await api.CommunicationsRead(audio.Path + "audio-state?" + audio.Query);
            if (audio.Leaving) return;
            if (false.Equals(WorkHubApi.Get(state, "connectionPresent")))
                throw new InvalidOperationException("The meeting ended or the audio connection was removed.");

            var owner = ObjectField(state, "audioOwnership");
            if (audio.Token != null && !audio.ChangingMute && (!true.Equals(WorkHubApi.Get(owner, "active")) ||
                WorkHubApi.Text(owner, "deviceId") != audio.Device || WorkHubApi.Number(owner, "generation") != audio.Generation))
                await ChangeMeetingMute(true);
            if (audio.Token != null && !audio.ChangingMute && DateTime.UtcNow >= audio.NextRenewal)
            {
                audio.ChangingMute = true;
                try
                {
                    var renewed = await api.CommunicationsSend(audio.Path + "audio-lease", audio.Lease, HttpMethod.Put);
                    if (audio.Leaving) return;
                    ApplyMeetingLease(audio, renewed);
                }
                finally { audio.ChangingMute = false; }
            }
            try { await RefreshMeetingTranscription(audio); }
            catch { StopNativeTranscription(audio);audio.CaptureFailed=true;ReportCapturePaused(audio); }
            var peers = WorkHubApi.Rows(state, "peerConnections").Where(row => IsId(WorkHubApi.Text(row, "connectionId")))
                .GroupBy(row => WorkHubApi.Text(row, "connectionId")).ToDictionary(group => group.Key, group => WorkHubApi.Number(group.First(), "userId"));
            foreach (var gone in audio.Peers.Keys.Except(peers.Keys).ToArray())
            {
                audio.Peers.Remove(gone);
                audio.Connected.Remove(gone);
                SendMeetingMedia(audio, new { op = "remove", id = gone });
            }
            foreach (var peer in peers.Where(pair => !audio.Peers.ContainsKey(pair.Key)))
            {
                audio.Peers.Add(peer.Key, peer.Value);
                if (audio.User < peer.Value) SendMeetingMedia(audio, new { op = "peer", id = peer.Key, offer = true });
            }
            await api.CommunicationsSend(audio.Path + "presence", new { deviceId = audio.Device, connectionId = audio.Connection, speaking = false });
            var signals = await api.CommunicationsRead(audio.Path + "signals?after=" + audio.Cursor + "&" + audio.Query);
            if (audio.Leaving) return;
            foreach (var signal in WorkHubApi.Rows(signals, "signals"))
            {
                var id = WorkHubApi.Text(signal, "fromDeviceId");
                if (string.IsNullOrEmpty(id))
                    id = audio.Peers.FirstOrDefault(pair => pair.Value == WorkHubApi.Number(signal, "fromUserId")).Key;
                if (id != null && audio.Peers.ContainsKey(id))
                    SendMeetingMedia(audio, new { op = "signal", id = id, kind = WorkHubApi.Text(signal, "kind"), payload = WorkHubApi.Get(signal, "payload") });
            }
            audio.Cursor = WorkHubApi.Number(signals, "sequence");
            if (string.IsNullOrEmpty(meetingAudioStatus.Text) || meetingAudioStatus.Text.StartsWith("Opening audio") ||
                meetingAudioStatus.Text.StartsWith("Meeting audio "))
                ReportMeetingAudio(audio.Connected.Count > 0 ? "Meeting audio connected · " + audio.Title : "Meeting audio waiting for peers · " + audio.Title);
            await Task.Delay(1200);
        }
    }

    private static void SendMeetingMedia(MeetingAudio audio, object message)
    {
        audio.Worker.StandardInput.WriteLine(audio.Json.Serialize(message));
        audio.Worker.StandardInput.Flush();
    }

    private async Task ReceiveMeetingMedia(MeetingAudio audio, string line)
    {
        if (meetingAudio != audio || audio.Leaving) return;
        try
        {
            var data = audio.Json.DeserializeObject(line) as Dictionary<string, object>;
            if (RenderVideoEvent(data,"Meeting")) return;
            var op = WorkHubApi.Text(data, "op");
            if (op == "transcription-pcm") { ReceiveNativeTranscription(audio,data); return; }
            var id = WorkHubApi.Text(data, "id");
            var kind = WorkHubApi.Text(data, "kind");
            if (op == "ready") { audio.Ready.TrySetResult(true); return; }
            if (op == "error")
            {
                var status = kind == "microphone" ? "Windows could not open the microphone." :
                    kind == "speaker" ? "Windows could not open the speakers." : "Meeting audio negotiation failed.";
                if (!audio.Admitted) audio.Ready.TrySetException(new InvalidOperationException(status));
                else await EndMeetingAudio(audio, status);
                return;
            }
            if (!audio.Peers.ContainsKey(id)) return;
            if (op == "signal")
                await api.CommunicationsSend(audio.Path + "signal", new { deviceId = audio.Device, connectionId = audio.Connection,
                    toDeviceId = id, toUserId = audio.Peers[id], kind = kind, payload = WorkHubApi.Get(data, "payload") });
            if (op == "state")
            {
                if (kind == "connected") audio.Connected.Add(id);
                else audio.Connected.Remove(id);
            }
            return;
        }
        catch (Exception) { }
        if (!audio.Leaving && audio.Admitted) await EndMeetingAudio(audio, "Meeting audio signaling was interrupted.");
    }

    private static void ApplyMeetingLease(MeetingAudio audio, Dictionary<string, object> lease)
    {
        DateTimeOffset expires;
        var generation = WorkHubApi.Number(lease, "generation");
        if (generation < 1 || !DateTimeOffset.TryParse(WorkHubApi.Text(lease, "expiresAt"), out expires) || expires <= DateTimeOffset.UtcNow)
            throw new InvalidOperationException("The meeting microphone lease expired.");
        audio.Generation = generation;
        audio.LeaseExpires=expires.UtcDateTime;
        audio.NextRenewal = DateTime.UtcNow.AddSeconds(7);
        SendMeetingMedia(audio, new { op = "mute", muted = false, until = expires.ToUnixTimeMilliseconds() });
    }

    private async Task ChangeMeetingMute(bool muted)
    {
        var audio = meetingAudio;
        if (audio == null || !audio.Admitted || audio.Leaving || audio.ChangingMute || muted == (audio.Token == null)) return;
        audio.ChangingMute = true;
        ShowMeetingAudioControls();
        var failed = false;
        try
        {
            if (muted)
            {
                // Stop live transmission synchronously; buffered caption inference
                // may take seconds and must never delay the user's mute action.
                SendMeetingMedia(audio, new { op = "mute", muted = true });
                await FlushNativeTranscription(audio);
                StopNativeTranscription(audio);
                var lease = audio.Lease;
                audio.Token = null;
                await api.CommunicationsSend(audio.Path + "presence", new { deviceId = audio.Device, connectionId = audio.Connection, muted = true });
                await api.CommunicationsSend(audio.Path + "audio-lease", lease, HttpMethod.Delete);
            }
            else
            {
                audio.CaptureFailed=false;
                await CheckMeetingScope(audio);
                var lease = await api.CommunicationsSend(audio.Path + "audio-lease", audio.Identity);
                if (audio.Leaving) return;
                audio.Token = WorkHubApi.Text(lease, "token");
                audio.Generation = WorkHubApi.Number(lease, "generation");
                if (string.IsNullOrEmpty(audio.Token)) throw new InvalidOperationException("The meeting microphone could not be authorized.");
                await api.CommunicationsSend(audio.Path + "presence", new { deviceId = audio.Device, connectionId = audio.Connection, muted = false });
                if (audio.Leaving) return;
                ApplyMeetingLease(audio, lease);
            }
            ReportMeetingAudio(muted ? "Meeting microphone muted." : "Meeting microphone on.");
        }
        catch (Exception) { failed = true; }
        finally { audio.ChangingMute = false; ShowMeetingAudioControls(); }
        if (failed) await EndMeetingAudio(audio, "Meeting microphone ownership changed. Audio disconnected.");
    }

    private Task LeaveMeetingAudio()
    {
        return LeaveMeetingWithFinalCaptions();
    }
    private async Task LeaveMeetingWithFinalCaptions()
    {
        var audio=meetingAudio;if(audio==null)return;
        // Fence the polling loop's lease renewal/unmute while the final chunk
        // is processing under the still-current server authorization.
        audio.ChangingMute=true;
        ShowMeetingAudioControls();
        SendMeetingMedia(audio,new {op="mute",muted=true});
        await FlushNativeTranscription(audio);
        await EndMeetingAudio(audio,"Left meeting audio.");
    }

    private void StopMeetingWorker(MeetingAudio audio)
    {
        StopNativeTranscription(audio);
        if (audio == null || audio.Worker == null) return;
        var worker = audio.Worker;
        if (rightVideoPane == "Meeting" && rightVideo != null)
        {
            rightVideo.Camera.IsEnabled = false;
            rightVideo.WantsCamera = false;
            rightVideo.Status.Text = "";
        }
        StopMediaProcess(worker);
        audio.Worker = null;
    }

    private async Task EndMeetingAudio(MeetingAudio audio, string status)
    {
        if (audio.Leaving) return;
        audio.Leaving = true;
        audio.Ready.TrySetCanceled();
        StopMeetingWorker(audio);
        if (meetingAudio == audio)
        {
            meetingAudio = null;
            ReportMeetingAudio(status);
        }
        if (audio.Admitted)
        {
            try { await api.CommunicationsSend(audio.Path + "leave", audio.Identity); }
            catch (Exception) { if (meetingAudio == null && !closed) ReportMeetingAudio(status + " VNDRLY did not confirm departure."); }
        }
    }
}

