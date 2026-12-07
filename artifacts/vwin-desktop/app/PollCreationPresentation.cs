using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;

internal static class PollCreationRules
{
    internal static Dictionary<string,object> Config(string title,string description,string question,string answers,int hours,string zone,string audience,int[] people)
    {
        title=(title??"").Trim();question=(question??"").Trim();description=description??"";
        var labels=(answers??"").Split(new[]{'\r','\n'},StringSplitOptions.RemoveEmptyEntries).Select(x=>x.Trim()).Where(x=>x.Length>0).ToArray();
        if(title.Length==0||title.Length>200||question.Length==0||question.Length>2000||description.Length>20000)throw new ArgumentException("Enter a title, question and optional description within the displayed limits.");
        if(labels.Length<2||labels.Length>20||labels.Any(x=>x.Length>300))throw new ArgumentException("Enter 2–20 answers, one per line, up to 300 characters each.");
        if(hours<1||hours>8760)throw new ArgumentException("Expiration must be 1–8760 hours.");
        if(audience!="all_active"&&audience!="selected")throw new ArgumentException("Choose an audience.");
        var ids=people.Distinct().OrderBy(x=>x).ToArray();
        if(ids.Any(x=>x<=0)||ids.Length>5000||(audience=="selected"&&ids.Length==0))throw new ArgumentException("Choose at least one company member.");
        if(!new[]{"America/Chicago","America/New_York","America/Denver","America/Los_Angeles","UTC"}.Contains(zone))throw new ArgumentException("Choose a time zone.");
        return new Dictionary<string,object>{{"kind","poll"},{"sourceTemplateId",null},{"title",title},{"description",description},{"question",question},
            {"policyText",""},{"policyVersion","1"},{"policyAttachmentId",null},{"choices",labels.Select((label,index)=>new Dictionary<string,object>{{"id","choice-"+(index+1)},{"label",label}}).ToArray()},
            {"maxSelections",1},{"anonymous",false},{"allowVoteChanges",false},{"resultsTiming","at_close"},
            {"audience",new Dictionary<string,object>{{"mode",audience},{"userIds",audience=="all_active"?new int[0]:ids},{"rolling",false}}},
            {"durationHours",hours},{"timezone",zone},{"reminderHours",null},{"briefing",new Dictionary<string,object>{{"enabled",false},{"hour",8},{"minute",0},{"push",false}}},{"escalation",null}};
    }
    private static bool Same(object actual,object expected)
    {
        var a=actual as Dictionary<string,object>;var e=expected as Dictionary<string,object>;
        if(e!=null)return a!=null&&e.All(pair=>a.ContainsKey(pair.Key)&&Same(a[pair.Key],pair.Value));
        if(expected is IEnumerable&&!(expected is string)){
            var aa=actual as IEnumerable;if(aa==null||actual is string)return false;
            var av=aa.Cast<object>().ToArray();var ev=((IEnumerable)expected).Cast<object>().ToArray();return av.Length==ev.Length&&av.Zip(ev,Same).All(x=>x);
        }
        return Equals(actual,expected);
    }
    internal static bool Matches(Dictionary<string,object> saved,string id,Dictionary<string,object> config,bool published)
    {
        var state=WorkHubApi.Get(saved,"state") as Dictionary<string,object>;
        return WorkHubApi.Text(saved,"campaignId")==id&&true.Equals(WorkHubApi.Get(saved,"canManage"))&&
            WorkHubApi.Text(state,"status")== (published?"published":"draft")&&Same(WorkHubApi.Get(saved,"config"),config);
    }
    internal static string CreatedId(Dictionary<string,object> result,string operation)
    {
        var resource=WorkHubApi.Get(result,"resource") as Dictionary<string,object>;Guid id;
        if(WorkHubApi.Text(result,"operationId")!=operation||!Guid.TryParse(WorkHubApi.Text(resource,"campaignId"),out id)||id==Guid.Empty)
            throw new InvalidOperationException("The poll save receipt did not match this operation.");
        return id.ToString();
    }
}

internal sealed partial class WorkHubDesk
{
    private sealed class PollCreationAttempt
    {
        public string Scope {get;set;} public string OwnerType {get;set;} public int Owner {get;set;} public int Actor {get;set;}
        public string CreateOperation {get;set;} public string PublishOperation {get;set;} public string CampaignId {get;set;}
        public bool Editing {get;set;} public bool Publish {get;set;} public bool Attempted {get;set;} public int Version {get;set;}
        public Dictionary<string,object> Config {get;set;} public string AudienceLabel {get;set;}
    }
    private Button pollCreationNew;
    private StackPanel pollCreationForm,pollCreationPeople;
    private TextBox pollCreationTitle,pollCreationDescription,pollCreationQuestion,pollCreationAnswers;
    private ComboBox pollCreationDuration,pollCreationTimezone,pollCreationAudience,pollCreationKind;
    private string pollEditingId; private int pollEditingVersion;
    private PollCreationAttempt pollCreationAttempt;
    private string pollCreationJournalFolder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"VWIN","PollOperations");
    private readonly JavaScriptSerializer pollCreationJson=new JavaScriptSerializer();
    private static readonly byte[] PollCreationPurpose=Encoding.UTF8.GetBytes("V/WIN confirmed poll creation");

    private bool CanCreatePoll()
    {
        if(desktopSession==null||WorkHubApi.Number(desktopSession,"userId")<=0||
            (WorkHubApi.Number(desktopSession,"vendorId")<=0&&WorkHubApi.Number(desktopSession,"partnerId")<=0))return false;
        var active=WorkHubApi.Number(desktopSession,"activeMembershipId");
        return WorkHubApi.Text(desktopSession,"role")=="admin"||WorkHubApi.Rows(desktopSession,"availableMemberships")
            .Any(row=>WorkHubApi.Number(row,"id")==active&&WorkHubApi.Text(row,"role")=="admin");
    }
    private void InitializePollCreation(){pollCreationNew=Find<Button>("CommsNewPoll");Bind("CommsNewPoll",StartPollCreation);Bind("CommsReusePoll",ReusePoll);UpdatePollCreationButton();}
    private void UpdatePollCreationButton(){if(pollCreationNew==null)return;Find<FrameworkElement>("CommsPollActions").Visibility=commsMode=="polls"?Visibility.Visible:Visibility.Collapsed;pollCreationNew.IsEnabled=CanCreatePoll();Find<Button>("CommsReusePoll").IsEnabled=CanCreatePoll();Find<TextBlock>("CommsPollCount").Text=commsList.Items.Count==0?"No polls found in this view.":"Polls ("+commsList.Items.Count+")";}
    private void ClearPollCreation(){pollCreationAttempt=null;pollCreationForm=null;UpdatePollCreationButton();}
    private string PollJournalPath(string scope){return Path.Combine(pollCreationJournalFolder,scope+".pending");}
    private PollCreationAttempt LoadPollAttempt()
    {
        if(desktopSession==null)return null;var scope=GateOperationJournal.Scope(desktopSession);var path=PollJournalPath(scope);if(!File.Exists(path))return null;
        var bytes=ProtectedData.Unprotect(File.ReadAllBytes(path),PollCreationPurpose,DataProtectionScope.CurrentUser);
        var attempt=pollCreationJson.Deserialize<PollCreationAttempt>(Encoding.UTF8.GetString(bytes));Guid create,publish;
        if(attempt==null||attempt.Scope!=scope||attempt.Actor!=WorkHubApi.Number(desktopSession,"userId")||attempt.Config==null||!attempt.Attempted||
            !Guid.TryParse(attempt.CreateOperation,out create)||!Guid.TryParse(attempt.PublishOperation,out publish))throw new InvalidDataException("The saved poll operation could not be verified.");
        return attempt;
    }
    private void SavePollAttempt(PollCreationAttempt attempt)
    {
        Directory.CreateDirectory(pollCreationJournalFolder);var path=PollJournalPath(attempt.Scope);var temporary=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        try{var bytes=ProtectedData.Protect(Encoding.UTF8.GetBytes(pollCreationJson.Serialize(attempt)),PollCreationPurpose,DataProtectionScope.CurrentUser);
            using(var output=new FileStream(temporary,FileMode.CreateNew,FileAccess.Write,FileShare.None)){output.Write(bytes,0,bytes.Length);output.Flush(true);}
            if(File.Exists(path))File.Replace(temporary,path,null);else File.Move(temporary,path);
        }finally{if(File.Exists(temporary))File.Delete(temporary);}
    }
    private bool PresentPendingPollCreation()
    {
        if(desktopSession==null)return false;
        if(pollCreationAttempt!=null&&pollCreationAttempt.Scope!=GateOperationJournal.Scope(desktopSession))pollCreationAttempt=null;
        if(pollCreationAttempt==null)pollCreationAttempt=LoadPollAttempt();
        if(pollCreationAttempt==null||!pollCreationAttempt.Attempted)return false;
        PresentPollCreationReview();return true;
    }
    private TextBox PollField(string label,int maximum,bool multiline)
    {
        pollCreationForm.Children.Add(new TextBlock{Text=label,Margin=new Thickness(0,6,0,2)});
        var box=new TextBox{MaxLength=maximum,AcceptsReturn=multiline,TextWrapping=multiline?TextWrapping.Wrap:TextWrapping.NoWrap,MinHeight=multiline?60:0,Margin=new Thickness(0,0,0,5)};
        box.Style=(Style)window.FindResource("GlassInput");ApplyButtonInputBackground(box);pollCreationForm.Children.Add(box);return box;
    }
    private async Task ReusePoll()
    {
        if(PresentPendingPollCreation()||!CanCreatePoll())return;var session=desktopSession;
        var result=await api.CommunicationsRead("form-campaigns");if(!ReferenceEquals(session,desktopSession))return;
        ResetCommunicationsDetail();commsTitle.Text="Edit / Reuse poll or policy";
        var picker=new ComboBox {Style=(Style)window.FindResource("EmailAccountChoice"),DisplayMemberPath="Title"};
        var rows=WorkHubApi.Rows(result,"campaigns").Select(row=>CommsRecord(row,WorkHubApi.Text(row,"title"),"")).ToArray();picker.ItemsSource=rows;commsChoices.Children.Add(picker);
        commsChoices.Children.Add(StaffButton("Open",async()=>{
            var row=picker.SelectedItem as CommsItem;if(row==null)return;var id=FirstText(row.Fields,"campaignId","id");var saved=await api.CommunicationsRead("form-campaigns/"+id);
            if(!ReferenceEquals(session,desktopSession))return;await StartPollCreation();var config=ObjectField(saved,"config");
            pollCreationTitle.Text=WorkHubApi.Text(config,"title");pollCreationDescription.Text=WorkHubApi.Text(config,"description");pollCreationKind.SelectedIndex=WorkHubApi.Text(config,"kind")=="acknowledgement"?1:0;
            pollCreationQuestion.Text=pollCreationKind.SelectedIndex==1?WorkHubApi.Text(config,"policyText"):WorkHubApi.Text(config,"question");pollCreationAnswers.Text=string.Join("\n",WorkHubApi.Rows(config,"choices").Select(x=>WorkHubApi.Text(x,"label")));
            if(pollCreationKind.SelectedIndex==1)pollCreationAnswers.Text="Yes\nNo";
            if(WorkHubApi.Text(ObjectField(saved,"state"),"status")=="draft"&&true.Equals(WorkHubApi.Get(saved,"canManage"))){pollEditingId=id;pollEditingVersion=WorkHubApi.Number(ObjectField(saved,"state"),"version");commsTitle.Text="Edit draft";}else {pollEditingId=null;commsTitle.Text="Reuse as a new poll or policy";}
        }));
    }
    private async Task StartPollCreation()
    {
        if(PresentPendingPollCreation()||!CanCreatePoll())return;
        var session=desktopSession;var options=await api.CommunicationsRead("form-campaigns/options");
        if(closed||!ReferenceEquals(session,desktopSession))return;
        var owner=ObjectField(options,"owner");int partner=WorkHubApi.Number(session,"partnerId");
        if(WorkHubApi.Text(owner,"type")!=(partner>0?"partner":"vendor")||WorkHubApi.Number(owner,"id")!=(partner>0?partner:WorkHubApi.Number(session,"vendorId")))throw new InvalidOperationException("The poll company could not be verified.");
        ResetCommunicationsDetail();pollCreationAttempt=null;pollEditingId=null;commsTitle.Text="Create poll or policy";
        commsBody.Text="Submit publishes to the chosen company audience.";
        pollCreationForm=new StackPanel();commsChoices.Children.Add(pollCreationForm);
        pollCreationKind=new ComboBox {ItemsSource=new[]{"Poll","Policy"},SelectedIndex=0};pollCreationForm.Children.Add(pollCreationKind);
        pollCreationTitle=PollField("Poll title (up to 200 characters)",200,false);pollCreationDescription=PollField("Description (optional)",20000,true);
        pollCreationQuestion=PollField("Question",2000,true);pollCreationAnswers=PollField("Possible answers (one per line, 2–20)",6020,true);pollCreationAnswers.Text="Yes\nNo";
        pollCreationForm.Children.Add(new TextBlock{Text="Expires after"});pollCreationDuration=new ComboBox{ItemsSource=new[]{1,8,24,72,168},SelectedIndex=2};pollCreationForm.Children.Add(pollCreationDuration);
        pollCreationForm.Children.Add(new TextBlock{Text="Time zone"});pollCreationTimezone=new ComboBox{ItemsSource=new[]{"America/Chicago","America/New_York","America/Denver","America/Los_Angeles","UTC"},SelectedIndex=0};pollCreationForm.Children.Add(pollCreationTimezone);
        pollCreationForm.Children.Add(new TextBlock{Text="Notify"});pollCreationAudience=new ComboBox{ItemsSource=new[]{"All active company members","Selected people"},SelectedIndex=0};pollCreationForm.Children.Add(pollCreationAudience);
        pollCreationPeople=new StackPanel{IsEnabled=false};
        foreach(var person in WorkHubApi.Rows(options,"people")){int id=WorkHubApi.Number(person,"userId");if(id>0)pollCreationPeople.Children.Add(new CheckBox{Content=FirstText(person,"name","displayName")+" · "+id,Tag=id,IsChecked=true,Margin=new Thickness(0,2,0,2)});}
        pollCreationForm.Children.Add(new ScrollViewer{Content=pollCreationPeople,MaxHeight=160,VerticalScrollBarVisibility=ScrollBarVisibility.Auto});
        pollCreationAudience.SelectionChanged+=(sender,args)=>pollCreationPeople.IsEnabled=pollCreationAudience.SelectedIndex==1;
        pollCreationForm.Children.Add(StaffButton("Submit",ReviewPollCreation));pollCreationForm.Children.Add(StaffButton("Cancel",()=>OpenCommunications("polls",false)));ThemeCommunicationsForm(pollCreationForm);pollCreationTitle.Focus();
    }
    private async Task ReviewPollCreation()
    {
        try{
            if(!CanCreatePoll())return;
            var selected=pollCreationPeople.Children.OfType<CheckBox>().Where(x=>x.IsChecked==true).ToArray();
            var config=PollCreationRules.Config(pollCreationTitle.Text,pollCreationDescription.Text,pollCreationQuestion.Text,pollCreationAnswers.Text,
                Convert.ToInt32(pollCreationDuration.SelectedItem),Convert.ToString(pollCreationTimezone.SelectedItem),pollCreationAudience.SelectedIndex==0?"all_active":"selected",selected.Select(x=>(int)x.Tag).ToArray());
            if(pollCreationKind.SelectedIndex==1){config["kind"]="acknowledgement";config["policyText"]=pollCreationQuestion.Text;config["question"]="";config["choices"]=new object[0];}
            int partner=WorkHubApi.Number(desktopSession,"partnerId");pollCreationAttempt=new PollCreationAttempt{Scope=GateOperationJournal.Scope(desktopSession),Actor=WorkHubApi.Number(desktopSession,"userId"),OwnerType=partner>0?"partner":"vendor",Owner=partner>0?partner:WorkHubApi.Number(desktopSession,"vendorId"),CreateOperation=Guid.NewGuid().ToString(),PublishOperation=Guid.NewGuid().ToString(),Config=config,
                CampaignId=pollEditingId,Version=pollEditingVersion,Editing=pollEditingId!=null,AudienceLabel=pollCreationAudience.SelectedIndex==0?"All active company members":string.Join(", ",selected.Select(x=>Convert.ToString(x.Content)))};
            await ConfirmPollCreation(true);
        }catch(ArgumentException error){commsStatus.Text=error.Message;}
    }
    private void PresentPollCreationReview()
    {
        var a=pollCreationAttempt;if(a==null)return;
        commsTitle.Text="Poll · "+WorkHubApi.Text(a.Config,"title");
        commsBody.Visibility=Visibility.Visible;commsMessages.Visibility=Visibility.Collapsed;
        var choices=WorkHubApi.Get(a.Config,"choices") as IEnumerable;
        commsBody.Text=WorkHubApi.Text(a.Config,"description")+"\n\n"+WorkHubApi.Text(a.Config,"question")+"\n"+string.Join("\n",choices.Cast<object>().Select(x=>"○ "+WorkHubApi.Text(x as Dictionary<string,object>,"label")))+
            "\n\nSingle selection · Named responses · Results at close\n"+a.AudienceLabel+"\nExpires after "+Convert.ToString(a.Config["durationHours"])+" hours · "+WorkHubApi.Text(a.Config,"timezone");
        commsCompose.Visibility=reviewComms.Visibility=confirmComms.Visibility=Visibility.Collapsed;commsChoices.Children.Clear();
        if(a.Attempted)commsChoices.Children.Add(StaffButton("Retry original poll "+(a.Publish?"publication":"save"),()=>ConfirmPollCreation(a.Publish)));
        else{
            commsChoices.Children.Add(StaffButton("Confirm save draft",()=>ConfirmPollCreation(false)));commsChoices.Children.Add(StaffButton("Confirm publish poll",()=>ConfirmPollCreation(true)));
            commsChoices.Children.Add(StaffButton("Edit",()=>{pollCreationAttempt=null;commsChoices.Children.Clear();commsChoices.Children.Add(pollCreationForm);return Task.FromResult(false);}));
        }
        commsStatus.Text=a.Attempted?"Result is unverified. The encrypted original operation is retained across restarts; retry cannot create another poll.":"Save creates a draft without notifications. Publish sends the poll to the submitted audience.";
    }
    private async Task ConfirmPollCreation(bool publish)
    {
        var a=pollCreationAttempt;if(a==null||a.Scope!=GateOperationJournal.Scope(desktopSession)||!communicationsPanel.IsVisible)return;
        var current=await api.Session();if(closed||!ReferenceEquals(a,pollCreationAttempt)||a.Scope!=GateOperationJournal.Scope(desktopSession))return;
        if(!SameCompany(current,desktopSession)){ClearSession();authStatus.Text="The VNDRLY company changed. Sign in again.";return;}
        if(!a.Attempted){a.Publish=publish;a.Attempted=true;}else if(a.Publish!=publish)return;
        try{
            if(a.Editing){SavePollAttempt(a);await api.CommunicationsSend("form-campaigns/"+a.CampaignId,CommsEnvelope(a.CreateOperation,a.OwnerType,a.Owner,a.Config,a.Version),new System.Net.Http.HttpMethod("PATCH"));a.Editing=false;SavePollAttempt(a);}
            if(string.IsNullOrEmpty(a.CampaignId)){
                // A previous journal write can have failed after freezing the
                // intent. Every create attempt must first persist that intent.
                try{SavePollAttempt(a);}
                catch(Exception){PresentPollCreationReview();commsStatus.Text="The local recovery record could not be saved. No new create request was sent. Retry when local storage is available.";return;}
                var saved=await api.CommunicationsSend("form-campaigns",CommsEnvelope(a.CreateOperation,a.OwnerType,a.Owner,a.Config));
                if(!PollAttemptCurrent(a))return;a.CampaignId=PollCreationRules.CreatedId(saved,a.CreateOperation);SavePollAttempt(a);
            }
            var snapshot=await api.CommunicationsRead("form-campaigns/"+a.CampaignId);if(!PollAttemptCurrent(a))return;
            if(a.Publish&&PollCreationRules.Matches(snapshot,a.CampaignId,a.Config,true)){FinishPollCreation(a);return;}
            if(!PollCreationRules.Matches(snapshot,a.CampaignId,a.Config,false))throw new InvalidOperationException("Saved poll differs from the submitted draft.");
            a.Version=WorkHubApi.Number(ObjectField(snapshot,"state"),"version");SavePollAttempt(a);
            if(a.Publish){
                var result=await api.CommunicationsSend("form-campaigns/"+a.CampaignId+"/publish",CommsEnvelope(a.PublishOperation,a.OwnerType,a.Owner,new{},a.Version));
                if(!PollAttemptCurrent(a))return;
                if(PollCreationRules.CreatedId(result,a.PublishOperation)!=a.CampaignId)throw new InvalidOperationException("Publication receipt differs from this poll.");
                snapshot=await api.CommunicationsRead("form-campaigns/"+a.CampaignId);if(!PollAttemptCurrent(a))return;
                if(!PollCreationRules.Matches(snapshot,a.CampaignId,a.Config,true))throw new InvalidOperationException("Published poll could not be verified.");
            }
            FinishPollCreation(a);
        }catch(Exception){if(PollAttemptCurrent(a))PresentPollCreationReview();}
    }
    private bool PollAttemptCurrent(PollCreationAttempt a){return !closed&&ReferenceEquals(a,pollCreationAttempt)&&a.Scope==GateOperationJournal.Scope(desktopSession);}
    private void FinishPollCreation(PollCreationAttempt a)
    {
        File.Delete(PollJournalPath(a.Scope));pollCreationAttempt=null;commsChoices.Children.Clear();
        commsTitle.Text=WorkHubApi.Text(a.Config,"title");commsStatus.Text=a.Publish?"Poll published and verified for the submitted audience.":"Poll draft saved and verified. No notifications were sent.";
        commsChoices.Children.Add(StaffButton("Open saved poll",()=>OpenWebWorkspace("/work-hub/campaign/"+a.CampaignId,"Saved poll")));
        commsChoices.Children.Add(StaffButton("Create another poll",StartPollCreation));
    }
}
