using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;

internal sealed partial class WorkHubDesk
{
    private sealed class MailFolderChoice { public string Id {get;set;} public string Name {get;set;} }
    private ComboBox mailFolders;
    private bool updatingMailFolders,creatingMailFolder,folderCreationUnconfirmed;
    private string foldersAccount,folderCreateOperation,folderCreateScope;
    private int folderGeneration;
    private void InitializeMailFolders()
    {
        mailFolders=Find<ComboBox>("CommsFolder");
        ApplyButtonInputBackground(Find<TextBox>("CommsFolderName"));
        mailFolders.SelectionChanged+=async (sender,args)=>{
            if(updatingMailFolders||loadedMailbox==null)return;
            if(mailboxLoading||mailboxTrashing||inboxFavoriting||MailboxReviewPending())return;
            await Run(()=>LoadMailboxPage(loadedMailbox,0));
        };
        Bind("CommsNewFolder",()=>{Find<FrameworkElement>("CommsFolderDraft").Visibility=Visibility.Visible;Find<TextBox>("CommsFolderName").Focus();return Task.FromResult(true);});
        Bind("CommsFolderCancel",()=>{if(!creatingMailFolder){Find<FrameworkElement>("CommsFolderDraft").Visibility=Visibility.Collapsed;folderCreateScope=folderCreateOperation=null;folderCreationUnconfirmed=false;Find<TextBox>("CommsFolderName").IsReadOnly=false;commsStatus.Text="Local folder draft canceled. Any unconfirmed provider creation was not rolled back; check the folder list.";}return Task.FromResult(true);});
        Bind("CommsFolderCreate",CreateMailFolder);
    }
    private void ResetMailFolders()
    {
        ++folderGeneration;foldersAccount=null;
        if(mailFolders==null)return;
        updatingMailFolders=true;mailFolders.Items.Clear();updatingMailFolders=false;
        Find<FrameworkElement>("CommsFolderDraft").Visibility=Visibility.Collapsed;
    }
    private void UpdateMailFolders(bool shown)
    {
        if(mailFolders==null)return;
        Find<FrameworkElement>("CommsFolderBar").Visibility=shown&&commsMode=="email"?Visibility.Visible:Visibility.Collapsed;
        mailFolders.IsEnabled=shown&&!mailboxLoading&&!mailboxTrashing&&!inboxFavoriting&&!creatingMailFolder&&!MailboxReviewPending();
        Find<Button>("CommsNewFolder").IsEnabled=mailFolders.IsEnabled;
        Find<Button>("CommsFolderCreate").IsEnabled=mailFolders.IsEnabled;
    }
    private string SelectedMailFolder(CommsItem account,bool urgent)
    {
        bool gmail=WorkHubApi.Text(account.Fields,"provider")=="gmail";
        var selected=mailFolders==null?null:mailFolders.SelectedItem as MailFolderChoice;
        return urgent?(gmail?"IMPORTANT":"inbox"):selected!=null?selected.Id:gmail?"INBOX":"inbox";
    }
    private string CurrentMailFolderName(){var selected=mailFolders==null?null:mailFolders.SelectedItem as MailFolderChoice;return selected==null?"Inbox":selected.Name;}
    private bool IsDefaultMailFolder(CommsItem account){return string.Equals(SelectedMailFolder(account,false),WorkHubApi.Text(account.Fields,"provider")=="gmail"?"INBOX":"inbox",StringComparison.OrdinalIgnoreCase);}
    private async Task EnsureMailFolders(CommsItem account)
    {
        if(commsMode!="email"||foldersAccount==account.Id)return;
        var session=desktopSession;int generation=folderGeneration;
        var rows=new List<MailFolderChoice>();
        var parents=new Queue<KeyValuePair<string,string>>();parents.Enqueue(new KeyValuePair<string,string>("",""));
        var visited=new HashSet<string>(StringComparer.Ordinal);
        try{
            while(parents.Count>0){
                var parent=parents.Dequeue();string cursor=null;var cursors=new HashSet<string>();
                do{
                    var path=Mailbox(account)+"/folders"+(parent.Key.Length==0?"":"?parent="+Uri.EscapeDataString(parent.Key));
                    if(!string.IsNullOrEmpty(cursor))path+=(path.Contains("?")?"&":"?")+"cursor="+Uri.EscapeDataString(cursor);
                    var response=await api.CommunicationsRead(path);
                    if(!ReferenceEquals(session,desktopSession)||generation!=folderGeneration)return;
                    foreach(var item in WorkHubApi.Rows(response,"items")){
                        string id=WorkHubApi.Text(item,"id"),name=parent.Value+WorkHubApi.Text(item,"name");
                        if(id.Length==0||!visited.Add(id))continue;
                        rows.Add(new MailFolderChoice{Id=id,Name=name});
                        if(WorkHubApi.Number(item,"children")>0)parents.Enqueue(new KeyValuePair<string,string>(id,name+" / "));
                    }
                    cursor=WorkHubApi.Text(response,"next");
                    if(cursor.Length>0&&!cursors.Add(cursor))throw new InvalidOperationException("Repeated folder cursor.");
                }while(cursor.Length>0);
            }
            if(!ReferenceEquals(session,desktopSession)||generation!=folderGeneration)return;
            updatingMailFolders=true;mailFolders.Items.Clear();
            string inbox=WorkHubApi.Text(account.Fields,"provider")=="gmail"?"INBOX":"inbox";
            // Outlook returns an opaque Inbox ID; keep the canonical alias for existing count contracts.
            foreach(var row in rows){if(row.Name=="Inbox")row.Id=inbox;mailFolders.Items.Add(row);}
            if(!rows.Any(row=>row.Id==inbox))mailFolders.Items.Insert(0,new MailFolderChoice{Id=inbox,Name="Inbox"});
            mailFolders.SelectedItem=mailFolders.Items.Cast<MailFolderChoice>().First(row=>row.Id==inbox);
            foldersAccount=account.Id;
        }catch(Exception){if(ReferenceEquals(session,desktopSession)&&generation==folderGeneration)commsStatus.Text="Folders could not be loaded. Refresh to retry.";}
        finally{updatingMailFolders=false;}
    }
    private async Task CreateMailFolder()
    {
        if(loadedMailbox==null||creatingMailFolder||mailboxLoading||mailboxTrashing||MailboxReviewPending())return;
        var account=loadedMailbox;var session=desktopSession;int generation=folderGeneration;
        string name=Find<TextBox>("CommsFolderName").Text.Trim();
        if(name.Length==0){commsStatus.Text="Enter a folder name.";return;}
        string scope=account.Id+"\n"+name;
        if(folderCreationUnconfirmed){commsStatus.Text="Folder creation is unconfirmed. Check the folder list. Cancel this local draft before requesting another folder; cancellation does not undo provider creation.";return;}
        if(folderCreateScope!=scope){folderCreateScope=scope;folderCreateOperation=Guid.NewGuid().ToString();}
        folderCreationUnconfirmed=true;Find<TextBox>("CommsFolderName").IsReadOnly=true;
        creatingMailFolder=true;UpdateMailFolders(true);
        try{
            var saved=await api.CommunicationsSend(Mailbox(account)+"/folders",new {operationId=folderCreateOperation,name=name});
            if(!ReferenceEquals(session,desktopSession)||generation!=folderGeneration)return;
            string id=WorkHubApi.Text(saved,"id");if(id.Length==0)throw new InvalidOperationException("Folder creation unconfirmed.");
            foldersAccount=null;await EnsureMailFolders(account);
            var selectedAccount=commsAccount.SelectedItem as CommsItem;
            if(!ReferenceEquals(session,desktopSession)||generation!=folderGeneration||selectedAccount==null||selectedAccount.Id!=account.Id)return;
            var found=mailFolders.Items.Cast<MailFolderChoice>().FirstOrDefault(row=>row.Id==id);
            if(found==null)throw new InvalidOperationException("Folder readback unconfirmed.");
            updatingMailFolders=true;mailFolders.SelectedItem=found;updatingMailFolders=false;
            Find<FrameworkElement>("CommsFolderDraft").Visibility=Visibility.Collapsed;
            Find<TextBox>("CommsFolderName").Clear();folderCreateScope=folderCreateOperation=null;folderCreationUnconfirmed=false;Find<TextBox>("CommsFolderName").IsReadOnly=false;
            await LoadMailboxPage(account,0);commsStatus.Text="Folder created: "+found.Name;
        }catch(Exception){if(ReferenceEquals(session,desktopSession)&&generation==folderGeneration){folderCreationUnconfirmed=true;Find<TextBox>("CommsFolderName").IsReadOnly=true;commsStatus.Text="Folder creation is unconfirmed. Check the folder list before creating another. Canceling this local draft does not undo provider creation.";}}
        finally{creatingMailFolder=false;UpdateInboxTools();}
    }
}
