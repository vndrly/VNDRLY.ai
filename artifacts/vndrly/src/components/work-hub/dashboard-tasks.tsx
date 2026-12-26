import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useSearch } from "wouter";
import { Bell, CheckCircle2, CheckSquare2, ChevronRight, CirclePause, ClockAlert, PlayCircle } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import CalendarTaskFlyout from "./calendar-task-flyout";
import { isWorkHubAdmin, ownerForUser, workHubRequest } from "@/lib/work-hub-client";
import { assignedTicketGroup, assignedTicketsForGroup, dashboardTaskGroup, dashboardTasksForGroup, isStaleDashboardTask, isUnassignedDashboardTask, readAssignedTickets, readDashboardTaskSummary, readDashboardTasks, taskElapsed, ticketAssignedTo, type DashboardTaskGroup } from "@/lib/dashboard-tasks";
import DashboardTaskAssignment from "./dashboard-task-assignment";
import DashboardTaskCompletion from "./dashboard-task-completion";
import { DashboardTaskTicketLink } from "./dashboard-task-ticket-link";
import { WorkspacePanel, WorkspaceRow } from "./workspace-panel";
import { BrandedSelect } from "./chrome";

function AdminTaskCreateAction(props: { requireAssignment: boolean; createLabel?: string; iconOnly: boolean; enabled: boolean }) {
  const {user}=useAuth();
  const [choice,setChoice]=useState("");
  const companies=useQuery({queryKey:["admin-task-companies",user?.userId,user?.activeMembershipId],enabled:props.enabled,queryFn:async()=>{
    const read=async(type:"vendor"|"partner")=>{
      const response=await fetch(`/api/${type}s`,{credentials:"include"});
      if(!response.ok)throw new Error("Companies could not be loaded.");
      return (await response.json() as {id:number;name:string}[]).map(row=>({...row,type,value:`${type}:${row.id}`}));
    };
    return (await Promise.all([read("vendor"),read("partner")])).flat().sort((a,b)=>a.name.localeCompare(b.name));
  }});
  const company=props.enabled ? companies.data?.find(row=>row.value===choice) : undefined;
  return <div className="flex flex-wrap items-center gap-2">
    <BrandedSelect aria-label="Assignment company" value={choice} onChange={event=>setChoice(event.target.value)} disabled={!props.enabled || companies.isPending}><option value="">Select assignment company</option>{props.enabled && companies.data?.map(row=><option key={row.value} value={row.value}>{row.name} ({row.type})</option>)}</BrandedSelect>
    {companies.isError&&<span role="alert">Companies could not be loaded. <button className="vendor-mini-card-button" onClick={()=>void companies.refetch()}>Retry companies</button></span>}
    {company&&<CalendarTaskFlyout key={`${user?.userId}:${user?.activeMembershipId}:${choice}`} requireAssignment={props.requireAssignment} owner={{type:company.type,id:company.id}} companyScope iconOnly={props.iconOnly} canAssign triggerLabel={props.createLabel??"Create task"}/>}
  </div>;
}

export function DashboardTaskCreateAction({ requireAssignment = false, createLabel, iconOnly = false, enabled = true }: { requireAssignment?: boolean; createLabel?: string; iconOnly?: boolean; enabled?: boolean }) {
  const { user } = useAuth(), { i18n } = useTranslation();
  const es = (i18n?.language ?? "en").startsWith("es");
  if(user?.role==='admin')return <AdminTaskCreateAction enabled={enabled} requireAssignment={requireAssignment} createLabel={createLabel} iconOnly={iconOnly}/>;
  const owner = ownerForUser(user);
  if (user && !owner) return null;
  return <CalendarTaskFlyout enabled={enabled && Boolean(user && owner)} requireAssignment={requireAssignment} owner={owner} canAssign={isWorkHubAdmin(user) || user?.vendorRole === "office" || user?.vendorRole === "both"} iconOnly={iconOnly} triggerLabel={createLabel ?? (es ? "Crear tarea" : "Create task")} />;
}

/** The server returns personal tasks or the authorized company's complete task list. */
export default function DashboardTasks({ title, createLabel, requireAssignment = false, embedded = false, liveScope, taskPath = "/work-hub/tasks", startupRead = workHubRequest, ticketAttribution = false, actions, trailingAction, enabled = true }: {
  enabled?: boolean;
  title?: string;
  createLabel?: string;
  requireAssignment?: boolean;
  embedded?: boolean;
  actions?: ReactNode;
  trailingAction?: ReactNode;
  liveScope?: string;
  taskPath?: "/work-hub/tasks" | "/work-hub/managed-crews" | "/admin/tasks-crews" | "/work-hub/stash";
  startupRead?: typeof workHubRequest;
  ticketAttribution?: boolean;
} = {}) {
  const { user } = useAuth(), { i18n } = useTranslation();
  const es = (i18n?.language ?? "en").startsWith("es"), c = (en: string, spanish: string) => es ? spanish : en;
  const [, navigate] = useLocation(), search = useSearch();
  const selectedTaskId = ticketAttribution ? new URLSearchParams(search).get("task") : null;
  const taskDetail = useRef<HTMLElement>(null);
  const [panel, setPanel] = useState<DashboardTaskGroup | "hours" | null>(null);
  const [now, setNow] = useState(Date.now);
  const taskPanel = panel && panel !== "hours" ? panel : null;
  const refreshInterval = liveScope ? 5000 : 15000;
  const summaryQuery = useQuery({ queryKey: ["work-hub", "dashboard-task-summary", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, user?.role, user?.vendorRole],
    queryFn: ({ signal }) => readDashboardTaskSummary(path => startupRead(path, { signal, cache: "no-store" })), enabled: enabled && Boolean(user), retry: false, refetchInterval: refreshInterval });
  const summary = {...summaryQuery, data: enabled ? summaryQuery.data : undefined, isError: enabled && summaryQuery.isError};
  const tasksQuery = useQuery({ queryKey: ["work-hub", "dashboard-tasks", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, user?.role, user?.vendorRole],
    queryFn: ({ signal }) => readDashboardTasks(path => workHubRequest(path, { signal, cache: "no-store" })),
    enabled: enabled && Boolean(user && !requireAssignment && (selectedTaskId || taskPanel || summary.data === null)), retry: false, refetchInterval: selectedTaskId || taskPanel || summary.data === null ? refreshInterval : false });
  const tasks = {...tasksQuery, data: enabled ? tasksQuery.data : undefined, isError: enabled && tasksQuery.isError};
  const ticketsQuery = useQuery({ queryKey: ["tickets", "assignment-builder", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, user?.role],
    queryFn: () => readAssignedTickets(), enabled: enabled && Boolean(user && requireAssignment), retry: false, refetchInterval: refreshInterval });
  const tickets = {...ticketsQuery, data: enabled ? ticketsQuery.data : undefined, isError: enabled && ticketsQuery.isError};
  const company = requireAssignment ? user?.role !== "field_employee" : summary.data?.scope === "company" || summary.data === null && tasks.data?.scope === "company";
  useEffect(() => setPanel(null), [user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, user?.role, user?.vendorRole]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  const allTasks = tasks.data?.tasks ?? [];
  const allTickets = tickets.data ?? [];
  const selectedTask = selectedTaskId ? allTasks.find(task => task.id === selectedTaskId) : undefined;
  const selectedGroup = selectedTask && dashboardTaskGroup(selectedTask, company, now);
  const keepUnassigned = panel === "unassigned" && selectedTask && isUnassignedDashboardTask(selectedTask);
  const activePanel = keepUnassigned ? panel : selectedGroup ?? panel;
  const openedTaskId = selectedTask?.id;
  useEffect(() => {
    if (!openedTaskId || !activePanel) return;
    taskDetail.current?.scrollIntoView?.({ block: "nearest" });
    taskDetail.current?.focus({ preventScroll: true });
  }, [openedTaskId, activePanel]);
  const assigned = (en: string, spanish: string) => requireAssignment ? c(`${en} (tickets I'm assigned)`, `${spanish} (tickets asignados)`) : c(en, spanish);
  const rows = [
    { key: "new" as const, icon: Bell, label: assigned("New", "Nuevas") },
    { key: "unstarted" as const, icon: CirclePause, label: assigned("Unstarted", "Sin iniciar") },
    { key: "progress" as const, icon: PlayCircle, label: assigned("In Progress", "En curso") },
    { key: "stale" as const, icon: ClockAlert, label: assigned("Stale", "Estancadas") },
    { key: "completed" as const, icon: CheckCircle2, label: assigned("Completed", "Completadas") },
  ];
  const taskHref = (id?: string) => {
    const params = new URLSearchParams(search);
    if (id) params.set("task", id);
    else params.delete("task");
    return `${taskPath}${params.size ? `?${params}` : ""}`;
  };
  const toggle = (next: typeof panel) => {
    if (selectedTaskId) navigate(taskHref(), { replace: true });
    setPanel(activePanel === next ? null : next);
  };
  const body = <>
    {rows.map(row => {
      const failed = requireAssignment ? tickets.isError : summary.isError || summary.data === null && tasks.isError;
      const ticketGroup = requireAssignment && tickets.data ? assignedTicketsForGroup(company ? allTickets : allTickets.filter(ticket => ticketAssignedTo(ticket, user?.userId, user?.vendorPeopleId)), row.key, now) : undefined;
      const group = !requireAssignment && tasks.data ? dashboardTasksForGroup(allTasks, row.key, Boolean(company), now) : undefined;
      const legacyMine = requireAssignment ? ticketGroup?.filter(ticket => ticketAssignedTo(ticket, user?.userId, user?.vendorPeopleId)).length ?? 0 : group?.filter(task => (task.gateHopper?.completedById ?? task.assigneeUserId) === user?.userId).length ?? 0;
      const legacyUnassigned = group?.filter(isUnassignedDashboardTask).length ?? 0;
      const saved = requireAssignment ? undefined : summary.data?.groups[row.key];
      const total = saved ? saved.total : requireAssignment ? ticketGroup?.length : group?.length;
      const mine = saved ? saved.mine : legacyMine;
      const unassigned = saved ? saved.unassigned : legacyUnassigned;
      const loading = requireAssignment ? !tickets.data && !tickets.isError : !saved && !group;
      const value = failed ? ((typeof window !== "undefined" && /^\/gate(?:\/(?:change-over|map|history|shift-notes))?\/?$/.test(window.location.pathname)) ? "" : ((typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) ? "" : c("Unavailable", "No disponible"))) : loading || total === undefined ? ((typeof window !== "undefined" && /^\/gate(?:\/(?:change-over|map|history|shift-notes))?\/?$/.test(window.location.pathname)) ? "" : ((typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) ? "" : c("Loading…", "Cargando…"))) : <>
        {company && <><span className="hub-task-mine">{mine} {c("mine", "mías")}</span> | </>}{total}{company || row.key === "stale" ? ` ${c("total", "total")}` : ""}
</>;
      return <div data-gate-native-task-group={row.key} className={`hub-task-group${row.key === "stale" ? " hub-task-group-stale" : ""}`} key={row.key}>
        <WorkspaceRow icon={row.icon} label={row.label} value={value} onClick={() => toggle(row.key)} expanded={activePanel === row.key}
          pulseKey={liveScope ? `${liveScope}:task:${row.key}` : undefined}
          pulseValue={!failed && !loading && total !== undefined ? JSON.stringify([total, company ? mine : null, row.key === "stale" ? unassigned : null]) : undefined} />
        {activePanel === row.key && <div className="hub-inline-panel hub-task-list" role="region" aria-label={requireAssignment ? c("Assigned ticket details", "Detalles de tickets asignados") : c("Assigned task details", "Detalles de tareas asignadas")}>
          {requireAssignment && ticketGroup?.map(ticket => {
            const own = ticketAssignedTo(ticket, user?.userId, user?.vendorPeopleId);
            const stale = assignedTicketGroup(ticket, now) === "stale";
            return <div className={`hub-task-record${own ? " hub-task-mine" : ""}${stale ? " hub-task-stale" : ""}`} key={ticket.id}>
              <Link className={`hub-mini-record${own ? " hub-task-mine" : ""}${stale ? " hub-task-stale" : ""}`} href={`/tickets/${ticket.id}`}>
                <div>
                  <strong>#{ticket.id}</strong>
                  <div className="hub-task-meta"><small>{ticket.fieldEmployeeName ?? c("Unassigned", "Sin asignar")} · {ticket.status.replaceAll("_", " ")}</small></div>
                  {ticket.siteName && <small>{ticket.siteName}</small>}
                </div>
                <ChevronRight aria-hidden="true" />
              </Link>
            </div>;
          })}
          {!requireAssignment && group?.map(task => {
            const elapsed = taskElapsed(task, now), own = company && (task.gateHopper?.completedById ?? task.assigneeUserId) === user?.userId;
            const staleUnassigned = isUnassignedDashboardTask(task) && isStaleDashboardTask(task, now);
            const href = `${taskPath}?task=${encodeURIComponent(task.id)}`;
            const rowClass = `hub-mini-record${own ? " hub-task-mine" : ""}${staleUnassigned ? " hub-task-stale" : ""}`;
            if (ticketAttribution) {
              const unassigned = c("Unassigned", "Sin asignar");
              const canAssign = company && !["completed", "cancelled"].includes(task.status);
              const expanded = selectedTaskId === task.id;
              const linkHref = taskHref(expanded ? undefined : task.id);
              const keepCategoryOpen = expanded ? () => setPanel(row.key) : undefined;
              const status = task.status === "completed"
                ? elapsed ? `${c("Completed in", "Completada en")} ${elapsed}` : c("Completed", "Completada")
                : task.status === "in_progress" ? c("In progress", "En curso") : task.status.charAt(0).toUpperCase() + task.status.slice(1).replaceAll("_", " ");
              const resolution = task.gateHopper?.completionNote ?? task.completionResolution;
              return <div className="hub-task-record managed-task-record" key={task.id}>
                <div className={rowClass}>
                  <div>
                    <div className="managed-task-title"><Link href={linkHref} onClick={keepCategoryOpen} aria-expanded={expanded}><strong>{task.title}</strong></Link><DashboardTaskTicketLink taskId={task.id} title={task.title} linked={task.ticketLinked} /></div>
                    <div className="managed-task-assignee">{task.assigneeUserId
                      ? <small>{c("Assigned to", "Asignada a")} {task.assigneeName ?? `${c("Employee", "Empleado")} ${task.assigneeUserId}`}</small>
                      : canAssign ? <DashboardTaskAssignment task={task} triggerLabel={unassigned} /> : <small>{unassigned}</small>}
                    </div>
                    <small className="managed-task-status">{status}{task.status !== "completed" && elapsed && ` · ${task.assigneeUserId ? c("Assigned", "Asignada hace") : c("Created", "Creada hace")} ${elapsed}${es ? "" : " ago"}`}{staleUnassigned && ` · ${c("Over 30 days", "Más de 30 días")}`}</small>
                    <div className="managed-task-progress"><DashboardTaskCompletion task={task} progressOnly /></div>
                  </div>
                  <Link className="managed-task-open" href={linkHref} onClick={keepCategoryOpen} aria-expanded={expanded} aria-label={`${expanded ? c("Close task", "Cerrar tarea") : c("Open task", "Abrir tarea")}: ${task.title}`}><ChevronRight aria-hidden="true" /></Link>
                </div>
                {expanded && <section className="managed-task-detail" ref={taskDetail} tabIndex={-1} aria-label={`${c("Task details", "Detalles de la tarea")}: ${task.title}`}>
                  <strong>{c("Task details", "Detalles de la tarea")}</strong>
                  <p>{c("Created", "Creada")}: {new Date(task.createdAt).toLocaleString()}</p>
                  {task.description && <p>{task.description}</p>}
                  {task.siteName && <p>{task.siteName}{task.gateName ? ` · ${task.gateName}` : ""}</p>}
                  {task.dueAt && <p>{c("Due", "Vence")}: {new Date(task.dueAt).toLocaleString()}</p>}
                  {resolution && <p>{c("Resolution", "Resolución")}: {resolution}</p>}
                  {canAssign && <DashboardTaskAssignment task={task} />}
                </section>}
              </div>;
            }
            const meta = <>
              <div className="hub-task-meta"><small>{task.assigneeName ?? (task.assigneeUserId ? `${c("Employee", "Empleado")} ${task.assigneeUserId}` : c("Unassigned", "Sin asignar"))} · {task.status.replaceAll("_", " ")}</small>
                <small className="hub-task-elapsed">{elapsed ? task.status === "completed" ? `${c("Completed in", "Completada en")} ${elapsed}` : `${isUnassignedDashboardTask(task) ? c("Created", "Creada hace") : c("Assigned", "Asignada hace")} ${elapsed}${es ? "" : " ago"}` : c("Elapsed time unavailable", "Tiempo transcurrido no disponible")}{staleUnassigned && ` · ${c("Over 30 days", "Más de 30 días")}`}</small></div>
              {task.siteName && <small>{task.siteName}{task.gateName ? ` · ${task.gateName}` : ""}</small>}
            </>;
            return <div className={`hub-task-record${own ? " hub-task-mine" : ""}${staleUnassigned ? " hub-task-stale" : ""}`} key={task.id}>
              <Link className={rowClass} href={href}><div><strong>{task.title}</strong>{meta}</div><ChevronRight aria-hidden="true" /></Link>
              <div className="hub-task-footer">
              {company && !["completed", "cancelled"].includes(task.status) && <DashboardTaskAssignment task={task} />}
              <DashboardTaskCompletion task={task} />
            </div></div>;
          })}
          {failed ? <>{!(typeof window !== "undefined" && /^\/gate(?:\/(?:change-over|map|history|shift-notes))?\/?$/.test(window.location.pathname)) && <>{!(typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) && <p role="status">{requireAssignment ? c("Ticket records are unavailable.", "Los registros de tickets no están disponibles.") : c("Task records are unavailable.", "Los registros de tareas no están disponibles.")}</p>}</>}</>
            : (requireAssignment ? tickets.isPending : tasks.isPending) ? <>{!(typeof window !== "undefined" && /^\/gate(?:\/(?:change-over|map|history|shift-notes))?\/?$/.test(window.location.pathname)) && <>{!(typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) && <p role="status">{requireAssignment ? c("Loading ticket records…", "Cargando registros de tickets…") : c("Loading task records…", "Cargando registros de tareas…")}</p>}</>}</>
            : (requireAssignment ? ticketGroup?.length === 0 : group?.length === 0) && <>{!(typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) && <p>{requireAssignment ? c("No tickets in this status.", "No hay tickets con este estado.") : c("No tasks in this status.", "No hay tareas con este estado.")}</p>}</>}
        </div>}
      </div>;
    })}
  </>;
  if (embedded) return <div className="hub-task-overview" role="region" aria-label={title ?? c("Tasks", "Tareas")} data-required-assignment={requireAssignment ? "true" : undefined}><div className="ticket-assignment-builder-actions">{createLabel === "Add Ticket Assignment" && <span className="ticket-assignment-builder-label">Add ticket assignment/Manage crews</span>}{actions ?? <DashboardTaskCreateAction enabled={enabled} requireAssignment={requireAssignment} createLabel={createLabel} iconOnly={createLabel === "Add Ticket Assignment"} />}{trailingAction}</div>{body}</div>;
  return <WorkspacePanel title={title ?? c("Tasks", "Tareas")} subtitle={c("Work assignments, standalone or linked to an existing ticket", "Asignaciones de trabajo, independientes o vinculadas a un ticket existente")} icon={CheckSquare2} className="hub-task-overview" actions={actions ?? <DashboardTaskCreateAction enabled={enabled} requireAssignment={requireAssignment} createLabel={createLabel} iconOnly={createLabel === "Add Ticket Assignment"} />}>{body}</WorkspacePanel>;
}
