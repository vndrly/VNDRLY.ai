using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Threading;

internal static class AvailableTranscriptProjection
{
    private static object Value(Dictionary<string,object> row,string key){object value;return row!=null&&row.TryGetValue(key,out value)?value:null;}
    private static string Text(Dictionary<string,object> row,string key){return Convert.ToString(Value(row,key));}
    private static long Number(Dictionary<string,object> row,string key){long value;return long.TryParse(Text(row,key),out value)?value:0;}
    internal static IEnumerable<Dictionary<string,object>> Project(IEnumerable<Dictionary<string,object>> segments)
    {
        return segments.OrderBy(row=>Number(row,"startsAtMs")).Where(row=>!string.IsNullOrWhiteSpace(Text(row,"text"))).Take(5000).Select(row=>new Dictionary<string,object> {
            {"authorUserId",(int)Math.Min(int.MaxValue,Math.Max(0,Number(row,"speakerUserId")))},
            {"authorName",string.IsNullOrWhiteSpace(Text(row,"speakerName"))?string.IsNullOrWhiteSpace(Text(row,"displayName"))?"Unknown speaker":Text(row,"displayName"):Text(row,"speakerName")},
            {"body",Text(row,"text")},{"kind","transcript"},{"createdAt",""}
        });
    }
}

internal sealed partial class WorkHubDesk
{
    private readonly DispatcherTimer availableTranscriptWatch=new DispatcherTimer { Interval=TimeSpan.FromSeconds(5) };
    private StackPanel availableTranscriptPanel;
    private TextBlock availableTranscriptStatus;
    private bool availableTranscriptInline;
    private CommsItem availableTranscriptItem;
    private object availableTranscriptSession;
    private string availableTranscriptScope,availableTranscriptMode,availableTranscriptPath;
    private bool availableTranscriptReading,availableTranscriptOpened;
    private int availableTranscriptGeneration;
    private void ClearAvailableTranscript()
    {
        ++availableTranscriptGeneration;availableTranscriptWatch.Stop();availableTranscriptReading=false;availableTranscriptOpened=false;
        if(availableTranscriptPanel!=null){availableTranscriptPanel.Children.Clear();if(commsMessages!=null)commsMessages.Children.Remove(availableTranscriptPanel);}
        availableTranscriptItem=null;availableTranscriptPanel=null;availableTranscriptStatus=null;availableTranscriptSession=null;availableTranscriptPath=null;
    }
    private bool AvailableTranscriptCurrent(int generation)
    {
        return generation==availableTranscriptGeneration&&availableTranscriptItem!=null&&availableTranscriptPanel!=null&&communicationsPanel.IsVisible&&
            ReferenceEquals(availableTranscriptSession,desktopSession)&&availableTranscriptScope==GateOperationJournal.Scope(desktopSession)&&
            (availableTranscriptMode==commsMode||availableTranscriptItem.IsVoicemailItem)&&ReferenceEquals(commsList.SelectedItem,availableTranscriptItem);
    }
    private bool AvailableTranscriptCallActive()
    {
        if(availableTranscriptMode!="calls"&&availableTranscriptMode!="missed")return false;
        if(availableTranscriptItem==null||nativeCallId!=availableTranscriptItem.Id||nativeCallWorker==null)return false;
        try{return !nativeCallWorker.HasExited;}catch(InvalidOperationException){return false;}
    }
    private void AddAvailableTranscriptControls(CommsItem item,Panel inlineHost=null)
    {
        ClearAvailableTranscript();
        availableTranscriptInline=inlineHost!=null;
        if(!new[]{"voicemail","calls","missed","meetings","live meetings"}.Contains(commsMode))return;
        string path=null;
        if(!item.IsVoicemailItem && (commsMode=="calls"||commsMode=="missed")){
            if(!IsId(item.Id))return;path="calls/"+Uri.EscapeDataString(item.Id)+"/transcript";
        }else if(commsMode=="meetings"||commsMode=="live meetings"){
            var occurrence=commsMode=="live meetings"?WorkHubApi.Text(item.Fields,"occurrenceId"):WorkHubApi.Text(ObjectField(item.Fields,"occurrence"),"id");
            if(!IsId(occurrence))return;path="meetings/"+Uri.EscapeDataString(occurrence)+"/catch-up";
        }
        availableTranscriptItem=item;availableTranscriptSession=desktopSession;availableTranscriptScope=GateOperationJournal.Scope(desktopSession);availableTranscriptMode=item.IsVoicemailItem?"voicemail":commsMode;availableTranscriptPath=path;
        availableTranscriptPanel=new StackPanel { Margin=new Thickness(0,10,0,0) };
        availableTranscriptStatus=new TextBlock { Text="Transcript",TextWrapping=TextWrapping.Wrap,Margin=new Thickness(0,0,0,7) };
        availableTranscriptPanel.Children.Add(availableTranscriptStatus);(inlineHost??commsMessages).Children.Add(availableTranscriptPanel);if(inlineHost==null)commsMessages.Visibility=Visibility.Visible;
        RefreshAvailableTranscriptTick(null,EventArgs.Empty);
        availableTranscriptWatch.Tick-=RefreshAvailableTranscriptTick;availableTranscriptWatch.Tick+=RefreshAvailableTranscriptTick;
    }
    private async void RefreshAvailableTranscriptTick(object sender,EventArgs args)
    {
        if(!AvailableTranscriptCurrent(availableTranscriptGeneration)){availableTranscriptWatch.Stop();return;}
        await RefreshAvailableTranscript();
    }
    private async Task RefreshAvailableTranscript()
    {
        int generation=availableTranscriptGeneration;
        if(availableTranscriptReading||!AvailableTranscriptCurrent(generation))return;
        availableTranscriptReading=true;
        var item=availableTranscriptItem;var mode=availableTranscriptMode;var panel=availableTranscriptPanel;var status=availableTranscriptStatus;
        status.Text="Loading available transcript… This does not start recording.";
        try{
            List<Dictionary<string,object>> rows;
            if(mode=="voicemail"){
                var text=WorkHubApi.Text(item.Fields,"transcript");
                rows=string.IsNullOrWhiteSpace(text)?new List<Dictionary<string,object>>():AvailableTranscriptProjection.Project(new[]{new Dictionary<string,object>{{"text",text},{"speakerUserId",WorkHubApi.Number(item.Fields,"senderUserId")},{"speakerName",item.Title}}}).ToList();
            }else{
                var response=await api.CommunicationsRead(availableTranscriptPath);
                if(!AvailableTranscriptCurrent(generation))return;
                rows=AvailableTranscriptProjection.Project(WorkHubApi.Rows(response,mode=="calls"||mode=="missed"?"segments":"transcript")).ToList();
            }
            if(!AvailableTranscriptCurrent(generation))return;
            panel.Children.Clear();panel.Children.Add(status);
            foreach(var row in rows){if(availableTranscriptInline)panel.Children.Add(new TextBlock{Text=WorkHubApi.Text(row,"body"),TextWrapping=TextWrapping.Wrap,Margin=new Thickness(0,4,0,4)});else panel.Children.Add(BuildCommsMessageBubble(row,WorkHubApi.Number(desktopSession,"userId")));}
            status.Visibility=availableTranscriptInline&&rows.Count>0?Visibility.Collapsed:Visibility.Visible;
            status.Text=rows.Count==0?"No saved transcript is available. This viewer does not start recording or transcribe audio.":"Available transcript · "+rows.Count+" segments. Displays up to 5,000 saved segments; this does not start recording.";
            if(!availableTranscriptInline)panel.Children.Add(StaffButton("Refresh transcript",RefreshAvailableTranscript));availableTranscriptOpened=true;
            if(AvailableTranscriptCallActive())availableTranscriptWatch.Start();else availableTranscriptWatch.Stop();
        }catch(Exception error){
            if(AvailableTranscriptCurrent(generation)){
                status.Visibility=Visibility.Visible;
                var denied=error as WorkHubRequestException;
                if(denied!=null&&(denied.Status==System.Net.HttpStatusCode.Forbidden||denied.Status==System.Net.HttpStatusCode.Unauthorized)){
                    panel.Children.Clear();panel.Children.Add(status);panel.Children.Add(StaffButton("Refresh transcript",RefreshAvailableTranscript));
                    status.Text=denied.Status==System.Net.HttpStatusCode.Forbidden?"VNDRLY did not grant access to this transcript.":"Sign in again to access the available transcript.";
                }else status.Text="The available transcript could not be loaded. Select this call again to retry.";
                availableTranscriptWatch.Stop();
            }
        }finally{if(generation==availableTranscriptGeneration)availableTranscriptReading=false;}
    }
}
