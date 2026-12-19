import { beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import DefineStaffRoles from "./define-staff-roles";
const state = vi.hoisted(() => ({ data: { version: 0, entries: [], canEdit: true } as any, setQueryData: vi.fn(), refetch: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: state.data, refetch: state.refetch }), useQueryClient: () => ({ setQueryData: state.setQueryData }) }));
vi.mock("./ui/dialog", () => ({ Dialog: ({ open, children }: any) => open ? children : null }));
vi.mock("./vendor-edit-flyout", () => ({ VendorEditFlyout: ({ children, title, onClose }: any) => <section aria-label={title}><button onClick={onClose}>Close</button>{children}</section> }));
beforeEach(() => { cleanup(); vi.clearAllMocks(); state.data = { version: 0, entries: [], canEdit: true }; });
it("shows only the staff-position selector without name, group, or catalog-save controls", () => {
  const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
  render(<DefineStaffRoles vendorId={7} operations={["gate"]} />);
  fireEvent.click(screen.getByRole("button", { name: "Staff positions" }));
  expect(screen.getByRole("combobox", { name: "Staff positions" })).toBeTruthy();
  expect(screen.queryByLabelText("Role name")).toBeNull();
  expect(screen.queryByLabelText("Group")).toBeNull();
  expect(screen.queryByRole("button", { name: "Save Role" })).toBeNull();
  expect(screen.queryByText("Create new role")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});
it("selects an existing position without rewriting the company catalog", () => {
  const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
  render(<DefineStaffRoles vendorId={7} operations={["gate"]} />);
  fireEvent.click(screen.getByRole("button", { name: "Payroll" }));
  expect(screen.getByRole("combobox", { name: "Staff positions" }).textContent).toContain("Payroll");
  expect(fetch).not.toHaveBeenCalled();
  expect(state.setQueryData).not.toHaveBeenCalled();
});it("hides editing from a read-only employee", () => {
  state.data.canEdit = false;
  render(<DefineStaffRoles vendorId={7} operations={["gate"]} />);
  expect(screen.queryByRole("button", { name: "Staff positions" })).toBeNull();
  expect((screen.getByRole("button", { name: "Payroll" }) as HTMLButtonElement).disabled).toBe(true);
});

