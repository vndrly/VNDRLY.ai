using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;

internal sealed partial class WorkHubDesk
{
    private bool communicationsComposerSending;
    private void UpdateCommunicationsComposerState()
    {
        Find<Button>("CommsInlineSubmit").IsEnabled=ConversationMode&&!communicationsComposerSending&&!string.IsNullOrWhiteSpace(commsDraft.Text);
        Find<Button>("CommsAddAttachment").IsEnabled=ConversationMode&&!communicationsComposerSending&&!commsDraft.IsReadOnly;
    }
    private async Task SendFromCommunicationsComposer()
    {
        if(communicationsComposerSending||!ConversationMode||string.IsNullOrWhiteSpace(commsDraft.Text))return;
        communicationsComposerSending=true;UpdateCommunicationsComposerState();
        try{await SubmitConversationMessage();}
        finally{communicationsComposerSending=false;UpdateCommunicationsComposerState();}
    }
    private int conversationFormGeneration;
    private FrameworkElement conversationNameEditor;
    private readonly Dictionary<string,CommsReview> conversationSubmissions = new Dictionary<string,CommsReview>();
    private bool ConversationMode { get { return commsMode == "chats" || commsMode == "channels"; } }

    private void InitializeConversationManagement()
    {
        InitializeConversationWebTools();
        Bind("CommsNewChat", StartChatCreation);
        Bind("CommsDeleteChat", DeleteSelectedChat);
        commsTitle.MouseLeftButtonUp += async (sender,args) => { if (ConversationMode) await Run(RenameSelectedConversation); };
        commsTitle.KeyDown += async (sender,args) => { if (ConversationMode && (args.Key == Key.Enter || args.Key == Key.Space)) { args.Handled=true; await Run(RenameSelectedConversation); } };
    }

    private void UpdateConversationControls()
    {
        Find<WrapPanel>("CommsConversationTools").Visibility = ConversationMode ? Visibility.Visible : Visibility.Collapsed;
        Find<Button>("CommsAddAttachment").Visibility = ConversationMode ? Visibility.Visible : Visibility.Collapsed;
        Find<FrameworkElement>("CommsConversationActions").Visibility = ConversationMode ? Visibility.Visible : Visibility.Collapsed;
        Find<Button>("CommsNewChat").Visibility = commsMode == "chats" ? Visibility.Visible : Visibility.Collapsed;
        Find<Button>("CommsDeleteChat").Visibility = ConversationMode ? Visibility.Visible : Visibility.Collapsed;
        Find<Button>("CommsDeleteChat").IsEnabled = commsList.SelectedItem is CommsItem;
        Find<TextBlock>("CommsConversationCount").Text = (commsMode == "chats" ? "Chats" : "Channels") + " (" + commsList.Items.Count + ")";
        commsTitle.Cursor = ConversationMode ? Cursors.Hand : null;
        commsTitle.Focusable = ConversationMode;
        commsTitle.ToolTip = ConversationMode ? "Click to rename" : null;
        if (conversationNameEditor != null) { ((Panel)conversationNameEditor.Parent).Children.Remove(conversationNameEditor); conversationNameEditor=null; }
        commsTitle.Visibility=Visibility.Visible;
        commsTitle.TextAlignment=ConversationMode?TextAlignment.Center:TextAlignment.Left;
        Find<TextBlock>("CommsRecipients").Text="";
        Find<TextBlock>("CommsRecipients").Visibility=Visibility.Collapsed;
    }

    private async void UpdateConversationRecipients(CommsItem item)
    {
        var session=desktopSession;
        try
        {
            var response=await api.CommunicationsRead("channels/"+item.Id+"/members");
            if(closed || !ReferenceEquals(session,desktopSession) || commsList.SelectedItem!=item)return;
            var label=Find<TextBlock>("CommsRecipients");
            label.Text=string.Join(", ",WorkHubApi.Rows(response,"items").Select(row=>FirstText(row,"displayName","email")).Where(name=>!string.IsNullOrWhiteSpace(name)));
            label.Visibility=string.IsNullOrWhiteSpace(label.Text)?Visibility.Collapsed:Visibility.Visible;
        }
        catch(HttpRequestException){}catch(WorkHubRequestException){}catch(TaskCanceledException){}
    }

    private void RememberConversation(CommsItem item)
    {
        if (!ConversationMode) return;
        SaveConversationId(commsMode,item.Id);
    }

    private void SaveConversationId(string mode,string id)
    {
        try { var path=CommunicationsCacheFile("last-viewed/"+mode); Directory.CreateDirectory(Path.GetDirectoryName(path)); File.WriteAllText(path,id); }
        catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    private async Task RestoreLastConversation(List<CommsItem> items)
    {
        if (!ConversationMode || items.Count==0) return;
        string id=null;
        try { var path=CommunicationsCacheFile("last-viewed/"+commsMode); if(File.Exists(path))id=File.ReadAllText(path); }
        catch(IOException) { } catch(UnauthorizedAccessException) { }
        var item=items.FirstOrDefault(row=>row.Id==id) ?? items[0];
        updatingComms=true;commsList.SelectedItem=item;updatingComms=false;
        await LoadCommunicationsItem(item);
    }

    private TextBox ConversationField(string label, string value, Panel parent)
    {
        parent.Children.Add(new TextBlock { Text=label, Margin=new Thickness(0,0,0,4) });
        var field=new TextBox { Text=value, MaxLength=120, Padding=new Thickness(6,4,6,4), Margin=new Thickness(0,0,0,8) };
        field.SetResourceReference(FrameworkElement.StyleProperty,"GlassInput");
        System.Windows.Automation.AutomationProperties.SetName(field,label);
        parent.Children.Add(field);return field;
    }

    private async Task StartChatCreation()
    {
        updatingComms=true;commsList.SelectedItem=null;updatingComms=false;
        ResetCommunicationsDetail();
        var generation=++conversationFormGeneration;var session=desktopSession;var scope=GateOperationJournal.Scope(session);
        Func<bool> current=()=>!closed&&ReferenceEquals(session,desktopSession)&&scope==GateOperationJournal.Scope(desktopSession)&&generation==conversationFormGeneration&&commsMode=="chats";
        commsTitle.Text="Start new chat";commsMessages.Visibility=Visibility.Visible;
        var form=new StackPanel();commsMessages.Children.Add(form);
        var name=ConversationField("Chat name (optional)","",form);
        var search=ConversationField("Search people by name or email","",form);
        var selected=new HashSet<int>();var labels=new Dictionary<int,string>();
        var selectedLabel=new TextBlock { Text="Select people to add.",TextWrapping=TextWrapping.Wrap,Margin=new Thickness(0,0,0,6) };form.Children.Add(selectedLabel);
        var people=new StackPanel();
        var lookupButton=StaffButton("Search people",async ()=>await PopulateChatPeople(search.Text,people,selected,labels,selectedLabel,current));form.Children.Add(lookupButton);
        form.Children.Add(new ScrollViewer { Content=people,MaxHeight=210,VerticalScrollBarVisibility=ScrollBarVisibility.Auto,HorizontalScrollBarVisibility=ScrollBarVisibility.Disabled });
        var operation=Guid.NewGuid().ToString();object payload=null;
        Button start=null;
        start=StaffButton("Start new chat",async ()=>{
            if(!current())return;
            if(payload==null){
                if(selected.Count==0){commsStatus.Text="Select at least one person.";return;}
                payload=new { participantUserIds=selected.OrderBy(id=>id).ToArray(),name=name.Text.Trim(),operationId=operation };
                name.IsReadOnly=search.IsReadOnly=true;people.IsEnabled=lookupButton.IsEnabled=false;
            }
            var result=await api.CommunicationsSend("channels/start-chat",payload);
            if(!current())return;
            var channel=ObjectField(result,"channel");var createdId=WorkHubApi.Text(channel,"id");
            if(!IsId(createdId)){commsStatus.Text="Chat creation is unverified. Retry uses the same request.";return;}
            SaveConversationId("chats",createdId);
            await RefreshCommunicationsCache("channels");await OpenCommunications("chats");
        });
        form.Children.Add(start);
        form.Children.Add(StaffButton("Cancel",()=>OpenCommunications("chats")));
        search.KeyDown+=async(sender,args)=>{if(args.Key==Key.Enter){args.Handled=true;await Run(async()=>await PopulateChatPeople(search.Text,people,selected,labels,selectedLabel,current));}};
        await PopulateChatPeople("",people,selected,labels,selectedLabel,current);
    }

    private async Task PopulateChatPeople(string search,Panel panel,HashSet<int> selected,Dictionary<int,string> labels,TextBlock selectedLabel,Func<bool> current)
    {
        var result=await api.CommunicationsRead("people?search="+Uri.EscapeDataString(search.Trim()));if(!current())return;
        panel.Children.Clear();
        foreach(var row in WorkHubApi.Rows(result,"items")){
            var id=WorkHubApi.Number(row,"id");if(id<=0||id==WorkHubApi.Number(desktopSession,"userId"))continue;
            var label=FirstText(row,"displayName","name");var detail=FirstText(row,"email","organizationName");if(!string.IsNullOrWhiteSpace(detail))label+=" · "+detail;labels[id]=label;
            var box=new CheckBox { Content=new TextBlock { Text=label,TextWrapping=TextWrapping.Wrap },IsChecked=selected.Contains(id),Margin=new Thickness(0,3,0,3) };
            box.Checked+=(sender,args)=>{selected.Add(id);selectedLabel.Text=string.Join(", ",selected.Select(value=>labels[value]));};
            box.Unchecked+=(sender,args)=>{selected.Remove(id);selectedLabel.Text=selected.Count==0?"Select people to add.":string.Join(", ",selected.Select(value=>labels[value]));};
            panel.Children.Add(box);
        }
        commsStatus.Text=panel.Children.Count==0?"No matching people.":"";
    }

    private async Task RenameSelectedConversation()
    {
        var item=commsList.SelectedItem as CommsItem;if(!ConversationMode||item==null||conversationNameEditor!=null)return;
        var session=desktopSession;var mode=commsMode;
        var access=await api.CommunicationsRead("channels/"+item.Id+"/member-access");
        if(!ReferenceEquals(session,desktopSession)||commsList.SelectedItem!=item||commsMode!=mode)return;
        if(!true.Equals(WorkHubApi.Get(access,"canManage"))){commsStatus.Text="You do not have permission to rename this conversation.";return;}
        var parent=(Panel)commsTitle.Parent;var editor=new StackPanel { Margin=new Thickness(0,0,0,7) };
        var field=ConversationField(mode=="chats"?"Chat name":"Channel name",item.Title,editor);
        var buttons=new WrapPanel();editor.Children.Add(buttons);
        Func<Task> save=async()=>{
            if(!ReferenceEquals(session,desktopSession)||commsList.SelectedItem!=item||commsMode!=mode)return;
            if(string.IsNullOrWhiteSpace(field.Text)){commsStatus.Text="Enter a name.";return;}
            var result=await api.CommunicationsSend("channels/"+item.Id,new { name=field.Text.Trim(),expectedName=WorkHubApi.Text(item.Fields,"name") },new HttpMethod("PATCH"));
            if(!ReferenceEquals(session,desktopSession)||commsList.SelectedItem!=item||commsMode!=mode)return;
            var name=WorkHubApi.Text(ObjectField(result,"channel"),"name");if(string.IsNullOrWhiteSpace(name))return;
            item.Title=name;item.Fields["name"]=name;commsTitle.Text=name;commsList.Items.Refresh();UpdateConversationControls();
            await RefreshCommunicationsCache("channels");
        };
        buttons.Children.Add(StaffButton("Save",save));buttons.Children.Add(StaffButton("Cancel",()=>{UpdateConversationControls();return Task.CompletedTask;}));
        field.KeyDown+=async(sender,args)=>{if(args.Key==Key.Enter){args.Handled=true;await Run(save);}};
        parent.Children.Insert(parent.Children.IndexOf(commsTitle)+1,editor);conversationNameEditor=editor;commsTitle.Visibility=Visibility.Collapsed;field.Focus();field.SelectAll();
    }

    private async Task DeleteSelectedChat()
    {
        if(!ConversationMode)return;var session=desktopSession;var mode=commsMode;
        var selected=commsList.Items.OfType<CommsItem>().Where(x=>x.MailSelected).ToArray();
        if(selected.Length==0){commsStatus.Text="Check the conversations to delete.";return;}
        foreach(var item in selected){
            if(!ReferenceEquals(session,desktopSession)||commsMode!=mode)return;
            await api.CommunicationsSend("channels/"+item.Id,CommsEnvelope(Guid.NewGuid().ToString(),WorkHubApi.Text(item.Fields,"ownerOrgType"),WorkHubApi.Number(item.Fields,"ownerOrgId"),new {}),HttpMethod.Delete);
            item.MailSelected=false;
        }
        await RefreshCommunicationsCache("channels");await OpenCommunications(mode);commsStatus.Text=selected.Length+" conversations deleted.";
    }

    private async Task SubmitConversationMessage()
    {
        var item=commsList.SelectedItem as CommsItem;if(!ConversationMode||item==null)return;
        var session=desktopSession;var key=GateOperationJournal.Scope(session)+":"+item.Id;
        CommsReview attempt;
        if(!conversationSubmissions.TryGetValue(key,out attempt)){
            if(string.IsNullOrWhiteSpace(commsDraft.Text))return;
            var operation=Guid.NewGuid().ToString();
            attempt=new CommsReview { OperationId=operation,Scope=GateOperationJournal.Scope(session),Path="channels/"+item.Id+"/messages",Detail=commsDraft.Text,
                Payload=CommsEnvelope(operation,WorkHubApi.Text(item.Fields,"ownerOrgType"),WorkHubApi.Number(item.Fields,"ownerOrgId"),new { body=commsDraft.Text, mentionUserIds=new int[0] }) };
            conversationSubmissions[key]=attempt;
        }
        commsDraft.IsReadOnly=true;
        try {
            var response=await api.CommunicationsSend(attempt.Path,attempt.Payload);
            if(WorkHubApi.Text(response,"operationId")!=attempt.OperationId)throw new InvalidOperationException("Submission is unverified.");
            conversationSubmissions.Remove(key);
            if(!ReferenceEquals(session,desktopSession)||commsList.SelectedItem!=item)return;
            commsDraft.IsReadOnly=false;commsDraft.Clear();await LoadCommunicationsItem(item);commsStatus.Text="Message submitted.";
        } catch(WorkHubRequestException error) {
            if((int)error.Status<500&&error.Status!=HttpStatusCode.RequestTimeout&&error.Status!=HttpStatusCode.Conflict&&(int)error.Status!=429)conversationSubmissions.Remove(key);
            if(ReferenceEquals(session,desktopSession)&&commsList.SelectedItem==item){commsDraft.IsReadOnly=conversationSubmissions.ContainsKey(key);commsStatus.Text=commsDraft.IsReadOnly?"Submit could not be verified. Submit again to retry the same message.":"Message was not submitted.";}
        } catch(HttpRequestException) { commsStatus.Text="Submit could not be verified. Submit again to retry the same message."; }
          catch(TaskCanceledException) { commsStatus.Text="Submit could not be verified. Submit again to retry the same message."; }
          catch(InvalidOperationException) { commsStatus.Text="Submit could not be verified. Submit again to retry the same message."; }
    }
}
