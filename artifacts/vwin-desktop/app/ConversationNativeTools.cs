using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;

internal sealed partial class WorkHubDesk
{
    private void ThemeCommunicationsForm(DependencyObject root)
    {
        var panel=root as Panel;
        if(panel!=null)foreach(UIElement child in panel.Children)ThemeCommunicationsForm(child);
        var scroll=root as ScrollViewer;if(scroll!=null&&scroll.Content is DependencyObject)ThemeCommunicationsForm((DependencyObject)scroll.Content);
        var text=root as TextBox;if(text!=null){text.Style=(Style)window.FindResource("GlassInput");text.Foreground=Brushes.White;ApplyButtonInputBackground(text);}
        var choice=root as ComboBox;if(choice!=null)choice.Style=(Style)window.FindResource("EmailAccountChoice");
        var check=root as CheckBox;if(check!=null){check.Style=(Style)window.FindResource("BrandedChoiceCheckBox");check.Foreground=Brushes.White;}
    }
    private CheckBox ConversationCheck(string label,object tag)
    {
        return new CheckBox {Content=label,Tag=tag,Style=(Style)window.FindResource("BrandedChoiceCheckBox"),Foreground=Brushes.White,Margin=new Thickness(0,5,0,5)};
    }
    private async Task OpenNativeConversationPeople()
    {
        var item=commsList.SelectedItem as CommsItem;var session=desktopSession;if(!ConversationMode||item==null)return;
        var access=await api.CommunicationsRead("channels/"+item.Id+"/member-access");
        var members=await api.CommunicationsRead("channels/"+item.Id+"/members");
        if(!ReferenceEquals(session,desktopSession)||commsList.SelectedItem!=item)return;
        ResetCommunicationsDetail();commsTitle.Text=item.Title;UpdateConversationRecipients(item);
        commsChoices.Children.Add(new TextBlock {Text="Current participants",FontWeight=FontWeights.SemiBold,Margin=new Thickness(0,8,0,8)});
        var existing=WorkHubApi.Rows(members,"items").ToArray();
        foreach(var member in existing)commsChoices.Children.Add(new TextBlock {Text=FirstText(member,"displayName","email"),Margin=new Thickness(0,3,0,3)});
        if(!true.Equals(WorkHubApi.Get(access,"canManage")))return;
        var options=await api.CommunicationsRead("library/options");
        if(!ReferenceEquals(session,desktopSession)||commsList.SelectedItem!=item)return;
        var search=new TextBox {Style=(Style)window.FindResource("GlassInput"),Margin=new Thickness(0,14,0,8),ToolTip="Search individuals, roles or groups"};ApplyButtonInputBackground(search);commsChoices.Children.Add(search);
        System.Windows.Automation.AutomationProperties.SetName(search,"Search individuals, roles or groups");
        var picker=new StackPanel();commsChoices.Children.Add(picker);
        var picks=new List<CheckBox>();var excluded=new HashSet<int>(existing.Select(x=>WorkHubApi.Number(x,"userId")));
        Action<string,IEnumerable<Dictionary<string,object>>,Func<Dictionary<string,object>,string>,Func<Dictionary<string,object>,object>> section=(title,rows,label,tag)=>{
            var group=new StackPanel();group.Children.Add(new TextBlock {Text=title,FontWeight=FontWeights.SemiBold,Margin=new Thickness(0,10,0,4)});
            foreach(var row in rows){var check=ConversationCheck(label(row),tag(row));picks.Add(check);group.Children.Add(check);}picker.Children.Add(group);
        };
        section("Individuals",WorkHubApi.Rows(options,"people").Where(x=>!excluded.Contains(WorkHubApi.Number(x,"userId"))),x=>WorkHubApi.Text(x,"name"),x=>new[]{WorkHubApi.Number(x,"userId")});
        section("Roles",WorkHubApi.Rows(options,"positions"),x=>WorkHubApi.Text(x,"label"),x=>WorkHubApi.Get(x,"userIds"));
        section("Groups",WorkHubApi.Rows(options,"groups").Where(x=>IsId(WorkHubApi.Text(x,"id"))||WorkHubApi.Text(x,"id")=="audience:all-hands"),x=>WorkHubApi.Text(x,"name"),x=>WorkHubApi.Text(x,"id")=="audience:all-hands"?(object)WorkHubApi.Rows(options,"people").Select(p=>WorkHubApi.Number(p,"userId")).ToArray():WorkHubApi.Text(x,"id"));
        search.TextChanged+=(sender,args)=>{foreach(var check in picks)check.Visibility=Convert.ToString(check.Content).IndexOf(search.Text,StringComparison.OrdinalIgnoreCase)>=0?Visibility.Visible:Visibility.Collapsed;};
        commsChoices.Children.Add(StaffButton("Invite participants",async()=>{
            if(!ReferenceEquals(session,desktopSession)||commsList.SelectedItem!=item)return;
            var ids=new HashSet<int>();foreach(var pick in picks.Where(x=>x.IsChecked==true)){
                var groupId=pick.Tag as string;
                if(groupId!=null){var groupMembers=await api.CommunicationsRead("crews/"+groupId+"/members");foreach(var member in WorkHubApi.Rows(groupMembers,"items"))ids.Add(WorkHubApi.Number(member,"userId"));}
                else {var values=pick.Tag as System.Collections.IEnumerable;if(values!=null)foreach(var id in values)ids.Add(Convert.ToInt32(id));}
            }
            ids.ExceptWith(excluded);ids.Remove(0);if(ids.Count==0){commsStatus.Text="Select individuals, roles or groups to invite.";return;}
            if(!ReferenceEquals(session,desktopSession)||commsList.SelectedItem!=item)return;
            if(WorkHubApi.Text(item.Fields,"contextKind")=="chat")await api.CommunicationsSend("channels/"+item.Id+"/chat-participants",new {addUserIds=ids.ToArray(),removeUserIds=new int[0]},new HttpMethod("PATCH"));
            else foreach(var id in ids){if(WorkHubApi.Text(item.Fields,"visibility")=="shared")await api.CommunicationsSend("channels/"+item.Id+"/invitations",new {recipientUserId=id});else {var person=WorkHubApi.Rows(options,"people").FirstOrDefault(x=>WorkHubApi.Number(x,"userId")==id);var email=WorkHubApi.Text(person,"email");if(string.IsNullOrWhiteSpace(email))throw new InvalidOperationException("This participant has no email available for the channel invitation.");await api.CommunicationsSend("channels/"+item.Id+"/members",new {email});}}
            await OpenNativeConversationPeople();commsStatus.Text="Participants submitted.";
        }));
    }
    private string libraryUploadPath,libraryUploadOperation,libraryFinalizeOperation,libraryUploadScope,libraryUploadMime;
    private byte[] libraryUploadBytes;
    private Dictionary<string,object> libraryUploadResource;
    private async Task UploadCompanyLibraryFile(CommsItem item)
    {
        var session=desktopSession;var type=WorkHubApi.Number(session,"partnerId")>0?"partner":"vendor";var owner=WorkHubApi.Number(session,type+"Id");
        var scope=GateOperationJournal.Scope(session);if(libraryUploadScope!=scope){libraryUploadPath=null;libraryUploadResource=null;libraryUploadBytes=null;libraryUploadScope=scope;}
        if(libraryUploadPath==null){var picker=new Microsoft.Win32.OpenFileDialog {Title="Add file to Library"};if(picker.ShowDialog(window)!=true)return;libraryUploadPath=picker.FileName;libraryUploadOperation=Guid.NewGuid().ToString();libraryFinalizeOperation=Guid.NewGuid().ToString();
            var extension=System.IO.Path.GetExtension(libraryUploadPath).ToLowerInvariant();libraryUploadMime=extension==".pdf"?"application/pdf":extension==".png"?"image/png":extension==".jpg"||extension==".jpeg"?"image/jpeg":extension==".txt"?"text/plain":extension==".docx"?"application/vnd.openxmlformats-officedocument.wordprocessingml.document":extension==".xlsx"?"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":"application/octet-stream";
        }
        var bytes=libraryUploadBytes??(libraryUploadBytes=System.IO.File.ReadAllBytes(libraryUploadPath));if(bytes.Length==0||bytes.Length>25*1024*1024)throw new InvalidOperationException("Choose a non-empty file up to 25 MB.");
        commsStatus.Text="Adding file to Library…";
        if(libraryUploadResource==null){string checksum;using(var sha=System.Security.Cryptography.SHA256.Create())checksum=BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-","").ToLowerInvariant();
            var reserved=await api.CommunicationsSend("file-library/reserve",CommsEnvelope(libraryUploadOperation,type,owner,new {scope="company",uploadSource="repository",fileName=System.IO.Path.GetFileName(libraryUploadPath),byteSize=bytes.Length,contentType=libraryUploadMime,checksumSha256=checksum}));libraryUploadResource=ObjectField(reserved,"resource");}
        if(!ReferenceEquals(session,desktopSession))return;
        await api.UploadLibraryBytes(WorkHubApi.Text(libraryUploadResource,"uploadURL"),bytes,libraryUploadMime);
        await api.CommunicationsSend("file-library/finalize",CommsEnvelope(libraryFinalizeOperation,type,owner,new {id=WorkHubApi.Text(libraryUploadResource,"documentId"),fileId=WorkHubApi.Text(libraryUploadResource,"fileId")}));
        libraryUploadPath=null;libraryUploadResource=null;libraryUploadBytes=null;
        if(ReferenceEquals(session,desktopSession)&&commsList.SelectedItem==item){await OpenNativeConversationLibrary();commsStatus.Text="File added to Library.";}
    }
    private async Task OpenNativeConversationLibrary()
    {
        var item=commsList.SelectedItem as CommsItem;var session=desktopSession;if(!ConversationMode||item==null)return;
        var type=WorkHubApi.Number(session,"partnerId")>0?"partner":"vendor";var owner=WorkHubApi.Number(session,type+"Id");
        var documents=await api.CommunicationsRead("file-library?orgType="+type+"&orgId="+owner);
        var repository=await api.CommunicationsRead("repository");
        if(!ReferenceEquals(session,desktopSession)||commsList.SelectedItem!=item)return;
        ResetCommunicationsDetail();commsTitle.Text=item.Title;UpdateConversationRecipients(item);
        var card=new StackPanel();var frame=new Border {Child=card,CornerRadius=new CornerRadius(12),BorderThickness=new Thickness(1),Padding=new Thickness(12)};frame.SetResourceReference(Border.BackgroundProperty,"GlassButtonBackground");frame.SetResourceReference(Border.BorderBrushProperty,"ControlEdgeBrush");commsChoices.Children.Add(frame);
        var header=new DockPanel {Margin=new Thickness(0,12,0,10)};
        var add=StaffButton("↑  Add file to Library",()=>UploadCompanyLibraryFile(item));DockPanel.SetDock(add,Dock.Right);header.Children.Add(add);
        header.Children.Add(new TextBlock {Text="▱  "+companyName.Text+" Library",FontSize=16,FontWeight=FontWeights.SemiBold,VerticalAlignment=VerticalAlignment.Center});card.Children.Add(header);
        var search=new TextBox {Style=(Style)window.FindResource("GlassInput"),Margin=new Thickness(0,0,0,10),ToolTip="Search library files"};ApplyButtonInputBackground(search);card.Children.Add(search);
        var table=new StackPanel();card.Children.Add(table);var checks=new List<CheckBox>();var creators=WorkHubApi.Rows(repository,"creators").ToArray();
        var files=WorkHubApi.Rows(documents,"items").Where(x=>WorkHubApi.Text(ObjectField(x,"data"),"state")=="active"&&WorkHubApi.Text(ObjectField(x,"data"),"scope")=="company").ToArray();
        Action<string,string> folder=(id,name)=>{
            table.Children.Add(new TextBlock {Text="▱  "+name,FontWeight=FontWeights.SemiBold,Margin=new Thickness(0,9,0,6)});
            foreach(var file in files.Where(x=>WorkHubApi.Text(ObjectField(x,"data"),"folderId")==id)){
                var data=ObjectField(file,"data");var row=new StackPanel();var check=ConversationCheck(WorkHubApi.Text(data,"name"),file);check.SetResourceReference(Control.ForegroundProperty,"CompanyBrandBrush");checks.Add(check);row.Children.Add(check);
                var meta=new DockPanel();var date=new TextBlock {Text=ReadTime(file,"createdAt"),FontSize=11,HorizontalAlignment=HorizontalAlignment.Right};DockPanel.SetDock(date,Dock.Right);meta.Children.Add(date);
                meta.Children.Add(new TextBlock {Text=WorkHubApi.Text(creators.FirstOrDefault(x=>WorkHubApi.Number(x,"id")==WorkHubApi.Number(file,"createdBy")),"name"),FontSize=11,TextTrimming=TextTrimming.CharacterEllipsis});row.Children.Add(meta);
                var border=new Border {Child=row,CornerRadius=new CornerRadius(9),Padding=new Thickness(12,8,12,8),Margin=new Thickness(0,0,0,5)};border.SetResourceReference(Border.BackgroundProperty,"GlassButtonBackground");table.Children.Add(border);
                search.TextChanged+=(sender,args)=>border.Visibility=Convert.ToString(check.Content).IndexOf(search.Text,StringComparison.OrdinalIgnoreCase)>=0?Visibility.Visible:Visibility.Collapsed;
            }
        };
        foreach(var entry in WorkHubApi.Rows(repository,"folders"))folder(WorkHubApi.Text(entry,"id"),WorkHubApi.Text(ObjectField(entry,"data"),"name"));folder("","Files");
        if(files.Length==0)table.Children.Add(new TextBlock {Text="No files in this library."});
        var operations=new Dictionary<string,string>();
        card.Children.Add(StaffButton(commsMode=="chats"?"Add to chat":"Add to channel",async()=>{
            foreach(var check in checks.Where(x=>x.IsChecked==true)){
                if(!ReferenceEquals(session,desktopSession)||commsList.SelectedItem!=item)return;
                var file=(Dictionary<string,object>)check.Tag;var id=WorkHubApi.Text(file,"id");if(!operations.ContainsKey(id))operations[id]=Guid.NewGuid().ToString();
                await api.CommunicationsSend("file-library/share-to-channel",CommsEnvelope(operations[id],type,owner,new {id,channelId=item.Id}));check.IsChecked=false;
            }
            commsStatus.Text="Selected files added.";
        }));
    }
}
