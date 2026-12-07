using System;
using System.Globalization;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Threading;

internal static class InboxToolsContract
{
    internal static string Query(string search,bool oldest)
    {
        search=(search??"").Trim();
        if(search.Length>500)throw new InvalidOperationException("Use a search of 500 characters or fewer.");
        return (search.Length==0?"":"&q="+Uri.EscapeDataString(search))+"&sort="+(oldest?"oldest":"newest");
    }
    internal static string Counts(Dictionary<string,object> summary)
    {
        long total,unread;object totalValue,unreadValue;
        if(summary==null||!summary.TryGetValue("total",out totalValue)||!summary.TryGetValue("unread",out unreadValue)||
            !long.TryParse(Convert.ToString(totalValue,CultureInfo.InvariantCulture),out total)||!long.TryParse(Convert.ToString(unreadValue,CultureInfo.InvariantCulture),out unread)||total<0||unread<0||unread>total)
            throw new InvalidOperationException("Mailbox counts are unavailable.");
        return total.ToString("N0",CultureInfo.CurrentCulture)+" total · "+unread.ToString("N0",CultureInfo.CurrentCulture)+" unread";
    }
}

internal sealed partial class WorkHubDesk
{
    private TextBox inboxSearch;
    private Button inboxSearchButton,inboxSort,inboxMarkAllRead;
    private TextBlock inboxCounts;
    private string inboxSearchApplied="",inboxToolsAccount;
    private bool inboxOldest,inboxFavoriting;
    private bool inboxFiltersExpanded;
    private int inboxCountsGeneration;
    private readonly DispatcherTimer inboxSearchDebounce=new DispatcherTimer { Interval=TimeSpan.FromMilliseconds(400) };
    private bool resettingInboxSearch;
    private object inboxSearchSession;
    private string inboxSearchAccount;
    private void InitializeInboxTools()
    {
        inboxSearch=Find<TextBox>("CommsMailSearch");inboxSearchButton=Find<Button>("CommsMailSearchButton");
        inboxMarkAllRead=Find<Button>("CommsMailMarkAllRead");
        Bind("CommsMailMarkAllRead",MarkInboxRead);
        inboxSort=Find<Button>("CommsMailSort");inboxCounts=Find<TextBlock>("CommsMailCounts");
        InitializeMailFolders();
        inboxSearch.MaxLength=500;
        inboxSearch.TextChanged+=(sender,args)=>{
            if(resettingInboxSearch||loadedMailbox==null)return;
            inboxSearchSession=desktopSession;inboxSearchAccount=loadedMailbox.Id;
            inboxSearchDebounce.Stop();inboxSearchDebounce.Start();
        };
        inboxSearchDebounce.Tick+=async (sender,args)=>{
            inboxSearchDebounce.Stop();
            if(!ReferenceEquals(inboxSearchSession,desktopSession)||loadedMailbox==null||loadedMailbox.Id!=inboxSearchAccount||!MailboxScopeCurrent())return;
            if(busy||mailboxLoading||mailboxTrashing||inboxFavoriting){inboxSearchDebounce.Start();return;}
            await Run(ApplyInboxSearch);
        };
        Bind("CommsMailSearchButton",()=>{inboxFiltersExpanded=!inboxFiltersExpanded;UpdateInboxTools();if(inboxFiltersExpanded)inboxSearch.Focus();return Task.FromResult(false);});
        Bind("CommsMailSort",ToggleInboxSort);
        inboxSearch.KeyDown+=async (sender,args)=>{if(args.Key==Key.Enter){args.Handled=true;await Run(ApplyInboxSearch);}};
        commsList.AddHandler(ButtonBase.ClickEvent,new RoutedEventHandler(async (sender,args)=>{
            var star=args.OriginalSource as ToggleButton;if(star==null||Convert.ToString(star.Tag)!="MailFavorite")return;
            var item=star.DataContext as CommsItem;if(item==null)return;
            args.Handled=true;await SetInboxFavorite(item,star);
        }));
        ResetInboxTools();
    }
    private void ResetInboxTools()
    {
        ResetMailFolders();
        ++inboxCountsGeneration;inboxToolsAccount=null;inboxSearchApplied="";inboxOldest=false;inboxFiltersExpanded=false;
        inboxSearchDebounce.Stop();inboxSearchSession=null;inboxSearchAccount=null;
        if(inboxSearch!=null){resettingInboxSearch=true;inboxSearch.Clear();resettingInboxSearch=false;}
        if(inboxCounts!=null)inboxCounts.Text="";
        UpdateInboxTools();
    }
    private void PrepareInboxToolsForMailbox(CommsItem account)
    {
        if(inboxToolsAccount==account.Id)return;
        ResetInboxTools();inboxToolsAccount=account.Id;
    }
    private void UpdateInboxTools()
    {
        if(inboxSearch==null)return;
        bool shown=loadedMailbox!=null&&(commsMode=="email"||commsMode=="urgent");
        var header=inboxSearch.Parent as FrameworkElement;
        if(header!=null)header.Visibility=shown&&inboxFiltersExpanded?Visibility.Visible:Visibility.Collapsed;
        inboxSearchButton.ToolTip=inboxFiltersExpanded?"Hide email filters":"Show email filters";
        System.Windows.Automation.AutomationProperties.SetName(inboxSearchButton,inboxFiltersExpanded?"Hide email filters":"Show email filters");
        Find<System.Windows.Shapes.Path>("CommsMailFilterChevron").Data=System.Windows.Media.Geometry.Parse(inboxFiltersExpanded?"M1,5 L5,1 9,5":"M1,1 L5,5 9,1");
        Find<FrameworkElement>("CommsSplit").Margin=new Thickness(0,0,0,shown?0:8);
        foreach(var control in new FrameworkElement[]{inboxSearch,inboxSearchButton,inboxSort,inboxCounts,inboxMarkAllRead})control.Visibility=shown?Visibility.Visible:Visibility.Collapsed;
        UpdateMailFolders(shown);
        bool ready=shown&&!mailboxLoading&&!mailboxTrashing&&!inboxFavoriting;
        bool outlookSearch=shown&&WorkHubApi.Text(loadedMailbox.Fields,"provider")=="outlook"&&inboxSearchApplied.Length>0;
        inboxSearchButton.IsEnabled=ready;inboxMarkAllRead.IsEnabled=ready;
        inboxSort.IsEnabled=ready&&!outlookSearch;
        SetDateOrderIcon(inboxSort,inboxOldest);
        inboxSort.ToolTip=outlookSearch?"Outlook search results use newest first. Clear search to change date order.":inboxOldest?"Oldest first · click for newest first":"Newest first · click for oldest first";
        System.Windows.Automation.AutomationProperties.SetName(inboxSort,inboxOldest?"Oldest email first":"Newest email first");
        inboxSearch.ToolTip="Search sender name, email or subject as you type. Enter searches immediately.";
    }
    private string InboxMailboxSearchPath(CommsItem account,bool urgent)
    {
        bool gmail=WorkHubApi.Text(account.Fields,"provider")=="gmail";
        string folder=SelectedMailFolder(account,urgent);
        string query=inboxSearchApplied;
        if(!gmail){
            query=query.Length==0?"":"\""+query.Replace("\\","\\\\").Replace("\"","\\\"")+"\"";
            if(urgent)query=query.Length==0?"importance:high":"importance:high AND "+query;
        }
        return Mailbox(account)+"/messages?folder="+Uri.EscapeDataString(folder)+"&limit=50"+InboxToolsContract.Query(query,inboxOldest);
    }
    private async Task ApplyInboxSearch()
    {
        if(!MailboxScopeCurrent()||mailboxTrashing||inboxFavoriting||MailboxReviewPending())return;
        inboxSearchDebounce.Stop();
        string search=inboxSearch.Text.Trim();InboxToolsContract.Query(search,inboxOldest);
        inboxSearchApplied=search;
        if(search.Length>0&&WorkHubApi.Text(loadedMailbox.Fields,"provider")=="outlook")inboxOldest=false;
        await LoadMailboxPage(loadedMailbox,0);
    }
    private async Task ToggleInboxSort()
    {
        if(!MailboxScopeCurrent()||mailboxTrashing||inboxFavoriting||MailboxReviewPending())return;
        if(inboxSearchApplied.Length>0&&WorkHubApi.Text(loadedMailbox.Fields,"provider")=="outlook")return;
        inboxOldest=!inboxOldest;await LoadMailboxPage(loadedMailbox,0);
    }
    private async Task RefreshInboxCounts(CommsItem account)
    {
        if(inboxCounts==null)return;
        var session=desktopSession;int generation=++inboxCountsGeneration;
        inboxCounts.Text="Checking counts…";
        try{
            var summary=await api.CommunicationsRead(Mailbox(account)+"/inbox-summary"+(IsDefaultMailFolder(account)?"":"?folder="+Uri.EscapeDataString(SelectedMailFolder(account,false))));
            if(generation!=inboxCountsGeneration||!ReferenceEquals(session,desktopSession)||loadedMailbox==null||loadedMailbox.Id!=account.Id||!MailboxScopeCurrent())return;
            inboxCounts.Text=InboxToolsContract.Counts(summary);
        }catch(Exception){
            if(generation==inboxCountsGeneration&&ReferenceEquals(session,desktopSession)&&loadedMailbox!=null&&loadedMailbox.Id==account.Id)inboxCounts.Text="Counts unavailable";
        }
    }
    private int inboxReadRequestDelay=650,inboxReadRetryDelay=60000;
    private async Task<bool> InboxReadPause(int delay,object session,int generation)
    {
        for(int elapsed=0;elapsed<delay;elapsed+=250){
            if(!ReferenceEquals(session,desktopSession)||generation!=mailboxGeneration||!MailboxScopeCurrent())return false;
            await Task.Delay(Math.Min(250,delay-elapsed));
        }
        return ReferenceEquals(session,desktopSession)&&generation==mailboxGeneration&&MailboxScopeCurrent();
    }
    private async Task<Dictionary<string,object>> InboxReadRequest(string path,bool write,object session,int generation)
    {
        for(int attempt=0;;attempt++){
            if(!await InboxReadPause(inboxReadRequestDelay,session,generation))throw new OperationCanceledException();
            try{return write?await api.CommunicationsSend(path,new {action="read"}):await api.CommunicationsRead(path);}
            catch(WorkHubRequestException error){
                if((int)error.Status!=429||attempt>=3)throw;
            }
            if(!await InboxReadPause(inboxReadRetryDelay,session,generation))throw new OperationCanceledException();
        }
    }
    private async Task MarkInboxRead()
    {
        if(!MailboxScopeCurrent()||mailboxLoading||mailboxTrashing||inboxFavoriting||MailboxReviewPending())return;
        var account=loadedMailbox;var session=desktopSession;int generation=mailboxGeneration;
        mailboxTrashing=true;commsAccount.IsEnabled=false;UpdateMailboxPaging();
        commsStatus.Text="Marking unread inbox messages as read…";
        int confirmed=0,unconfirmed=0;bool complete=false;string cursor=null;
        var seen=new HashSet<string>(StringComparer.Ordinal);var cursors=new HashSet<string>(StringComparer.Ordinal);
        try{
            while(true){
                if(!ReferenceEquals(session,desktopSession)||generation!=mailboxGeneration||!MailboxScopeCurrent())return;
                string folder=SelectedMailFolder(account,false);
                var response=await InboxReadRequest(Mailbox(account)+"/messages?folder="+Uri.EscapeDataString(folder)+"&limit=50&sort=newest"+(cursor==null?"":"&cursor="+Uri.EscapeDataString(cursor)),false,session,generation);
                foreach(var message in WorkHubApi.Rows(response,"items")){
                    if(!ReferenceEquals(session,desktopSession)||generation!=mailboxGeneration||!MailboxScopeCurrent())return;
                    string id=WorkHubApi.Text(message,"id");
                    if(string.IsNullOrWhiteSpace(id))throw new InvalidOperationException("Missing message identity.");
                    if(!seen.Add(id)||!true.Equals(WorkHubApi.Get(message,"unread")))continue;
                    try{
                        await InboxReadRequest(Mailbox(account)+"/messages/"+Uri.EscapeDataString(id)+"/action",true,session,generation);
                        if(!ReferenceEquals(session,desktopSession)||generation!=mailboxGeneration||!MailboxScopeCurrent())return;
                        var saved=await InboxReadRequest(Mailbox(account)+"/messages/"+Uri.EscapeDataString(id),false,session,generation);
                        if(WorkHubApi.Text(saved,"id")!=id||!false.Equals(WorkHubApi.Get(saved,"unread")))throw new InvalidOperationException("Read status not verified.");
                        confirmed++;
                        if(confirmed%10==0)commsStatus.Text=confirmed+" messages confirmed read; checking remaining inbox…";
                    }catch(WorkHubRequestException error){
                        if(error.Status==System.Net.HttpStatusCode.Unauthorized||error.Status==System.Net.HttpStatusCode.Forbidden)throw;
                        unconfirmed++;
                        if(confirmed%10==0)commsStatus.Text=confirmed+" messages confirmed read; checking remaining inbox…";
                    }catch(Exception){unconfirmed++;
                        if(confirmed%10==0)commsStatus.Text=confirmed+" messages confirmed read; checking remaining inbox…";}
                }
                cursor=WorkHubApi.Text(response,"next");
                if(string.IsNullOrWhiteSpace(cursor)){complete=true;break;}
                if(!cursors.Add(cursor))throw new InvalidOperationException("Repeated mailbox cursor.");
            }
            if(ReferenceEquals(session,desktopSession)&&generation==mailboxGeneration&&MailboxScopeCurrent()){
                await RefreshInboxCounts(account);
                commsStatus.Text=confirmed+" messages confirmed read. "+unconfirmed+" unconfirmed."+(complete?"":" Inbox scan did not finish; remaining messages were not changed.");
            }
        }catch(Exception){
            if(ReferenceEquals(session,desktopSession)&&generation==mailboxGeneration&&MailboxScopeCurrent())commsStatus.Text="Mark all as read stopped. "+confirmed+" confirmed; "+unconfirmed+" unconfirmed. Retry to check remaining messages.";
        }finally{mailboxTrashing=false;commsAccount.IsEnabled=true;UpdateMailboxPaging();}
    }
    private async Task SetInboxFavorite(CommsItem item,ToggleButton star)
    {
        bool previous=true.Equals(WorkHubApi.Get(item.Fields,"starred"));bool desired=star.IsChecked==true;
        if(!MailboxScopeCurrent()||mailboxLoading||mailboxTrashing||inboxFavoriting||item.Account==null||item.Account.Id!=loadedMailbox.Id||!commsList.Items.OfType<CommsItem>().Any(row=>ReferenceEquals(row,item))){item.MailStarred=previous;star.IsChecked=previous;return;}
        var session=desktopSession;var generation=mailboxGeneration;var account=item.Account;
        inboxFavoriting=true;star.IsEnabled=false;commsAccount.IsEnabled=false;UpdateInboxTools();
        try{
            await api.CommunicationsSend(Mailbox(account)+"/messages/"+Uri.EscapeDataString(item.Id)+"/action",new { action=desired?"star":"unstar" });
            if(generation!=mailboxGeneration||!ReferenceEquals(session,desktopSession)||!MailboxScopeCurrent())return;
            var verified=await api.CommunicationsRead(Mailbox(account)+"/messages/"+Uri.EscapeDataString(item.Id));
            if(generation!=mailboxGeneration||!ReferenceEquals(session,desktopSession)||!MailboxScopeCurrent())return;
            if(WorkHubApi.Text(verified,"id")!=item.Id||!Equals(WorkHubApi.Get(verified,"starred"),desired))throw new InvalidOperationException("The mailbox did not confirm the favorite.");
            item.Fields=verified;item.MailStarred=desired;item.MailFlagged=true.Equals(WorkHubApi.Get(verified,"flagged")) ||
                (WorkHubApi.Text(account.Fields,"provider")=="outlook" && desired);
            star.IsChecked=desired;commsStatus.Text=desired?"Favorite saved.":"Favorite removed.";
        }catch(Exception){
            if(generation==mailboxGeneration&&ReferenceEquals(session,desktopSession)&&MailboxScopeCurrent()){
                item.MailStarred=previous;star.IsChecked=previous;commsStatus.Text="Favorite change was not confirmed. Refresh the mailbox to check it.";
            }
        }finally{inboxFavoriting=false;star.IsEnabled=true;commsAccount.IsEnabled=true;UpdateInboxTools();}
    }
}
