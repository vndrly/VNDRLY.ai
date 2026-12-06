using System;
using System.Globalization;
using System.Threading.Tasks;
internal sealed partial class WorkHubDesk {
  internal static bool IncomingSoundAllowed(System.Collections.Generic.Dictionary<string,object> p,bool meeting){
  if(!true.Equals(WorkHubApi.Get(p,"pushEnabled")))return false;
  var gate=WorkHubApi.Text(p,"mode")=="gate";
  var key=meeting?(gate?"scheduleEnabled":"workHubMeetingsEnabled"):(gate?"messagesEnabled":"workHubMessagesEnabled");
  if(!true.Equals(WorkHubApi.Get(p,key)))return false;
  var s=WorkHubApi.Get(p,"dndStartHour");var e=WorkHubApi.Get(p,"dndEndHour");int hour=DateTime.Now.Hour;
  return !(s is int&&e is int&&(int)s!=(int)e&&((int)s<(int)e?hour>=(int)s&&hour<(int)e:hour>=(int)s||hour<(int)e));
 }
 private DateTime alertSessionStarted=DateTime.UtcNow;
 private async Task CheckMessageAlerts(){
  var session=desktopSession;if(session==null||closed)return;
  try{
   var notices=api.StaffingRead("notifications?limit=25");
   var preferences=api.StaffingRead("notifications/preferences");
   await Task.WhenAll(notices,preferences);
   if(closed||!ReferenceEquals(session,desktopSession))return;
   var p=preferences.Result;
   if(!true.Equals(WorkHubApi.Get(p,"pushEnabled")))return;
   var key=WorkHubApi.Text(p,"mode")=="gate"?"messagesEnabled":"workHubMessagesEnabled";
   if(!true.Equals(WorkHubApi.Get(p,key)))return;
   var s=WorkHubApi.Get(p,"dndStartHour");var e=WorkHubApi.Get(p,"dndEndHour");int hour=DateTime.Now.Hour;
   if(s is int&&e is int&&(int)s!=(int)e&&((int)s<(int)e?hour>=(int)s&&hour<(int)e:hour>=(int)s||hour<(int)e))return;
   foreach(var row in WorkHubApi.Rows(notices.Result,"items")){
    var type=WorkHubApi.Text(row,"type");DateTime created;
    if((type!="work_hub_message"&&type!="work_hub_mention")||!false.Equals(WorkHubApi.Get(row,"isRead"))||
     !DateTime.TryParse(WorkHubApi.Text(row,"createdAt"),CultureInfo.InvariantCulture,DateTimeStyles.AdjustToUniversal|DateTimeStyles.AssumeUniversal,out created)||
     created<alertSessionStarted||DateTime.UtcNow-created>TimeSpan.FromMinutes(2)||created-DateTime.UtcNow>TimeSpan.FromSeconds(30))continue;
    alertSounds.Message(Convert.ToString(WorkHubApi.Get(row,"id"),CultureInfo.InvariantCulture));
   }
  }catch(System.Net.Http.HttpRequestException){}catch(WorkHubRequestException){}catch(TaskCanceledException){}catch(InvalidOperationException){}
 }
}
