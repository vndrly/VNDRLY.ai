using System;
using System.IO;
using System.Diagnostics;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Threading;

internal sealed partial class WorkHubDesk
{
    private readonly VoicemailComposerOwnership voicemailComposerOwnership=new VoicemailComposerOwnership();
    private Window voicemailComposer;
    private Process voicemailCapture;
    private bool VoicemailMicrophoneBusy { get { return voicemailCapture!=null; } }
    private void CloseVoicemailComposer() { voicemailComposerOwnership.Close(); }

    private Task OpenCallVoicemail(CommsItem item, int directRecipient=0)
    {
        if(voicemailComposerOwnership.IsOpen){if(voicemailComposer!=null){voicemailComposer.Activate();voicemailComposer.Focus();}return Task.FromResult(false);}
        var session=desktopSession;
        if(directRecipient<=0&&(!VoicemailDraftState.Eligible(WorkHubApi.Text(item.Fields,"status"),WorkHubApi.Number(item.Fields,"callerUserId"),WorkHubApi.Number(session,"userId"))||!IsId(item.Id)))
            throw new InvalidOperationException("Voicemail requires your unanswered outgoing call.");
        if(!File.Exists(NativeCallProgram))throw new InvalidOperationException("The native audio worker is unavailable.");
        var draft=new VoicemailDraftState();var draftCallOperation=Guid.NewGuid().ToString();string draftCallId=directRecipient>0?null:item.Id;
        var dialog=new Window { Owner=window,Title="Leave voicemail",Width=480,Height=310,WindowStartupLocation=WindowStartupLocation.CenterOwner,ShowInTaskbar=false,ResizeMode=ResizeMode.NoResize };
        if(!voicemailComposerOwnership.TryOpen(()=>dialog.Close()))return Task.FromResult(false);
        voicemailComposer=dialog;
        dialog.Resources=window.Resources;
        dialog.SetResourceReference(Control.BackgroundProperty,"GlassButtonBackground");
        dialog.Foreground=new SolidColorBrush(Color.FromRgb(236,236,236));
        dialog.FontFamily=window.FontFamily;dialog.FontSize=window.FontSize;
        var body=new StackPanel { Margin=new Thickness(18) };var frame=new Border {Child=body,CornerRadius=new CornerRadius(14),BorderThickness=new Thickness(1)};frame.SetResourceReference(Border.BorderBrushProperty,"CompanyBrandBrush");dialog.Content=frame;
        body.Children.Add(new TextBlock { Text="Voicemail to "+item.Title,TextWrapping=TextWrapping.Wrap,FontWeight=FontWeights.SemiBold });
        var status=new TextBlock { Text="Record a message, listen to it, then confirm send. Maximum two minutes.",TextWrapping=TextWrapping.Wrap,Margin=new Thickness(0,12,0,12) };body.Children.Add(status);
        var actions=new WrapPanel();body.Children.Add(actions);
        var record=new Button { Content="Record",Margin=new Thickness(4) };
        var finish=new Button { Content="Finish recording",IsEnabled=false,Margin=new Thickness(4) };
        var preview=new Button { Content="Listen to recording",IsEnabled=false,Margin=new Thickness(4) };
        var send=new Button { Content="Confirm send voicemail",IsEnabled=false,Margin=new Thickness(4) };
        var cancel=new Button { Content="Cancel",Margin=new Thickness(4) };
        foreach(var button in new[]{record,finish,preview,send,cancel}){button.SetResourceReference(FrameworkElement.StyleProperty,"GlassButton");actions.Children.Add(button);}
        Process capture=null;MediaPlayer player=null;string previewFile=null;bool dismissed=false;bool recording=false;
        var limit=new DispatcherTimer { Interval=TimeSpan.FromSeconds(120) };
        Action stopCapture=()=> {if(capture!=null)try{capture.StandardInput.WriteLine("finish");capture.StandardInput.Flush();}catch(IOException){}catch(InvalidOperationException){} };
        limit.Tick+=(sender,args)=>{limit.Stop();stopCapture();};
        dialog.Closed+=(sender,args)=>{
            dismissed=true;draft.Cancel();limit.Stop();
            voicemailComposer=null;voicemailComposerOwnership.Release();
            if(capture!=null)StopMediaProcess(capture);
            if(voicemailCapture==capture)voicemailCapture=null;
            if(player!=null)player.Close();
            if(previewFile!=null)try{File.Delete(previewFile);}catch(IOException){}catch(UnauthorizedAccessException){}
        };
        cancel.Click+=(sender,args)=>dialog.Close();
        finish.Click+=(sender,args)=>{finish.IsEnabled=false;status.Text="Finishing recording…";stopCapture();};
        record.Click+=async (sender,args)=>{
            if(recording)return;
            if(voiceCapture!=null||listening||meetingAudio!=null||nativeCallId!=null||nativeCallStarting){status.Text="Finish the current voice session before recording voicemail.";return;}
            if(!ReferenceEquals(session,desktopSession)){status.Text="Your session changed. Close this draft and try again.";return;}
            recording=true;record.IsEnabled=false;finish.IsEnabled=true;status.Text="Recording… Select Finish recording when ready.";
            var worker=new Process { StartInfo=new ProcessStartInfo(NativeCallProgram,"--askv-capture") { UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true } };
            capture=worker;voicemailCapture=worker;
            try{
                if(!worker.Start())throw new InvalidOperationException("Could not open microphone.");
                worker.BeginErrorReadLine();limit.Start();
                byte[] audio;
                using(var output=new MemoryStream()){
                    var buffer=new byte[8192];int count;
                    while((count=await worker.StandardOutput.BaseStream.ReadAsync(buffer,0,buffer.Length))>0){
                        if(output.Length+count>4*1024*1024)throw new InvalidOperationException("Recording exceeds 4 MB. Record a shorter message.");
                        output.Write(buffer,0,count);
                    }
                    if(!worker.WaitForExit(500)||worker.ExitCode!=0)throw new InvalidOperationException("Microphone recording failed.");
                    audio=output.ToArray();
                }
                if(dismissed)return;
                if(!ReferenceEquals(session,desktopSession))throw new InvalidOperationException("Your session changed. Close this draft and try again.");
                // Worker emits PCM WAV. Derive duration from its sample byte rate, not UI timing.
                if(audio.Length<44||System.Text.Encoding.ASCII.GetString(audio,0,4)!="RIFF"||System.Text.Encoding.ASCII.GetString(audio,8,4)!="WAVE")throw new InvalidOperationException("The recorder did not return WAV audio.");
                int rate=BitConverter.ToInt32(audio,28);
                if(rate<=0)throw new InvalidOperationException("Invalid WAV sample rate.");
                int duration=(int)Math.Ceiling((audio.Length-44)*1000.0/rate);
                draft.Prepare(session,audio,duration);
                preview.IsEnabled=true;status.Text="Recorded "+VoicemailPlaybackState.Clock(duration/1000.0)+" for "+item.Title+". Listen before sending.";
            }catch(Exception error){if(!dismissed){draft.Cancel();status.Text=error.Message;}}
            finally{
                limit.Stop();finish.IsEnabled=false;recording=false;
                if(capture==worker)capture=null;
                if(voicemailCapture==worker)voicemailCapture=null;
                StopMediaProcess(worker);worker.Dispose();
            }
        };
        preview.Click+=(sender,args)=>{
            if(!draft.CanSend(desktopSession)){status.Text="This draft is no longer available for your session.";send.IsEnabled=false;return;}
            try{
                if(player!=null)player.Close();
                if(previewFile==null){previewFile=Path.Combine(Path.GetTempPath(),"VWIN-voicemail-draft-"+Guid.NewGuid().ToString("N")+".wav");File.WriteAllBytes(previewFile,draft.Audio);}
                player=new MediaPlayer();
                player.MediaFailed+=(source,failure)=>{send.IsEnabled=false;status.Text="Windows could not play the recording. Cancel and record again.";};
                player.MediaOpened+=(source,opened)=>{if(!dismissed&&draft.CanSend(desktopSession))send.IsEnabled=true;};
                player.Open(new Uri(previewFile));player.Play();
                status.Text="Review: send this recording to "+item.Title+"?";
            }catch(Exception error){send.IsEnabled=false;status.Text=error.Message;}
        };
        send.Click+=async (sender,args)=>{
            if(!draft.BeginSend(desktopSession)){status.Text="This draft is unavailable, already sending, or your session changed.";return;}
            send.IsEnabled=preview.IsEnabled=cancel.IsEnabled=false;status.Text="Checking recipient permission…";
            bool succeeded=false;
            try{
                if(directRecipient>0&&draftCallId==null){
                    var capability=await api.CommunicationsRead("calls/voicemail-capability");
                    if(!true.Equals(WorkHubApi.Get(capability,"directVoicemail")))throw new InvalidOperationException("Direct voicemail is not available on this server yet. No call was placed.");
                    if(dismissed||!ReferenceEquals(session,desktopSession))return;
                    var created=await api.CommunicationsSend("calls",new{recipientUserId=directRecipient,operationId=draftCallOperation,delivery="voicemail"});
                    if(WorkHubApi.Text(created,"status")!="voicemail"||WorkHubApi.Number(created,"recipientUserId")!=directRecipient||WorkHubApi.Number(created,"callerUserId")!=WorkHubApi.Number(session,"userId"))throw new InvalidOperationException("The private audio-message destination was not confirmed.");
                    draftCallId=WorkHubApi.Text(created,"id");
                }
                var current=await api.CommunicationsRead("calls?callId="+Uri.EscapeDataString(draftCallId));
                var call=WorkHubApi.Rows(current,"items").FirstOrDefault();
                if(dismissed||!draft.CanUpload(desktopSession)||!ReferenceEquals(session,desktopSession)||WorkHubApi.Text(call,"id")!=draftCallId||!VoicemailDraftState.Eligible(WorkHubApi.Text(call,"status"),WorkHubApi.Number(call,"callerUserId"),WorkHubApi.Number(desktopSession,"userId")))throw new InvalidOperationException("Your session or call permission changed. Nothing was sent.");
                status.Text="Sending voicemail…";
                // Recheck after the awaited preflight and immediately before transport.
                if(dismissed||!draft.CanUpload(desktopSession))throw new InvalidOperationException("This voicemail draft was cancelled. Nothing was sent.");
                var saved=await api.SendCallVoicemail(draftCallId,draft.Audio,draft.DurationMs,draft.OperationId);
                Guid savedId;
                if(!Guid.TryParse(WorkHubApi.Text(saved,"id"),out savedId)||savedId!=draft.OperationId)
                    throw new InvalidOperationException("VNDRLY did not confirm the saved voicemail ID.");
                succeeded=true;
                if(!dismissed)status.Text="Voicemail sent to "+item.Title+".";
            }catch(Exception error){if(!dismissed)status.Text="Voicemail was not confirmed sent. "+error.Message;}
            finally{draft.EndSend(succeeded);if(!dismissed){cancel.IsEnabled=true;cancel.Content="Close";send.IsEnabled=!succeeded&&draft.CanSend(desktopSession);}}
        };
        dialog.Show();return Task.FromResult(false);
    }
}
