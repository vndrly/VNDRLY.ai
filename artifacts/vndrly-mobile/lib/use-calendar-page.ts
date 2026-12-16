import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import { useAuth } from "@/hooks/use-auth";
import { mobileOwner } from "@/lib/work-hub-mobile";
import { normalizeUnifiedCalendar, type UnifiedCalendarSources } from "@/lib/unified-work-calendar";
import { readDashboardShiftHours, readEmployeeCalendarContext } from "../../vndrly/src/lib/dashboard-shift-hours";
import type { ProjectTimelineContext } from "./calendar-project-timeline";

export const calendarKinds = ["Meeting", "Shift", "Task", "Event", "Field Ticket", "Fleet Run"] as const;
export type CalendarKind = typeof calendarKinds[number];
type RecordFields = {
  id: string | number; title?: string | null; startsAt?: string | null; endsAt?: string | null; timezone?: string | null; allDay?:boolean; timeBasis?:string; linkedTicketId?:number|null;
  siteName?: string | null; locationName?: string | null; employeeName?: string | null; crewName?: string | null;
  subcontractorName?: string | null; status?: string | null; milestoneStatus?: string | null;
  projectName?: string | null; instructions?: string | null; description?: string | null;
  gateStationId?: string | null; siteLocationId?: number | null; priority?: string | null; urgent?: boolean;
  assigneeUserId?:number|null;assigneeUserIds?:number[];workerUserId?:number|null;assignees?:{userId:number;name:string}[];assignmentStatuses?:string[];scheduleStatus?:string|null;
};
export type CalendarRecord = RecordFields & { kind: CalendarKind; route?: string; milliseconds?: number; recorded?: boolean };
type CalendarResponse = {
  shifts: { item: RecordFields }[];
  tasks: { item: RecordFields & { dueAt?: string | null; gateHopper?: { completedAt?: string; completionNote?: string } | null } }[];
  meetings: { item: { occurrence: RecordFields; meeting: { title?: string | null; calendarEvent?: boolean; agenda?: string | null } } }[];
};
export type CalendarChannel = { id: string; name?: string; channelName?: string; unreadCount?: number };
export const defaultCalendarFilters: ProjectTimelineContext["filters"] = { search: "", employee:'all', site: "all", kind: "all", status: "all" };

export function filterCalendarRecords(items: CalendarRecord[], filters: ProjectTimelineContext["filters"]) {
  const needle = filters.search.trim().toLowerCase();
  return items.filter(item => {
    const site = item.siteName ?? item.locationName ?? "";
    const searchable = [item.title, item.projectName, item.employeeName, item.crewName, item.subcontractorName, site].filter(Boolean).join(" ").toLowerCase();
    return (!needle || searchable.includes(needle)) && (filters.site === "all" || filters.site === site)
      && (!filters.employee || filters.employee==='all' || item.assigneeUserIds?.includes(Number(filters.employee)) || item.assigneeUserId===Number(filters.employee) || item.workerUserId===Number(filters.employee))
      && (filters.kind === "all" || filters.kind === item.kind)
      && (filters.status === "all" || filters.status === (item.scheduleStatus ?? item.status ?? item.milestoneStatus) || item.assignmentStatuses?.includes(filters.status));
  });
}

export function useCalendarPage(range: { start: string; end: string }, employeeView: boolean, employeeId?: number) {
  const { user, activeMembershipId } = useAuth();
  const scope = captureAuthScope();
  const owner = mobileOwner(user);
  const identity = [user?.id, activeMembershipId, user?.vendorId, user?.partnerId];
  const admin = user?.role === "admin" || user?.availableMemberships?.some(m => m.id === activeMembershipId && m.role === "admin") === true;
  const manages = Boolean(user && !user.managedSubcontractor && (admin || ["office", "both"].includes(user.vendorRole ?? "")));
  const personal = !admin && (user?.vendorRole === "gatekeeper" || user?.role === "field_employee");
  const workerId = employeeView ? employeeId : personal ? user?.id : undefined;
  const clockId = employeeView ? employeeId : user?.id;
  const employee = useQuery({
    queryKey: ["work-hub", "calendar-employee", ...identity, employeeId],
    enabled: Boolean(employeeView && employeeId && user && owner), retry: false, refetchInterval: 15_000,
    queryFn: ({ signal }) => readEmployeeCalendarContext({ userId: user!.id, owner: owner! }, employeeId!,
      path => apiFetch(`/api/work-hub${path}`, { signal, cache: "no-store" }, scope)),
  });
  const authorized = !employeeView || Boolean(employee.isSuccess && !employee.isError);
  const readEnabled = Boolean(user && authorized);
  const queryParams = new URLSearchParams({ ...range, ...(workerId ? { workerUserId: String(workerId) } : {}) });
  const calendar = useQuery({
    queryKey: ["work-hub", "calendar", ...identity, range.start, range.end, workerId],
    enabled: readEnabled,
    queryFn: ({ signal }) => apiFetch<CalendarResponse>(`/api/work-hub/calendar?${queryParams}`, { signal }, scope),
  });
  const workday = useQuery({
    queryKey: ["work-hub", "calendar-recorded-shifts", ...identity, range.start, range.end, clockId],
    enabled: Boolean(readEnabled && owner && clockId), retry: false, refetchInterval: 15_000,
    queryFn: ({ signal }) => readDashboardShiftHours({ ...range, owner: owner!, userId: clockId! },
      path => apiFetch(`/api/work-hub${path}`, { signal, cache: "no-store" }, scope)),
  });
  const channels = useQuery({
    queryKey: ["work-hub", "calendar-channels", ...identity], enabled: Boolean(user && !employeeView),
    queryFn: ({ signal }) => apiFetch<CalendarChannel[]>("/api/work-hub/channels", { signal }, scope),
  });
  const company = useQuery({
    queryKey: ["work-hub", "calendar-company", ...identity], enabled: Boolean(user?.vendorId && !employeeView), retry: false,
    queryFn: ({ signal }) => apiFetch<{ categories: string[] }>("/api/company-operations", { signal }, scope),
  });
  const operations = useQuery({
    queryKey: ["work-hub", "calendar-operations", ...identity, range.start, range.end, company.data?.categories],
    enabled: Boolean(readEnabled && !employeeView && !personal && company.data?.categories.some(value => value === "field" || value === "fleet")),
    queryFn: async ({ signal }) => {
      type Fleet = NonNullable<UnifiedCalendarSources["fleet"]> & { page?: { nextCursor?: string | null } };
      const categories = company.data?.categories ?? [];
      const fleet = async () => {
        const runs: NonNullable<Fleet["runs"]> = [];
        const seen = new Set<string>();
        let cursor: string | null | undefined;
        do {
          const result: Fleet = await apiFetch<Fleet>(`/api/fleet/overview${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`, { signal }, scope);
          runs.push(...(result.runs ?? []));
          cursor = result.page?.nextCursor;
          if (cursor && seen.has(cursor)) throw new Error("Fleet calendar could not load.");
          if (cursor) seen.add(cursor);
        } while (cursor);
        return { runs };
      };
      const [tickets, fleetResult] = await Promise.allSettled([
        categories.includes("field") ? apiFetch<UnifiedCalendarSources["tickets"]>(`/api/me/upcoming-schedule?${queryParams}`, { signal }, scope) : undefined,
        categories.includes("fleet") ? fleet() : undefined,
      ]);
      return {
        partial: tickets.status === "rejected" || fleetResult.status === "rejected",
        items: normalizeUnifiedCalendar({
          tickets: tickets.status === "fulfilled" ? tickets.value : undefined,
          fleet: fleetResult.status === "fulfilled" ? fleetResult.value : undefined,
        }).filter(item => Date.parse(item.startsAt) < Date.parse(range.end) && Date.parse(item.endsAt ?? item.startsAt) >= Date.parse(range.start)),
      };
    },
  });
  const items: CalendarRecord[] = authorized ? [
    ...(workday.data?.shifts ?? []).map(shift => ({
      id: `workday-${shift.id}`, kind: "Shift" as const, startsAt: shift.startedAt, endsAt: shift.endedAt,
      timezone: shift.timezone, status: shift.state, recorded: true, milliseconds: shift.milliseconds, workerUserId:clockId, employeeName:employeeView?employee.data?.employee.name:user?.displayName,
      title: employeeView ? `${employee.data?.employee.name ?? ""} — recorded shift` : "My recorded shift",
    })),
    ...(calendar.data?.shifts ?? []).map(({ item }) => ({ ...item, kind: "Shift" as const })),
    ...(calendar.data?.tasks ?? []).map(({ item }) => ({
      ...item, kind: "Task" as const, startsAt: item.gateHopper?.completedAt ?? item.dueAt,
      description: item.gateHopper?.completionNote ?? item.description,
    })),
    ...(calendar.data?.meetings ?? []).map(({ item }) => ({
      ...item.occurrence, kind: "Meeting" as CalendarKind,
      title: item.meeting.title, description: item.meeting.agenda,
    })),
    ...(operations.data?.items ?? []).map(item => ({
      ...item, route: item.route ?? undefined, kind: (item.kind === "field_ticket" ? "Field Ticket" : "Fleet Run") as CalendarKind,
    })),
  ].sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt))) : [];
  return {
    items, owner, admin, manages, personal, workerId, employee, calendar, channels,
    gateOnly: ["gatekeeper", "gate_supervisor"].includes(user?.vendorRole ?? "") || company.data?.categories.includes("gate") === true,
    unavailable: calendar.isError || workday.isError || operations.isError || operations.data?.partial === true,
    authorized,
  };
}
