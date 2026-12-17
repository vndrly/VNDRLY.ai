import { BriefcaseBusiness, Eye } from "lucide-react";
import CalendarMyTasks from "./calendar-my-tasks";
import type { ReactNode } from "react";

type Row = Record<string, any>;
type Props = { meetingAction?: ReactNode; watchAction?: ReactNode; afterWatch?: ReactNode; shifts?: Row[]; meetings?: Row[]; tasks?: Row[]; channels?: Row[]; scheduleUnavailable?: boolean; channelsUnavailable?: boolean };
const when = (value: unknown) => new Date(String(value)).toLocaleString();

export default function CalendarSummaryCards({shifts=[],meetings=[],scheduleUnavailable=false,afterWatch,watchAction,meetingAction}:Props) {
  const now=Date.now();
  const next=(items:Row[])=>items.filter(item=>new Date(item.startsAt).getTime()>=now).sort((a,b)=>String(a.startsAt).localeCompare(String(b.startsAt)))[0];
  const watch=next(shifts), meeting=next(meetings);
  const value=(item:Row|undefined)=>scheduleUnavailable ? "Unavailable" : item ? when(item.startsAt) : "Nothing scheduled";
  return <div className="hub-calendar-next-scheduled">
    <div className="hub-home-row" data-testid="calendar-next-watch">
      <Eye aria-hidden="true" className="hub-row-icon"/>
      <span className="hub-row-label">SiteCom - Next scheduled watch</span>
      <span className="hub-row-value">{value(watch)}</span>
      {watchAction}
    </div>
    {afterWatch}
    <div className="hub-home-row" data-testid="calendar-next-meeting">
      <BriefcaseBusiness aria-hidden="true" className="hub-row-icon"/>
      <span className="hub-row-label">Next scheduled meeting</span>
      <span className="hub-row-value">{value(meeting)}</span>
      {meetingAction}
    </div>
    <CalendarMyTasks />
  </div>;
}
