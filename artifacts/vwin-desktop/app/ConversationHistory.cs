using System;
using System.Globalization;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;

internal sealed partial class WorkHubDesk
{
    private string restoredConversationScope;
    private bool restoringConversation,conversationStorageReady;
    private sealed class ArchivedConversationChoice { public string Name {get;set;} public string Id {get;set;} }
    private string ConversationScope()
    {
        if(desktopSession==null||WorkHubApi.Number(desktopSession,"userId")<=0)return null;
        return WorkHubApi.Number(desktopSession,"userId")+":"+WorkHubApi.Number(desktopSession,"activeMembershipId")+":"+WorkHubApi.Number(desktopSession,"vendorId")+":"+WorkHubApi.Number(desktopSession,"partnerId")+":"+WorkHubApi.Text(desktopSession,"role");
    }
    private void RestoreCurrentConversation()
    {
        string scope=ConversationScope();if(scope==null)return;
        // Same-company sign-in can still be a different account. Never retain its in-memory transcript.
        if(scope==restoredConversationScope&&conversationStorageReady&&transcriptArchive.Count>0)return;
        restoringConversation=true;conversationStorageReady=false;restoredConversationScope=scope;
        ClearTranscriptArchive();recentAskVTurns.Clear();liveAskV=new AskVLiveWorkspace.Conversation();
        try{
            var turns=ConversationStore.Load(scope);
            foreach(var turn in turns){int split=turn.IndexOf(Environment.NewLine,StringComparison.Ordinal);if(split<0)continue;AddTranscript(turn.Substring(0,split),turn.Substring(split+Environment.NewLine.Length));}
            foreach(var turn in turns.Skip(Math.Max(0,turns.Length-6))){int split=turn.IndexOf(Environment.NewLine,StringComparison.Ordinal);if(split<0)continue;string author=turn.Substring(0,split),text=turn.Substring(split+Environment.NewLine.Length);recentAskVTurns.Enqueue(AskVNavigationIntent.Message(author.StartsWith("You",StringComparison.Ordinal)?"user":"assistant",LimitAskVContext(text)));}
            conversationStorageReady=true;
            if(turns.Length>0)transcriptStatus.Text="Conversation restored. Previous unconfirmed actions are not automatically repeated.";
        }catch(Exception){transcriptStatus.Text="Saved conversation could not be restored. It has not been overwritten. Use New chat to start a new conversation.";}
        finally{restoringConversation=false;}
    }
    private void PersistCurrentConversation()
    {
        if(restoringConversation||!conversationStorageReady)return;
        var scope=ConversationScope();if(scope==null||scope!=restoredConversationScope)return;
        try{ConversationStore.Save(scope,transcriptArchive.ToArray());}
        catch(Exception){conversationStorageReady=false;transcriptStatus.Text="This conversation could not be retained on disk. Save a PDF to keep a copy.";}
    }
    private bool SaveNewConversation()
    {
        var scope=ConversationScope();if(scope==null)return false;
        try{ConversationStore.Save(scope,new string[0]);restoredConversationScope=scope;conversationStorageReady=true;return true;}
        catch(Exception){transcriptStatus.Text="The new conversation could not be saved. The current chat was kept.";return false;}
    }
    private void InitializeConversationArchives()
    {
        var list=(ComboBox)assistantWindow.FindName("AskVArchiveList");list.DisplayMemberPath="Name";
        list.Items.Add(new ArchivedConversationChoice{Name="Archive"});list.SelectedIndex=0;
        list.DropDownOpened+=(sender,args)=>RefreshConversationArchives();
        list.SelectionChanged+=(sender,args)=>{
            var choice=list.SelectedItem as ArchivedConversationChoice;if(choice==null||choice.Id==null)return;
            var scope=ConversationScope();list.SelectedIndex=0;
            if(scope==null)return;
            try{
                var turns=ConversationStore.LoadArchive(scope,choice.Id);
                if(scope!=ConversationScope())return;
                var text=new TextBox {Text=string.Join(Environment.NewLine+Environment.NewLine,turns),IsReadOnly=true,TextWrapping=TextWrapping.Wrap,VerticalScrollBarVisibility=ScrollBarVisibility.Auto,AcceptsReturn=true,Padding=new Thickness(16),Foreground=Brushes.White};
                text.SetResourceReference(Control.BackgroundProperty,"TranscriptAssistantBrush");
                var dialog=new Window {Owner=assistantWindow,Title="Archived Ask V conversation",Width=600,Height=600,WindowStartupLocation=WindowStartupLocation.CenterOwner,Content=text,Resources=assistantWindow.Resources};
                dialog.ShowDialog();
            }catch(Exception){transcriptStatus.Text="The archived conversation could not be opened.";}
        };
    }
    private void RefreshConversationArchives()
    {
        var list=(ComboBox)assistantWindow.FindName("AskVArchiveList");var scope=ConversationScope();
        list.Items.Clear();list.Items.Add(new ArchivedConversationChoice{Name="Archive"});list.SelectedIndex=0;
        if(scope==null)return;
        try{foreach(var id in ConversationStore.Archives(scope)){
            DateTime time;string label=id;
            if(DateTime.TryParseExact(id.Substring(0,15),"yyyyMMdd-HHmmss",CultureInfo.InvariantCulture,DateTimeStyles.AssumeUniversal|DateTimeStyles.AdjustToUniversal,out time))label=time.ToLocalTime().ToString("g");
            list.Items.Add(new ArchivedConversationChoice{Name=label,Id=id});
        }}catch(Exception){transcriptStatus.Text="Archived conversations could not be listed.";}
    }
    private void ArchiveCurrentConversation()
    {
        var scope=ConversationScope();if(scope==null||transcriptArchive.Count==0){transcriptStatus.Text="There is no conversation to archive yet.";return;}
        try{ConversationStore.Archive(scope,transcriptArchive.ToArray());RefreshConversationArchives();transcriptStatus.Text="Conversation archived. The current chat remains open until New chat.";}
        catch(Exception){transcriptStatus.Text="The conversation could not be archived. The current chat was kept.";}
    }
}
