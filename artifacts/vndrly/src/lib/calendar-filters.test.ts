import { expect, it } from "vitest";
import { calendarFilterEmployees, matchesCalendarFilters } from "./calendar-filters";
const all = { search: "", employee: "all", site: "all", kind: "all", status: "all" };
it("includes a recorded worker missing from the collaboration directory", () => {
  const item = { workerUserId: 71, employeeName: "Synthetic Worker", kind: "Shift" };
  const people = calendarFilterEmployees([item], []);
  expect(people).toEqual([{ userId: 71, name: "Synthetic Worker" }]);
  expect(matchesCalendarFilters(item, { ...all, employee: "71" }, people)).toBe(true);
});
it("filters fleet runs by driver and finds names from authorized directory IDs", () => {
  const item = { driverUserId: 72, kind: "Fleet Run", title: "Delivery" };
  const people = calendarFilterEmployees([item], [{ id: 72, displayName: "Synthetic Driver" }]);
  expect(matchesCalendarFilters(item, { ...all, employee: "72", search: "driver" }, people)).toBe(true);
  expect(matchesCalendarFilters(item, { ...all, employee: "71" }, people)).toBe(false);
});
it("combines employee, site, kind and status constraints", () => {
  const item = { assigneeUserIds: ["73"], siteName: "Synthetic Site", kind: "Shift", scheduleStatus: "assigned", status: "scheduled" };
  expect(matchesCalendarFilters(item, { ...all, employee: "73", site: "Synthetic Site", kind: "Shift", status: "scheduled" }, [])).toBe(true);
  expect(matchesCalendarFilters(item, { ...all, site: "Different Site" }, [])).toBe(false);
});
