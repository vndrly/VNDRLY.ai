using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;

internal class WorkHubRequestException:Exception { internal HttpStatusCode Status; internal WorkHubRequestException(HttpStatusCode status){Status=status;} }
internal sealed class WorkHubApi {
 internal Func<string,Task<Dictionary<string,object>>> Read;
 internal Func<string,object,Task<Dictionary<string,object>>> Send;
 internal Task<Dictionary<string,object>> CommunicationsRead(string path){return Read(path);}
 internal Task<Dictionary<string,object>> CommunicationsSend(string path,object body){return Send(path,body);}
 internal static object Get(Dictionary<string,object> row,string key){object value;return row!=null&&row.TryGetValue(key,out value)?value:null;}
 internal static string Text(Dictionary<string,object> row,string key){object value;return row!=null&&row.TryGetValue(key,out value)?Convert.ToString(value):"";}
}
internal sealed partial class WorkHubDesk {
 private sealed class CommsItem { public string Id,Title;public bool MailSelected,CanSelectMail,MailStarred,MailFlagged;public Dictionary<string,object> Fields=new Dictionary<string,object>();public CommsItem Account; }
 private readonly WorkHubApi api=new WorkHubApi();
 private readonly Dictionary<string,FrameworkElement> controls=new Dictionary<string,FrameworkElement>();
 private readonly Dictionary<string,Dictionary<string,object>> communicationsCache=new Dictionary<string,Dictionary<string,object>>();
 private object desktopSession=new object(),commsReview;
 private string commsMode="email";
 private bool busy,updatingComms;
 private ListBox commsList=new ListBox();private ComboBox commsAccount=new ComboBox();
 private TextBlock commsStatus=new TextBlock(),commsTitle=new TextBlock(),commsBody=new TextBlock();private Button newMail=new Button();
 private T Find<T>(string name) where T:FrameworkElement {return (T)controls[name];}
 private Task Run(Func<Task> operation){return operation();}
 private void Bind(string name,Func<Task> operation) { }
 private void PresentPendingReview() { }
 private void ResetCommunicationsDetail(){commsBody.Text="";}
 private void SetCommsItems(List<CommsItem> rows,string section){commsList.ItemsSource=rows;}
 private static string Mailbox(CommsItem account){return "connectors/accounts/"+Uri.EscapeDataString(account.Id);}
 private static string MailSearchPath(CommsItem account,bool urgent){return Mailbox(account)+"/messages?folder=INBOX&limit=50";}
 private static IEnumerable<CommsItem> MailRows(CommsItem account,Dictionary<string,object> response){return ((string[])response["items"]).Select(id=>new CommsItem{Id=id,Title="Message "+id,Account=account,Fields=new Dictionary<string,object>{{"id",id},{"starred",false}}});}
 private string CommunicationsCacheFile(string path){throw new Exception("The synthetic test must not touch disk.");}
 private static Dictionary<string,object> Page(string next,params string[] ids){return new Dictionary<string,object>{{"items",ids},{"next",next}};}
 static int checks;
 static void Check(bool value,string name){checks++;if(!value)throw new Exception(name);}
 [STAThread] static int Main(){try{
  var desk=new WorkHubDesk();
  foreach(var name in new[]{"CommsMailPrevious","CommsMailNext","CommsMailDeleteSelected"})desk.controls[name]=new Button();
  desk.controls["CommsMailPage"]=new TextBlock();desk.controls["CommsMailSelectAll"]=new CheckBox();desk.controls["CommsMailPager"]=new StackPanel();
  desk.controls["CommsMailSearch"]=new TextBox();desk.controls["CommsMailSearchButton"]=new Button();desk.controls["CommsMailSort"]=new Button();desk.controls["CommsMailCounts"]=new TextBlock();
  desk.InitializeMailboxPaging();desk.InitializeInboxTools();
  var account=new CommsItem{Id="account-a",Title="Synthetic mailbox",Fields=new Dictionary<string,object>{{"provider","gmail"}}};desk.commsAccount.Items.Add(account);desk.commsAccount.SelectedItem=account;
  var reads=new List<string>();
  desk.api.Read=path=>{if(path.EndsWith("/inbox-summary"))return Task.FromResult(new Dictionary<string,object>{{"total",100},{"unread",7}});reads.Add(path);return Task.FromResult(path.Contains("cursor=")?Page(null,"third"):Page("opaque+/==?&","first","second"));};
  desk.LoadMailboxPage(account,0).GetAwaiter().GetResult();
  Check(reads[0].Contains("limit=50")&&reads[0].EndsWith("sort=newest"),"First read requests exactly fifty.");
  Check(desk.mailboxSelectAll.Visibility==Visibility.Visible&&desk.commsList.Items.Count==2,"Single mailbox exposes current-page selection.");
  Check(desk.mailboxPageLabel.Text.Contains("2 messages")&&desk.mailboxPageLabel.Text.Contains("Page 1"),"Pager shows actual count and page number.");
  desk.mailboxPage.SelectAll(true);desk.MoveMailboxPage(1).GetAwaiter().GetResult();
  Check(reads[1].EndsWith("cursor=opaque%2B%2F%3D%3D%3F%26"),"Next uses encoded opaque cursor without interpretation.");
  Check(desk.mailboxPage.Page==2&&desk.mailboxPage.Selected.Count==0&&desk.commsList.Items.Count==1,"Next clears selection and renders only next page.");
  desk.MoveMailboxPage(-1).GetAwaiter().GetResult();Check(!reads[2].Contains("cursor=")&&desk.mailboxPage.Page==1,"Previous restores first-page cursor.");
  desk.mailboxPage.SelectAll(true);var writes=new List<string>();var bodies=new List<string>();
  desk.api.Send=(path,body)=>{writes.Add(path);bodies.Add(Convert.ToString(body.GetType().GetProperty("action").GetValue(body,null)));if(path.Contains("/second/"))throw new WorkHubRequestException(HttpStatusCode.ServiceUnavailable);return Task.FromResult(new Dictionary<string,object>{{"id","saved"}});};
  desk.TrashSelectedMailboxMessages().GetAwaiter().GetResult();
  Check(writes.Count==2&&bodies.All(body=>body=="trash"),"Bulk action invokes only recoverable trash once per selected message.");
  Check(desk.commsList.Items.Count==1&&desk.mailboxPage.Selected.SetEquals(new[]{"second"}),"Partial failure retains failed selection, removes only confirmed success.");
  Check(desk.commsStatus.Text.Contains("1 of 2 confirmed")&&desk.commsBody.Text.Contains("Not confirmed moved: Message second"),"Partial failure is explicitly reported per message.");
  desk.api.Send=(path,body)=>{writes.Add(path);return Task.FromResult(new Dictionary<string,object>{{"id","saved-second"}});};
  desk.TrashSelectedMailboxMessages().GetAwaiter().GetResult();Check(writes.Count==3&&writes[2].Contains("/second/"),"Retry sends only original failed operation.");
  desk.api.Read=path=>{
    if(path.EndsWith("/inbox-summary"))return Task.FromResult(new Dictionary<string,object>{{"total",1000},{"unread",125}});
    if(path.EndsWith("/messages/favorite"))return Task.FromResult(new Dictionary<string,object>{{"id","favorite"},{"starred",true}});
    reads.Add(path);return Task.FromResult(Page(null,"favorite"));
  };
  desk.LoadMailboxPage(account,0).GetAwaiter().GetResult();
  Check(desk.inboxCounts.Text.Contains("125 unread"),"Full inbox counts come from the summary endpoint rather than the current page.");
  desk.inboxSearch.Text="Sam & subject";desk.ApplyInboxSearch().GetAwaiter().GetResult();
  Check(reads.Last().Contains("q=Sam%20%26%20subject")&&desk.mailboxPage.Page==1,"Search is provider-wide and resets cursor history.");
  desk.ToggleInboxSort().GetAwaiter().GetResult();Check(reads.Last().Contains("sort=oldest"),"Sort requests provider-wide oldest ordering.");
  var frame=new System.Windows.Threading.DispatcherFrame();
  var exit=new System.Windows.Threading.DispatcherTimer{Interval=TimeSpan.FromMilliseconds(650)};
  exit.Tick+=(sender,args)=>{exit.Stop();frame.Continue=false;};
  desk.inboxSearch.Text="typed filter";exit.Start();System.Windows.Threading.Dispatcher.PushFrame(frame);
  Check(reads.Last().Contains("q=typed%20filter"),"Typing automatically filters through the 400ms debounce.");
  int beforeStale=reads.Count;var currentSession=desk.desktopSession;
  desk.inboxSearch.Text="stale queued search";desk.desktopSession=new object();
  frame=new System.Windows.Threading.DispatcherFrame();exit.Start();System.Windows.Threading.Dispatcher.PushFrame(frame);
  Check(reads.Count==beforeStale,"Queued search from an old session cannot request a new session's mailbox.");desk.desktopSession=currentSession;
  var favorite=desk.commsList.Items.OfType<CommsItem>().Single();var star=new System.Windows.Controls.Primitives.ToggleButton{IsChecked=true,DataContext=favorite};
  string favoriteAction=null;desk.api.Send=(path,body)=>{favoriteAction=Convert.ToString(body.GetType().GetProperty("action").GetValue(body,null));return Task.FromResult(new Dictionary<string,object>());};
  desk.SetInboxFavorite(favorite,star).GetAwaiter().GetResult();
  Check(favoriteAction=="star"&&favorite.MailStarred&&desk.commsStatus.Text=="Favorite saved.","Favorite requires matching normalized readback before confirming save.");
  desk.api.Read=path=>Task.FromResult(new Dictionary<string,object>{{"id","favorite"},{"starred",true}});star.IsChecked=false;
  desk.SetInboxFavorite(favorite,star).GetAwaiter().GetResult();
  Check(favorite.MailStarred&&star.IsChecked==true&&desk.commsStatus.Text.Contains("not confirmed"),"Failed verification restores prior favorite state and never claims success.");
  int readbacksAfterSwitch=0;var starSession=desk.desktopSession;star.IsChecked=false;
  desk.api.Send=(path,body)=>{desk.desktopSession=new object();return Task.FromResult(new Dictionary<string,object>());};
  desk.api.Read=path=>{readbacksAfterSwitch++;return Task.FromResult(new Dictionary<string,object>());};
  desk.SetInboxFavorite(favorite,star).GetAwaiter().GetResult();
  Check(readbacksAfterSwitch==0,"Session switch after favorite write blocks old-account readback under the new session.");desk.desktopSession=starSession;
  desk.api.Read=path=>{desk.desktopSession=new object();return Task.FromResult(Page(null,"foreign"));};
  desk.LoadMailboxPage(account,0).GetAwaiter().GetResult();Check(desk.commsList.Items.Count==0,"Stale session response cannot populate a new session.");
  desk.ResetMailboxPaging();Check(desk.mailboxPager.Visibility==Visibility.Collapsed&&desk.mailboxDelete.Visibility==Visibility.Collapsed,"Merged Important view has no invented paging or cross-account bulk delete.");
  Console.WriteLine("Mailbox WPF/mock transport integration: "+checks+" checks passed; no HTTP or deletes.");return 0;
 }catch(Exception error){Console.Error.WriteLine(error);return 1;}}
}
