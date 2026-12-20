export type DashboardTask = {
  id: string; title: string; status: string; assigneeUserId?: number | null;
  assigneeName?: string | null; createdAt: string; assignedAt?: string | null; completedAt?: string | null;
  description?: string | null; dueAt?: string | null; priority?: string;
  siteName?: string; gateName?: string;
  version?: number; ownerOrgType?: "vendor" | "partner"; ownerOrgId?: number;
  completionResolution?: string | null;
  ticketLinked?: boolean;
  gateHopper?: { completedById?: number; completedAt?: string; completionNote?: string; clearedAt?: string } | null;
};
export type DashboardTaskPage = { tasks: DashboardTask[]; scope: "self" | "company"; nextCursor: string | null };
export type DashboardTaskGroup = "new" | "unassigned" | "unstarted" | "progress" | "stale" | "completed";
export type DashboardTaskSummary = {
  scope: "self" | "company";
  groups: Record<DashboardTaskGroup, { mine: number; total: number; unassigned: number }>;
};
const HOUR = 3600000;

function unfinished(task: DashboardTask) {
  return !task.gateHopper?.clearedAt && ["new", "open", "assigned", "pending", "in_progress", "started", "active"].includes(task.status);
}
export function isUnassignedDashboardTask(task: DashboardTask) {
  return unfinished(task) && !task.assigneeUserId;
}
export function isStaleDashboardTask(task: DashboardTask, now: number) {
  return unfinished(task) && now - Date.parse(task.createdAt) > 30 * 24 * HOUR;
}
export function dashboardTasksForGroup(tasks: DashboardTask[], group: DashboardTaskGroup, company: boolean, now: number) {
  // Stale is an age view across existing task records.
  return tasks.filter(task => group === "unassigned" ? isUnassignedDashboardTask(task) : dashboardTaskGroup(task, company, now) === group)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}
export function dashboardTaskGroup(task: DashboardTask, _company: boolean, now: number): DashboardTaskGroup | null {
  if (task.gateHopper?.clearedAt) return null;
  if (task.status === "completed") return "completed";
  const unstarted = ["new", "open", "assigned", "pending"].includes(task.status);
  const progress = ["in_progress", "started", "active"].includes(task.status);
  if (!unstarted && !progress) return null;
  const age = now - Date.parse(task.assignedAt ?? task.createdAt);
  if (isStaleDashboardTask(task, now)) return "stale";
  if (isUnassignedDashboardTask(task)) return "unassigned";
  if (progress) return "progress";
  return age >= 0 && age < 48 * HOUR ? "new" : "unstarted";
}

export type AssignedTicket = {
  id: number; status: string; createdAt: string; updatedAt?: string | null;
  fieldEmployeeId?: number | null; fieldEmployeeName?: string | null;
  foremanUserId?: number | null; siteName?: string | null;
};
const COMPLETED_TICKET_STATUSES = new Set(["approved", "awaiting_payment", "funds_dispersed"]);
const PROGRESS_TICKET_STATUSES = new Set(["in_progress", "submitted", "pending_review", "completed"]);
const CLOSED_TICKET_STATUSES = new Set(["cancelled", "denied"]);
export function ticketAssignedTo(ticket: AssignedTicket, userId?: number | null, vendorPeopleId?: number | null) {
  return (vendorPeopleId != null && ticket.fieldEmployeeId === vendorPeopleId) || (userId != null && ticket.foremanUserId === userId);
}
export function assignedTicketGroup(ticket: AssignedTicket, now: number): DashboardTaskGroup | null {
  if (CLOSED_TICKET_STATUSES.has(ticket.status)) return null;
  if (COMPLETED_TICKET_STATUSES.has(ticket.status)) return "completed";
  const age = now - Date.parse(ticket.createdAt);
  if (Number.isFinite(age) && age > 30 * 24 * HOUR) return "stale";
  if (PROGRESS_TICKET_STATUSES.has(ticket.status)) return "progress";
  return Number.isFinite(age) && age >= 0 && age < 48 * HOUR ? "new" : "unstarted";
}
export function assignedTicketsForGroup(tickets: AssignedTicket[], group: DashboardTaskGroup, now: number) {
  return tickets.filter(ticket => assignedTicketGroup(ticket, now) === group)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}
export async function readAssignedTickets(): Promise<AssignedTicket[]> {
  const response = await fetch("/api/tickets?limit=500", { credentials: "include" });
  if (!response.ok) throw new Error("Tickets could not be loaded");
  const body = await response.json() as { items?: AssignedTicket[] };
  return body.items ?? [];
}

export function taskElapsed(task: DashboardTask, now: number): string | null {
  const start = Date.parse(isUnassignedDashboardTask(task) ? task.createdAt : task.assignedAt ?? task.createdAt);
  const end = task.status === "completed" ? Date.parse(task.completedAt ?? "") : now;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  const minutes = Math.floor((end - start) / 60000), hours = Math.floor(minutes / 60), days = Math.floor(hours / 24);
  return days ? `${days}d ${hours % 24}h` : hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

export async function readDashboardTasks(request: (path: string) => Promise<DashboardTaskPage>) {
  let cursor: string | null = null, scope: DashboardTaskPage["scope"] | undefined;
  const tasks: DashboardTask[] = [], seen = new Set<string>();
  do {
    const page = await request(`/tasks?dashboard=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    if (scope && scope !== page.scope) throw new Error("Task scope changed");
    scope = page.scope;
    tasks.push(...page.tasks);
    cursor = page.nextCursor;
    if (cursor && seen.has(cursor)) throw new Error("Repeated task cursor");
    if (cursor) seen.add(cursor);
  } while (cursor);
  return { tasks, scope };
}

export async function readDashboardTaskSummary(request: (path: string) => Promise<unknown>): Promise<DashboardTaskSummary | null> {
  const value = await request("/tasks?dashboard=summary") as DashboardTaskSummary | null;
  if (!value || !["self", "company"].includes(value.scope) || !value.groups) return null;
  const groups: DashboardTaskGroup[] = ["new", "unassigned", "unstarted", "progress", "stale", "completed"];
  return groups.every(group => value.groups[group] && ["mine", "total", "unassigned"].every(key =>
    Number.isFinite(value.groups[group][key as keyof typeof value.groups[typeof group]]))) ? value : null;
}
