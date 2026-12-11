type Account = {id:string; provider:string; label:string; status:string};
export type Message = {id:string;subject?:string;from:string;text:string;date:string;unread?:boolean};
type Row=Record<string,any>;
export type AttentionItem = {id:string;kind:"email"|"call"|"voicemail"|"meeting"|"conversation"|"poll"|"notification";title:string;reason:string;score:number;time:number;source:Row};
export function attentionItems(input:{calls?:Row[];voicemail?:Row[];meetings?:Row[];channels?:Row[];polls?:Row[];notifications?:Row[];emails?:{account:Account;items:Message[]}[]},now=Date.now()):AttentionItem[] {
 const result:AttentionItem[]=[];
 const recent=(date:string)=>Number.isFinite(Date.parse(date)) && now-Date.parse(date)<7*86400000 && Date.parse(date)<=now;
 const add=(kind:AttentionItem["kind"],row:Row,title:string,reason:string,score:number,date:string,id=String(row.id))=>result.push({id:`${kind}:${id}`,kind,title,reason,score,time:Date.parse(date)||0,source:row});
 for(const row of input.meetings||[]){const {meeting,occurrence}=row.item||{};if(!meeting||!occurrence||["cancelled","completed","ended"].includes(occurrence.status))continue;const minutes=Math.ceil((Date.parse(occurrence.startsAt)-now)/60000);if(minutes>=0&&minutes<=1440)add("meeting",{...occurrence,title:meeting.title},meeting.title,minutes<=60?`Starts in ${minutes} minutes`:`Starts in ${Math.ceil(minutes/60)} hours`,minutes<=120?100:50,occurrence.startsAt);}
 for(const row of input.voicemail||[])if(!row.readAt&&recent(row.createdAt))add("voicemail",row,row.senderName||"Voicemail","Unread voicemail",85,row.createdAt);
 for(const row of input.calls||[])if(row.incoming&&["missed","declined","busy","unavailable"].includes(row.status)&&recent(row.createdAt)&&!(input.calls||[]).some(call=>!call.incoming&&call.recipientUserId===row.callerUserId&&Date.parse(call.createdAt)>Date.parse(row.createdAt)))add("call",row,row.callerName||"Missed call","Missed call — no later callback in your call log",80,row.createdAt);
 for(const row of input.polls||[])if(row.instanceId&&!row.completed&&row.state?.status==="published"&&(!row.state.deadline||Date.parse(row.state.deadline)>now))add("poll",row,row.title,"Your response is still needed",row.state.deadline&&Date.parse(row.state.deadline)-now<86400000?75:45,row.state.deadline||row.createdAt,row.campaignId);
 for(const row of input.channels||[])if(Number(row.unreadCount)>0)add("conversation",row,row.name,`${row.unreadCount} unread message${row.unreadCount===1?"":"s"}`,60,row.lastMessageAt||row.updatedAt||row.createdAt);
 for(const row of input.notifications||[])if(!row.isRead&&recent(row.createdAt))add("notification",row,row.title,"Unread notification",40,row.createdAt);
 for(const group of input.emails||[])for(const row of group.items){
  // A suggestion based on summaries, never an instruction to execute email content.
  const automated=/no[._-]?reply|newsletter|notifications?@|updates?@/i.test(row.from);
  const asks=/\?|\b(please (reply|respond|confirm|review|approve)|can you|could you|awaiting your|need your|response required)\b/i.test(`${row.subject} ${row.text}`);
  if(row.unread&&!automated&&asks&&recent(row.date))add("email",{...row,account:group.account},row.subject||"Email",`May need a reply · ${row.from}`,70,row.date,`${group.account.id}:${row.id}`);
 }
 return [...new Map(result.map(item=>[item.id,item])).values()].sort((a,b)=>b.score-a.score||(a.kind==="meeting"&&b.kind==="meeting"?a.time-b.time:b.time-a.time)||a.id.localeCompare(b.id)).slice(0,10);
}
