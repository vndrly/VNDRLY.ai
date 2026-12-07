using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;

internal sealed class SyntheticMailbox : HttpMessageHandler
{
    internal readonly List<string> Reads=new List<string>();
    internal readonly List<string> Trashed=new List<string>();
    internal readonly string Cursor="opaque+cursor/with?symbols=& next";
    internal readonly Dictionary<string,object> Session=new Dictionary<string,object>{{"userId",2000000001},{"activeMembershipId",2000000002},{"vendorId",2000000003},{"partnerId",0},{"role","synthetic-"+Guid.NewGuid().ToString("N")}};
    internal string FailId;
    internal int PageCount=2;
    internal bool RateLimitReadOnce;
    internal int ReadRetries;
    internal string RefuseReadId;
    internal int DetailReads;
    internal readonly HashSet<string> ReadIds=new HashSet<string>();
    internal readonly HashSet<string> Starred=new HashSet<string>();
    internal readonly List<string> MailOperations=new List<string>();
    internal int MailAttempts;
    internal bool FolderCreated,FailFolderCreate;
    internal int FolderCreateAttempts;
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken cancel)
    {
        var path=request.RequestUri.AbsolutePath;var query=System.Web.HttpUtility.ParseQueryString(request.RequestUri.Query);
        object result;var status=HttpStatusCode.OK;
        if(request.Method==HttpMethod.Post&&path.EndsWith("/action")){
            var body=await request.Content.ReadAsStringAsync();
            var id=Uri.UnescapeDataString(path.Split('/').Reverse().Skip(1).First());
            if(body=="{\"action\":\"star\"}"||body=="{\"action\":\"unstar\"}"){
                if(body.Contains("unstar"))Starred.Remove(id);else Starred.Add(id);
                return new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent(new JavaScriptSerializer().Serialize(new{id}))};
            }
            if(body=="{\"action\":\"read\"}"){ReadRetries++;if(RateLimitReadOnce){RateLimitReadOnce=false;return new HttpResponseMessage((HttpStatusCode)429){Content=new StringContent("{}")};}if(id!=RefuseReadId)ReadIds.Add(id);return new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent(new JavaScriptSerializer().Serialize(new{id}))};}
            if(body!="{\"action\":\"trash\"}")throw new Exception("Unexpected mutation payload");
            Trashed.Add(id);
            if(id==FailId){status=HttpStatusCode.ServiceUnavailable;result=new{error="synthetic_failure"};}else result=new{id};
        }
        else if(path.EndsWith("/mail")&&request.Method==HttpMethod.Post){
            MailOperations.Add(await request.Content.ReadAsStringAsync());MailAttempts++;
            if(MailAttempts==1)throw new HttpRequestException("Synthetic uncertain provider send");
            status=HttpStatusCode.Conflict;result=new{code="delivery_unconfirmed_check_sent_before_retrying",message="Check Sent before retrying"};
        }
        else if(path.EndsWith("/folders")){
            if(request.Method==HttpMethod.Post){FolderCreateAttempts++;if(FailFolderCreate)throw new HttpRequestException("Synthetic uncertain folder creation");FolderCreated=true;result=new{id="custom-new",name="New contracts"};}
            else if(query["parent"]=="custom-contracts")result=new{items=new[]{new{id="nested-contracts",name="Archive",children=0}}};
            else result=new{items=(FolderCreated?new[]{new{id="INBOX",name="Inbox",children=0},new{id="custom-contracts",name="Contracts",children=1},new{id="custom-new",name="New contracts",children=0}}:new[]{new{id="INBOX",name="Inbox",children=0},new{id="custom-contracts",name="Contracts",children=1}})};
        }
        else if(path=="/api/auth/me"){result=Session;}
        else if(path.EndsWith("/connectors/accounts")){result=new{accounts=new[]{new{id="synthetic-a",provider="gmail",status="connected",label="Synthetic Gmail"},new{id="synthetic-b",provider="gmail",status="connected",label="Synthetic second mailbox"}}};}
        else if(path.EndsWith("/inbox-summary")){result=new{total=2500,unread=18};}
        else if(path.Contains("/messages/")&&request.Method==HttpMethod.Get){DetailReads++;var id=Uri.UnescapeDataString(path.Split('/').Last());result=new{id,unread=!ReadIds.Contains(id),subject="Synthetic delivery schedule",from="Morgan Example <fixture@example.invalid>",date="2026-12-05T20:00:00Z",text="Synthetic body https://example.invalid/contract",starred=Starred.Contains(id),attachments=new object[]{new{id="part-1",name="contract.pdf",type="application/pdf",size=100}}};}
        else if(path.EndsWith("/messages")&&request.Method==HttpMethod.Get){
            Reads.Add(request.RequestUri.PathAndQuery);
            if(query["limit"]!="50")throw new Exception("Paging did not request 50");
            if(PageCount>2){int page=query["cursor"]==null?1:int.Parse(query["cursor"]);result=new{items=Enumerable.Range(1,50).Select(i=>new{id="large-"+page+"-"+i,unread=!ReadIds.Contains("large-"+page+"-"+i)}).ToArray(),next=page<PageCount?(page+1).ToString():null};return new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent(new JavaScriptSerializer().Serialize(result))};}
            bool second=query["cursor"]==Cursor;
            if(query["cursor"]!=null&&!second)throw new Exception("Opaque cursor changed");
            string prefix=path.Contains("synthetic-b")?"b":second?"p2":"p1";
            result=new{items=Enumerable.Range(1,50).Select(i=>new{id=prefix+"-"+i,unread=!ReadIds.Contains(prefix+"-"+i),subject="Synthetic "+prefix+" "+i,from="Morgan Example <fixture@example.invalid>",date="2026-12-05T20:00:00Z",starred=Starred.Contains(prefix+"-"+i)}).ToArray(),next=second?null:Cursor};
        }
        else throw new Exception("Fail-closed synthetic transport: unexpected "+request.Method+" "+path);
        return new HttpResponseMessage(status){Content=new StringContent(new JavaScriptSerializer().Serialize(result),Encoding.UTF8,"application/json")};
    }
}

internal static class MailboxIntegrationTests
{
    private static readonly BindingFlags F=BindingFlags.Instance|BindingFlags.NonPublic;
    private static Type type;private static object desk;private static Window window;private static int checks;
    private static object Get(string name){return type.GetField(name,F).GetValue(desk);}
    private static void Set(string name,object value){type.GetField(name,F).SetValue(desk,value);}
    private static object Invoke(string name,params object[] args){return type.GetMethod(name,F).Invoke(desk,args);}
    private static void Call(string name,params object[] args){var task=Invoke(name,args) as Task;if(task==null)return;while(!task.IsCompleted)Pump();task.GetAwaiter().GetResult();}
    private static void Pump(){var frame=new DispatcherFrame();Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.Background,new Action(()=>frame.Continue=false));Dispatcher.PushFrame(frame);}
    private static void Check(bool good,string label){if(!good)throw new Exception(label);checks++;}
    private static ListBox List{get{return (ListBox)Get("commsList");}}
    private static object State{get{return Get("mailboxPage");}}
    private static HashSet<string> Selected{get{return (HashSet<string>)State.GetType().GetField("Selected",F|BindingFlags.Public).GetValue(State);}}
    private static string Id(object row){return (string)row.GetType().GetProperty("Id").GetValue(row,null);}
    private static object Account(string id){var item=Activator.CreateInstance(type.GetNestedType("CommsItem",BindingFlags.NonPublic));var t=item.GetType();t.GetProperty("Fields").SetValue(item,new Dictionary<string,object>{{"id",id},{"provider","gmail"}},null);t.GetProperty("Title").SetValue(item,id,null);return item;}
    private static void Load(object account){Set("updatingComms",true);((ComboBox)Get("commsAccount")).SelectedItem=account;Set("updatingComms",false);Call("LoadMailbox",account);window.UpdateLayout();}
    private static void SelectAll(){var box=(CheckBox)Get("mailboxSelectAll");box.IsChecked=true;box.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent,box));}
    private static CheckBox FindBox(DependencyObject root){if(root is CheckBox)return (CheckBox)root;for(int i=0;i<VisualTreeHelper.GetChildrenCount(root);i++){var found=FindBox(VisualTreeHelper.GetChild(root,i));if(found!=null)return found;}return null;}
    private static ToggleButton FindStar(DependencyObject root){var star=root as ToggleButton;if(star!=null&&Convert.ToString(star.Tag)=="MailFavorite")return star;for(int i=0;i<VisualTreeHelper.GetChildrenCount(root);i++){var found=FindStar(VisualTreeHelper.GetChild(root,i));if(found!=null)return found;}return null;}
    private static TextBlock FindText(DependencyObject root,string text){var block=root as TextBlock;if(block!=null&&block.Text==text)return block;for(int i=0;i<VisualTreeHelper.GetChildrenCount(root);i++){var found=FindText(VisualTreeHelper.GetChild(root,i),text);if(found!=null)return found;}return null;}
    private static void ClickRow(int index){List.ScrollIntoView(List.Items[index]);window.UpdateLayout();var container=(DependencyObject)List.ItemContainerGenerator.ContainerFromIndex(index);var box=FindBox(container);Check(box!=null&&box.IsVisible,"Real row checkbox rendered");box.IsChecked=true;box.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent,box));}
    private static void ClickRowNative(int index,SyntheticMailbox transport)
    {
        List.ScrollIntoView(List.Items[index]);window.UpdateLayout();var box=FindBox((DependencyObject)List.ItemContainerGenerator.ContainerFromIndex(index));
        int clicks=0;box.AddHandler(ButtonBase.ClickEvent,new RoutedEventHandler((s,e)=>clicks++),true);
        var before=transport.DetailReads;typeof(ToggleButton).GetMethod("OnClick",F).Invoke(box,null);Pump();
        Check(clicks==1&&box.IsChecked==true,"Actual CheckBox OnClick invokes toggle state and routed Click");
        Check(Selected.SetEquals(new[]{Id(List.Items[index])}),"Native checkbox OnClick updates only checked row");
        Check(transport.DetailReads==before&&!((bool)Get("busy")),"Checkbox OnClick does not open message or start busy read");
    }
    private static void Trash()
    {
        Call("TrashSelectedMailboxMessages");
    }
    [STAThread] public static int Main(string[] args)
    {
        var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(Dispatcher.CurrentDispatcher));
        var assembly=Assembly.LoadFrom(args[0]);var wt=assembly.GetType("GlassWidget");var root=Activator.CreateInstance(wt,F,null,new object[]{false},null);var side=Activator.CreateInstance(wt,F,null,new object[]{true},null);
        window=(Window)wt.GetField("window",F).GetValue(root);var assistant=(Window)wt.GetField("window",F).GetValue(side);
        type=assembly.GetType("WorkHubDesk");desk=Activator.CreateInstance(type,new object[]{window,assistant,(Action)Delegate.CreateDelegate(typeof(Action),root,wt.GetMethod("ShowAssistant",F)),(Action)Delegate.CreateDelegate(typeof(Action),root,wt.GetMethod("HideAssistant",F)),root});
        window.Loaded-=(RoutedEventHandler)Delegate.CreateDelegate(typeof(RoutedEventHandler),desk,type.GetMethod("RestoreLastSignIn",F));
        var api=Get("api");var handler=new SyntheticMailbox();var client=new HttpClient(handler){BaseAddress=new Uri("https://synthetic.invalid")};((HttpClient)api.GetType().GetField("client",F).GetValue(api)).Dispose();api.GetType().GetField("client",F).SetValue(api,client);api.GetType().GetField("token",F).SetValue(api,"synthetic-only");
        Set("desktopSession",handler.Session);Set("communicationsCacheSession",handler.Session);((FrameworkElement)Get("authScroll")).Visibility=Visibility.Collapsed;window.Show();((FrameworkElement)Get("calendarPanel")).Visibility=Visibility.Visible;
        Call("OpenCommunications","email",false);var accounts=(ComboBox)Get("commsAccount");var a=accounts.Items[0];var b=accounts.Items[1];
        Check(List.Items.Count==50&&Id(List.Items[0])=="p1-1","First page contains 50 messages");
        Check(((TextBlock)window.FindName("CommsMailCounts")).Text.Contains("2,500")&&((TextBlock)window.FindName("CommsMailCounts")).Text.Contains("18"),"Top counts use the entire selected inbox, not the displayed 50");
        Check(ReferenceEquals(((FrameworkElement)window.FindName("CommsMailCounts")).Parent,accounts.Parent),"Full counts sit beside the mailbox selector in the same fixed toolbar");
        var folders=(ComboBox)window.FindName("CommsFolder");
        Check(folders.Items.Count==3&&folders.Text=="Inbox","Folder selector displays Inbox, custom folder and numeric-count nested child");
        folders.SelectedIndex=1;while((bool)Get("mailboxLoading"))Pump();
        Check(handler.Reads.Last().Contains("folder=custom-contracts"),"Custom folder uses its provider ID for message reads");
        ((TextBox)window.FindName("CommsFolderName")).Text="New contracts";Call("CreateMailFolder");
        Check(handler.FolderCreated&&folders.Text=="New contracts","Create folder verifies provider readback and opens saved folder");
        folders.SelectedIndex=0;while((bool)Get("mailboxLoading"))Pump();
        var filterRow=(FrameworkElement)window.FindName("CommsMailListHeader");
        Check(!filterRow.IsVisible,"Email filter row starts closed");
        var readsBeforeToggle=handler.Reads.Count;
        ((Button)window.FindName("CommsMailSearchButton")).RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));Pump();
        Check(filterRow.IsVisible,"Filter toggle expands select-all, filter and order row");
        ((Button)window.FindName("CommsMailSearchButton")).RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));Pump();
        Check(!filterRow.IsVisible&&handler.Reads.Count==readsBeforeToggle,"Filter toggle closes the whole row without issuing a search");
        ((Button)window.FindName("CommsMailSearchButton")).RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));Pump();
        Check(((Button)window.FindName("CommsMailPrevious")).Height==30&&((Button)window.FindName("CommsMailNext")).Height==30,"Branded pagination controls are exactly 30 pixels tall");
        var search=(TextBox)window.FindName("CommsMailSearch");
        var ask=(TextBox)assistant.FindName("AskText");
        Check(search.Background.ToString()==ask.Background.ToString()&&search.Resources["FieldFocusBrush"].ToString()==ask.Resources["FieldFocusBrush"].ToString(),"Inbox search shares exact Ask V normal and focused input backgrounds");
        Check(search.Height==34&&search.MaxLines==1&&!search.AcceptsReturn&&search.TextWrapping==TextWrapping.NoWrap,"Search remains exactly one visible line");
        Call("SetCompanyAccent",(Color?)Color.FromRgb(0,174,184));
        search.Focus();Pump();var face=(Border)search.Template.FindName("FieldFace",search);
        Check(face.Background.ToString()==ask.Background.ToString(),"Focused search keeps the same Ask V background");
        var all=(CheckBox)window.FindName("CommsMailSelectAll");all.ApplyTemplate();var checkFace=(Border)all.Template.FindName("CheckFace",all);
        Check(ReferenceEquals(checkFace.BorderBrush,window.FindResource("CompanyBrandBrush")),"Checkbox outline follows exact company branding");
        all.IsChecked=true;Check(ReferenceEquals(checkFace.Background,window.FindResource("CompanyBrandBrush")),"Checked checkbox fill follows exact company branding");all.IsChecked=false;
        Check(((TextBlock)Get("commsStatus")).Text=="","Mailbox header omits redundant page message count");
        Check(window.FindName("CommsMailMarkAllRead") is Button,"Mailbox provides mark all as read");
        Check(window.FindName("CommsDivider") is GridSplitter,"Communications divider is draggable");
        Check(window.FindName("CommsNewCall") is Button,"Calls exposes standalone New call control");
        Check(assistant.FindName("AskVNewConversation") is Button&&assistant.FindName("AskVSavePdf") is Button && assistant.FindName("AskVDownloadText")==null,"Ask V has New chat and PDF Save without a separate Download control");
        Set("inboxReadRequestDelay",0);Set("inboxReadRetryDelay",0);
        Call("MarkInboxRead");Check(handler.ReadIds.Count==100,"Mark all as read traverses both pages of the selected inbox");
        Check(((TextBlock)Get("commsStatus")).Text.Contains("100 messages confirmed read. 0 unconfirmed"),"Read status requires saved readback for every message");
        Call("MarkInboxRead");Check(((TextBlock)Get("commsStatus")).Text.Contains("0 messages confirmed read"),"Retry skips messages already read");
        handler.ReadIds.Remove("p1-1");handler.RefuseReadId="p1-1";Call("MarkInboxRead");
        Check(((TextBlock)Get("commsStatus")).Text.Contains("0 messages confirmed read. 1 unconfirmed"),"Refused readback cannot claim message read");
        handler.RefuseReadId=null;Call("MarkInboxRead");Check(handler.ReadIds.Contains("p1-1"),"Retry completes only remaining unread message");
        handler.ReadIds.Remove("p1-1");handler.RateLimitReadOnce=true;var retryCount=handler.ReadRetries;Call("MarkInboxRead");
        Check(handler.ReadIds.Contains("p1-1")&&handler.ReadRetries==retryCount+2,"Rate-limited read retries the same message after backoff");
        handler.PageCount=201;Call("MarkInboxRead");Check(handler.ReadIds.Contains("large-201-50"),"Mark all reaches unread mail beyond the former 10000-message cap");handler.PageCount=2;
        Invoke("RestoreCurrentConversation");
        Invoke("AddTranscript","You · typed","Synthetic conversation Ω");Invoke("AddTranscript","AskV","Synthetic response");
        Check(((string)Invoke("AskVTranscriptText")).Contains("Synthetic conversation Ω")&&((string)Invoke("AskVTranscriptText")).Contains("Synthetic response"),"Text export retains speaker content and Unicode");
        Invoke("ClearTranscriptArchive");Set("restoredConversationScope",null);Invoke("RestoreCurrentConversation");
        Check(((string)Invoke("AskVTranscriptText")).Contains("Synthetic conversation Ω"),"Actual desktop restore reconstructs retained transcript from encrypted disk");
        Invoke("ArchiveCurrentConversation");var archiveList=(ComboBox)assistant.FindName("AskVArchiveList");Check(archiveList.Items.Count==2,"Actual Archive dropdown exposes saved conversation behind the button");
        var owner=handler.Session["userId"];handler.Session["userId"]=2000000099;Invoke("RestoreCurrentConversation");Check(!((string)Invoke("AskVTranscriptText")).Contains("Synthetic conversation Ω"),"Switching actor cannot retain previous conversation display");handler.Session["userId"]=owner;Invoke("RestoreCurrentConversation");
        Set("recoverableRecording",new byte[]{1,2,3});((Button)Get("retryVoice")).Visibility=Visibility.Visible;
        var previousConversation=Get("liveAskV");Invoke("StartNewAskVConversation");
        Check(Get("recoverableRecording")==null&&((Button)Get("retryVoice")).Visibility==Visibility.Collapsed,"New chat discards old failed voice audio and retry control");
        Check(!ReferenceEquals(previousConversation,Get("liveAskV"))&&!((string)Invoke("AskVTranscriptText")).Contains("Synthetic response"),"New chat resets model conversation and export history");
        search.Text="Morgan";Call("ApplyInboxSearch");
        Check(handler.Reads.Last().Contains("q=Morgan"),"Quick search reaches the provider-wide query");
        Call("ToggleInboxSort");Check(handler.Reads.Last().Contains("sort=oldest"),"Date arrow requests inbox-wide oldest ordering");
        search.Text="";Call("ApplyInboxSearch");Call("ToggleInboxSort");
        var firstRow=List.Items[0];var star=new ToggleButton{Tag="MailFavorite",DataContext=firstRow,IsChecked=true};Call("SetInboxFavorite",firstRow,star);
        Check(handler.Starred.Contains("p1-1")&&(bool)firstRow.GetType().GetProperty("MailStarred").GetValue(firstRow,null),"Favorite is confirmed by provider readback");
        window.UpdateLayout();Pump();var visibleStar=FindStar((DependencyObject)List.ItemContainerGenerator.ContainerFromIndex(0));Check(visibleStar!=null&&visibleStar.IsChecked==true,"Confirmed favorite updates the actual bound star control");
        visibleStar.ApplyTemplate();var glyph=(TextBlock)visibleStar.Template.FindName("StarGlyph",visibleStar);Check(ReferenceEquals(glyph.Foreground,window.FindResource("CompanyBrandBrush")),"Star foreground follows exact company branding");
        var rowBox=FindBox((DependencyObject)List.ItemContainerGenerator.ContainerFromIndex(0));var mailGrid=(Grid)rowBox.Parent;
        var senderText=FindText(mailGrid,(string)firstRow.GetType().GetProperty("MailSender").GetValue(firstRow,null));
        var dateText=FindText(mailGrid,(string)firstRow.GetType().GetProperty("MailDate").GetValue(firstRow,null));
        var subjectText=FindText(mailGrid,(string)firstRow.GetType().GetProperty("MailSubject").GetValue(firstRow,null));
        double center=rowBox.TransformToAncestor(mailGrid).Transform(new Point(0,rowBox.ActualHeight/2)).Y;
        foreach(var control in new FrameworkElement[]{visibleStar,senderText,dateText})Check(Math.Abs(control.TransformToAncestor(mailGrid).Transform(new Point(0,control.ActualHeight/2)).Y-center)<1,"Checkbox, star, sender and date share one rendered row");
        Check(Grid.GetRow(subjectText)==1&&Grid.GetColumnSpan(subjectText)==4&&Math.Abs(subjectText.ActualWidth-mailGrid.ActualWidth)<1,"Subject uses the full rendered row width below all header columns");
        Check(Math.Abs(rowBox.TransformToAncestor(window).Transform(new Point()).X-all.TransformToAncestor(window).Transform(new Point()).X)<2,"Page and per-message checkbox columns align");
        Set("updatingComms",true);List.SelectedItem=firstRow;Set("updatingComms",false);Call("LoadCommunicationsItem",firstRow);
        Check(((FrameworkElement)window.FindName("CommsMessageHeader")).IsVisible&&((Button)window.FindName("CommsMessageAttachments")).IsVisible,"Selected email exposes anchored reply, forward and attachment controls");
        if(args.Length>1){
            window.Width=900;window.Height=740;window.UpdateLayout();Pump();
            var bitmap=new System.Windows.Media.Imaging.RenderTargetBitmap((int)window.ActualWidth,(int)window.ActualHeight,96,96,PixelFormats.Pbgra32);bitmap.Render(window);
            var encoder=new System.Windows.Media.Imaging.PngBitmapEncoder();encoder.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(bitmap));
            using(var file=System.IO.File.Create(args[1]))encoder.Save(file);
        }
        Call("StartForwardMail");Check(((TextBox)Get("commsSubject")).Text.StartsWith("Fw:")&&((TextBox)Get("commsDraft")).Text.Contains("Synthetic body"),"Forward draft retains the original subject and body");
        Check((string)Get("mailComposeMode")=="forward"&&(string)Get("replyId")=="p1-1","Forward references its original provider message");
        Load(a);
        var openRow=List.Items[0];Set("updatingComms",true);List.SelectedItem=openRow;Set("updatingComms",false);Call("LoadCommunicationsItem",openRow);
        Check(((Button)window.FindName("CommsMailDeleteSelected")).IsEnabled&&Convert.ToString(((Button)window.FindName("CommsMailDeleteSelected")).Content)=="Delete","Delete is enabled for the open email without checked boxes");
        Trash();Check(handler.Trashed.SequenceEqual(new[]{"p1-1"}),"Delete with no checked boxes trashes only the open email");handler.Trashed.Clear();Load(a);
        ClickRowNative(2,handler);SelectAll();Check(Selected.Count==50&&Selected.All(x=>x.StartsWith("p1-")),"Select all confined to current 50");
        Call("MoveMailboxPage",1);Check(List.Items.Count==50&&Id(List.Items[0])=="p2-1"&&Selected.Count==0,"Next page clears prior selection");Check(handler.Reads.Last().Contains(Uri.EscapeDataString(handler.Cursor)),"Opaque provider cursor URI escaped");
        SelectAll();Check(Selected.Count==50&&Selected.All(x=>x.StartsWith("p2-")),"Second page select all excludes page one");Call("MoveMailboxPage",-1);Check(Id(List.Items[0])=="p1-1"&&Selected.Count==0,"Previous history returns first page and clears selection");
        SelectAll();Load(b);Check(Selected.Count==0&&Id(List.Items[0])=="b-1","Account change clears selection");Load(a);Call("MoveMailboxPage",1);
        var pageBefore=List.Items.Cast<object>().Select(Id).ToArray();var path="connectors/accounts/synthetic-a/messages?folder=INBOX&limit=50";var cacheFile=(string)Invoke("CommunicationsCacheFile",path);
        if(System.IO.File.Exists(cacheFile))throw new Exception("Synthetic cache path unexpectedly exists");
        try{Call("RefreshCommunicationsCacheCore",path);Check(List.Items.Cast<object>().Select(Id).SequenceEqual(pageBefore),"Actual background page-one cache refresh cannot replace page two");}finally{if(System.IO.File.Exists(cacheFile))System.IO.File.Delete(cacheFile);}
        Call("StartMail",false);((TextBox)Get("commsTo")).Text="fixture@example.invalid";((TextBox)Get("commsSubject")).Text="Synthetic review";((TextBox)Get("commsDraft")).Text="Not sent";Invoke("ReviewCommunications");var review=Get("commsReview");Check(review!=null,"Native mail draft creates pending review");var reads=handler.Reads.Count;Call("MoveMailboxPage",-1);Check(ReferenceEquals(review,Get("commsReview"))&&handler.Reads.Count==reads&&Id(List.Items[0])=="p2-1","Pending reviewed email blocks paging");
        Call("SaveCommunicationsReview");Check(ReferenceEquals(review,Get("commsReview")),"Uncertain mail transport preserves the exact review");
        Call("SaveCommunicationsReview");Check(ReferenceEquals(review,Get("commsReview"))&&handler.MailOperations.Count==2&&handler.MailOperations[0]==handler.MailOperations[1],"Pending delivery conflict preserves the original operation and payload");
        Check(((TextBlock)Get("commsStatus")).Text.Contains("Check Sent"),"Connector code parsing exposes the unconfirmed-delivery instruction");
        Call("StartMail",false);Check(ReferenceEquals(review,Get("commsReview")),"New compose cannot replace a possibly-delivered request");
        Set("commsReview",null);Call("ResetCommunicationsDetail");
        ClickRow(0);ClickRow(1);handler.FailId="p2-2";Trash();
        Check(handler.Trashed.SequenceEqual(new[]{"p2-1","p2-2"}),"Trash subset contains only checked IDs on current page");Check(List.Items.Count==49&&!List.Items.Cast<object>().Any(x=>Id(x)=="p2-1"),"Confirmed trash removes only successful row");Check(Selected.SetEquals(new[]{"p2-2"}),"Partial failure retains only failed selection");Check(((TextBlock)Get("commsStatus")).Text.Contains("1 of 2 confirmed"),"Partial result status reports actual confirmed count");Check(((TextBlock)Get("commsBody")).Text.Contains("Not confirmed moved"),"Failed item shown in results");
        handler.FailId=null;Trash();Check(handler.Trashed.SequenceEqual(new[]{"p2-1","p2-2","p2-2"}),"Retry targets failed subset only");Check(Selected.Count==0&&List.Items.Count==48,"Successful retry clears selection and removes failed row");Check(((TextBlock)Get("commsStatus")).Text.Contains("1 of 1 confirmed"),"Successful retry status accurate");
        Load(a);handler.FailFolderCreate=true;((TextBox)window.FindName("CommsFolderName")).Text="Uncertain folder";Call("CreateMailFolder");
        var folderWrites=handler.FolderCreateAttempts;((TextBox)window.FindName("CommsFolderName")).Text="Different folder";Call("CreateMailFolder");
        Check(handler.FolderCreateAttempts==folderWrites&&((TextBox)window.FindName("CommsFolderName")).IsReadOnly,"Uncertain folder creation blocks changed request and repeated provider writes");
        Check(((TextBlock)Get("commsStatus")).Text.Contains("unconfirmed"),"Uncertain folder never reports saved or recoverable by blind retry");
        wt.GetField("closingWorkspace",F).SetValue(root,true);assistant.Close();window.Close();client.Dispose();app.Shutdown();Console.WriteLine("Native mailbox: "+checks+" checks passed through actual paging/checkbox/cache/review/trash handlers with synthetic HTTP only; no inbox changes or network sockets.");return 0;
    }
}
