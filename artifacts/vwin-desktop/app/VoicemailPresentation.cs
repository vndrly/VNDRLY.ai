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
    private Slider voicemailVolume;
    private bool voicemailInline;
    private TextBlock voicemailClock;
    private DispatcherTimer voicemailWatch;
    private bool updatingVoicemailTimeline;

    private void BuildVoicemailPresentation(CommsItem item,Panel inlineHost=null)
    {
        var row = new DockPanel { LastChildFill=true,Margin = new Thickness(0,12,0,12) };
        voicemailInline=inlineHost!=null;
        voicemailToggle = voicemailInline?CallRowAction("Play voicemail","M5,3 L19,12 5,21 Z",()=>ToggleVoicemail(item)):StaffButton("Play", () => ToggleVoicemail(item));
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
        var volume=new Slider{Minimum=0,Maximum=1,Value=1,Width=70,Style=(Style)window.FindResource("SpotifySlider"),VerticalAlignment=VerticalAlignment.Center,Margin=new Thickness(12,0,0,0)};voicemailVolume=volume;
        AutomationProperties.SetName(volume,"Voicemail volume");volume.ValueChanged+=(sender,args)=>{if(voicemailPlayer!=null)voicemailPlayer.Volume=volume.Value;};DockPanel.SetDock(volume,Dock.Right);row.Children.Insert(1,volume);
        if(inlineHost!=null){inlineHost.Children.Add(row);UpdateVoicemailPresentation();return;}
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
        if(voicemailInline){var icon=new System.Windows.Shapes.Path{Data=System.Windows.Media.Geometry.Parse(voicemailState.Playing?"M6,3 V21 M18,3 V21":"M5,3 L19,12 5,21 Z"),Width=18,Height=18,Stretch=System.Windows.Media.Stretch.Uniform,StrokeThickness=1.7,StrokeStartLineCap=System.Windows.Media.PenLineCap.Round,StrokeEndLineCap=System.Windows.Media.PenLineCap.Round};icon.SetResourceReference(System.Windows.Shapes.Shape.StrokeProperty,"CompanyBrandBrush");voicemailToggle.Content=icon;}
        else voicemailToggle.Content=voicemailState.Playing?"Ⅱ":"▶";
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
