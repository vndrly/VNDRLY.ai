using System;
using System.Collections.Generic;
using System.IO;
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
using System.Windows.Threading;

internal sealed class ConversationTransport:HttpMessageHandler
{
 internal readonly Dictionary<string,object> Session=new Dictionary<string,object>{{"userId",1900000001},{"activeMembershipId",1900000002},{"vendorId",1900000003},{"partnerId",0},{"role","synthetic-conversation-"+Guid.NewGuid().ToString("N")}};
 internal const string First="10000000-0000-4000-8000-000000000001",Second="10000000-0000-4000-8000-000000000002",Created="10000000-0000-4000-8000-000000000003",Channel="10000000-0000-4000-8000-000000000004";
 internal readonly List<Dictionary<string,object>> Channels=new List<Dictionary<string,object>>();
 internal readonly List<string> Submissions=new List<string>();internal string Creation;internal int Deletes,Invites,Shares;internal bool LoseReply;
 internal ConversationTransport(){Channels.Add(Row(First,"Ada","chat"));Channels.Add(Row(Second,"Bo","chat"));Channels.Add(Row(Channel,"Operations","organization"));}
 static Dictionary<string,object> Row(string id,string name,string kind){return new Dictionary<string,object>{{"id",id},{"name",name},{"contextKind",kind},{"contextId",id},{"ownerOrgType","vendor"},{"ownerOrgId",1900000003},{"createdById",1900000001},{"unreadCount",0}};}
 protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken cancel){
  var path=request.RequestUri.AbsolutePath;object result;var json=new JavaScriptSerializer();
  if(request.Method==HttpMethod.Get&&path=="/api/auth/me")result=Session;
  else if(request.Method==HttpMethod.Get&&path=="/api/work-hub/channels")result=new{items=Channels};
  else if(request.Method==HttpMethod.Get&&path=="/api/work-hub/people")result=new{items=new[]{new{id=1900000011,displayName="Ada",email="ada@example.invalid"},new{id=1900000012,displayName="Bo",email="bo@example.invalid"}}};
  else if(request.Method==HttpMethod.Get&&path=="/api/work-hub/library/options")result=new{people=new[]{new{userId=1900000013,name="Casey",email="casey@example.invalid"}},positions=new[]{new{id="account:admin",label="Admin",userIds=new[]{1900000013}}},groups=new[]{new{id="audience:all-hands",name="All Hands"}}};
  else if(request.Method==HttpMethod.Get&&path=="/api/work-hub/repository")result=new{folders=new object[0],creators=new[]{new{id=1900000011,name="Ada"}}};
  else if(request.Method==HttpMethod.Get&&path=="/api/work-hub/file-library")result=new[]{new{id="20000000-0000-4000-8000-000000000001",createdBy=1900000011,createdAt="2026-12-06T12:00:00Z",data=new{name="Synthetic document.pdf",scope="company",state="active",folderId="",currentFileId="file"}}};
  else if(request.Method==HttpMethod.Post&&path=="/api/work-hub/file-library/share-to-channel"){Shares++;result=new{resource=new{id="synthetic-reference"}};}
  else if(request.Method.Method=="PATCH"&&path.EndsWith("/chat-participants")){Invites++;result=new{saved=true};}
  else if(request.Method==HttpMethod.Get&&path.EndsWith("/member-access"))result=new{canManage=true};
  else if(request.Method==HttpMethod.Get&&path.EndsWith("/members"))result=new{items=new[]{new{userId=1900000011,displayName="Ada"},new{userId=1900000012,displayName="Bo"}}};
  else if(request.Method==HttpMethod.Get&&path.EndsWith("/messages"))result=new{items=new[]{new{authorUserId=1900000011,authorName="Ada",kind="text",body="Synthetic incoming message",createdAt="2026-12-06T12:00:00Z"}}};
  else if(request.Method==HttpMethod.Post&&path.EndsWith("/start-chat")){
   Creation=await request.Content.ReadAsStringAsync();var body=json.Deserialize<Dictionary<string,object>>(Creation);
   var row=Row(Created,string.IsNullOrWhiteSpace(Convert.ToString(body["name"]))?"Ada, Bo":Convert.ToString(body["name"]),"chat");Channels.Add(row);result=new{channel=row};
  }else if(request.Method==HttpMethod.Post&&path.EndsWith("/messages")){
   var body=await request.Content.ReadAsStringAsync();Submissions.Add(body);if(LoseReply)throw new HttpRequestException("Synthetic lost response; no network.");
   result=new{operationId=Convert.ToString(json.Deserialize<Dictionary<string,object>>(body)["operationId"])};
  }else if(request.Method.Method=="PATCH"){
   var body=json.Deserialize<Dictionary<string,object>>(await request.Content.ReadAsStringAsync());var row=Channels.Single(c=>path.EndsWith("/"+c["id"]));
   if(Convert.ToString(row["name"])!=Convert.ToString(body["expectedName"]))throw new Exception("Lost rename concurrency guard.");row["name"]=body["name"];result=new{channel=row};
  }else if(request.Method==HttpMethod.Delete){Deletes++;Channels.RemoveAll(c=>path.EndsWith("/"+c["id"]));result=new{deleted=true};}
  else throw new Exception("Unexpected synthetic request: "+request.Method+" "+path);
  return new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent(json.Serialize(result),Encoding.UTF8,"application/json")};
 }
}

internal static class ConversationManagementIntegrationTests
{
 static readonly BindingFlags F=BindingFlags.Instance|BindingFlags.NonPublic;static Type type;static object desk;static Window window;static int checks;
 static object Get(string key){return type.GetField(key,F).GetValue(desk);}static void Set(string key,object value){type.GetField(key,F).SetValue(desk,value);}
 static void Pump(){var frame=new DispatcherFrame();Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.Background,new Action(()=>frame.Continue=false));Dispatcher.PushFrame(frame);}
 static void Wait(Task task){var until=DateTime.UtcNow.AddSeconds(8);while(!task.IsCompleted){if(DateTime.UtcNow>until)throw new Exception("Synthetic UI timeout");Pump();}task.GetAwaiter().GetResult();}
 static void Call(string name,params object[] args){var task=type.GetMethod(name,F).Invoke(desk,args) as Task;if(task!=null)Wait(task);}
 static void Click(Button button){typeof(Button).GetMethod("OnClick",F).Invoke(button,null);var until=DateTime.UtcNow.AddSeconds(8);do{Pump();if(DateTime.UtcNow>until)throw new Exception("Synthetic click timeout");}while((bool)Get("busy"));}
 static Button ButtonIn(Panel panel,string text){return panel.Children.OfType<Button>().Single(b=>Convert.ToString(b.Content)==text);}
 static string Id(object item){return Convert.ToString(item.GetType().GetProperty("Id").GetValue(item,null));}
 static object Select(string id){var list=(ListBox)Get("commsList");var item=list.Items.Cast<object>().Single(row=>Id(row)==id);Set("updatingComms",true);list.SelectedItem=item;Set("updatingComms",false);Call("LoadCommunicationsItem",item);return item;}
 static void Check(bool pass,string message){checks++;if(!pass)throw new Exception(message);}
 [STAThread]static int Main(string[] args){Application app=null;object root=null,side=null;Type widget=null;HttpClient client=null;
  try{
   app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(Dispatcher.CurrentDispatcher));
   var assembly=Assembly.LoadFrom(args[0]);widget=assembly.GetType("GlassWidget");root=Activator.CreateInstance(widget,F,null,new object[]{false},null);side=Activator.CreateInstance(widget,F,null,new object[]{true},null);
   window=(Window)widget.GetField("window",F).GetValue(root);var assistant=(Window)widget.GetField("window",F).GetValue(side);type=assembly.GetType("WorkHubDesk");
   desk=Activator.CreateInstance(type,new object[]{window,assistant,(Action)Delegate.CreateDelegate(typeof(Action),root,widget.GetMethod("ShowAssistant",F)),(Action)Delegate.CreateDelegate(typeof(Action),root,widget.GetMethod("HideAssistant",F)),root});
   window.Loaded-=(RoutedEventHandler)Delegate.CreateDelegate(typeof(RoutedEventHandler),desk,type.GetMethod("RestoreLastSignIn",F));
   var api=Get("api");var transport=new ConversationTransport();client=new HttpClient(transport){BaseAddress=new Uri("https://synthetic.invalid")};((HttpClient)api.GetType().GetField("client",F).GetValue(api)).Dispose();api.GetType().GetField("client",F).SetValue(api,client);api.GetType().GetField("token",F).SetValue(api,"synthetic-only");
   Set("desktopSession",transport.Session);Set("communicationsCacheSession",transport.Session);((FrameworkElement)Get("authScroll")).Visibility=Visibility.Collapsed;window.Show();((FrameworkElement)Get("calendarPanel")).Visibility=Visibility.Visible;
   Call("OpenCommunications","chats",false);Check(((TextBlock)window.FindName("CommsConversationCount")).Text=="Chats (2)","Chat count label.");
   Pump();Check(((TextBlock)window.FindName("CommsRecipients")).Text=="Ada, Bo","Recipients render beneath the native title.");
   var selectedRow=((ListBox)Get("commsList")).SelectedItem;Check(Convert.ToString(selectedRow.GetType().GetProperty("Subheading").GetValue(selectedRow,null))=="Ada","Latest poster appears beneath the chat title.");
   Check(Convert.ToString(selectedRow.GetType().GetProperty("ConversationUnreadText").GetValue(selectedRow,null))=="0 unread","Unread count has a separate title-row binding.");
   Select(ConversationTransport.Second);Call("OpenCommunications","chats",false);Check(Id(((ListBox)Get("commsList")).SelectedItem)==ConversationTransport.Second,"Last viewed chat restores, rather than the first chat.");
   var draft=(TextBox)Get("commsDraft");draft.Text="Synthetic submit";transport.LoseReply=true;Click((Button)Get("reviewComms"));
   Check(transport.Submissions.Count==1&&Get("commsReview")==null&&((Button)Get("confirmComms")).Visibility==Visibility.Collapsed,"One Submit posts directly with no review screen.");
   transport.LoseReply=false;Click((Button)Get("reviewComms"));Check(transport.Submissions.Count==2&&transport.Submissions.Distinct().Count()==1,"Uncertain Submit retry reuses the exact message and operation.");
   Call("RenameSelectedConversation");var editor=(Panel)Get("conversationNameEditor");editor.Children.OfType<TextBox>().Single().Text="Dispatch chat";Click(ButtonIn(editor.Children.OfType<WrapPanel>().Single(),"Save"));
   Check(((TextBlock)Get("commsTitle")).Text=="Dispatch chat"&&((ListBox)Get("commsList")).Items.Cast<object>().Any(i=>Convert.ToString(i.GetType().GetProperty("Title").GetValue(i,null))=="Dispatch chat"),"Renaming updates header and list from the saved response.");
   Click((Button)window.FindName("CommsNewChat"));var form=((StackPanel)Get("commsMessages")).Children.OfType<StackPanel>().Single();
   var people=(Panel)form.Children.OfType<ScrollViewer>().Single().Content;foreach(var person in people.Children.OfType<CheckBox>())person.IsChecked=true;
   Click(ButtonIn(form,"Start new chat"));var created=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(transport.Creation);
   Check(((System.Collections.ArrayList)created["participantUserIds"]).Count==2&&Convert.ToString(created["name"])=="","People picker submits selected group members and leaves an optional name blank.");
   Check(Id(((ListBox)Get("commsList")).SelectedItem)==ConversationTransport.Created&&((TextBlock)Get("commsTitle")).Text=="Ada, Bo","New chat opens with the server's recipient-derived title.");
   Call("OpenNativeConversationPeople");var participantPanel=(StackPanel)Get("commsChoices");var pickerPanel=participantPanel.Children.OfType<StackPanel>().Single();var sections=pickerPanel.Children.OfType<StackPanel>().ToArray();
   Check(sections.Length==3&&sections.SelectMany(section=>section.Children.OfType<CheckBox>()).Count()==3,"Participants picker shows Individuals, Roles, Groups below current members");
   sections[1].Children.OfType<CheckBox>().Single().IsChecked=true;Click(ButtonIn(participantPanel,"Invite participants"));Check(transport.Invites==1,"Role selection submits participant IDs through existing chat API");
   Call("OpenNativeConversationLibrary");var library=(StackPanel)((Border)((StackPanel)Get("commsChoices")).Children[0]).Child;Check(library.Children.OfType<DockPanel>().Single().Children.OfType<Button>().Single().Content.ToString().Contains("Add file to Library"),"Library has right-aligned upload action");
   var table=library.Children.OfType<StackPanel>().Single();var fileCard=table.Children.OfType<Border>().Single();var fileCheck=((StackPanel)fileCard.Child).Children.OfType<CheckBox>().Single();Check(fileCheck.Content.ToString()=="Synthetic document.pdf","Company library exposes branded filename selection");fileCheck.IsChecked=true;Click(ButtonIn(library,"Add to chat"));Check(transport.Shares==1&&!fileCheck.IsChecked.Value,"Selected library files attach to the chat and clear after success");
   Call("LoadCommunicationsItem",((ListBox)Get("commsList")).SelectedItem);
   Click((Button)window.FindName("CommsDeleteChat"));Check(transport.Deletes==0,"Delete requires checked conversations.");
   var selectedDelete=((ListBox)Get("commsList")).SelectedItem;selectedDelete.GetType().GetProperty("MailSelected").SetValue(selectedDelete,true,null);
   Click((Button)window.FindName("CommsDeleteChat"));Check(transport.Deletes==1,"Delete removes the checked synthetic chat directly.");
   Call("OpenCommunications","channels",false);Call("RenameSelectedConversation");editor=(Panel)Get("conversationNameEditor");editor.Children.OfType<TextBox>().Single().Text="Site operations";Click(ButtonIn(editor.Children.OfType<WrapPanel>().Single(),"Save"));Check(((TextBlock)Get("commsTitle")).Text=="Site operations","Channel heading supports the same rename mechanic.");
   draft.Text="Synthetic channel message";var before=transport.Submissions.Count;Click((Button)Get("reviewComms"));Check(transport.Submissions.Count==before+1&&Get("commsReview")==null,"Channels also submit without review.");
   var bubble=type.GetMethod("BuildCommsMessageBubble",BindingFlags.Static|BindingFlags.NonPublic);
   foreach(var width in new[]{220.0,354.0,700.0})foreach(var mine in new[]{false,true}){
    var row=new Dictionary<string,object>{{"authorUserId",mine?1900000001:9},{"authorName","Synthetic"},{"body",new string('x',900)},{"kind","text"}};
    var line=(Grid)bubble.Invoke(null,new object[]{row,1900000001});line.Measure(new Size(width,double.PositiveInfinity));line.Arrange(new Rect(0,0,width,line.DesiredSize.Height));line.UpdateLayout();var card=(Border)line.Children[0];
    Check(Math.Abs(card.ActualWidth-width*.8)<1,"Both message bubbles occupy 80% of the padded pane.");Check(Math.Abs(card.TranslatePoint(new Point(),line).X-(mine?width*.2:0))<1,"Opposite side has a 20% indent.");
    var text=(TextBlock)((StackPanel)card.Child).Children[1];Check(text.ActualWidth<=card.ActualWidth-24&&text.ActualHeight>=text.DesiredSize.Height,"Long text wraps inside bubble padding without clipping.");
   }
   Console.WriteLine("Conversation UI: "+checks+" checks passed with fake HTTP only; no real chats, messages, renames or deletions.");return 0;
  }catch(Exception error){Console.Error.WriteLine(error);return 1;}
  finally{if(root!=null&&widget!=null)widget.GetField("closingWorkspace",F).SetValue(root,true);if(side!=null)((Window)widget.GetField("window",F).GetValue(side)).Close();if(window!=null)window.Close();if(client!=null)client.Dispose();if(app!=null)app.Shutdown();}
 }
}
