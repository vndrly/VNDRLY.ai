type Item = Record<string, any>;
export type CalendarFilters = { search: string; employee: string; site: string; kind: string; status: string };
const employeeIds = (item: Item) => [...(item.assigneeUserIds ?? []), ...(item.assignees ?? []).map((person: Item) => person.userId), item.assigneeUserId, item.workerUserId, item.driverUserId].filter(id => id != null).map(Number);

/** Build choices only from the authorized directory and returned schedule records. */
export function calendarFilterEmployees(items: Item[], directory: Item[]) {
  const people = directory.map(person => ({ userId: person.userId ?? person.id, name: person.displayName ?? person.name ?? person.email }));
  for (const item of items) {
    people.push(...(item.assignees ?? []));
    const userId = item.assigneeUserId ?? item.workerUserId ?? item.driverUserId;
    if (userId && item.employeeName) people.push({ userId, name: item.employeeName });
  }
  return [...new Map(people.filter(person => person.userId && person.name).map(person => [String(person.userId), { userId: Number(person.userId), name: String(person.name) }])).values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function matchesCalendarFilters(item: Item, filters: CalendarFilters, people: { userId: number; name: string }[]) {
  const ids = employeeIds(item), site = String(item.siteName ?? item.locationName ?? ""), status = String(item.scheduleStatus ?? item.status ?? item.milestoneStatus ?? "");
  const searchable = [item.title, item.projectName, item.employeeName, item.crewName, item.subcontractorName, site, ...people.filter(person => ids.includes(person.userId)).map(person => person.name)].filter(Boolean).join(" ").toLowerCase();
  return (!filters.search.trim() || searchable.includes(filters.search.trim().toLowerCase()))
    && (filters.employee === "all" || ids.includes(Number(filters.employee)))
    && (filters.site === "all" || site === filters.site)
    && (filters.kind === "all" || item.kind === filters.kind)
    && (filters.status === "all" || status === filters.status || item.status === filters.status || item.assignmentStatuses?.includes(filters.status));
}
