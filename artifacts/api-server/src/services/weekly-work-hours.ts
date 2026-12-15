import { z } from "zod/v4";
import { workdayService } from "./workday";
import type { SessionPayload } from "../lib/session";

const inputSchema = z.object({ start: z.iso.datetime({offset:true}).optional(), end: z.iso.datetime({offset:true}).optional() }).strict();
function localDate(at: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(at);
  const value=(type:string)=>parts.find(part=>part.type===type)!.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}
function midnight(date: string, timezone: string) {
  const target=Date.parse(date+"T00:00:00Z"); let at=target;
  for(let i=0;i<3;i++) {
    const p=new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(new Date(at));
    const v=(type:string)=>p.find(part=>part.type===type)!.value;
    const rendered=Date.parse(`${v("year")}-${v("month")}-${v("day")}T${v("hour")}:${v("minute")}:${v("second")}Z`);
    at+=target-rendered;
  }
  return at;
}
export function weeklyWorkRanges(start: string, end: string, timezone: string) {
  const first=new Date(localDate(new Date(start),timezone)+"T00:00:00Z");
  first.setUTCDate(first.getUTCDate()-(first.getUTCDay()+6)%7);
  const rows:{week:string;start:string;end:string}[]=[];
  while(rows.length<54) {
    const week=first.toISOString().slice(0,10), from=midnight(week,timezone);
    first.setUTCDate(first.getUTCDate()+7);
    const to=midnight(first.toISOString().slice(0,10),timezone);
    if(from>=Date.parse(end))break;
    rows.push({week,start:new Date(Math.max(from,Date.parse(start))).toISOString(),end:new Date(Math.min(to,Date.parse(end))).toISOString()});
  }
  return rows;
}
/** Reuses the canonical self-scoped history read; never fabricates an end for an open shift. */
export async function readMyWeeklyHours(session: SessionPayload, raw: unknown, now=new Date()) {
  const input=inputSchema.parse(raw);
  const end=input.end??now.toISOString(), defaultStart=new Date(end); defaultStart.setUTCMonth(defaultStart.getUTCMonth()-2);
  const start=input.start??defaultStart.toISOString();
  if(Date.parse(start)>=Date.parse(end)||Date.parse(end)-Date.parse(start)>366*86400000||Date.parse(end)>now.getTime()+1000)throw new Error("Choose a past hours range of at most one year.");
  const current=await workdayService.current(session);
  const timezone=current.workday?.timezone??"UTC";
  const weeks=[]; const incomplete=new Map<string,{id:string;startedAt:string;reason:string}>();
  for(const range of weeklyWorkRanges(start,end,timezone)) {
    let after:number|undefined, milliseconds=0, closedShifts=0, incompleteShifts=0, adjustments=0;
    do {
      const page=await workdayService.list(session,session.userId!,{start:range.start,end:range.end,limit:100,...(after?{after}:{})});
      for(const shift of page.items) {
        if(shift.reportedWorkMillisecondsInRange==null || shift.summary.endedAt==null) {
          incompleteShifts++; incomplete.set(shift.id,{id:shift.id,startedAt:shift.summary.startedAt!,reason:"Missing shift end; excluded from completed hours"});
        } else {milliseconds+=shift.reportedWorkMillisecondsInRange;closedShifts++;}
        adjustments+=shift.officeAdjustments.length;
      }
      after=page.nextCursor?Number(page.nextCursor):undefined;
    } while(after);
    weeks.push({...range,hours:Math.round(milliseconds/36000)/100,closedShifts,incompleteShifts,officeAdjustmentCount:adjustments});
  }
  return {kind:"weekly_work_hours",source:"Recorded workday start/end events, excluding unpaid breaks",timezone,start,end,weeks,
    incompleteShifts:[...incomplete.values()],note:"Completed recorded shift hours only, not approved payroll. Open shifts are excluded, not counted as zero work. Weeks without records do not prove no work occurred. Office adjustments are identified separately and are not folded into original recorded hours. Ticket attendance and Gate watch time are separate sources, not added to avoid double counting."};
}
