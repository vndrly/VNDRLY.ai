using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Linq;
using Microsoft.Win32;

internal sealed partial class WorkHubDesk
{
    private void BuildEmailPresentation(CommsItem item, CommsItem account, Dictionary<string,object> message)
    {
        Find<FrameworkElement>("CommsMessageHeader").Visibility=Visibility.Visible;
        var from=Find<TextBlock>("CommsMailFrom");
        from.Text="From "+WorkHubApi.Text(message,"from")+"\n"+ReadTime(message,"date");
        from.Visibility=Visibility.Visible;
        var count=WorkHubApi.Rows(message,"attachments").Count();
        var attachments=Find<Button>("CommsMessageAttachments");
        attachments.Visibility=count>0?Visibility.Visible:Visibility.Collapsed;
        attachments.Content="Download attachments ("+count+")";
        commsMessages.Visibility = Visibility.Visible;
        commsMessages.Children.Add(EmailPresentation.Build(WorkHubApi.Text(message,"text"), uri => {
            try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute=true }); }
            catch (System.ComponentModel.Win32Exception) { commsStatus.Text="No application could open this link. Use Copy link instead."; }
            catch (InvalidOperationException) { commsStatus.Text="This link could not be opened. Use Copy link instead."; }
        }));
    }

    private Task ShowEmailAttachments()
    {
        var item=commsList.SelectedItem as CommsItem;
        var account=item==null?null:item.Account??commsAccount.SelectedItem as CommsItem;
        if(item==null||account==null||(commsMode!="email"&&commsMode!="urgent"))return Task.FromResult(false);
        var anchor=Find<Button>("CommsMessageAttachments");
        var menu=new ContextMenu { PlacementTarget=anchor,Placement=PlacementMode.Bottom,
            Style=(Style)window.FindResource("WorkspacePagesMenu"),ItemContainerStyle=(Style)window.FindResource("WorkspacePagesMenuItem") };
        menu.Resources["ControlEdgeBrush"]=window.FindResource("ControlEdgeBrush");
        menu.Resources["SelectionBrush"]=window.FindResource("SelectionBrush");
        foreach(var attachment in WorkHubApi.Rows(item.Fields,"attachments"))
        {
            var captured=attachment;
            if(string.IsNullOrWhiteSpace(WorkHubApi.Text(captured,"id")))continue;
            var entry=new MenuItem { Header=EmailPresentation.SafeFileName(WorkHubApi.Text(captured,"name")) };
            entry.Click+=async (sender,args)=>await Run(()=>DownloadEmailAttachment(item,account,captured));
            menu.Items.Add(entry);
        }
        anchor.ContextMenu=menu;menu.IsOpen=true;return Task.FromResult(false);
    }

    private void StartForwardMail()
    {
        if(PresentPendingMeetingCreation() || (commsReview!=null&&commsReview.Attempted))return;
        var item=commsList.SelectedItem as CommsItem;
        if(item==null||item.Account==null||string.IsNullOrWhiteSpace(item.Id))return;
        StartMail(false);
        replyId=item.Id;mailComposeMode="forward";
        var subject=WorkHubApi.Text(item.Fields,"subject");
        commsSubject.Text=subject.StartsWith("Fw:",StringComparison.OrdinalIgnoreCase)?subject:"Fw: "+subject;
        commsDraft.Text="---------- Forwarded message ----------\nFrom: "+WorkHubApi.Text(item.Fields,"from")+
            "\nDate: "+ReadTime(item.Fields,"date")+"\nSubject: "+subject+"\n\n"+WorkHubApi.Text(item.Fields,"text");
        commsTo.Focus();
    }

    private async Task DownloadEmailAttachment(CommsItem item, CommsItem account, Dictionary<string,object> attachment)
    {
        var session=desktopSession;
        if(session==null || closed || !ReferenceEquals(commsList.SelectedItem,item)) return;
        var save=new SaveFileDialog { FileName=EmailPresentation.SafeFileName(WorkHubApi.Text(attachment,"name")),
            Title="Save email attachment", Filter="All files|*.*", OverwritePrompt=true };
        if(save.ShowDialog(window)!=true) return;
        var response=await api.CommunicationsRead(EmailPresentation.AttachmentPath(account.Id,item.Id,WorkHubApi.Text(attachment,"id")));
        if(closed || !ReferenceEquals(session,desktopSession) || !ReferenceEquals(commsList.SelectedItem,item) ||
           (commsMode!="email" && commsMode!="urgent")) return;
        var bytes=EmailPresentation.DecodeAttachment(WorkHubApi.Text(response,"data"));
        File.WriteAllBytes(save.FileName,bytes);
        commsStatus.Text="Attachment saved.";
    }
}
