import { describe, expect, it, vi } from "vitest";
import { employeeAskVControls } from "./employees-askv";
describe("employee Ask V screen controls", () => {
 it("opens existing first employee onboarding only for company admins", () => {
  const push = vi.fn();
  const controls = employeeAskVControls({ allowed: true, loading: false, rows: [], push, refresh: vi.fn() });
  expect(controls.find(c => c.id === "add-employee")!.run()).toBe(true);
  expect(push).toHaveBeenCalledWith("/onboarding?section=first-employee");
  expect(employeeAskVControls({ allowed: false, loading: false, rows: [], push, refresh: vi.fn() }).find(c => c.id === "add-employee")!.run()).toMatch(/administrator/);
 });
 it("refuses unavailable rows and catches failed navigation", () => {
  const push = vi.fn(() => { throw new Error("route unavailable"); });
  const controls = employeeAskVControls({ allowed: false, loading: false, rows: [{id: 7, firstName: "Sam", lastName: "Demo", editable: false}], push, refresh: vi.fn() });
  expect(controls.find(c => c.id === "employee-row-7")!.run()).toMatch(/not available/);
  expect(push).not.toHaveBeenCalled();
  expect(employeeAskVControls({ allowed: true, loading: false, rows: [], push, refresh: vi.fn() }).find(c => c.id === "add-employee")!.run()).toMatch(/could not open/);
 });
 it("does not navigate while loading", () => {
  const push = vi.fn();
  expect(employeeAskVControls({allowed:true, loading:true, rows:[], push,refresh:vi.fn()}).find(c=>c.id==='add-employee')!.run()).toMatch(/loading/);
  expect(push).not.toHaveBeenCalled();
 });
});
