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
        var row = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0,4,0,8) };
        voicemailToggle = StaffButton("Play", () => ToggleVoicemail(item));
        AutomationProperties.SetAutomationId(voicemailToggle,"VoicemailPlayPause");
        row.Children.Add(voicemailToggle);
        voicemailTimeline = new Slider { Minimum=0, Maximum=1, Width=180, IsEnabled=false, VerticalAlignment=VerticalAlignment.Center };
        AutomationProperties.SetName(voicemailTimeline,"Voicemail position");
        voicemailTimeline.ValueChanged += (sender,args) => {
            if (!updatingVoicemailTimeline && voicemailPlayer != null && voicemailState.MessageId == item.Id)
                voicemailPlayer.Position=TimeSpan.FromSeconds(voicemailTimeline.Value);
        };
        row.Children.Add(voicemailTimeline);
        voicemailClock = new TextBlock { Text="0:00 / "+VoicemailPlaybackState.Clock(WorkHubApi.Number(item.Fields,"durationMs")/1000.0), VerticalAlignment=VerticalAlignment.Center, Margin=new Thickness(8,0,0,0) };
        row.Children.Add(voicemailClock);
        commsMessages.Visibility=Visibility.Visible;
        commsMessages.Children.Add(row);
        var recipient=WorkHubApi.Number(item.Fields,"senderUserId");
        var callback=StaffButton("Call back",async () => {
            if (System.Windows.MessageBox.Show(window,"Call "+item.Title+"?","Call back",MessageBoxButton.YesNo,MessageBoxImage.Question)!=MessageBoxResult.Yes) return;
            StopVoicemail(); await DialNativeCall(item.Title,recipient);
        });
        callback.IsEnabled=recipient>0;
        commsChoices.Children.Add(callback);
        var leave = new Button { Content="Leave new voicemail", IsEnabled=false,
            ToolTip="Direct voicemail is unavailable. The existing service only accepts a recording after your outgoing call is missed, declined, busy or unavailable." };
        leave.SetResourceReference(FrameworkElement.StyleProperty,"GlassButton");
        ToolTipService.SetShowOnDisabled(leave,true);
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
        voicemailToggle.Content=voicemailState.Playing?"Pause":"Play";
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
