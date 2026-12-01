import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apiFetch } from "@/lib/api";
import { useWorkHubHomeOperations, useWorkHubHomeSources, type WorkHubHome } from "@/hooks/use-work-hub-home";
import HomeTodayCard, { type TodayCardRow } from "./HomeTodayCard";

type WorkItem = { key: string | number; title: string; href?: string; assignedAt?: string | null };
type Ticket = { id: number; ticketNumber?: string | null; status: string; assignedAt?: string | null; createdAt?: string };
type Run = { id: string; title: string; status: string; driverUserId?: number; events?: { type: string; recordedAt?: string }[] };
type FleetPage = { runs?: Run[]; page?: { nextCursor?: string | null } };
type SafetyEvent = { id: number; title: string; status: string };

async function readAllRuns(signal: AbortSignal) {
  const path = "/api/fleet/overview";
  const first = await apiFetch<FleetPage>(path, { signal });
  const runs = [...(first.runs ?? [])];
  const seen = new Set<string>();
  let cursor = first.page?.nextCursor;
  while (cursor) {
    if (seen.has(cursor)) throw new Error("Daily pagination did not advance");
    seen.add(cursor);
    const page = await apiFetch<FleetPage>(`${path}?cursor=${encodeURIComponent(cursor)}`, { signal });
    runs.push(...(page.runs ?? []));
    cursor = page.page?.nextCursor;
  }
  return runs;
}

function activeTasks(tasks: WorkHubHome["tasks"]) {
  return tasks?.filter(task => !["completed", "cancelled", "archived"].includes(task.status));
}

export default function NativeWorkHubToday({ onNavigate, inset }: { onNavigate: (href: string) => void; inset?: number }) {
  const { i18n } = useTranslation();
  const es = i18n.language.startsWith("es");
  const c = (english: string, spanish: string) => es ? spanish : english;
  const { user, identity, home, notices } = useWorkHubHomeSources();
  const { operations, gate } = useWorkHubHomeOperations();
  const field = operations.data?.categories.includes("field") ?? false;
  const fleet = operations.data?.categories.includes("fleet") ?? false;
  const vendorOperationsPending = Boolean(user?.vendorId && operations.isPending);
  const vendorOperationsError = Boolean(user?.vendorId && operations.isError);
  const assigned = useQuery({
    queryKey: ["work-hub", "home-assigned", ...identity],
    queryFn: ({ signal }) => apiFetch<WorkHubHome>("/api/work-hub/home?workOrder=assigned", { signal }),
    enabled: Boolean(user), staleTime: 30000, refetchInterval: 30000,
  });
  const tickets = useQuery({
    queryKey: ["work-hub", "home-assigned-tickets", ...identity],
    queryFn: async ({ signal }) => {
      const result = await apiFetch<Ticket[] | { tickets?: Ticket[] }>("/api/field/open-tickets?assignedToMe=1", { signal });
      return Array.isArray(result) ? result : result.tickets ?? [];
    },
    enabled: field, staleTime: 30000, refetchInterval: 30000,
  });
  const runs = useQuery({
    queryKey: ["work-hub", "home-fleet-runs", ...identity],
    queryFn: ({ signal }) => readAllRuns(signal),
    enabled: fleet, staleTime: 30000, refetchInterval: 30000,
  });
  const safety = useQuery({
    queryKey: ["work-hub", "home-safety", ...identity],
    queryFn: ({ signal }) => apiFetch<{ data: SafetyEvent[] }>("/api/safety/events?limit=50", { signal }),
    enabled: Boolean(user), staleTime: 30000, refetchInterval: 30000,
  });
  const sites = useQuery({
    queryKey: ["work-hub", "home-gate-sites", ...identity],
    queryFn: ({ signal }) => apiFetch<{ sites: { id: number; name: string }[] }>("/api/gate-change-over/sites", { signal }),
    enabled: gate, staleTime: 30000, refetchInterval: 30000, retry: false,
  });

  const tasks = activeTasks(home.data?.tasks);
  const now = Date.now();
  const calendar = home.data && [
    ...(home.data.shifts ?? []).filter(({ shift, assignment }) =>
      !["cancelled", "completed"].includes(shift.milestoneStatus) && !["cancelled", "declined"].includes(assignment?.status ?? "")
    ).map(({ shift }) => ({
      key: `shift-${shift.id}`, title: shift.title ?? c("Scheduled shift", "Turno programado"),
      at: shift.startsAt, end: shift.endsAt, href: "/work-hub/calendar",
    })),
    ...(home.data.meetings ?? []).filter(({ occurrence }) => occurrence.status !== "cancelled").map(({ meeting, occurrence }) => ({
      key: `meeting-${occurrence.id}`, title: meeting?.title ?? c("Meeting", "Reunión"), at: occurrence.startsAt, end: occurrence.endsAt,
      href: `/work-hub/chat?view=meetings&meeting=${encodeURIComponent(occurrence.id)}`,
    })),
    ...(tasks ?? []).flatMap(task => task.dueAt ? [{
      key: `task-${task.id}`, title: task.title, at: task.dueAt, end: task.dueAt,
      href: `/work-hub/tasks?task=${encodeURIComponent(task.id)}`,
    }] : []),
  ].filter(item => Date.parse(item.end ?? item.at) >= now).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  const workItems: WorkItem[] = [
    ...(activeTasks(assigned.data?.tasks) ?? []).map(task => ({
      key: `task:${task.id}`, assignedAt: task.assignedAt ?? task.createdAt, title: task.title,
      href: `/work-hub/tasks?task=${encodeURIComponent(task.id)}`,
    })),
    ...(field ? tickets.data ?? [] : []).filter(ticket => !["approved", "funds_dispersed", "cancelled", "denied"].includes(ticket.status)).map(ticket => ({
      key: `ticket:${ticket.id}`, assignedAt: ticket.assignedAt ?? ticket.createdAt, title: ticket.ticketNumber ?? `Ticket #${ticket.id}`,
      href: `/tickets/${ticket.id}`,
    })),
    ...(fleet ? runs.data ?? [] : []).filter(run => run.driverUserId === user?.id && !["draft", "completed", "cancelled"].includes(run.status)).map(run => ({
      key: `run:${run.id}`, assignedAt: [...(run.events ?? [])].reverse().find(event => ["dispatch", "reassign"].includes(event.type))?.recordedAt,
      title: run.title, href: `/fleet/runs/${encodeURIComponent(run.id)}`,
    })),
    ...(assigned.data?.shifts ?? []).filter(({ shift, assignment }) => shift.ownerOrgId === (user?.vendorId ?? user?.partnerId) &&
      !["cancelled", "declined"].includes(assignment?.status ?? "") && !["cancelled", "completed"].includes(shift.milestoneStatus)
    ).map(({ shift, assignment }) => ({
      key: `shift:${shift.id}`, assignedAt: assignment?.createdAt, title: shift.title ?? "Assigned shift",
      href: `/work-hub/shifts?shift=${encodeURIComponent(shift.id)}`,
    })),
  ];
  workItems.sort((a, b) => (Date.parse(b.assignedAt ?? "") || 0) - (Date.parse(a.assignedAt ?? "") || 0) ||
    String(a.key).localeCompare(String(b.key)));
  const gateSites = gate ? sites.data?.sites ?? [] : [];
  const workLoading = vendorOperationsPending || assigned.isPending || (field && tickets.isPending) || (fleet && runs.isPending) || (gate && sites.isPending);
  const workError = vendorOperationsError || assigned.isError || (field && tickets.isError) || (fleet && runs.isError) || (gate && sites.isError);
  const workCount = workLoading || workError ? undefined : workItems.length + gateSites.length;

  const pendingSafety = safety.data?.data.filter(row => !["resolved", "closed", "cancelled", "draft"].includes(row.status)) ?? [];
  const safetyItems = pendingSafety.map(row => ({ key: row.id, title: row.title, href: `/safety/${row.id}` }));
  const attentionNotices = notices.data?.filter(notice => notice.type !== "safety_event_closed" &&
    (!notice.isRead || ["cert_expired", "cert_expiring", "safety_stop_work", "safety_event_hipo"].includes(notice.type)) &&
    !safetyItems.some(item => notice.link === item.href) &&
    !(tasks ?? []).some(task => notice.link === `/work-hub/tasks/${task.id}` || notice.link === `/work-hub/tasks?task=${task.id}`));
  const openAnnouncements = home.data?.announcements?.filter(({ announcement, recipient }) =>
    announcement.urgency === "urgent" || (announcement.acknowledgementRequired && !recipient?.acknowledgedAt)) ?? [];
  const attentionCount = tasks && safety.isSuccess && attentionNotices
    ? tasks.length + pendingSafety.length + attentionNotices.length + openAnnouncements.length
    : undefined;
  const taskItems = (tasks ?? []).map(task => ({ key: task.id, title: task.title, href: `/work-hub/tasks?task=${task.id}` }));

  function items(records: readonly WorkItem[]) {
    return records.map(({ key, title, href }) => ({ key, title, onPress: href ? () => onNavigate(href) : undefined }));
  }

  function count(value: number | undefined, loading: boolean) {
    if (value !== undefined) return `${value} ${c("items", "elementos")}`;
    return loading ? "" : c("Unavailable", "No disponible");
  }

  const rows: TodayCardRow[] = [
    { key: "calendar", label: c("Calendar", "Calendario"), value: count(calendar?.length, home.isPending),
      items: items(calendar ?? []), empty: calendar?.length === 0 ? c("No upcoming calendar items.", "No hay próximos eventos.") : undefined },
    { key: "work", label: c("My Work", "Mi trabajo"), value: count(workCount, workLoading),
      warning: workError ? c("Some work sources are unavailable. This list may be incomplete.", "Algunas fuentes no están disponibles. La lista puede estar incompleta.") : undefined,
      items: items([...workItems, ...gateSites.map(site => ({ key: site.id, title: site.name, href: `/gate/change-over?siteId=${site.id}` }))]),
      empty: workCount === 0 ? c("No active work items.", "No hay trabajo activo.") : undefined },
    { key: "attention", label: c("Needs Attention", "Requiere atención"),
      value: count(attentionCount, home.isPending || safety.isPending || notices.isPending),
      items: items([
        ...taskItems,
        ...(attentionNotices ?? []).map(notice => ({ key: notice.id, title: notice.title, href: notice.link || "/work-hub/chat?view=notifications" })),
        ...safetyItems,
        ...openAnnouncements.map(({ announcement }) => ({ key: announcement.id, title: announcement.title })),
      ]),
      empty: attentionCount === 0 ? c("Nothing needs attention.", "Nada requiere atención.") : undefined },
    { key: "safety", label: c("Safety", "Seguridad"), value: count(safety.isSuccess ? pendingSafety.length : undefined, safety.isPending),
      items: items(safetyItems), empty: safety.isSuccess && !pendingSafety.length ? c("No active safety items.", "No hay elementos de seguridad activos.") : undefined },
    { key: "tasks", label: c("Tasks & Crews", "Tareas y cuadrillas"), value: count(tasks?.length, home.isPending),
      items: items(taskItems), empty: tasks?.length === 0 ? c("No active tasks.", "No hay tareas activas.") : undefined },
  ];
  return <HomeTodayCard title={c("Today", "Hoy")} subtitle={c("Your schedule, work, and priorities", "Su horario, trabajo y prioridades")}
    rows={rows} inset={inset} />;
}
