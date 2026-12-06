// Isolated STA harness: compile with the real app/StaffingDesk.cs and WPF references.
// Transport is synthetic and never opens a network connection or sends an invitation.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
internal sealed class AskVNavigationIntent { internal string Action, Target = "", Choice = ""; }
internal sealed class WorkHubRequestException : Exception { internal string Code; internal HttpStatusCode Status; internal WorkHubRequestException(HttpStatusCode status, string code = null) { Status = status; Code = code; } }
internal sealed class WorkHubApi {
 internal Dictionary<string,object> Current = Row("userId", 7, "vendorId", 5, "role", "vendor", "activeMembershipId", 9);
 internal Dictionary<string,object> Person, Access;
 internal List<string> Writes = new List<string>();
 internal bool Denied, FailAccess, Mismatch, Unknown, Stale;
 internal Dictionary<string,object> ManagedWorker; internal bool ManagedUnknown, ManagedUnknownBeforeWrite;
 internal Dictionary<string,object> Receipt; internal string OriginalBody;
 internal TaskCompletionSource<bool> Hold;
 internal static Dictionary<string,object> Row(params object[] values) { var row=new Dictionary<string,object>(); for(int i=0;i<values.Length;i+=2)row[(string)values[i]]=values[i+1];return row; }
 internal static object Get(Dictionary<string,object> d,string k) { object value;return d!=null&&d.TryGetValue(k,out value)?value:null; }
 internal static string Text(Dictionary<string,object> d,string k) { return Convert.ToString(Get(d,k))??""; }
 internal static int Number(Dictionary<string,object> d,string k) { int value;return int.TryParse(Text(d,k),out value)?value:0; }
 internal static IEnumerable<Dictionary<string,object>> Rows(Dictionary<string,object> d,string k) { var rows=Get(d,k) as System.Collections.IEnumerable;return rows==null?Enumerable.Empty<Dictionary<string,object>>():rows.Cast<object>().OfType<Dictionary<string,object>>(); }
 internal Task<Dictionary<string,object>> Session() { return Task.FromResult(new Dictionary<string,object>(Current)); }
 internal Task<Dictionary<string,object>> PeopleAccess(int vendor) { if(Denied)throw new WorkHubRequestException(HttpStatusCode.Forbidden);return Task.FromResult(Row("people", Access==null?new object[0]:new object[]{Access}, "eligibleSites",new object[0])); }
 internal Task<Dictionary<string,object>> StaffingRead(string path) {
  if(path.EndsWith("managed-subcontractors"))return Task.FromResult(Row("items",new[]{Row("id","synthetic-contractor","name","Synthetic Contractor","status","managed","workers",ManagedWorker==null?new object[0]:new object[]{ManagedWorker})},"sites",new[]{Row("id",41,"name","Synthetic Gate")}));
  if(path.Contains("staff-profile-actions?operationId="))return Task.FromResult(Receipt==null?Row("status","not_recorded"):Row("status","committed","result",Receipt));
  if(path.Contains("staff-profile-actions?profileId=")){if(Denied)throw new WorkHubRequestException(HttpStatusCode.Forbidden);return Task.FromResult(Row("ok",true,"vendorId",5,"profileId",Person==null?null:(object)81,"profile",Person,"access",Access,"fingerprint","synthetic-baseline"));}
  if(path.EndsWith("people-access"))return PeopleAccess(5);
  if(path.StartsWith("vendor-contacts"))return Task.FromResult(Row("items",Person==null?new object[0]:new object[]{Person}));
  return Task.FromResult(Row("items",new object[0],"members",new object[0],"categories",new[]{"gate","field","fleet"}));
 }
 internal async Task<Dictionary<string,object>> StaffingSave(string path,object body,HttpMethod method) {
  Writes.Add(method.Method+" "+path);
  if(Hold!=null) await Hold.Task;
  var json=new JavaScriptSerializer();var payload=json.DeserializeObject(json.Serialize(body)) as Dictionary<string,object>;
  if(path.Contains("managed-subcontractors/") && path.Contains("/workers")) {
   if(ManagedUnknownBeforeWrite){ManagedUnknownBeforeWrite=false;throw new HttpRequestException("Synthetic unknown request result");}
   ManagedWorker=new Dictionary<string,object>(payload);ManagedWorker["id"]="synthetic-worker";ManagedWorker["status"]="active";
   if(ManagedUnknown){ManagedUnknown=false;throw new HttpRequestException("Synthetic contractor response lost");}
   return ManagedWorker;
  }
  if(path.EndsWith("staff-profile-actions")) {
   if(Denied)throw new WorkHubRequestException(HttpStatusCode.Forbidden);
   if(Stale){Stale=false;throw new WorkHubRequestException(HttpStatusCode.Conflict,"staff_profile.stale_review_read_again");}
   var encoded=json.Serialize(payload);
   if(OriginalBody!=null && OriginalBody!=encoded)throw new Exception("Original operation body changed");
   OriginalBody=encoded;
   if(FailAccess){FailAccess=false;throw new WorkHubRequestException(HttpStatusCode.Forbidden);}
   Person=new Dictionary<string,object>(Get(payload,"profile") as Dictionary<string,object>); Person["id"]=81;Person["vendorId"]=5;
   var a=Get(payload,"access") as Dictionary<string,object>;Access=Row("vendorPeopleId",81,"isAdmin",false,"operationalRoles",Get(a,"operationalRoles"),"siteLocationIds",Get(a,"siteLocationIds"));
   Receipt=Row("ok",true,"status","committed","profileId",81,"operationId",Text(payload,"operationId"));
   if(Mismatch)Person["email"]="mismatch@example.test";
   if(Unknown){Unknown=false;throw new HttpRequestException("Synthetic lost response after atomic commit");}
   return Receipt;
  }
  if(method==HttpMethod.Put) {
   if(FailAccess){FailAccess=false;throw new WorkHubRequestException(HttpStatusCode.Forbidden);}
   Access=Row("vendorPeopleId",81,"isAdmin",false,"operationalRoles",Get(payload,"operationalRoles"),"siteLocationIds",Get(payload,"siteLocationIds"));
   return Access;
  }
  Person=new Dictionary<string,object>(payload);Person["id"]=81;Person["vendorId"]=5;
  if(Mismatch)Person["email"]="mismatch@example.test";
  return Person;
 }
}
internal sealed partial class WorkHubDesk {
 private WorkHubApi api=new WorkHubApi(); private Dictionary<string,object> desktopSession;
 private bool closed; private Grid calendarPanel=new Grid();
 private TextBlock deskTitle=new TextBlock(),deskStatus=new TextBlock(),companyName=new TextBlock{Text="Synthetic Company"};
 private static bool SameCompany(Dictionary<string,object> a,Dictionary<string,object> b){return new[]{"userId","vendorId","activeMembershipId","role"}.All(k=>Equals(WorkHubApi.Get(a,k),WorkHubApi.Get(b,k)));}
 private static string GateWords(string value){return (value??"").Trim().ToLowerInvariant();}
 private void UpdateWorkspaceShortcuts(){} private async Task Run(Func<Task> action){await action();}
 private static int failures;
 private static void Check(bool pass,string name){Console.WriteLine((pass?"PASS ":"FAIL ")+name);if(!pass)failures++;}
 private static WorkHubDesk Desk(bool restart=false){if(!restart)Environment.SetEnvironmentVariable("VWIN_TEST_STAFF_DIRECTORY",System.IO.Path.Combine(System.IO.Path.GetTempPath(),"VwinStaffFixture-"+Guid.NewGuid().ToString("N")));var desk=new WorkHubDesk();desk.desktopSession=new Dictionary<string,object>(desk.api.Current);desk.InitializeStaffing();desk.staffingVendor=5;desk.staffingCanEdit=true;desk.staffingSurface.Visibility=Visibility.Visible;return desk;}
 private async Task<string> Intent(string action,string target="",string choice=""){return await ExecuteStaffingIntent(new AskVNavigationIntent{Action=action,Target=target,Choice=choice});}
 private async Task Draft(){await Intent("staffing add","Office Staff");await Intent("staffing edit fields","first name","Synthetic");await Intent("staffing edit fields","last name","Worker");await Intent("staffing edit fields","email","synthetic@example.test");}
 private static async Task Cases(){
  var desk=Desk();await desk.Draft();Check(desk.api.Writes.Count==0,"actual add/field commands only draft");Check((await desk.Intent("staffing confirm")).Contains("Review"),"unreviewed confirmation refused");await desk.Intent("staffing review");Check(desk.api.Writes.Count==0,"review has no writes");Check((await desk.Intent("staffing confirm")).Contains("saved and verified"),"actual reviewed native action awaits matching readback");Check(desk.api.Writes.SequenceEqual(new[]{"POST vendors/5/staff-profile-actions"}),"exact profile/access writes");Check((await desk.Intent("staffing confirm")).Contains("Review"),"review consumed once");
  desk=Desk();await desk.Draft();await desk.Intent("staffing review");desk.staffingReview.Expires=DateTime.UtcNow.AddSeconds(-1);Check((await desk.Intent("staffing confirm")).Contains("Review"),"expired review refused");Check(desk.api.Writes.Count==0,"expired review has no writes");
  desk=Desk();await desk.Draft();await desk.Intent("staffing review");await desk.Intent("staffing edit fields","first name","Changed");Check((await desk.Intent("staffing confirm")).Contains("Review"),"field edit invalidates review");
  desk=Desk();await desk.Draft();await desk.Intent("staffing review");desk.api.Current["userId"]=8;Check((await desk.Intent("staffing confirm")).Contains("changed"),"account change refused");Check(desk.api.Writes.Count==0,"changed account has no writes");
  desk=Desk();await desk.Draft();await desk.Intent("staffing review");desk.api.Denied=true;Check(!(await desk.Intent("staffing confirm")).Contains("saved and verified"),"permission denial not saved");Check(desk.api.Person==null && desk.api.Receipt==null,"denied atomic action commits no profile or receipt");
  desk=Desk();await desk.Draft();await desk.Intent("staffing review");desk.api.FailAccess=true;Check((await desk.Intent("staffing confirm")).Contains("same original operation"),"atomic access failure retains original operation");Check(desk.api.Person==null,"atomic failure never exposes partial profile");await desk.Intent("staffing review");Check((await desk.Intent("staffing confirm")).Contains("saved and verified"),"same-operation retry succeeds");Check(desk.api.Writes.All(w=>w=="POST vendors/5/staff-profile-actions"),"no legacy create or separate access write");
  desk=Desk();await desk.Draft();await desk.Intent("staffing review");desk.api.Mismatch=true;Check((await desk.Intent("staffing confirm")).Contains("could not be verified"),"mismatched canonical readback refuses success");
  desk=Desk();await desk.Draft();await desk.Intent("staffing review");desk.api.Unknown=true;await desk.Intent("staffing confirm");await desk.Intent("staffing review");Check((await desk.Intent("staffing confirm")).Contains("saved and verified"),"lost response resolved through original operation receipt");Check(desk.api.Writes.Count==1,"committed unknown operation does not POST again");
  desk=Desk();await desk.Draft();await desk.Intent("staffing review");desk.api.Unknown=true;await desk.Intent("staffing confirm");var transport=desk.api;var directory=Environment.GetEnvironmentVariable("VWIN_TEST_STAFF_DIRECTORY");var checkpoint=System.IO.Directory.GetFiles(directory).Single();Check(!System.Text.Encoding.UTF8.GetString(System.IO.File.ReadAllBytes(checkpoint)).Contains("synthetic@example.test"),"pending body protected by current-user DPAPI");desk.CloseStaffing();desk=Desk(true);desk.api=transport;Check((await desk.Intent("staffing add","Office Staff")).Contains("Restored"),"new desk instance restores durable exact pending draft");await desk.Intent("staffing review");Check((await desk.Intent("staffing confirm")).Contains("saved and verified"),"restart receipt recovery verifies original committed result");Check(desk.api.Writes.Count==1,"restart recovery never duplicates POST");Check(System.IO.Directory.GetFiles(directory).Length==0,"verified operation checkpoint cleared");
  desk=Desk();await desk.Draft();await desk.Intent("staffing review");desk.api.Stale=true;Check((await desk.Intent("staffing confirm")).Contains("No changes were saved"),"stale fingerprint is not a partial save");Check(desk.api.Person==null,"stale fingerprint has no writes committed");Check(desk.staffingEdit.PendingBody==null,"proven stale no-write allows fresh exact review");
  desk=Desk();await desk.Draft();await desk.Intent("staffing review");desk.api.Hold=new TaskCompletionSource<bool>();var pending=desk.Intent("staffing confirm");Check((await desk.Intent("staffing confirm")).Contains("in progress"),"overlapping confirmation refused");Check((await desk.Intent("staffing edit fields","first name","Other")).Contains("in progress"),"draft changes refused while saving");desk.api.Hold.SetResult(true);Check((await pending).Contains("saved and verified"),"delayed actual save completes after transport");
  desk=Desk();await desk.Draft();await desk.Intent("staffing review");await desk.Intent("staffing cancel");Check((await desk.Intent("staffing confirm")).Contains("Review"),"cancelled review refused");
  desk=Desk();desk.staffingCanManageContractors=true;desk.staffingEmployers["synthetic-contractor"]="Synthetic Contractor";desk.contractorSites[41]="Synthetic Gate";await desk.Intent("staffing contractor","Synthetic Contractor");await desk.Intent("staffing edit fields","name","Synthetic Contractor Worker");await desk.Intent("staffing edit fields","site","Synthetic Gate");await desk.Intent("staffing review");Check(desk.api.Writes.Count==0,"managed contractor review performs no writes");Check((await desk.Intent("staffing confirm")).Contains("saved and verified"),"separate managed contractor save verified");Check(false.Equals(WorkHubApi.Get(desk.api.ManagedWorker,"sendInvitation")),"managed contractor does not send invitation");
  desk=Desk();desk.staffingCanManageContractors=true;desk.staffingEmployers["synthetic-contractor"]="Synthetic Contractor";desk.contractorSites[41]="Synthetic Gate";await desk.Intent("staffing contractor","Synthetic Contractor");await desk.Intent("staffing edit fields","name","Synthetic Contractor Worker");await desk.Intent("staffing edit fields","site","Synthetic Gate");await desk.Intent("staffing review");desk.api.ManagedUnknown=true;await desk.Intent("staffing confirm");var legacyApi=desk.api;desk.CloseStaffing();desk=Desk(true);desk.api=legacyApi;await desk.OpenStaffing();Check((await desk.Intent("staffing contractor","Synthetic Contractor")).Contains("unknown"),"unknown managed result remains blocked after restart");Check(string.IsNullOrEmpty(desk.staffingEdit.WorkerId) && desk.staffingEdit.CreationUnknown,"managed recovery never guesses the returned worker ID");Check((await desk.Intent("staffing review")).Contains("unknown"),"unknown contractor cannot prepare another save");Check(!(await desk.Intent("staffing confirm")).Contains("saved and verified"),"unknown contractor cannot claim a verified save");Check(desk.api.Writes.Count==1,"managed unknown recovery performs no further POST or PATCH");
  desk=Desk();desk.staffingCanManageContractors=true;desk.staffingEmployers["synthetic-contractor"]="Synthetic Contractor";desk.contractorSites[41]="Synthetic Gate";desk.api.ManagedWorker=WorkHubApi.Row("id","preexisting-identical-worker","name","Synthetic Contractor Worker","email","","role","gatekeeper","siteIds",new[]{41},"status","active");await desk.Intent("staffing contractor","Synthetic Contractor");await desk.Intent("staffing edit fields","name","Synthetic Contractor Worker");await desk.Intent("staffing edit fields","site","Synthetic Gate");await desk.Intent("staffing review");desk.api.ManagedUnknownBeforeWrite=true;await desk.Intent("staffing confirm");var identicalApi=desk.api;desk.CloseStaffing();desk=Desk(true);desk.api=identicalApi;await desk.OpenStaffing();Check((await desk.Intent("staffing contractor","Synthetic Contractor")).Contains("unknown"),"preexisting identical contractor is not operation proof");Check(string.IsNullOrEmpty(desk.staffingEdit.WorkerId),"identical roster match never assigns WorkerId");Check(desk.staffingEdit.First=="Synthetic Contractor Worker","unknown original fields retained for display");Check((await desk.Intent("staffing review")).Contains("unknown"),"identical roster match cannot prepare a write");Check(!(await desk.Intent("staffing confirm")).Contains("saved and verified"),"identical roster match never claims saved");Check(desk.api.Writes.Count==1 && WorkHubApi.Text(desk.api.ManagedWorker,"id")=="preexisting-identical-worker","unknown restart performs no POST or PATCH against identical preexisting worker");
  desk=Desk();await desk.Intent("staffing add","Gatekeeper");await desk.Intent("staffing edit fields","first name","Synthetic");await desk.Intent("staffing edit fields","last name","Gate");await desk.Intent("staffing edit fields","email","gate@example.test");Check((await desk.Intent("staffing review")).Contains("site access"),"Gate role requires authorized site");
 }
 [STAThread] private static int Main(){Cases().GetAwaiter().GetResult();Console.WriteLine("Failures: "+failures);return failures==0?0:1;}
}
