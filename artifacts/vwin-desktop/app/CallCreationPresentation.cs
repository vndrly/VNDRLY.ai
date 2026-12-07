using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;

internal sealed partial class WorkHubDesk
{
    private NativeCallReview callCreationReview;
    private int callCreationGeneration;
    private Action<string> launchCallUri = uri => Process.Start(new ProcessStartInfo(uri) { UseShellExecute=true });
    private void InitializeCallCreation() { Bind("CommsNewCall",StartCallCreation); }
    private void ClearCallCreation() { ++callCreationGeneration;callCreationReview=null; }
    private bool CallCreationMediaAvailable()
    {
        return nativeCallId==null&&!nativeCallStarting&&meetingAudio==null&&!VoicemailMicrophoneBusy&&voiceCapture==null&&!listening;
    }
    private Task StartCallCreation()
    {
        ConfigureCallRowsLayout(true);
        if(commsReview!=null){PresentPendingReview();return Task.FromResult(false);}
        if(callCreationReview!=null&&!callCreationReview.CanStart(desktopSession,GateOperationJournal.Scope(desktopSession)))callCreationReview=null;
        if(callCreationReview!=null&&callCreationReview.Attempted){ShowCallCreationReview();return Task.FromResult(false);}
        ResetCommunicationsDetail();
        int generation=++callCreationGeneration;var session=desktopSession;var scope=GateOperationJournal.Scope(session);var mode=commsMode;
        commsTitle.Text="New call";
        commsMessages.Visibility=Visibility.Visible;
        var search=new TextBox { Margin=new Thickness(0,0,0,8),ToolTip="Search the authorized VNDRLY call directory" };search.SetResourceReference(FrameworkElement.StyleProperty,"GlassInput");
        var results=new ListBox { MaxHeight=180,DisplayMemberPath="Label",Margin=new Thickness(0,0,0,8),Background=commsList.Background,Foreground=commsList.Foreground,BorderBrush=commsList.BorderBrush,FontFamily=commsList.FontFamily };
        var review=StaffButton("Review recipient",()=>{
            var contact=results.SelectedItem as CallCreationContact;
            if(contact==null||generation!=callCreationGeneration||!ReferenceEquals(session,desktopSession)||scope!=GateOperationJournal.Scope(desktopSession)||mode!=commsMode)return Task.FromResult(false);
            callCreationReview=new NativeCallReview(session,scope,contact.Id,contact.Label);ShowCallCreationReview();return Task.FromResult(false);
        });review.IsEnabled=false;
        Func<Task> lookup=async ()=>{
            if(generation!=callCreationGeneration||!ReferenceEquals(session,desktopSession)||scope!=GateOperationJournal.Scope(desktopSession)||mode!=commsMode)return;
            results.ItemsSource=null;review.IsEnabled=false;
            var text=search.Text.Trim();if(text.Length>100){commsStatus.Text="Use a contact search of 100 characters or fewer.";return;}
            commsStatus.Text="Searching authorized call contacts…";
            var reply=await api.CommunicationsRead("people?directory=calls&search="+Uri.EscapeDataString(text));
            if(generation!=callCreationGeneration||!ReferenceEquals(session,desktopSession)||scope!=GateOperationJournal.Scope(desktopSession)||mode!=commsMode||!communicationsPanel.IsVisible)return;
            var contacts=WorkHubApi.Rows(reply,"items").Select(row=>new CallCreationContact {
                Id=WorkHubApi.Number(row,"userId")>0?WorkHubApi.Number(row,"userId"):WorkHubApi.Number(row,"id"),
                Name=FirstText(row,"displayName","name"),Email=WorkHubApi.Text(row,"email")
            }).Where(contact=>contact.Id>0&&!string.IsNullOrWhiteSpace(contact.Name)).ToList();
            results.ItemsSource=contacts;commsStatus.Text=contacts.Count==0?"No matching authorized call contacts.":"Select the exact recipient, then review.";
        };
        results.SelectionChanged+=(sender,args)=>review.IsEnabled=results.SelectedItem is CallCreationContact;
        search.KeyDown+=async (sender,args)=>{if(args.Key==Key.Enter){args.Handled=true;await Run(lookup);}};
        commsMessages.Children.Add(search);commsMessages.Children.Add(StaffButton("Search contacts",lookup));commsMessages.Children.Add(results);commsMessages.Children.Add(review);
        AddPhoneHandoffControls();
        commsStatus.Text="Search for the VNDRLY person you want to call.";search.Focus();
        return Task.FromResult(false);
    }
    private sealed class CallCreationContact { internal int Id;internal string Name,Email;public string Label{get{return Name+(string.IsNullOrWhiteSpace(Email)?"":" · "+Email);}} }
    private void ShowCallCreationReview()
    {
        var review=callCreationReview;if(review==null)return;
        ResetCommunicationsDetail();commsTitle.Text="Review call";
        commsBody.Text="Recipient: "+review.Name+"\nVNDRLY voice call using this PC's microphone and speakers.";
        commsChoices.Children.Add(StaffButton(review.Attempted?"Retry original call request":"Start call",async ()=>{
            if(!ReferenceEquals(review,callCreationReview)||!review.CanStart(desktopSession,GateOperationJournal.Scope(desktopSession))){commsStatus.Text="The session or company changed. Review a new call.";return;}
            if(!CallCreationMediaAvailable()){commsStatus.Text="Finish the current call, meeting or voice session before starting a call.";return;}
            review.Attempted=true;
            try{
                var id=await DialNativeCall(review.Name,review.Recipient,review.OperationId);
                if(!string.IsNullOrEmpty(id)){review.Saved=true;if(ReferenceEquals(review,callCreationReview))callCreationReview=null;}
            }catch(Exception){
                if(ReferenceEquals(review,callCreationReview)&&review.CanStart(desktopSession,GateOperationJournal.Scope(desktopSession)))
                    commsStatus.Text="The call request was not confirmed. Retry this original request to check it; the recipient and request stay the same.";
            }
        }));
        if(!review.Attempted)commsChoices.Children.Add(StaffButton("Choose another recipient",()=>{callCreationReview=null;return StartCallCreation();}));
        commsStatus.Text=review.Attempted?"An earlier call request is unconfirmed. Retry uses the same request and recipient.":"Review the recipient, then select Start call.";
    }
    private void AddPhoneHandoffControls()
    {
        commsMessages.Children.Add(new TextBlock { Text="Or call using my phone",Margin=new Thickness(0,14,0,5),FontWeight=FontWeights.SemiBold });
        var number=new TextBox { MaxLength=40,ToolTip="Plain telephone number" };number.SetResourceReference(FrameworkElement.StyleProperty,"GlassInput");commsMessages.Children.Add(number);
        commsMessages.Children.Add(StaffButton("Open phone dialer",()=>{
            if(!CallCreationMediaAvailable()){commsStatus.Text="Finish the current voice session before opening your phone dialer.";return Task.FromResult(false);}
            try{CallPhoneHandoff.LaunchTelephone(number.Text,launchCallUri);commsStatus.Text="Handed off to Windows' configured phone app. Connection and call completion are not verified.";}
            catch(Exception){commsStatus.Text="The phone dialer could not open. Enter a plain phone number and check your configured phone app.";}
            return Task.FromResult(false);
        }));
        commsMessages.Children.Add(StaffButton("Open Phone Link setup",()=>{
            try{launchCallUri(CallPhoneHandoff.SetupUri);commsStatus.Text="Opened the Phone Link setup handoff. Pairing and connectivity are not verified.";}
            catch(Exception){commsStatus.Text="Phone Link setup is unavailable on this PC.";}
            return Task.FromResult(false);
        }));
        commsMessages.Children.Add(new TextBlock { Text="Phone Link uses your configured Windows phone handler. iPhone calling requires Windows 11, Bluetooth and a supported iPhone. Windows 10 does not meet the iPhone requirement. Setup, pairing and app defaults stay under your control.",TextWrapping=TextWrapping.Wrap,Margin=new Thickness(0,8,0,0) });
    }
}
