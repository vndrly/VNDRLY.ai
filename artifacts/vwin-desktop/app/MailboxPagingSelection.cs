using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;

internal sealed partial class WorkHubDesk
{
    private readonly MailboxPageState mailboxPage=new MailboxPageState();
    private Button mailboxPrevious,mailboxNext,mailboxDelete;
    private TextBlock mailboxPageLabel;
    private CheckBox mailboxSelectAll;
    private FrameworkElement mailboxPager;
    private bool mailboxUpdating,mailboxLoading,mailboxTrashing;
    private int mailboxGeneration;
    private CommsItem loadedMailbox;
    private sealed class MailboxTrashEvidence { internal string Account,Message,SavedId,Failure; internal bool Confirmed; internal DateTime InspectedAt; }
    private readonly List<MailboxTrashEvidence> mailboxTrashEvidence=new List<MailboxTrashEvidence>();

    private void InitializeMailboxPaging()
    {
        mailboxPrevious=Find<Button>("CommsMailPrevious");mailboxNext=Find<Button>("CommsMailNext");mailboxDelete=Find<Button>("CommsMailDeleteSelected");
        mailboxPageLabel=Find<TextBlock>("CommsMailPage");mailboxSelectAll=Find<CheckBox>("CommsMailSelectAll");mailboxPager=Find<FrameworkElement>("CommsMailPager");
        Bind("CommsMailPrevious",()=>MoveMailboxPage(-1));Bind("CommsMailNext",()=>MoveMailboxPage(1));Bind("CommsMailDeleteSelected",TrashSelectedMailboxMessages);
        mailboxSelectAll.Click+=(sender,args)=>{
            if(mailboxUpdating||mailboxLoading||mailboxTrashing||!MailboxScopeCurrent())return;
            mailboxPage.SelectAll(mailboxSelectAll.IsChecked==true);RefreshMailboxSelection();
        };
        commsList.AddHandler(ButtonBase.ClickEvent,new RoutedEventHandler((sender,args)=>{
            var box=args.OriginalSource as CheckBox;if(box==null)return;
            var item=box.DataContext as CommsItem;if(item==null||item.Account==null)return;
            args.Handled=true;
            if(mailboxUpdating||mailboxLoading||mailboxTrashing||!MailboxScopeCurrent()){item.MailSelected=mailboxPage.Selected.Contains(item.Id);box.IsChecked=item.MailSelected;return;}
            mailboxPage.Select(item.Id,box.IsChecked==true);item.MailSelected=mailboxPage.Selected.Contains(item.Id);UpdateMailboxPaging();
        }));
        ResetMailboxPaging();
    }

    private bool MailboxScopeCurrent()
    {
        var selected=commsAccount.SelectedItem as CommsItem;
        return loadedMailbox!=null&&selected!=null&&selected.Id==loadedMailbox.Id&&
            (commsMode=="email"||commsMode=="urgent")&&mailboxPage.Matches(desktopSession,loadedMailbox.Id,commsMode=="urgent");
    }
    private void ResetMailboxPaging()
    {
        ++mailboxGeneration;loadedMailbox=null;mailboxLoading=false;
        mailboxPage.Reset(null,null,false);
        mailboxTrashEvidence.Clear();
        if(commsList!=null)foreach(var item in commsList.Items.OfType<CommsItem>()){item.MailSelected=false;item.CanSelectMail=false;}
        ResetInboxTools();
        UpdateMailboxPaging();
    }
    private void UpdateMailboxPaging()
    {
        UpdateInboxTools();
        if(mailboxPager==null)return;
        bool mail=commsMode=="email"||commsMode=="urgent";
        mailboxPager.Visibility=mail&&loadedMailbox!=null?Visibility.Visible:Visibility.Collapsed;
        mailboxDelete.Visibility=mail&&loadedMailbox!=null?Visibility.Visible:Visibility.Collapsed;
        bool ready=MailboxScopeCurrent()&&!mailboxLoading&&!mailboxTrashing;
        mailboxPrevious.IsEnabled=ready&&mailboxPage.Page>1;
        mailboxNext.IsEnabled=ready&&mailboxPage.Next!=null;
        var current=commsList.SelectedItem as CommsItem;
        bool hasCurrent=current!=null&&current.Account!=null&&loadedMailbox!=null&&current.Account.Id==loadedMailbox.Id&&commsList.Items.OfType<CommsItem>().Any(row=>ReferenceEquals(row,current));
        mailboxDelete.IsEnabled=ready&&(mailboxPage.Selected.Count>0||hasCurrent);
        mailboxDelete.Content="Delete";
        mailboxDelete.ToolTip=mailboxPage.Selected.Count>0?"Move "+mailboxPage.Selected.Count+" checked messages to Trash":"Move the open message to Trash; recover it in your mailbox";
        mailboxPageLabel.Text="Page "+mailboxPage.Page+" · "+commsList.Items.Count+" messages · 50 per page"+(mailboxPage.Next==null&&ready?" · Last page":"");
        mailboxSelectAll.Visibility=mail&&loadedMailbox!=null?Visibility.Visible:Visibility.Collapsed;
        mailboxSelectAll.IsEnabled=ready&&commsList.Items.Count>0;
        mailboxUpdating=true;
        mailboxSelectAll.IsChecked=mailboxPage.Selected.Count>0&&mailboxPage.Selected.Count==commsList.Items.OfType<CommsItem>().Count();
        mailboxUpdating=false;
    }
    private void RefreshMailboxSelection()
    {
        mailboxUpdating=true;
        foreach(var item in commsList.Items.OfType<CommsItem>())item.MailSelected=mailboxPage.Selected.Contains(item.Id);
        commsList.Items.Refresh();mailboxUpdating=false;UpdateMailboxPaging();
    }
    private bool MailboxReviewPending()
    {
        if(commsReview==null)return false;
        if(loadedMailbox!=null){
            var original=commsAccount.Items.OfType<CommsItem>().FirstOrDefault(item=>item.Id==loadedMailbox.Id);
            if(original!=null){updatingComms=true;commsAccount.SelectedItem=original;updatingComms=false;}
        }
        PresentPendingReview();return true;
    }
    private Task MoveMailboxPage(int direction)
    {
        if(!MailboxScopeCurrent()||mailboxLoading||mailboxTrashing)return Task.FromResult(false);
        if(direction<0&&mailboxPage.Page<=1||direction>0&&mailboxPage.Next==null)return Task.FromResult(false);
        return LoadMailboxPage(loadedMailbox,direction);
    }
    private async Task LoadMailboxPage(CommsItem account,int direction)
    {
        if(mailboxTrashing||inboxFavoriting||MailboxReviewPending())return;
        var requestedSession=desktopSession;var requestedMode=commsMode;
        PrepareInboxToolsForMailbox(account);
        int requestedGeneration=mailboxGeneration;
        await EnsureMailFolders(account);
        var requestedAccount=commsAccount.SelectedItem as CommsItem;
        if(!ReferenceEquals(requestedSession,desktopSession)||requestedMode!=commsMode||requestedGeneration!=mailboxGeneration||requestedAccount==null||requestedAccount.Id!=account.Id)return;
        var urgent=commsMode=="urgent";var mode=commsMode;var session=desktopSession;
        if(direction!=0&&!mailboxPage.Matches(session,account.Id,urgent))return;
        if(direction==0){mailboxPage.Reset(session,account.Id,urgent);loadedMailbox=account;}
        string cursor=mailboxPage.CursorFor(direction);
        int generation=++mailboxGeneration;
        mailboxLoading=true;UpdateMailboxPaging();
        ResetCommunicationsDetail();commsReview=null;
        mailboxPage.SelectAll(false);commsList.ItemsSource=null;
        newMail.Visibility=Visibility.Visible;
        commsStatus.Text="Loading mailbox page…";
        try{
            var path=InboxMailboxSearchPath(account,urgent)+(cursor==null?"":"&cursor="+Uri.EscapeDataString(cursor));
            // Paging reads bypass the stale mailbox cache so it cannot replace page two with page one.
            var response=await api.CommunicationsRead(path);
            var selected=commsAccount.SelectedItem as CommsItem;
            if(generation!=mailboxGeneration||!ReferenceEquals(session,desktopSession)||selected==null||selected.Id!=account.Id||mode!=commsMode)return;
            var rows=MailRows(account,response).Take(50).ToList();
            foreach(var row in rows)row.CanSelectMail=true;
            mailboxPage.Accept(direction,cursor,WorkHubApi.Text(response,"next"),rows.Select(row=>row.Id));
            loadedMailbox=account;SetCommsItems(rows,urgent?"important messages in this mailbox":CurrentMailFolderName()+" messages");
            await RefreshInboxCounts(account);
        }catch(WorkHubRequestException error){
            if(generation==mailboxGeneration&&ReferenceEquals(session,desktopSession)){
                if(inboxOldest&&(error.Status==System.Net.HttpStatusCode.BadRequest||error.Status==System.Net.HttpStatusCode.NotImplemented||(int)error.Status==422))
                    commsStatus.Text="Oldest-first sorting is unavailable for this mailbox or search. Switch to newest-first.";
                else if(error.Status==System.Net.HttpStatusCode.Conflict)commsStatus.Text="This mailbox page expired. Refresh the mailbox to start again.";
                else commsStatus.Text="The mailbox could not apply this search or page. Try again.";
            }
        }finally{if(generation==mailboxGeneration){mailboxLoading=false;UpdateMailboxPaging();}}
    }
    private async Task TrashSelectedMailboxMessages()
    {
        if(!MailboxScopeCurrent()||mailboxLoading||mailboxTrashing||MailboxReviewPending())return;
        var account=loadedMailbox;var session=desktopSession;var generation=mailboxGeneration;var mode=commsMode;
        var rows=commsList.Items.OfType<CommsItem>().Where(row=>row.Account!=null&&row.Account.Id==account.Id&&mailboxPage.Selected.Contains(row.Id)).Take(50).ToList();
        if(rows.Count==0){var current=commsList.SelectedItem as CommsItem;if(current!=null&&current.Account!=null&&current.Account.Id==account.Id&&commsList.Items.OfType<CommsItem>().Any(row=>ReferenceEquals(row,current)))rows.Add(current);}
        if(rows.Count==0)return;
        mailboxTrashing=true;commsAccount.IsEnabled=false;UpdateMailboxPaging();
        var succeeded=new HashSet<string>(StringComparer.Ordinal);var evidence=new List<string>();var audit=new List<MailboxTrashEvidence>();
        try{
            foreach(var row in rows){
                if(generation!=mailboxGeneration||!ReferenceEquals(session,desktopSession)||mode!=commsMode||!MailboxScopeCurrent()){
                    evidence.Add("Stopped: mailbox or session changed. Remaining messages were not sent for deletion.");break;
                }
                try{
                    var saved=await api.CommunicationsSend(Mailbox(account)+"/messages/"+Uri.EscapeDataString(row.Id)+"/action",new { action="trash" });
                    var savedId=WorkHubApi.Text(saved,"id");
                    if(string.IsNullOrWhiteSpace(savedId))throw new InvalidOperationException("The mailbox did not return a saved message ID.");
                    succeeded.Add(row.Id);
                    audit.Add(new MailboxTrashEvidence { Account=account.Id,Message=row.Id,SavedId=savedId,Confirmed=true,InspectedAt=DateTime.UtcNow });
                    evidence.Add("Moved to Trash: "+row.Title);
                }catch(Exception error){
                    audit.Add(new MailboxTrashEvidence { Account=account.Id,Message=row.Id,Failure=error.Message,Confirmed=false,InspectedAt=DateTime.UtcNow });
                    evidence.Add("Not confirmed moved: "+row.Title+". Retry or check the mailbox's Trash.");
                    var denied=error as WorkHubRequestException;
                    if(denied!=null&&(denied.Status==System.Net.HttpStatusCode.Unauthorized||denied.Status==System.Net.HttpStatusCode.Forbidden)){evidence.Add("Stopped: mailbox access needs to be checked. Remaining messages were not sent for deletion.");break;}
                }
            }
            if(generation==mailboxGeneration&&ReferenceEquals(session,desktopSession)&&mode==commsMode&&MailboxScopeCurrent()){
                mailboxTrashEvidence.AddRange(audit);
                foreach(var id in succeeded)mailboxPage.CompleteTrash(id);
                foreach(var row in rows.Where(row=>!succeeded.Contains(row.Id)))mailboxPage.Select(row.Id,true);
                var remaining=commsList.Items.OfType<CommsItem>().Where(row=>!succeeded.Contains(row.Id)).ToList();
                ResetCommunicationsDetail();SetCommsItems(remaining,"messages on this page");RefreshMailboxSelection();
                commsTitle.Text="Delete selected email results";commsBody.Text=string.Join("\n",evidence);
                commsStatus.Text=succeeded.Count+" of "+rows.Count+" confirmed moved to Trash. "+(rows.Count-succeeded.Count)+" not confirmed; failed items remain selected for retry.";
                await RefreshInboxCounts(account);
                // This endpoint has no operation-id parameter. Retrying uses only the original failed message IDs and the same recoverable trash action.
                foreach(var key in communicationsCache.Keys.Where(key=>key.StartsWith(Mailbox(account)+"/messages",StringComparison.Ordinal)).ToArray()){
                    communicationsCache.Remove(key);
                    try{System.IO.File.Delete(CommunicationsCacheFile(key));}catch(System.IO.IOException){}catch(UnauthorizedAccessException){}
                }
            }
        }finally{mailboxTrashing=false;commsAccount.IsEnabled=true;UpdateMailboxPaging();}
    }
}
