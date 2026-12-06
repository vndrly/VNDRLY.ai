using System;
using System.Collections.Generic;
using System.Threading.Tasks;
internal sealed partial class WorkHubDesk {
 internal object desktopSession=new object();internal bool closed=false;internal FakeApi api=new FakeApi();internal DesktopAlertSounds alertSounds;
 internal static int Main(){try{Run().GetAwaiter().GetResult();return 0;}catch(Exception e){Console.Error.WriteLine(e.Message);return 1;}}
 static async Task Run(){
    var pref=new Dictionary<string,object>{{"pushEnabled",false},{"workHubMessagesEnabled",true},{"workHubMeetingsEnabled",true}};
  Check(!IncomingSoundAllowed(pref,false)&&!IncomingSoundAllowed(pref,true),"incoming sounds honor push opt out");
  pref["pushEnabled"]=true;pref["workHubMessagesEnabled"]=false;
  Check(!IncomingSoundAllowed(pref,false)&&IncomingSoundAllowed(pref,true),"call category opt out preserves meeting preference");
  pref["workHubMessagesEnabled"]=true;pref["workHubMeetingsEnabled"]=false;
  Check(IncomingSoundAllowed(pref,false)&&!IncomingSoundAllowed(pref,true),"meeting category opt out preserves call preference");
  pref["dndStartHour"]=(DateTime.Now.Hour+23)%24;pref["dndEndHour"]=(DateTime.Now.Hour+1)%24;
  Check(!IncomingSoundAllowed(pref,false)&&!IncomingSoundAllowed(pref,true),"incoming call and meeting honor DND");
  var d=new WorkHubDesk();int plays=0;d.alertSounds=new DesktopAlertSounds((s,l)=>plays++,()=>{});d.alertSessionStarted=DateTime.UtcNow.AddMinutes(-1);
  d.api.Rows=new Dictionary<string,object>{{"items",new[]{new Dictionary<string,object>{{"id",1},{"type","work_hub_message"},{"isRead",false},{"createdAt",DateTime.UtcNow.ToString("o")}}}}};
  d.api.Prefs=new Dictionary<string,object>{{"pushEnabled",false},{"workHubMessagesEnabled",true}};
  await d.CheckMessageAlerts();Check(plays==0,"push opt out remains silent");
  d.api.Prefs["pushEnabled"]=true;d.api.Prefs["workHubMessagesEnabled"]=false;await d.CheckMessageAlerts();Check(plays==0,"message opt out remains silent");
  d.api.Prefs["workHubMessagesEnabled"]=true;d.api.Prefs["dndStartHour"]=(DateTime.Now.Hour+23)%24;d.api.Prefs["dndEndHour"]=(DateTime.Now.Hour+1)%24;await d.CheckMessageAlerts();Check(plays==0,"DND remains silent");
  d.api.Prefs.Remove("dndStartHour");d.api.Prefs.Remove("dndEndHour");await d.CheckMessageAlerts();await d.CheckMessageAlerts();Check(plays==1,"visible current notice rings once");
  d.alertSounds.Stop();d.alertSessionStarted=DateTime.UtcNow.AddSeconds(1);await d.CheckMessageAlerts();Check(plays==1,"old session notice remains silent");
  d.alertSessionStarted=DateTime.UtcNow.AddMinutes(-1);d.api.BeforeReturn=()=>d.desktopSession=new object();await d.CheckMessageAlerts();Check(plays==1,"company change during read remains silent");
 }
 static void Check(bool ok,string name){if(!ok)throw new Exception(name);Console.WriteLine("PASS "+name);}
}
internal class FakeApi {internal Dictionary<string,object> Rows,Prefs;internal Action BeforeReturn;internal async Task<Dictionary<string,object>> StaffingRead(string path){await Task.Yield();if(BeforeReturn!=null)BeforeReturn();return path.Contains("preferences")?Prefs:Rows;}}
internal class WorkHubRequestException:Exception{}
internal static class WorkHubApi {
 internal static object Get(Dictionary<string,object>d,string k){object v;return d!=null&&d.TryGetValue(k,out v)?v:null;}
 internal static string Text(Dictionary<string,object>d,string k){return Get(d,k) as string??"";}
 internal static IEnumerable<Dictionary<string,object>> Rows(Dictionary<string,object>d,string k){return Get(d,k) as IEnumerable<Dictionary<string,object>>??new Dictionary<string,object>[0];}
}

