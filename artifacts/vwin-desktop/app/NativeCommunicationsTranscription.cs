using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Threading.Tasks;

internal sealed partial class WorkHubDesk
{
    private void RequireNativeAudioScope(MeetingAudio audio)
    {
        if(closed||audio.Leaving||!ReferenceEquals(audio.Session,desktopSession)||
            (!ReferenceEquals(audio,meetingAudio)&&!ReferenceEquals(audio,nativeCallAudio)))throw new InvalidOperationException("Audio session changed.");
    }
    private async Task<Dictionary<string,object>> NativeAudioSend(MeetingAudio audio,string path,object body,HttpMethod method=null)
    {
        RequireNativeAudioScope(audio);
        var response=await api.CommunicationsSend(path,body,method);
        RequireNativeAudioScope(audio);
        return response;
    }
    private bool CurrentCaptureAuthority(MeetingAudio audio)
    {
        return audio!=null && !closed && !audio.Leaving && ReferenceEquals(audio.Session,desktopSession)
            && audio.Token!=null && audio.Generation>0 && audio.LeaseExpires>DateTime.UtcNow
            && (ReferenceEquals(audio,meetingAudio)||ReferenceEquals(audio,nativeCallAudio));
    }

    private void StopNativeTranscription(MeetingAudio audio)
    {
        if(audio==null)return;
        var capture=audio.Capture;audio.Capture=null;
        audio.FlushCapture=null;
        try { if(audio.Worker!=null&&!audio.Worker.HasExited) SendMeetingMedia(audio,new { op="transcription",enabled=false }); } catch { }
        if(capture!=null) audio.CaptureClosing=capture.Stop();
    }

    private void ReceiveNativeTranscription(MeetingAudio audio, Dictionary<string,object> message)
    {
        if(!CurrentCaptureAuthority(audio)) { StopNativeTranscription(audio);return; }
        var capture=audio.Capture;
        if(capture==null)return;
        try {
            var frame=Convert.FromBase64String(WorkHubApi.Text(message,"payload"));
            if(!capture.TryFrame(frame) && !capture.IsActive) {
                audio.CaptureFailed=true;StopNativeTranscription(audio);
                ReportCapturePaused(audio);
            }
        } catch { audio.CaptureFailed=true;StopNativeTranscription(audio);ReportCapturePaused(audio); }
    }
    private void ReportCapturePaused(MeetingAudio audio)
    {
        if(audio.Leaving||closed)return;
        var text="Captions paused on this device. Mute and unmute to retry.";
        if(ReferenceEquals(audio,meetingAudio))meetingAudioStatus.Text=text;else commsStatus.Text=text;
    }

    private async Task RefreshMeetingTranscription(MeetingAudio audio)
    {
        if(!CurrentCaptureAuthority(audio)) { StopNativeTranscription(audio);return; }
        var snapshot=await api.CommunicationsRead("meetings/"+audio.Occurrence);
        if(!CurrentCaptureAuthority(audio)) { StopNativeTranscription(audio);return; }
        var occurrence=ObjectField(snapshot,"occurrence");
        var person=WorkHubApi.Rows(snapshot,"participants").FirstOrDefault(row=>WorkHubApi.Number(row,"userId")==audio.User);
        var authorization=ObjectField(snapshot,"transcriptionAuthorization");
        var companyAuthorized=true.Equals(WorkHubApi.Get(authorization,"authorized"))&&WorkHubApi.Text(authorization,"source")=="company_policy";
        var allowed=true.Equals(WorkHubApi.Get(snapshot,"transcription")) && (companyAuthorized||WorkHubApi.Text(snapshot,"myConsent")=="accepted")
            && WorkHubApi.Text(occurrence,"status")=="live" && (companyAuthorized||!string.IsNullOrEmpty(WorkHubApi.Text(occurrence,"askvInvitedAt")))
            && true.Equals(WorkHubApi.Get(person,"present")) && !true.Equals(WorkHubApi.Get(person,"muted"))
            && string.IsNullOrEmpty(WorkHubApi.Text(person,"hostMutedAt")) && string.IsNullOrEmpty(WorkHubApi.Text(person,"removedAt"));
        string mode=true.Equals(WorkHubApi.Get(snapshot,"streamingCaptureAvailable"))?"stream":
            true.Equals(WorkHubApi.Get(snapshot,"nativeCaptureAvailable"))?"native":null;
        DateTimeOffset started;
        if(!allowed || mode==null || !DateTimeOffset.TryParse(WorkHubApi.Text(occurrence,"startedAt"),out started)) { StopNativeTranscription(audio);return; }
        await StartNativeTranscription(audio,"meetings/"+audio.Occurrence,mode,started.UtcDateTime);
    }

    private async Task StartNativeTranscription(MeetingAudio audio,string path,string mode,DateTime started)
    {
        if(audio.ChangingMute||audio.CaptureChanging||audio.CaptureFailed||!CurrentCaptureAuthority(audio))return;
        if(audio.Capture!=null && audio.CaptureMode==mode)return;
        audio.CaptureChanging=true;
        try {
            StopNativeTranscription(audio);
            await audio.CaptureClosing;
            if(!CurrentCaptureAuthority(audio))return;
            audio.CaptureMode=mode;
            var buffer=new MemoryStream();int ack=-1;
            var call=path.StartsWith("calls/",StringComparison.Ordinal);
            var capture=new NativeTranscriptionStream(async ()=> {
                if(!CurrentCaptureAuthority(audio))throw new InvalidOperationException();
                if(mode=="native")return "native";
                var result=await api.CommunicationsSend(path+"/transcription-stream",audio.Lease);
                var id=WorkHubApi.Text(result,"sessionId");
                if(!IsId(id)||WorkHubApi.Number(result,"frameDurationMs")!=500)throw new InvalidOperationException("Invalid transcription stream.");
                return id;
            },async (session,sequence,pcm)=> {
                if(!CurrentCaptureAuthority(audio)||audio.Capture==null)throw new InvalidOperationException();
                if(mode=="native") {
                    buffer.Write(pcm,0,pcm.Length);
                    if(buffer.Length<480000)return; // 15 seconds, same cadence as web/iOS.
                    var chunk=buffer.ToArray();buffer.SetLength(0);
                    await PersistNativeMeetingChunk(audio,path,chunk,started);
                    return;
                }
                for(int pass=0;pass<4;pass++) {
                    if(!CurrentCaptureAuthority(audio)||audio.Capture==null)throw new InvalidOperationException();
                    var body=new Dictionary<string,object> { {"deviceId",audio.Device},{"connectionId",audio.Connection},{"token",audio.Token},
                        {"generation",audio.Generation},{"sequence",sequence},{"pcmBase64",Convert.ToBase64String(pcm)} };
                    if(ack>=0)body["ackTurnOrder"]=ack;
                    var response=await api.CommunicationsSend(path+"/transcription-stream/"+session+"/frame",body);
                    if(call)return; // Call endpoint persists its own speaker-attributed segments.
                    bool advanced=false;
                    foreach(var turn in WorkHubApi.Rows(response,"turns").OrderBy(row=>WorkHubApi.Number(row,"turnOrder"))) {
                        int order=WorkHubApi.Number(turn,"turnOrder");if(order<=ack)continue;
                        if(!CurrentCaptureAuthority(audio)||audio.Capture==null)throw new InvalidOperationException();
                        await api.CommunicationsSend(path+"/transcript",new { id=WorkHubApi.Text(turn,"id"),text=WorkHubApi.Text(turn,"text"),
                            startsAtMs=WorkHubApi.Number(turn,"startsAtMs"),endsAtMs=WorkHubApi.Number(turn,"endsAtMs") });
                        ack=Math.Max(ack,order);advanced=true;
                    }
                    if(!advanced)return;
                }
            },async session=> {
                buffer.Dispose();
                if(mode!="native" && ReferenceEquals(audio.Session,desktopSession))
                    await api.CommunicationsSend(path+"/transcription-stream/"+session+"/close",new { deviceId=audio.Device,reason="pause" });
            },mode=="native"?90:3);
            audio.Capture=capture;
            if(mode=="native")audio.FlushCapture=async ()=> {
                await capture.Drain();
                if(audio.Capture!=capture||!CurrentCaptureAuthority(audio)||buffer.Length==0)return;
                var chunk=buffer.ToArray();buffer.SetLength(0);
                await PersistNativeMeetingChunk(audio,path,chunk,started);
            };
            await capture.Start();
            if(audio.Capture!=capture || !CurrentCaptureAuthority(audio)) { await capture.Stop();return; }
            if(!capture.IsActive) {audio.CaptureFailed=true;StopNativeTranscription(audio);ReportCapturePaused(audio);return;}
            SendMeetingMedia(audio,new {op="transcription",enabled=true});
        } finally { audio.CaptureChanging=false; }
    }
    private async Task PersistNativeMeetingChunk(MeetingAudio audio,string path,byte[] pcm,DateTime started)
    {
        if(!CurrentCaptureAuthority(audio)||audio.Capture==null)throw new InvalidOperationException();
        var end=Math.Max(0,(long)(DateTime.UtcNow-started).TotalMilliseconds);
        var result=await NativeAudioSend(audio,path+"/transcribe-audio",new {
            deviceId=audio.Device,connectionId=audio.Connection,token=audio.Token,generation=audio.Generation,
            audioBase64=Convert.ToBase64String(NativeTranscriptionStream.Wav(pcm)),mimeType="audio/wav" });
        if(!CurrentCaptureAuthority(audio)||audio.Capture==null)throw new InvalidOperationException();
        var text=WorkHubApi.Text(result,"text").Trim();
        if(text.Length>0)await NativeAudioSend(audio,path+"/transcript",new { id=Guid.NewGuid().ToString(),text,
            startsAtMs=Math.Max(0,end-pcm.Length/32),endsAtMs=end });
    }
    private async Task FlushNativeTranscription(MeetingAudio audio)
    {
        if(audio==null||audio.FlushCapture==null||!CurrentCaptureAuthority(audio))return;
        try {
            SendMeetingMedia(audio,new {op="transcription",enabled=false});
            await audio.FlushCapture();
        } catch { audio.CaptureFailed=true; }
    }

    private async Task BeginNativeCallAuthority(string callId)
    {
        var session=desktopSession;
        var call=await api.CommunicationsRead("calls?callId="+Uri.EscapeDataString(callId));
        if(!ReferenceEquals(session,desktopSession)||closed)throw new InvalidOperationException("Call session changed.");
        var item=WorkHubApi.Rows(call,"items").FirstOrDefault();
        var occurrence=WorkHubApi.Text(item,"occurrenceId");
        if(!IsId(occurrence)||callId!=nativeCallId)throw new InvalidOperationException("Call ownership unavailable.");
        var audio=new MeetingAudio { Occurrence=occurrence,Connection=Guid.NewGuid().ToString(),User=WorkHubApi.Number(desktopSession,"userId"),Session=desktopSession };
        audio.Device=MeetingDeviceId(audio.User);nativeCallAudio=audio;
        await NativeAudioSend(audio,"devices/register",new { deviceId=audio.Device,friendlyName="V/WIN Desktop",deviceClass="desktop",
            capabilities=new {microphone=true,speaker=true,fileSelection=false} });
        await MeetingHeartbeat(audio);
        RequireNativeAudioScope(audio);
        var joined=await NativeAudioSend(audio,audio.Path+"join",audio.Identity);
        audio.Admitted=!string.IsNullOrEmpty(WorkHubApi.Text(joined,"roomId"));
        if(!audio.Admitted||!ReferenceEquals(audio.Session,desktopSession)||audio.Leaving)throw new InvalidOperationException("Call audio could not be authorized.");
        var lease=await NativeAudioSend(audio,audio.Path+"audio-lease",audio.Identity);
        audio.Token=WorkHubApi.Text(lease,"token");audio.Generation=WorkHubApi.Number(lease,"generation");
        DateTimeOffset expiry;
        if(audio.Token.Length==0||!DateTimeOffset.TryParse(WorkHubApi.Text(lease,"expiresAt"),out expiry))throw new InvalidOperationException("Call audio lease unavailable.");
        audio.LeaseExpires=expiry.UtcDateTime;audio.NextRenewal=DateTime.UtcNow.AddSeconds(7);
        await NativeAudioSend(audio,audio.Path+"presence",new {deviceId=audio.Device,connectionId=audio.Connection,muted=false});
    }
    private async Task SetNativeCallMicrophone(bool enabled)
    {
        var audio=nativeCallAudio;if(audio==null)return;
        if(!enabled)SendMeetingMedia(audio,new {op="mute",muted=true});
        StopNativeTranscription(audio);
        if(!enabled) {
            var lease=audio.Lease;audio.Token=null;
            await NativeAudioSend(audio,audio.Path+"presence",new { deviceId=audio.Device,connectionId=audio.Connection,muted=true });
            await NativeAudioSend(audio,audio.Path+"audio-lease",lease,HttpMethod.Delete);return;
        }
        audio.CaptureFailed=false;
        var result=await NativeAudioSend(audio,audio.Path+"audio-lease",audio.Identity);
        audio.Token=WorkHubApi.Text(result,"token");
        await NativeAudioSend(audio,audio.Path+"presence",new { deviceId=audio.Device,connectionId=audio.Connection,muted=false });
        ApplyMeetingLease(audio,result);
    }
    private async Task RefreshNativeCallAuthority()
    {
        var audio=nativeCallAudio;if(audio==null||audio.Leaving)return;
        if(!ReferenceEquals(audio.Session,desktopSession))throw new InvalidOperationException();
        if(DateTime.UtcNow>=audio.NextHeartbeat) {await CheckMeetingScope(audio);RequireNativeAudioScope(audio);await MeetingHeartbeat(audio);RequireNativeAudioScope(audio);}
        var state=await api.CommunicationsRead(audio.Path+"audio-state?"+audio.Query);
        var owner=ObjectField(state,"audioOwnership");
        if(!true.Equals(WorkHubApi.Get(state,"connectionPresent")))throw new InvalidOperationException();
        if(audio.Token!=null) {
            if(!CurrentCaptureAuthority(audio)||!true.Equals(WorkHubApi.Get(owner,"active"))||WorkHubApi.Text(owner,"deviceId")!=audio.Device||WorkHubApi.Number(owner,"generation")!=audio.Generation)
                throw new InvalidOperationException("Call audio ownership moved.");
            if(DateTime.UtcNow>=audio.NextRenewal)ApplyMeetingLease(audio,await NativeAudioSend(audio,audio.Path+"audio-lease",audio.Lease,HttpMethod.Put));
        }
        try {
            var policy=await api.CommunicationsRead("calls/"+nativeCallId+"/transcription-state");
            if(!true.Equals(WorkHubApi.Get(policy,"enabled"))||nativeCallMuted) {StopNativeTranscription(audio);return;}
            await StartNativeTranscription(audio,"calls/"+nativeCallId,"stream",DateTime.UtcNow);
        } catch { StopNativeTranscription(audio);audio.CaptureFailed=true;ReportCapturePaused(audio); }
    }
    private async void ReleaseNativeCallAuthority(MeetingAudio audio)
    {
        if(!ReferenceEquals(audio.Session,desktopSession))return;
        try {if(audio.Token!=null)await api.CommunicationsSend(audio.Path+"audio-lease",audio.Lease,HttpMethod.Delete);}catch { }
        try {if(audio.Admitted&&ReferenceEquals(audio.Session,desktopSession))await api.CommunicationsSend(audio.Path+"leave",audio.Identity);}catch { }
    }
}
