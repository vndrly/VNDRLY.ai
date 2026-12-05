// Compile this isolated harness together with app/AskVNavigationIntent.cs, not
// with the whole application or other installer test entry points:
// csc /r:System.Web.Extensions.dll /r:System.Net.Http.dll /out:InspectAskVRoutingTests.exe app\AskVNavigationIntent.cs installer\InspectAskVRoutingTests.cs
// No API/provider credentials, database, WPF, voice capture or installed app.
// The API stub throws if a deterministic routing case attempts network setup.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
internal sealed class CalendarRange { internal string View="Month"; internal DateTime Anchor=DateTime.Today; }
internal sealed class WorkHubApi {
 internal Task<Dictionary<string,object>> BeginAskVNavigation(CancellationToken cancel) { throw new NotSupportedException(); }
 internal static object Get(Dictionary<string,object> d,string k) { object v;return d!=null&&d.TryGetValue(k,out v)?v:null; }
 internal static string Text(Dictionary<string,object> d,string k) { return Convert.ToString(Get(d,k))??""; }
 internal static IEnumerable<Dictionary<string,object>> Rows(Dictionary<string,object> d,string k) { var a=Get(d,k) as System.Collections.IEnumerable;return a==null?Enumerable.Empty<Dictionary<string,object>>():a.Cast<object>().OfType<Dictionary<string,object>>(); }
}
internal class InspectAskVRoutingTests {
 static int failures;
 static AskVNavigationIntent Guard(string request,AskVNavigationIntent intent) { return AskVNavigationIntent.GuardRequest(request,intent); }
 static AskVNavigationIntent Intent(string action,string target="",string choice="") { var j=new JavaScriptSerializer();return AskVNavigationIntent.ReadCompleted(j.DeserializeObject(j.Serialize(new {response=new {status="completed",output=new[]{new {type="function_call",name="route_vwin_request",arguments=j.Serialize(new{action,target,choice})}}}})) as Dictionary<string,object>,j); }
 static void Check(string request,string raw,string expected,string target="") { var actual=Guard(request,Intent(raw,target));bool pass=actual!=null&&actual.Action==expected&&(expected!="live"||actual.Target.Length==0);var direct=AskVNavigationIntent.GuardRequest(request,null);if(direct!=null){var resolved=AskVNavigationIntent.Resolve(null,request,new CalendarRange()).GetAwaiter().GetResult();pass=pass&&resolved!=null&&resolved.Action==direct.Action&&resolved.Target==direct.Target;}if(!pass)failures++;Console.WriteLine((pass?"PASS ":"FAIL ")+request+" => "+(actual==null?"null":actual.Action)+" expected "+expected); }
 static int Main(string[] args) {
 if(args.Length>0) { var j=new JavaScriptSerializer();var data=j.DeserializeObject(args[0]) as Dictionary<string,object>;var action=WorkHubApi.Text(data,"action");var route=Guard(WorkHubApi.Text(data,"request"),action.Length==0?null:Intent(action,WorkHubApi.Text(data,"target"),WorkHubApi.Text(data,"choice")));Console.WriteLine(j.Serialize(route==null?null:new {action=route.Action,target=route.Target,choice=route.Choice}));return 0; }

 Check("Prepare a review to approve invoice 91001","review activate","live","invoice 91001");
 Check("Approve invoice 91001 for East Gate","confirm gate review","live");
 Check("Show unpaid invoices","workspace open","live","/admin/billing-payroll");
 Check("List outstanding balances","workspace open","live","/admin/billing-payroll");
 Check("Show my company account memberships","workspace open","live","/");
 Check("Show company access grants","workspace open","live","/");
 Check("Find files named pump report","workspace open","live","/work-hub/files");
 Check("Read my unread notifications","clarify","live");
 Check("Find the authorized drilling sites","site","live");
 Check("Find my upcoming meetings","comms live meetings","live");
 Check("Find unfilled shifts next week",null,"live");
 Check("Show my open work assignments","workspace open","live","/work-hub/managed-crews");
 Check("Show staff qualifications expiring soon","staffing open","live");
 Check("Open my chat with Alex","live","comms chats");
 Check("Activate invoice 91001","review activate","live");
 Check("Accept payment 91001","confirm gate review","live");
 Check("Check Synthetic Orchid out of Antelope Draw East Gate, station 11111111-1111-4111-8111-111111111111.","status","live");
 Check("Confirm my assignment to ticket900991 with note Ready for assignment.","clarify","live");
 Check("Set my first employee onboarding draft first name to Synthetic.","staffing open","live");
 Check("Record offline payment bookkeeping for approved ticket900991.",null,"live");
 Check("Explain authorized company records.","live","live",new string('x',350));
 Check("Open Tickets","workspace open","workspace open","/tickets");
 Check("Go to the onboarding page","workspace open","workspace open","/onboarding");
 Check("Open check-in screen","workspace open","workspace open","/gate");
 Check("Open Tickets and approve ticket900991","workspace open","live","/tickets");
 Check("Go to the onboarding page and set the first employee name","staffing open","live");
 Check("Open check-in screen and check Synthetic Orchid out","open","live");
 Check("Open File Library and find files named pump report","workspace open","live");
 Check("Which site do you mean?","clarify","clarify");
 Check("Show my email inbox","comms email","comms email");
 Check("Open File Library","workspace open","workspace open","/work-hub/files");
 Check("Open Inventory","workspace open","workspace open","/work-hub/assets");
 Check("Open Payroll","workspace open","workspace open","/admin/billing-payroll");
 Check("Open Gate Map","open","open");
 Check("Show live meetings","comms live meetings","comms live meetings");
 Check("Close East Gate","review close","review close","East Gate");
 Check("Confirm the gate review","confirm gate review","confirm gate review");
 Check("Show the employee roster","staffing open","staffing open");
 Check("Show tomorrow on my calendar","calendar day","calendar day","2026-12-06");
 var fixtureTarget="{\"action\":\"inspect\"}";
 var fixture=Intent("live",fixtureTarget,"fixture browser control");
#if VWIN_TEST
 bool fixturePass=fixture!=null&&fixture.Target==fixtureTarget&&fixture.Choice=="fixture browser control";
#else
 bool fixturePass=fixture!=null&&fixture.Target==""&&fixture.Choice=="";
#endif
 if(!fixturePass)failures++;Console.WriteLine((fixturePass?"PASS ":"FAIL ")+"Browser-control test payload stays confined to VWIN_TEST builds");
 Console.WriteLine("Failures: "+failures);return failures==0?0:1;
 }
}
