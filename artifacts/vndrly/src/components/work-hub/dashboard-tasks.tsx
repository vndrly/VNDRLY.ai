import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useSearch } from "wouter";
import { Bell, CheckCircle2, CheckSquare2, ChevronRight, CirclePause, ClipboardList, ClockAlert, PlayCircle } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { workHubRequest } from "@/lib/work-hub-client";
import { dashboardTaskGroup, dashboardTasksForGroup, isStaleDashboardTask, isUnassignedDashboardTask, readDashboardTaskSummary, readDashboardTasks, readDashboardUnassigned, taskElapsed, type DashboardTaskGroup } from "@/lib/dashboard-tasks";
import DashboardShiftHours from "./dashboard-shift-hours";
import DashboardTaskAssignment from "./dashboard-task-assignment";
import DashboardTaskCompletion from "./dashboard-task-completion";
import { DashboardTaskTicketLink } from "./dashboard-task-ticket-link";
import { WorkspacePanel, WorkspaceRow } from "./workspace-panel";

/** The server returns personal tasks or the authorized company's complete task list. */
export default function DashboardTasks({ liveScope, taskPath = "/work-hub/tasks", startupRead = workHubRequest, ticketAttribution = false, actions }: {
  actions?: ReactNode;
  liveScope?: string;
  taskPath?: "/work-hub/tasks" | "/work-hub/managed-crews";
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
  const summary = useQuery({ queryKey: ["work-hub", "dashboard-task-summary", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, user?.role, user?.vendorRole],
    queryFn: ({ signal }) => readDashboardTaskSummary(path => startupRead(path, { signal, cache: "no-store" })), enabled: Boolean(user), retry: false, refetchInterval: refreshInterval });
  const tasks = useQuery({ queryKey: ["work-hub", "dashboard-tasks", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, user?.role, user?.vendorRole],
    queryFn: ({ signal }) => readDashboardTasks(path => workHubRequest(path, { signal, cache: "no-store" })),
    enabled: Boolean(user && (selectedTaskId || taskPanel || summary.data === null)), retry: false, refetchInterval: selectedTaskId || taskPanel || summary.data === null ? refreshInterval : false });
  const company = summary.data?.scope === "company" || summary.data === null && tasks.data?.scope === "company";
  const hopper = useQuery({ queryKey: ["work-hub", "dashboard-unassigned", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, user?.role, user?.vendorRole],
    queryFn: ({ signal }) => readDashboardUnassigned(path => workHubRequest(path, { signal, cache: "no-store" })),
    enabled: Boolean(user && (summary.data?.scope === "self" || summary.data === null && tasks.data?.scope !== "company")), retry: false, refetchInterval: refreshInterval });
  useEffect(() => setPanel(null), [user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, user?.role, user?.vendorRole]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  const allTasks = [...new Map([...(tasks.data?.tasks ?? []), ...(hopper.data ?? [])].map(task => [task.id, task])).values()];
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
  const rows = [
    { key: "new" as const, icon: Bell, label: c("New", "Nuevas") },
    { key: "unassigned" as const, icon: ClipboardList, label: c("Unassigned", "Sin asignar") },
    { key: "unstarted" as const, icon: CirclePause, label: c("Unstarted", "Sin iniciar") },
    { key: "progress" as const, icon: PlayCircle, label: c("In Progress", "En curso") },
    { key: "stale" as const, icon: ClockAlert, label: c("Stale", "Estancadas") },
    { key: "completed" as const, icon: CheckCircle2, label: c("Completed", "Completadas") },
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
  return <WorkspacePanel title={c("Tasks", "Tareas")} subtitle={c("Work assignments, standalone or linked to an existing ticket", "Asignaciones de trabajo, independientes o vinculadas a un ticket existente")} icon={CheckSquare2} actions={actions}>
    {rows.map(row => {
      const needsHopper = row.key === "unassigned" || row.key === "stale";
      const selfScope = summary.data?.scope === "self" || summary.data === null && tasks.data?.scope === "self";
      const selfHopperPending = selfScope && needsHopper && !hopper.data;
      const failed = summary.isError || summary.data === null && tasks.isError || selfScope && needsHopper && hopper.isError;
      const group = tasks.data && (!needsHopper || company || hopper.data) ? dashboardTasksForGroup(allTasks, row.key, Boolean(company), now) : undefined;
      const legacyMine = group?.filter(task => (task.gateHopper?.completedById ?? task.assigneeUserId) === user?.userId).length ?? 0;
      const legacyUnassigned = group?.filter(isUnassignedDashboardTask).length ?? 0;
      const hopperGroup = selfScope && hopper.data ? dashboardTasksForGroup(hopper.data, row.key, false, now) : [];
      const saved = summary.data?.groups[row.key];
      const total = saved ? saved.total + hopperGroup.length : group?.length;
      const mine = saved ? saved.mine + hopperGroup.filter(task => (task.gateHopper?.completedById ?? task.assigneeUserId) === user?.userId).length : legacyMine;
      const unassigned = saved ? saved.unassigned + hopperGroup.filter(isUnassignedDashboardTask).length : legacyUnassigned;
      const loading = !saved && !group || selfHopperPending && !hopper.isError;
      const value = failed ? ((typeof window !== "undefined" && /^\/gate(?:\/(?:change-over|map|history|shift-notes))?\/?$/.test(window.location.pathname)) ? "" : ((typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) ? "" : c("Unavailable", "No disponible"))) : loading || total === undefined ? ((typeof window !== "undefined" && /^\/gate(?:\/(?:change-over|map|history|shift-notes))?\/?$/.test(window.location.pathname)) ? "" : ((typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) ? "" : c("Loading…", "Cargando…"))) : row.key === "unassigned" ? <span className="hub-task-unassigned-total">{total} {c("total", "total")}</span> : <>
        {company && <><span className="hub-task-mine">{mine} {c("mine", "mías")}</span> | </>}{total}{company || row.key === "stale" ? ` ${c("total", "total")}` : ""}
        {row.key === "stale" && <> | <span className="hub-task-unassigned-total">{unassigned} {c("unassigned", "sin asignar")}</span></>}</>;
      return <div data-gate-native-task-group={row.key} className={`hub-task-group${row.key === "stale" ? " hub-task-group-stale" : ""}`} key={row.key}>
        <WorkspaceRow icon={row.icon} label={row.label} value={value} onClick={() => toggle(row.key)} expanded={activePanel === row.key}
          pulseKey={liveScope ? `${liveScope}:task:${row.key}` : undefined}
          pulseValue={!failed && !loading && total !== undefined ? JSON.stringify([total, company ? mine : null, row.key === "stale" ? unassigned : null]) : undefined} />
        {activePanel === row.key && <div className="hub-inline-panel hub-task-list" role="region" aria-label={c("Assigned task details", "Detalles de tareas asignadas")}>
          {group?.map(task => {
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
          {failed ? <>{!(typeof window !== "undefined" && /^\/gate(?:\/(?:change-over|map|history|shift-notes))?\/?$/.test(window.location.pathname)) && <>{!(typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) && <p role="status">{c("Task records are unavailable.", "Los registros de tareas no están disponibles.")}</p>}</>}</>
            : tasks.isPending || selfHopperPending ? <>{!(typeof window !== "undefined" && /^\/gate(?:\/(?:change-over|map|history|shift-notes))?\/?$/.test(window.location.pathname)) && <>{!(typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) && <p role="status">{c("Loading task records…", "Cargando registros de tareas…")}</p>}</>}</>
            : group?.length === 0 && <>{!(typeof window !== "undefined" && /^\/work-hub\/?$/.test(window.location.pathname)) && <p>{c("No tasks in this status.", "No hay tareas con este estado.")}</p>}</>}
        </div>}
      </div>;
    })}
    <div data-gate-native-task-group="hours"><DashboardShiftHours key={JSON.stringify([user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId])} expanded={activePanel === "hours"} onToggle={() => toggle("hours")} /></div>
  </WorkspacePanel>;
}
