import { SiteSecurityCardHeader } from "@/components/site-security-card-header";
import CalendarHeaderControls from "./calendar-header-controls";
import { SiteComFullscreen } from "./sitecom-fullscreen";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { CardHeading } from "@/components/ui/card-heading";
import { useState, type ReactNode } from "react";
import { WorkHubMiniCardButton } from "@/components/work-hub/chrome";
import { localDateKey } from "./calendar-views";
import { formatRecordedHours } from "@/lib/dashboard-shift-hours";
import { embeddedIosGatePage } from "@/lib/gate-dashboard-session";
import "./work-calendar.css";
import { ChevronLeft, ChevronRight, CalendarDays, Clock3, CalendarClock, CheckSquare2, ClipboardList, Truck, Maximize2, Minimize2, Search } from "lucide-react";
import { WorkspacePanel } from "./workspace-panel";
import NativeWorkHubCardSource from "./native-work-hub-card-source";

type Row = Record<string, any>;
export function monthCalendarDays(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  first.setDate(first.getDate() - first.getDay());
  return Array.from({ length: 42 }, (_, index) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + index));
}
const dayKey = (value: unknown) => value ? (/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? String(value) : localDateKey(new Date(String(value)))) : "";
function recordTime(item: Row) {
  if (item.allDay) return "All day";
  const options: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short", ...(item.timezone ? { timeZone: item.timezone } : {}) };
  if (item.gateHopper?.completedAt) return `Completed ${new Date(item.gateHopper.completedAt).toLocaleString(undefined, options)}`;
  return `${new Date(item.startsAt).toLocaleString(undefined, options)}${item.endsAt ? ` – ${new Date(item.endsAt).toLocaleString(undefined, options)}` : item.recordedShift ? " · Shift in progress" : " · End time unspecified"}${item.timezone ? ` · ${item.timezone}` : ""}`;
}

/** The iOS month/day layout, using the web calendar's existing authorized records. */
export default function WorkCalendar({ month, selectedDay, items, onSelectDay, onOpenDay, onSchedule, scheduling, loading, unavailable, filters, filterTitle = "Filter schedules", filterMini = false, personalShifts, taskControl, scheduleControl, afterCalendar, beforeFilters, showInlineDay = true, calendarToggle, personal = false, notice }: {
  month: Date; selectedDay: string; items: Row[];
  onSelectDay: (day: string) => void; onOpenDay: () => void;
  onSchedule?: () => void; scheduling: boolean; loading: boolean; unavailable: boolean;
  filters: ReactNode;
  filterTitle?: string;
  filterMini?: boolean;
  beforeFilters?: ReactNode | ((filterControl: ReactNode, filterAction?: ReactNode) => ReactNode);
  personalShifts?: ReactNode;
  taskControl?: ReactNode;
  scheduleControl?: ReactNode;
  afterCalendar?: ReactNode;
  showInlineDay?: boolean;
  calendarToggle?: ReactNode;
  personal?: boolean;
  notice?: ReactNode;
}) {
  const [expanded,setExpanded]=useState(false);
  const [filtersOpen,setFiltersOpen]=useState(false);
  const [fullscreenError,setFullscreenError]=useState("");
  // Same click-time request and failure behavior as SiteCom's map button.
  const toggleExpanded=async()=>{
    if(expanded){setExpanded(false);return;}
    setFullscreenError("");
    const native=(window as Window & {ReactNativeWebView?:unknown}).ReactNativeWebView;
    if(!native){
      try{
        if(!document.documentElement.requestFullscreen)throw new Error("unsupported");
        await document.documentElement.requestFullscreen();
      }catch{
        setFullscreenError("This browser does not allow true fullscreen. Open the calendar in a browser that supports fullscreen.");
        return;
      }
    }
    setExpanded(true);
  };
  const occursOn = (item: Row, day: string) => {
    if (!personal) return dayKey(item.startsAt) === day;
    const begin = new Date(`${day}T00:00:00`);
    const finish = new Date(begin); finish.setDate(finish.getDate() + 1);
    const eventStart = item.allDay ? new Date(`${String(item.startsAt).slice(0,10)}T00:00:00`) : new Date(item.startsAt);
    const eventEnd = item.endsAt ? (item.allDay ? new Date(`${String(item.endsAt).slice(0,10)}T00:00:00`) : new Date(item.endsAt)) : eventStart;
    return eventStart < finish && (eventEnd > begin || eventStart.getTime() === eventEnd.getTime() && eventStart >= begin);
  };
  const selected = items.filter(item => occursOn(item, selectedDay));
  const move = (offset: number) => onSelectDay(localDateKey(new Date(month.getFullYear(), month.getMonth() + offset, 1)));
  const groups = [
    { kind: "Shift", title: "Shifts", icon: Clock3 },
    { kind: "Meeting", title: "Meetings", icon: CalendarClock },
    { kind: "Task", title: "Tasks", icon: CheckSquare2 },
    { kind: "Field Ticket", title: "Field work", icon: ClipboardList },
    { kind: "Fleet Run", title: "Fleet runs", icon: Truck },
  ].map(group => ({ ...group, rows: selected.filter(item => item.kind === group.kind) })).filter(group => group.rows.length && !(personalShifts && group.kind==='Shift'));
  const filterAction = !personal && filterMini ? <SiteComMiniButton className="hub-sitecom-filter-mini" aria-label={filterTitle} title={filterTitle} aria-expanded={filtersOpen} icon={<Search aria-hidden="true"/>} onClick={()=>setFiltersOpen(open=>!open)}/> : undefined;
  const filterControl = !personal && (filterMini ? filtersOpen && <div className="hub-calendar-filters">{filters}</div> : <div className="hub-calendar-filters"><button type="button" className="hub-home-row" aria-expanded={filtersOpen} onClick={()=>setFiltersOpen(open=>!open)}><CalendarDays aria-hidden="true" className="hub-row-icon"/><span className="hub-row-label">{filterTitle}</span></button>{filtersOpen && filters}</div>);
  const calendar = <section className="hub-work-calendar" aria-label="Work calendar">
    <SiteSecurityCardHeader className={`hub-calendar-heading${expanded ? " hub-calendar-heading-expanded" : ""}`} leading={<div className="app-card-heading gate-entry-title"><CalendarDays aria-hidden="true"/><h2>{personal ? "Personal calendar" : "Work calendar"}</h2>{calendarToggle}</div>} actions={<CalendarHeaderControls expanded={expanded}><fieldset disabled={personal} style={{display:"contents"}}>{taskControl}{scheduleControl ?? (onSchedule && <WorkHubMiniCardButton data-tone="brand" aria-expanded={scheduling} onClick={onSchedule}>{scheduling ? "Close scheduling" : "Schedule"}</WorkHubMiniCardButton>)}</fieldset><SiteComMiniButton className="sitecom-fullscreen-control gate-presence-refresh" aria-label={expanded?"Exit Calendar fullscreen":"Expand Calendar to full screen"} title={expanded?"Exit full screen":"Full screen"} icon={expanded?<Minimize2 aria-hidden="true"/>:<Maximize2 aria-hidden="true"/>} aria-pressed={expanded} onClick={()=>void toggleExpanded()}/></CalendarHeaderControls>}/>

    {notice}
    {fullscreenError&&<p role="alert">{fullscreenError}</p>}
    <div className="hub-month-navigation">
      <SiteComMiniButton className="justify-self-start" aria-label="Previous month" title="Previous month" icon={<ChevronLeft aria-hidden="true" />} onClick={() => move(-1)} />
      <h3 aria-live="polite">{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h3>
      <SiteComMiniButton className="justify-self-end" aria-label="Next month" title="Next month" icon={<ChevronRight aria-hidden="true" />} onClick={() => move(1)} />
    </div>
    <div className="hub-month-grid" aria-label="Calendar days">
      {monthCalendarDays(month).map(date => {
        const key = localDateKey(date), count = items.filter(item => occursOn(item, key)).length;
        return <button key={key} type="button" className="hub-month-day" data-outside={date.getMonth() !== month.getMonth()} aria-pressed={key === selectedDay}
          aria-label={`${date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}, ${count} scheduled records`}
          onClick={() => { onSelectDay(key); if (!personal) onOpenDay(); }}>
          <span>{date.getDate()}</span><strong aria-hidden="true">{count ? `${count} •` : ""}</strong>
        </button>;
      })}
    </div>
    {typeof beforeFilters === "function" ? beforeFilters(filterControl, filterAction) : <>{beforeFilters}{filterAction}{filterControl}</>}
  </section>;
  const native = embeddedIosGatePage && new URLSearchParams(window.location.search).get("gateNativeCalendar") === "1";
  return <SiteComFullscreen expanded={expanded} onExit={()=>setExpanded(false)} title="Calendar" icon={CalendarDays}>
    {native ? <NativeWorkHubCardSource card="calendar">{calendar}</NativeWorkHubCardSource> : calendar}
    {afterCalendar}
  {showInlineDay && <div className="hub-calendar-selected-day" aria-live="polite">
    <WorkspacePanel title={`${new Date(`${selectedDay}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })} · ${selected.length} scheduled records${unavailable ? " available" : ""}`} subtitle="Selected day" icon={CalendarDays}>
    <p className="hub-calendar-muted">Calendar days use your device timezone ({Intl.DateTimeFormat().resolvedOptions().timeZone}). Original schedule timezones appear on records.</p>
    <div className="hub-calendar-day-panels" key={selectedDay}>{personalShifts}{groups.map(({kind,title,icon:Icon,rows}) => <details className="hub-calendar-day-panel" key={kind}>
      <summary><Icon aria-hidden="true" /><span>{title}</span><small>{rows.length}</small></summary>
      <div className="hub-calendar-day-list">{rows.map(item => <article className="hub-calendar-day-row" key={`${item.kind}-${item.id}`}>
      <CardHeading as="h3">{personal ? item.title : item.route ? <a href={item.route}>{item.title}</a> : <button type="button" onClick={onOpenDay}>{item.title}</button>}</CardHeading>
      <p className="hub-calendar-muted">{item.recordedShift ? "Recorded shift" : item.kind} · {recordTime(item)}</p>
      {item.recordedShift && <p className="hub-calendar-muted">Recorded hours: {formatRecordedHours(item.recordedMilliseconds)}{item.status === "on_shift" ? " · running" : item.status === "on_break" ? " · on unpaid break" : ""}</p>}
      {item.kind === "Fleet Run" && <p className="hub-calendar-muted">{item.employeeName ? `${item.employeeName} · ` : ""}{item.linkedTicketId ? `Ticket #${item.linkedTicketId} · ` : ""}{item.timeBasis === "dispatch_recorded" ? "Dispatch recorded · no planned time" : "Planned run time"}</p>}
      {(item.employeeName || item.siteName || item.locationName || item.crewName) && item.kind !== "Fleet Run" && <p className="hub-calendar-muted">{[item.employeeName, item.crewName, item.siteName ?? item.locationName].filter(Boolean).join(" · ")}</p>}
      {item.status && <p className="hub-calendar-day-status">{String(item.status).replaceAll("_", " ")}</p>}
      {item.gateHopper?.completionNote && <p className="hub-calendar-muted">{item.gateName ? `${item.gateName} · ` : ""}{item.gateHopper.completionNote}</p>}
    </article>)}</div>
    </details>)}</div>
    </WorkspacePanel>
  </div>}
  </SiteComFullscreen>;
}
