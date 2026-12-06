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
using System.Windows.Threading;

internal sealed class SyntheticMeetings : HttpMessageHandler
{
    internal readonly Dictionary<string,object> Session = new Dictionary<string,object> {
        {"userId",1},{"activeMembershipId",7},{"vendorId",10},{"partnerId",0},{"role","admin"} };
    internal string Mode;
    internal readonly List<string> Commands = new List<string>();
    internal readonly List<string> Routes = new List<string>();
    internal int SnapshotReads;
    private Dictionary<string,object> command;
    private readonly JavaScriptSerializer json = new JavaScriptSerializer();
    private const string Id = "8e1b846a-0d02-4ac8-a8bd-cd59d18e9376";
    internal void Reset(string mode) { Mode=mode; Commands.Clear(); SnapshotReads=0; command=null; }
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken cancel)
    {
        // This handler has no socket/forwarding implementation. Unexpected routes fail closed.
        var path=request.RequestUri.AbsolutePath; Routes.Add(request.Method+" "+path);
        object result=null;var status=HttpStatusCode.OK;
        if(path=="/api/auth/me")result=Session;
        else if(path=="/api/work-hub/people")result=new[]{new{id=2,displayName="Synthetic invitee",sameCompany=true},new{id=3,displayName="Other company",sameCompany=false}};
        else if(path=="/api/work-hub/calendar")result=new{meetings=new object[0]};
        else if(request.Method==HttpMethod.Post && (path=="/api/work-hub/meetings"||path=="/api/work-hub/live-meetings"))
        {
            var body=await request.Content.ReadAsStringAsync(); Commands.Add(body);command=json.DeserializeObject(body) as Dictionary<string,object>;
            if(Mode=="reject"){status=HttpStatusCode.Conflict;result=new{error="work_hub.scheduling_conflict"};}
            else result=new{operationId=command["operationId"],appliedAt="2026-12-05T20:00:00Z",replayed=Commands.Count>1,
                resource=path.EndsWith("live-meetings")?(object)new{meeting=Live(),notificationState="queued"}:new{meeting=new{id="737d5bfa-74b5-4fdb-a128-be59871bac02"},occurrence=new{id=Id}}};
        }
        else if(path=="/api/work-hub/calendar-response/"+Id+"/snapshot")
        {
            SnapshotReads++;
            if(Mode=="uncertain"&&SnapshotReads==1){status=HttpStatusCode.ServiceUnavailable;result=new{error="synthetic_read_failure"};}
            else {
                var p=(Dictionary<string,object>)command["payload"];
                var snapshot=new Dictionary<string,object>(p);snapshot.Remove("recordingAllowed");snapshot["occurrenceId"]=Id;snapshot["meetingId"]="737d5bfa-74b5-4fdb-a128-be59871bac02";
                snapshot["ownerType"]="vendor";snapshot["ownerId"]=10;snapshot["createdById"]=1;snapshot["status"]="scheduled";snapshot["participantUserIds"]=new[]{1,2};
                result=new{actorUserId=1,canManage=true,snapshot};
            }
        }
        else if(path=="/api/work-hub/live-meetings/"+Id)result=new{meeting=Live()};
        else if(path=="/api/work-hub/live-meetings")result=new{meetings=new[]{Live()}};
        else throw new InvalidOperationException("Unexpected synthetic route: "+request.Method+" "+path);
        return new HttpResponseMessage(status){Content=new StringContent(json.Serialize(result),Encoding.UTF8,"application/json")};
    }
    private object Live()
    {
        var p=command==null?new Dictionary<string,object>():command["payload"] as Dictionary<string,object>;
        return new{occurrenceId=Id,title=p.ContainsKey("title")?p["title"]:"Synthetic meeting",agenda=p.ContainsKey("agenda")?p["agenda"]:"",admissionMode="host_approval",status="live",canManage=true,hostName="Synthetic host",connectedCount=0};
    }
}

internal static class MeetingCreationIntegrationTests
{
    private static BindingFlags flags=BindingFlags.Instance|BindingFlags.NonPublic;
    private static Type deskType;
    private static object desk;
    private static int checks;
    private static object Get(string name){return deskType.GetField(name,flags).GetValue(desk);}
    private static void Set(string name,object value){deskType.GetField(name,flags).SetValue(desk,value);}
    private static void Check(bool value,string name){if(!value)throw new Exception(name);checks++;}
    private static void Call(string name,params object[] args)
    {
        var result=deskType.GetMethod(name,flags).Invoke(desk,args) as Task;
        if(result==null)return;
        while(!result.IsCompleted){var frame=new DispatcherFrame();Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.Background,new Action(()=>frame.Continue=false));Dispatcher.PushFrame(frame);}
        result.GetAwaiter().GetResult();
    }
    private static void Prepare(bool now)
    {
        Call("StartMeetingCreation",now);
        ((TextBox)Get("meetingCreationTitle")).Text="Synthetic integration meeting";
        ((TextBox)Get("meetingCreationAgenda")).Text="No real invitations or records";
        var people=(StackPanel)Get("meetingCreationPeople");
        Check(people.Children.Count==1,"Only current-company invitees shown");
        ((CheckBox)people.Children[0]).IsChecked=true;
        Call("ReviewMeetingCreation",now);
        Check(Get("meetingCreationAttempt")!=null,"Actual native form created review");
        Check(((TextBlock)Get("commsBody")).Text.Contains("Synthetic invitee"),"Exact invitee visible in review");
    }
    [STAThread] public static int Main(string[] args)
    {
        var app=new Application();app.ShutdownMode=ShutdownMode.OnExplicitShutdown;
        SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(Dispatcher.CurrentDispatcher));
        var assembly=Assembly.LoadFrom(args[0]);var widgetType=assembly.GetType("GlassWidget");
        var root=Activator.CreateInstance(widgetType,flags,null,new object[]{false},null);
        var side=Activator.CreateInstance(widgetType,flags,null,new object[]{true},null);
        var window=(Window)widgetType.GetField("window",flags).GetValue(root);
        var assistant=(Window)widgetType.GetField("window",flags).GetValue(side);
        var show=(Action)Delegate.CreateDelegate(typeof(Action),root,widgetType.GetMethod("ShowAssistant",flags));
        var hide=(Action)Delegate.CreateDelegate(typeof(Action),root,widgetType.GetMethod("HideAssistant",flags));
        deskType=assembly.GetType("WorkHubDesk");desk=Activator.CreateInstance(deskType,new object[]{window,assistant,show,hide,root});
        window.Loaded-=(RoutedEventHandler)Delegate.CreateDelegate(typeof(RoutedEventHandler),desk,deskType.GetMethod("RestoreLastSignIn",flags));
        var api=Get("api");var transport=new SyntheticMeetings();var client=new HttpClient(transport){BaseAddress=new Uri("https://synthetic.invalid")};
        ((HttpClient)api.GetType().GetField("client",flags).GetValue(api)).Dispose();
        api.GetType().GetField("client",flags).SetValue(api,client);api.GetType().GetField("token",flags).SetValue(api,"synthetic-only-token");
        Set("desktopSession",transport.Session);
        window.Show();window.UpdateLayout();
        ((FrameworkElement)Get("calendarPanel")).Visibility=Visibility.Visible;
        ((FrameworkElement)Get("communicationsPanel")).Visibility=Visibility.Visible;
        Set("commsMode","meetings");window.UpdateLayout();
        Check(((FrameworkElement)Get("communicationsPanel")).IsVisible,"Real native meeting panel visible");
        transport.Reset("success");Prepare(false);Call("SaveMeetingCreation");
        Check(Get("meetingCreationAttempt")==null,"Scheduled receipt plus actual snapshot clears attempt");
        Check(transport.Commands.Count==1&&transport.SnapshotReads==1,"Schedule uses real save and readback routes once");
        Check(((TextBlock)Get("commsStatus")).Text.Contains("Meeting saved"),"Scheduled saved state presented");
        transport.Reset("reject");Prepare(false);Call("SaveMeetingCreation");
        Check(Get("meetingCreationAttempt")==null,"Definitive rejected POST clears attempt");
        Check(((StackPanel)Get("commsChoices")).Children.Contains((UIElement)Get("meetingCreationForm")),"Rejected save returns editable original form");
        Check(((TextBox)Get("meetingCreationTitle")).Text=="Synthetic integration meeting","Rejected save retains entered details");
        transport.Reset("uncertain");Prepare(false);Call("SaveMeetingCreation");
        var pending=Get("meetingCreationAttempt");Check(pending!=null,"Failed readback retains attempt");
        Check((bool)pending.GetType().GetField("Attempted",flags|BindingFlags.Public).GetValue(pending),"Uncertain save marked attempted");
        Call("OpenCommunications","email",false);
        Check(ReferenceEquals(Get("meetingCreationAttempt"),pending)&&transport.Commands.Count==1,"Navigation preserves pending meeting without redispatch");
        Call("SaveMeetingCreation");
        Check(transport.Commands.Count==2&&transport.Commands[0]==transport.Commands[1],"Readback retry sends identical frozen payload and operation ID");
        Check(Get("meetingCreationAttempt")==null&&transport.SnapshotReads==2,"Replay confirmed by successful readback");
        transport.Reset("success");Prepare(true);Call("SaveMeetingCreation");
        Check(Get("meetingCreationAttempt")==null&&transport.Commands.Count==1,"Start-now save and live-room readback confirmed");
        Check(((TextBlock)Get("commsStatus")).Text.Contains("Meeting started"),"Started room state presented");
        widgetType.GetField("closingWorkspace",flags).SetValue(root,true);assistant.Close();window.Close();client.Dispose();app.Shutdown();
        Console.WriteLine("Native meetings: "+checks+" integration checks passed using actual staged form/review/save/readback handlers and fake HTTP only; no sockets or database writes.");return 0;
    }
}
