using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Threading;
using System.Threading.Tasks;

using System;
internal sealed class VoicemailPlaybackState
{
 internal string MessageId;
 internal bool Playing;
 internal int Generation;
 internal int Begin(string id) { MessageId=id; Playing=false; return ++Generation; }
 internal bool Owns(int generation) { return Generation==generation; }
 internal void Reset() { ++Generation; MessageId=null; Playing=false; }
 internal static string Clock(double seconds) { var time=TimeSpan.FromSeconds(Math.Max(0,seconds)); return ((int)time.TotalMinutes).ToString()+":"+time.Seconds.ToString("00"); }
}
internal sealed partial class WorkHubDesk
{
    private readonly VoicemailPlaybackState voicemailState = new VoicemailPlaybackState();
    private Button voicemailToggle;
    private Slider voicemailTimeline;
    private TextBlock voicemailClock;
    private DispatcherTimer voicemailWatch;
    private bool updatingVoicemailTimeline;

    private void BuildVoicemailPresentation(CommsItem item)
    {
        var row = new DockPanel { LastChildFill=true,Margin = new Thickness(0,12,0,12) };
        voicemailToggle = StaffButton("Play", () => ToggleVoicemail(item));
        AutomationProperties.SetAutomationId(voicemailToggle,"VoicemailPlayPause");
        DockPanel.SetDock(voicemailToggle,Dock.Left);row.Children.Add(voicemailToggle);
        voicemailTimeline = new Slider { Minimum=0, Maximum=1, MinWidth=80, Style=(Style)window.FindResource("SpotifySlider"), IsEnabled=false, VerticalAlignment=VerticalAlignment.Center };
        AutomationProperties.SetName(voicemailTimeline,"Voicemail position");
        voicemailTimeline.ValueChanged += (sender,args) => {
            if (!updatingVoicemailTimeline && voicemailPlayer != null && voicemailState.MessageId == item.Id)
                voicemailPlayer.Position=TimeSpan.FromSeconds(voicemailTimeline.Value);
        };

        voicemailClock = new TextBlock { Text="0:00 / "+VoicemailPlaybackState.Clock(WorkHubApi.Number(item.Fields,"durationMs")/1000.0), VerticalAlignment=VerticalAlignment.Center, Margin=new Thickness(8,0,0,0) };
        DockPanel.SetDock(voicemailClock,Dock.Right);row.Children.Add(voicemailClock);row.Children.Add(voicemailTimeline);
        commsMessages.Visibility=Visibility.Visible;
        commsMessages.Children.Add(row);
        var recipient=WorkHubApi.Number(item.Fields,"senderUserId");
        var callback=StaffButton("Return Call",async () => {
            StopVoicemail(); await DialNativeCall(item.Title,recipient);
        });
        callback.IsEnabled=recipient>0;
        commsChoices.Children.Add(callback);
        var leave=StaffButton("Leave Voicemail",async()=>{StopVoicemail();await DialNativeCall(item.Title,recipient);});
        leave.IsEnabled=recipient>0;leave.ToolTip="Call this person; if unavailable, record a voicemail in the call panel.";
        commsChoices.Children.Add(leave);
        UpdateVoicemailPresentation();
    }

    private async Task ToggleVoicemail(CommsItem item)
    {
        if (voicemailPlayer == null || voicemailState.MessageId != item.Id) { await PlayVoicemail(item); return; }
        if (voicemailState.Playing) { voicemailPlayer.Pause(); voicemailState.Playing=false; }
        else { voicemailPlayer.Play(); voicemailState.Playing=true; }
        UpdateVoicemailPresentation();
    }

    private void UpdateVoicemailPresentation()
    {
        if(voicemailToggle==null)return;
        voicemailToggle.Content=voicemailState.Playing?"Ⅱ":"▶";
        AutomationProperties.SetName(voicemailToggle,voicemailState.Playing?"Pause voicemail":"Play voicemail");
        var duration=voicemailPlayer!=null&&voicemailPlayer.NaturalDuration.HasTimeSpan?voicemailPlayer.NaturalDuration.TimeSpan.TotalSeconds:0;
        voicemailTimeline.IsEnabled=duration>0;
        updatingVoicemailTimeline=true;
        voicemailTimeline.Maximum=Math.Max(1,duration);
        voicemailTimeline.Value=voicemailPlayer==null?0:Math.Min(voicemailTimeline.Maximum,voicemailPlayer.Position.TotalSeconds);
        updatingVoicemailTimeline=false;
        if(duration>0)voicemailClock.Text=VoicemailPlaybackState.Clock(voicemailTimeline.Value)+" / "+VoicemailPlaybackState.Clock(duration);
    }
}
