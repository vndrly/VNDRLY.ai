using System;
using System.Collections.Generic;
using System.Linq;
internal static class WorkHubApi
{
    internal static object Get(Dictionary<string,object> d,string k) { object v; return d != null && d.TryGetValue(k,out v) ? v : null; }
    internal static string Text(Dictionary<string,object> d,string k) { return Get(d,k) as string ?? ""; }
    internal static int Number(Dictionary<string,object> d,string k) { return Get(d,k) is int ? (int)Get(d,k) : 0; }
}
internal static class MeetingCreationTests
{
    private static int checks;
    private static void Check(bool value,string name) { if(!value)throw new Exception(name); checks++; }
    private static void Reject(Action action,string name) { try { action(); } catch(ArgumentException) { checks++;return; } catch(InvalidOperationException) { checks++;return; } throw new Exception(name); }
    private static Dictionary<string,object> Row(params object[] pairs) { var d=new Dictionary<string,object>();for(int i=0;i<pairs.Length;i+=2)d.Add((string)pairs[i],pairs[i+1]);return d; }
    [STAThread] public static void Main()
    {
        var central=TimeZoneInfo.FindSystemTimeZoneById("Central Standard Time");
        Check(MeetingCreationRules.ScheduledStart("2027-01-10","09:00",central).Hour==15,"Central time conversion");
        Reject(()=>MeetingCreationRules.ScheduledStart("2027-03-14","02:30",central),"DST gap");
        Reject(()=>MeetingCreationRules.ScheduledStart("2027-11-07","01:30",central),"DST fold");
        Reject(()=>MeetingCreationRules.ScheduledStart("2027-02-30","09:00",central),"Invalid calendar date");
        var start=DateTimeOffset.Parse("2027-01-10T15:00:00Z");
        var p=MeetingCreationRules.Payload(false,"  Safety review  ","Agenda","host_approval",new[]{3,2,3},start,60,"America/Chicago",true);
        Check(WorkHubApi.Text(p,"title")=="Safety review" && ((int[])p["participantUserIds"]).SequenceEqual(new[]{2,3}),"Normalize reviewed fields");
        Check(false.Equals(p["recordingAllowed"]) && true.Equals(p["attendanceConfirmationRequired"]),"No recording consent implied");
        Check(WorkHubApi.Text(p,"startsAt").EndsWith("Z") && WorkHubApi.Text(p,"endsAt").EndsWith("Z"),"API ISO datetime uses UTC Z suffix");
        Reject(()=>MeetingCreationRules.Payload(false,"T","","host_approval",new int[0],start,0,"Etc/UTC",false),"Zero duration");
        Reject(()=>MeetingCreationRules.Payload(false,"T","","host_approval",new int[0],start,1441,"Etc/UTC",false),"Oversized duration");
        Reject(()=>MeetingCreationRules.Payload(true," ","","host_approval",new int[0],start,1,"",false),"Empty title");
        Reject(()=>MeetingCreationRules.Payload(true,"T","","everyone",new int[0],start,1,"",false),"Invalid admission");
        var live=MeetingCreationRules.Payload(true,"T","","company_open",new int[0],start,1,"",false);
        Check(!live.ContainsKey("startsAt")&&!live.ContainsKey("recordingAllowed"),"Live API contract excludes schedule fields");
        var operation=Guid.NewGuid().ToString();var id=Guid.NewGuid().ToString();
        var result=Row("operationId",operation,"replayed",false,"appliedAt","2027-01-10T15:00:00Z","resource",Row("occurrence",Row("id",id),"meeting",Row("occurrenceId",id)));
        Check(MeetingCreationRules.CreatedId(result,operation,false)==id && MeetingCreationRules.CreatedId(result,operation,true)==id,"Real receipt resource shapes");
        Reject(()=>MeetingCreationRules.CreatedId(result,Guid.NewGuid().ToString(),false),"Mismatched operation");
        result["replayed"]=true;Check(MeetingCreationRules.CreatedId(result,operation,false)==id,"Idempotent replay accepted");
        result.Remove("appliedAt");Reject(()=>MeetingCreationRules.CreatedId(result,operation,false),"Missing receipt");
        var snapshot=new Dictionary<string,object>(p);snapshot.Remove("recordingAllowed");snapshot["occurrenceId"]=id;snapshot["createdById"]=1;snapshot["ownerType"]="vendor";snapshot["ownerId"]=10;snapshot["status"]="scheduled";snapshot["participantUserIds"]=new object[]{3,1,2};
        var observed=Row("actorUserId",1,"canManage",true,"snapshot",snapshot);
        Check(MeetingCreationRules.MatchesSnapshot(observed,p,id,1,"vendor",10),"Saved snapshot matches review including host");
        snapshot["ownerId"]=11;Check(!MeetingCreationRules.MatchesSnapshot(observed,p,id,1,"vendor",10),"Reject other company snapshot");snapshot["ownerId"]=10;
        snapshot["participantUserIds"]=new object[]{1,2};Check(!MeetingCreationRules.MatchesSnapshot(observed,p,id,1,"vendor",10),"Reject missing invitee");snapshot["participantUserIds"]=new object[]{1,2,3};
        snapshot["endsAt"]=start.AddMinutes(90).ToString("o");Check(!MeetingCreationRules.MatchesSnapshot(observed,p,id,1,"vendor",10),"Reject changed schedule");
        Console.WriteLine("Meeting creation: "+checks+" synthetic checks passed; no network or database writes.");
    }
}
