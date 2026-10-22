import WorkdayControls from "@/components/workday-controls";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Bell, CalendarDays, Car, CheckCircle2, CheckSquare2, ChevronRight, Clock3, Download, Folder, MapPin, MessageCircle, MessageSquare, Phone, PlayCircle, Search, Shield, Sun, UserCheck, Users, ClipboardList, Smartphone, type LucideIcon } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import { workHubRequest } from "@/lib/work-hub-client";
import { changeOverRequest } from "@/lib/change-over-api";
import { visitsApi } from "@/lib/visits-api";
import { useDailyWork } from "./daily-workspace";
import { WorkHubPageHeading } from "./chrome";
import { ActivityDashboard } from "./activity-dashboard";
import { AccountWorkspace, canUseGateWorkspace } from "./account-workspace";
import "./home.css";

type Row = Record<string, any>;
async function read<T>(path: string): Promise<T> {
  const response = await fetch(path, { credentials: "include", signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error("Work Hub source unavailable");
  return response.json();
}
function elapsedHours(row: Row) {
  const started = Date.parse(row.createdAt ?? ""), ended = Date.parse(row.updatedAt ?? row.createdAt ?? "");
  return Number.isFinite(started) && Number.isFinite(ended) ? Math.max(0, ended - started) / 3600000 : 0;
}
function HomeRow({ icon: Icon, label, value, href, onClick, expanded }: { icon: LucideIcon; label: string; value?: string; href?: string; onClick?: () => void; expanded?: boolean }) {
  const contents = <><Icon aria-hidden="true" className="hub-row-icon" /><span className="hub-row-label">{label}</span>{value && <span className="hub-row-value">{value}</span>}<ChevronRight aria-hidden="true" className="hub-chevron" /></>;
  return href ? <Link href={href} className="hub-home-row">{contents}</Link> : <button type="button" className="hub-home-row" onClick={onClick} aria-expanded={expanded}>{contents}</button>;
}
function HomeCard({ title, subtitle, icon: Icon, children }: { title: string; subtitle: string; icon: LucideIcon; children: ReactNode }) {
  return <section className="hub-home-card" aria-label={title}><header className="hub-card-heading"><span className="hub-card-icon"><Icon aria-hidden="true" /></span><div><h2>{title}</h2><p>{subtitle}</p></div></header>{children}</section>;
}

/** Uses the same authenticated sources as the existing modules; no company-wide data is inferred. */
export function WorkHubHome() {
  const { user } = useAuth(), brand = useBrand(), { i18n } = useTranslation();
  const es = i18n.language.startsWith("es"), c = (en: string, spanish: string) => es ? spanish : en;
  const qc = useQueryClient();
  const identity = [user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId];
  const [panel, setPanel] = useState<"work" | "safety" | "coverage" | "on-shift" | "tasks-new" | "tasks-progress" | "tasks-completed" | null>(null);
  const [search, setSearch] = useState("");
  const home = useQuery<Row>({ queryKey: ["work-hub", "home", ...identity], queryFn: () => workHubRequest("/home"), enabled: !!user, refetchInterval: 15000 });
  const channels = useQuery<Row[]>({ queryKey: ["work-hub", "/channels", ...identity], queryFn: () => workHubRequest("/channels"), enabled: !!user, refetchInterval: 15000 });
  const operations = useQuery({ queryKey: ["work-hub-home-operations", ...identity], queryFn: () => read<{ categories: string[] }>("/api/company-operations"), enabled: !!user?.vendorId });
  const gate = canUseGateWorkspace(user, operations.data?.categories ?? []);
  const sites = useQuery({ queryKey: ["work-hub-home-gates", ...identity], queryFn: () => changeOverRequest<{ sites: { id: number; name: string }[] }>("/sites"), enabled: gate, retry: false, refetchInterval: 30000 });
  const visits = useQuery({ queryKey: ["work-hub-home-visits", ...identity], queryFn: () => visitsApi.list({ activeOnly: true, limit: 100 }), enabled: gate, retry: false, refetchInterval: 15000 });
  const coverage = useQuery({ queryKey: ["work-hub-home-coverage", ...identity], queryFn: () => read<{ coverage: Row[] }>("/api/implementation-a/workforce/coverage"), enabled: gate, retry: false, refetchInterval: 30000 });
  const gateCoverage = useQuery({ queryKey: ["work-hub-home-gate-coverage", ...identity], queryFn: () => changeOverRequest<{ staff: Row[]; duties: Row[] }>("/coverage-map"), enabled: gate, retry: false, refetchInterval: 15000 });
  const notices = useQuery({ queryKey: ["work-hub-home-notices", ...identity], queryFn: () => read<Row[] | { items: Row[]; nextCursor?: string }>("/api/notifications?limit=100"), enabled: !!user, refetchInterval: 30000 });
  const { work, safety, pending } = useDailyWork();
  const acknowledge = useMutationAcknowledgement(qc);
  const activity = useQuery<Row[]>({ queryKey: ["work-hub", "/activity", ...identity], queryFn: () => workHubRequest("/activity"), enabled: !!user, refetchInterval: 15000 });
  const people = useQuery<Row[]>({ queryKey: ["work-hub", "/people", ...identity], queryFn: () => workHubRequest("/people"), enabled: !!user });
  useEffect(() => { setPanel(null); setSearch(""); }, [user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId]);
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const source = new EventSource("/api/work-hub/events", { withCredentials: true });
    source.onmessage = () => { void qc.invalidateQueries({ queryKey: ["work-hub"] }); void qc.invalidateQueries({ queryKey: ["daily-my-work"] }); };
    return () => source.close();
  }, [qc, ...identity]);

  const now = Date.now(), tasks: Row[] | undefined = home.data?.tasks;
  const activeTasks = tasks?.filter(row => !["completed", "cancelled", "archived"].includes(row.status));
  const assignedTasks = tasks?.filter(row => row.assigneeUserId === user?.userId) ?? [];
  const taskGroups = {
    new: assignedTasks.filter(row => ["new", "open", "assigned", "pending"].includes(row.status)),
    progress: assignedTasks.filter(row => ["in_progress", "started", "active"].includes(row.status)),
    completed: assignedTasks.filter(row => row.status === "completed"),
  };
  const taskHours = tasks ? assignedTasks.reduce((total, task) => total + elapsedHours(task), 0) : undefined;
  const coverageGaps = coverage.data?.coverage.filter(row => row.state !== "covered" && Number(row.assignedCount ?? 0) < Number(row.requiredCount ?? 0)) ?? [];
  const staffingCandidates = useQuery({
    queryKey: ["work-hub-home-staffing-candidates", ...identity, ...coverageGaps.map(row => row.shiftId)],
    queryFn: async (): Promise<Row[]> => Promise.all(coverageGaps.map(async gap => ({ ...(await read<Row>(`/api/work-hub/shifts/${encodeURIComponent(gap.shiftId)}/staffing-candidates`)), shiftId: gap.shiftId }))),
    enabled: gate && panel === "coverage" && coverageGaps.length > 0,
    retry: false,
  });
  const onShift = gateCoverage.data?.staff.filter(row => row.onDuty && row.assignment && row.assignment !== "No active assignment recorded") ?? [];
  const selectedTasks = panel === "tasks-new" ? taskGroups.new : panel === "tasks-progress" ? taskGroups.progress : panel === "tasks-completed" ? taskGroups.completed : [];
  const calendar = home.data ? [
    ...(home.data.shifts ?? []).filter(({ shift, assignment }: Row) => !["cancelled", "completed"].includes(shift.milestoneStatus) && !["cancelled", "declined"].includes(assignment?.status)).map(({ shift }: Row) => ({ id: `shift-${shift.id}`, title: shift.title ?? c("Scheduled shift", "Turno programado"), at: shift.startsAt, end: shift.endsAt, href: "/work-hub/calendar" })),
    ...(home.data.meetings ?? []).filter(({ occurrence }: Row) => occurrence.status !== "cancelled").map(({ meeting, occurrence }: Row) => ({ id: `meeting-${occurrence.id}`, title: meeting?.title ?? c("Meeting", "Reunión"), at: occurrence.startsAt, end: occurrence.endsAt, href: `/work-hub/meetings?meeting=${encodeURIComponent(occurrence.id)}` })),
    ...(activeTasks ?? []).filter(task => task.dueAt).map(task => ({ id: `task-${task.id}`, title: task.title, at: task.dueAt, end: task.dueAt, href: `/work-hub/tasks?task=${encodeURIComponent(task.id)}` })),
  ].filter(item => Date.parse(item.end ?? item.at) >= now).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) : undefined;
  const noticeRows = notices.data ? Array.isArray(notices.data) ? notices.data : notices.data.items : undefined;
  const attentionNotices = noticeRows?.filter(n => n.type !== "safety_event_closed" && (!n.isRead || ["cert_expired", "cert_expiring", "safety_stop_work", "safety_event_hipo"].includes(n.type)) && !pending.some(event => n.link === `/safety/${event.id}`) && !(activeTasks ?? []).some(task => n.link === `/work-hub/tasks/${task.id}` || n.link === `/work-hub/tasks?task=${task.id}`));
  const openAnnouncements = home.data?.announcements?.filter(({ announcement, recipient }: Row) => announcement.urgency === "urgent" || announcement.acknowledgementRequired && !recipient?.acknowledgedAt) ?? [];
  const attentionCount = activeTasks && safety.isSuccess && attentionNotices ? activeTasks.length + pending.length + attentionNotices.length + openAnnouncements.length : undefined;
  const workCount = work.data && !work.data.unavailable.length && (!gate || sites.isSuccess) ? work.data.items.length + (gate ? sites.data?.sites.length ?? 0 : 0) : undefined;
  const unavailable = c("Unavailable", "No disponible"), count = (value?: number, suffix = c("items", "elementos")) => value === undefined ? unavailable : `${value} ${suffix}`;
  const toggle = (next: typeof panel) => setPanel(panel === next ? null : next);
  const unread = channels.data?.reduce((total, row) => total + Number(row.unreadCount ?? 0), 0);
  const utilities = [
    { label: c("Search", "Buscar"), icon: Search, href: "/work-hub/search" },
    { label: c("Files & Inventory", "Archivos e inventario"), icon: Folder, href: "/work-hub/files" },
    ...(home.data?.capabilities?.canViewExports && home.data.capabilities.allowedExportDatasets?.length ? [{ label: c("Exports", "Exportaciones"), icon: Download, href: "/work-hub/implementation-exports" }] : []),
    { label: c("Site Presence", "Presencia en el sitio"), icon: MapPin, href: "/work-hub/site-presence" },
  ];

  return <section className="work-hub-home" aria-label="Work Hub workspace" data-testid="work-hub-activity">
    <WorkHubPageHeading module="activity" title="Work Hub" backFallbackHref="/" compact />
    <WorkdayControls />
    {home.isPending && <p role="status">{c("Loading Work Hub…", "Cargando Work Hub…")}</p>}
    {home.isError && <p role="alert">{c("Work Hub summaries are unavailable. Open a row to check its records.", "Los resúmenes no están disponibles. Abra una fila para consultar sus registros.")}</p>}
    <div className="hub-home-columns">
      <HomeCard title={c("Today", "Hoy")} subtitle={c("Your schedule, work, and priorities", "Su horario, trabajo y prioridades")} icon={Sun}>
        <HomeRow icon={CalendarDays} label={c("Calendar", "Calendario")} value={count(calendar?.length, c("upcoming", "próximos"))} href="/work-hub/calendar" />
        <HomeRow icon={Clock3} label={user?.managedSubcontractor ? c("My Hours", "Mis horas") : c("My Work", "Mi trabajo")} value={user?.managedSubcontractor ? c("Open", "Abrir") : count(workCount)} href={user?.managedSubcontractor ? "/work-hub/calendar" : undefined} onClick={() => toggle("work")} expanded={user?.managedSubcontractor ? undefined : panel === "work"} />
        <HomeRow icon={Bell} label={c("Needs Attention", "Requiere atención")} value={count(attentionCount)} onClick={() => document.getElementById("hub-home-attention")?.scrollIntoView({ behavior: "smooth", block: "start" })} />
        <HomeRow icon={Shield} label={c("Safety", "Seguridad")} value={count(safety.isSuccess ? pending.length : undefined)} onClick={() => toggle("safety")} expanded={panel === "safety"} />
        <HomeRow icon={CheckSquare2} label={c("Tasks & Forms", "Tareas y formularios")} value={count(activeTasks?.length)} href="/work-hub/tasks" />
      </HomeCard>
      <HomeCard title={c("Communications", "Comunicaciones")} subtitle={c("Chats, calls, and meetings", "Chats, llamadas y reuniones")} icon={MessageCircle}>
        <HomeRow icon={MessageSquare} label={c("Chats", "Chats")} value={count(unread, c("unread", "sin leer"))} href="/work-hub/chat" />
        <HomeRow icon={Phone} label={c("Calls", "Llamadas")} value={c("Recent", "Recientes")} href="/work-hub/calls" />
        <HomeRow icon={CalendarDays} label={c("Meetings", "Reuniones")} value={count(home.data?.meetings?.filter(({ occurrence }: Row) => occurrence.status !== "cancelled" && Date.parse(occurrence.endsAt ?? occurrence.startsAt) >= now).length, c("upcoming", "próximas"))} href="/work-hub/meetings" />
      </HomeCard>
      {gate && <HomeCard title={c("Workforce", "Personal")} subtitle={c("Coverage, availability, and gate duty", "Cobertura, disponibilidad y servicio de acceso")} icon={Users}>
        <HomeRow icon={AlertTriangle} label={c("Coverage Gaps", "Brechas de cobertura")} value={coverage.isSuccess ? count(coverageGaps.length, c("open", "abiertas")) : unavailable} onClick={() => toggle("coverage")} expanded={panel === "coverage"} />
        {panel === "coverage" && <div className="hub-inline-panel" role="region" aria-label={c("Coverage gap details", "Detalles de brechas de cobertura")}>
          {coverageGaps.map(gap => { const evidence = staffingCandidates.data?.find(row => row.shiftId === gap.shiftId); const available = evidence?.candidates?.filter((person: Row) => person.availability === "recorded_available" && person.eligibility?.allowed) ?? []; return <div className="hub-mini-record" key={gap.id}><div><strong>{gap.shiftTitle ?? c("Gate shift", "Turno de acceso")}</strong><small>{Number(gap.assignedCount ?? 0)} / {Number(gap.requiredCount ?? 0)} {c("assigned", "asignados")} · {new Date(gap.startsAt).toLocaleString()}</small><small>{evidence ? available.length ? `${c("Available", "Disponibles")}: ${available.map((person: Row) => person.name).join(", ")}` : c("No employees have recorded availability", "Ningún empleado tiene disponibilidad registrada") : c("Checking available employees…", "Consultando empleados disponibles…")}</small></div><div className="hub-row-actions"><Link href={`/work-hub/calendar?shift=${encodeURIComponent(gap.shiftId)}&action=assign`}>{c("Assign", "Asignar")}</Link><Link href={`/work-hub/calendar?shift=${encodeURIComponent(gap.shiftId)}&action=offer`}>{c("Offer", "Ofrecer")}</Link></div></div>; })}
          {coverage.isSuccess && !coverageGaps.length && <p>{c("No recorded coverage gaps.", "No hay brechas de cobertura registradas.")}</p>}
          {coverage.isError && <p role="status">{unavailable}</p>}
        </div>}
        <HomeRow icon={UserCheck} label={c("On Shift Now", "En turno ahora")} value={gateCoverage.isSuccess ? count(onShift.length, c("people", "personas")) : unavailable} onClick={() => toggle("on-shift")} expanded={panel === "on-shift"} />
        {panel === "on-shift" && <div className="hub-inline-panel" role="region" aria-label={c("People on gate duty", "Personal en servicio de acceso")}>
          {onShift.map(person => <Link className="hub-mini-record" href="/gate/change-over" key={person.userId}><div><strong>{person.name}</strong><small>{person.assignment}</small></div><ChevronRight aria-hidden="true" /></Link>)}
          {gateCoverage.isSuccess && !onShift.length && <p>{c("No one is currently recorded on gate duty.", "Nadie está registrado actualmente en servicio de acceso.")}</p>}
          {gateCoverage.isError && <p role="status">{unavailable}</p>}
        </div>}
      </HomeCard>}
      <HomeCard title={c("Tasks", "Tareas")} subtitle={c("A task is an unticketed work assignment", "Una tarea es una asignación de trabajo sin ticket")} icon={CheckSquare2}>
        <HomeRow icon={Bell} label={c("New", "Nuevas")} value={tasks ? String(taskGroups.new.length) : unavailable} onClick={() => toggle("tasks-new")} expanded={panel === "tasks-new"} />
        <HomeRow icon={PlayCircle} label={c("In Progress", "En curso")} value={tasks ? String(taskGroups.progress.length) : unavailable} onClick={() => toggle("tasks-progress")} expanded={panel === "tasks-progress"} />
        <HomeRow icon={CheckCircle2} label={c("Completed", "Completadas")} value={tasks ? String(taskGroups.completed.length) : unavailable} onClick={() => toggle("tasks-completed")} expanded={panel === "tasks-completed"} />
        <HomeRow icon={Clock3} label={c("Hours", "Horas")} value={taskHours === undefined ? unavailable : `${taskHours.toFixed(1)} h`} href="/work-hub/tasks" />
        {panel?.startsWith("tasks-") && <div className="hub-inline-panel" role="region" aria-label={c("Assigned task details", "Detalles de tareas asignadas")}>
          {selectedTasks.map(task => <Link className="hub-mini-record" href={`/work-hub/tasks?task=${encodeURIComponent(task.id)}`} key={task.id}><div><strong>{task.title}</strong><small>{String(task.status).replaceAll("_", " ")} · {elapsedHours(task).toFixed(1)} h</small></div><ChevronRight aria-hidden="true" /></Link>)}
          {!selectedTasks.length && <p>{c("No assigned tasks in this status.", "No hay tareas asignadas con este estado.")}</p>}
        </div>}
      </HomeCard>
    </div>
    <section aria-label={c("More tools", "Más herramientas")}><h2 className="hub-tools-title">{c("More tools", "Más herramientas")}</h2><div className="hub-home-tools">{utilities.map(({ label, icon: Icon, href }) => <Link className="hub-tool" href={href} key={href}><Icon aria-hidden="true" />{label}</Link>)}</div></section>
    {panel === "work" && <section className="hub-home-card hub-detail" aria-label={c("My Work", "Mi trabajo")}><h2>{c("My Work", "Mi trabajo")}</h2>
      {work.isPending && <p role="status">{c("Loading your work…", "Cargando su trabajo…")}</p>}
      {(work.isError || work.data?.unavailable.length || gate && sites.isError) ? <p role="status">{c("Some work sources are unavailable. This list may be incomplete.", "Algunas fuentes no están disponibles. La lista puede estar incompleta.")}</p> : null}
      {gate && sites.data?.sites.map(site => <Link className="hub-record" href={`/gate/change-over?siteId=${site.id}`} key={`site:${site.id}`}><MapPin aria-hidden="true" />{site.name}<ChevronRight aria-hidden="true" /></Link>)}
      {work.data?.items.map(item => <Link className="hub-record" key={item.id} href={item.href}><Clock3 aria-hidden="true" /><span>{item.title}<small>{item.status.replaceAll("_", " ")}</small></span><ChevronRight aria-hidden="true" /></Link>)}
      {workCount === 0 && <p>{c("No active work in returned records.", "No hay trabajo activo en los registros recibidos.")}</p>}
    </section>}
    {panel === "safety" && <section className="hub-home-card hub-detail" aria-label="Safety needs attention"><h2>{c("Safety", "Seguridad")}</h2>{safety.isSuccess ? pending.length ? pending.map(row => <Link className="hub-record" href={`/safety/${row.id}`} key={row.id}><Shield aria-hidden="true" />{row.title}<ChevronRight aria-hidden="true" /></Link>) : <p>{c("No active safety events in returned records.", "No hay eventos de seguridad activos en los registros recibidos.")}</p> : <p role="status">{unavailable}</p>}<Link href="/safety" className="hub-text-link">{c("Open all safety records", "Abrir todos los registros de seguridad")}</Link></section>}
    <section className="hub-web-extras" aria-label="More from Work Hub"><h2>{c("More from Work Hub", "Más de Work Hub")}</h2>
    <AccountWorkspace categories={operations.data?.categories} />
    {gate && <HomeCard title={c("Gate desk", "Puesto de acceso")} subtitle={c("Your gates, visitors, and shift handoffs", "Sus accesos, visitantes y relevos de turno")} icon={Shield}>
      <div className="hub-gate-rows">
        <HomeRow icon={MapPin} label={c("Assigned sites", "Sitios asignados")} value={count(sites.isSuccess ? sites.data.sites.length : undefined)} onClick={() => toggle("work")} expanded={panel === "work"} />
        <HomeRow icon={Car} label={c("Visitors & vehicles", "Visitantes y vehículos")} value={visits.isSuccess ? `${visits.data.length}${visits.data.length === 100 ? "+" : ""} ${c("open records", "registros abiertos")}` : unavailable} href={user?.role === "field_employee" || user?.vendorRole === "gatekeeper" ? "/gate" : "/gate-log"} />
        <HomeRow icon={ClipboardList} label={c("Shift handoff", "Relevo de turno")} value={c("Open", "Abrir")} href="/gate/change-over" />
      </div>
    </HomeCard>}
    <div className="hub-home-tools"><Link className="hub-tool" href="/work-hub/channels"><Users aria-hidden="true" />{brand.name} {c("Groups", "Grupos")}</Link><Link className="hub-tool" href="/work-hub/native-work"><Smartphone aria-hidden="true" />{c("Work phone & on-call", "Teléfono y guardia")}</Link></div>
    <section id="hub-home-attention" className="hub-home-card hub-detail" aria-label="Needs Attention"><h2>{c("Needs Attention", "Requiere atención")}</h2>
      <ActivityDashboard home={home.isSuccess ? home.data : undefined} onAcknowledge={id => acknowledge.mutate(id)} acknowledging={acknowledge.isPending} />
      {acknowledge.isError && <p role="alert">{c("Acknowledgement could not be saved. Please retry.", "No se pudo guardar la confirmación. Inténtelo de nuevo.")}</p>}
      {attentionNotices?.map(row => <Link key={row.id} href={row.link?.startsWith("/") && !row.link.startsWith("//") ? row.link : "/notifications"} className="hub-record"><Bell aria-hidden="true" />{row.title}<ChevronRight aria-hidden="true" /></Link>)}
      {pending.map(row => <Link key={`safety:${row.id}`} href={`/safety/${row.id}`} className="hub-record"><Shield aria-hidden="true" />{row.title}<ChevronRight aria-hidden="true" /></Link>)}
      {activeTasks?.filter(task => Date.parse(task.updatedAt ?? task.createdAt ?? "") < now - 30 * 86400000).map(task => <Link key={task.id} href={`/work-hub/tasks?task=${encodeURIComponent(task.id)}`} className="hub-record">{task.title}<small>{c("No action for 30 days", "Sin actividad durante 30 días")}</small></Link>)}
      <Link href="/notifications" className="hub-text-link">{c("Open all notifications", "Abrir todas las notificaciones")}</Link>
      <section aria-label="Upcoming calendar"><h3>{c("Next on your calendar", "Próximo en su calendario")}</h3><ul>{calendar?.slice(0, 5).map(item => <li key={item.id}><Link className="hub-record" href={item.href}>{item.title} · {new Date(item.at).toLocaleString()}</Link></li>)}</ul>{calendar === undefined ? <p>{unavailable}</p> : !calendar.length && <p>{c("No upcoming items.", "No hay próximos elementos.")}</p>}</section>
      <section aria-label="Documents needing review"><h3>{c("Needs review", "Por revisar")}</h3>{home.data?.reviewItems?.map((item: Row) => <Link className="hub-record" key={item.id} href={item.deepLink ?? "/work-hub/files"}>{item.title ?? item.fileName}</Link>)}{home.data?.reviewItems === undefined ? <Link href="/work-hub/files" className="hub-text-link">{c("Open Files & Notes to check reviews", "Abra Archivos y notas para consultar revisiones")}</Link> : !home.data.reviewItems.length && <p>{c("No documents need review.", "No hay documentos por revisar.")}</p>}</section>
    </section>
    <section className="hub-home-card hub-detail" aria-label="Recent activity"><h2>{c("Recent activity", "Actividad reciente")}</h2><div role="search" aria-label="Search activity"><input className="hub-search" aria-label="Filter activity" placeholder={c("Search activity", "Buscar actividad")} value={search} onChange={e => setSearch(e.target.value)} /></div>{activity.isError && <p role="alert">{unavailable}</p>}{activity.isPending && <p role="status">{c("Loading activity…", "Cargando actividad…")}</p>}{activity.data?.filter(row => `${row.body} ${row.channelName}`.toLowerCase().includes(search.toLowerCase())).map(row => <Link key={row.id} href={`/work-hub/chat?channel=${encodeURIComponent(row.channelId)}`} className="hub-record"><MessageSquare aria-hidden="true" /><span><strong>{row.channelName}</strong><small>{String(row.body).replace(/@\[(\d+)\]/g, (_, id) => `@${people.data?.find(person => String(person.userId ?? person.id) === id)?.displayName ?? c("teammate", "compañero")}`)}</small></span><ChevronRight aria-hidden="true" /></Link>)}{activity.isSuccess && !activity.data.length && <p>{c("Your activity will appear here as your team collaborates.", "Su actividad aparecerá aquí cuando su equipo colabore.")}</p>}</section>
    </section>
  </section>;
}

function useMutationAcknowledgement(qc: ReturnType<typeof useQueryClient>) {
  return useMutation({ mutationFn: (id: string) => workHubRequest(`/announcements/${id}/acknowledge`, { method: "POST", body: "{}" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["work-hub", "home"] }) });
}
