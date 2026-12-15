import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CalendarTaskFlyout from "./calendar-task-flyout";
import { workHubRequest } from "@/lib/work-hub-client";

vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ primary: "#eabf38", name: "GateGo", logoSquareUrl: "/logo.png" }) }));
vi.mock("@/components/ui/dialog", async () => ({ Dialog: (await import("@radix-ui/react-dialog")).Root }));
vi.mock("@/lib/work-hub-client", async () => ({ ...await vi.importActual("@/lib/work-hub-client"), workHubRequest: vi.fn(async (path: string) => path === "/people" ? [{ id: 7, displayName: "Bob", onShift: true }] : path === "/crews" ? [{ id: "crew-1", name: "Booth crew" }] : path.includes("/members") ? [{ userId: 7 }] : {}) }));
afterEach(() => { cleanup(); vi.mocked(workHubRequest).mockClear(); });
function mount(canAssign = true) {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CalendarTaskFlyout owner={{ type: "vendor", id: 1115 }} canAssign={canAssign} /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Add Task" }));
  return within(screen.getByRole("dialog"));
}
const writes = () => vi.mocked(workHubRequest).mock.calls.filter(([, options]) => options?.method === "POST");
describe("Add Task flyout", () => {
  it("selects services on the existing ticket before saving the attached task", async () => {
    const original = vi.mocked(workHubRequest).getMockImplementation()!;
    vi.mocked(workHubRequest).mockImplementation(async(path,options) => path.startsWith("/task-ticket-options?") ? {id:42,partnerName:"Example partner",siteName:"Existing site",services:[{id:8,code:"W-01",name:"Weld",description:"Pipe weld"}]} : path === "/tasks" && options?.method === "POST" ? {resource:{id:"saved-task",title:"Repair barrier"}} : original(path,options));
    try {
      const dialog=mount(false);
      fireEvent.change(dialog.getByLabelText("Title"),{target:{value:"Repair barrier"}});
      fireEvent.click(dialog.getByRole("checkbox",{name:"Attach to ticket"}));
      expect(dialog.getByRole("button",{name:"Add Task"}).hasAttribute("disabled")).toBe(true);
      fireEvent.change(dialog.getByLabelText("Ticket number"),{target:{value:"42"}});
      fireEvent.click(dialog.getByRole("button",{name:"Find ticket"}));
      fireEvent.click(await dialog.findByRole("checkbox",{name:/W-01/}));
      fireEvent.click(dialog.getByRole("button",{name:"Add Task"}));
      await waitFor(()=>expect(writes()).toHaveLength(1));
      expect(JSON.parse(writes()[0][1]!.body as string).payload.ticket).toEqual({ticketId:42,serviceIds:[8]});
      await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
    } finally { vi.mocked(workHubRequest).mockImplementation(original); }
  });
  it("creates one unassigned task without choosing a crew, person, or date", async () => {
    const dialog = mount();
    fireEvent.change(dialog.getByLabelText("Title"), { target: { value: "Repair barrier" } });
    fireEvent.click(dialog.getByRole("button", { name: "Add Task" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(JSON.parse(writes()[0][1]!.body as string)).toMatchObject({ owner: { type: "vendor", id: 1115 }, payload: { title: "Repair barrier", assigneeUserId: null, dueAt: null } });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
  it("allows an on-shift person to be assigned and uses the shared local date/time picker", async () => {
    const dialog = mount();
    fireEvent.change(dialog.getByLabelText("Title"), { target: { value: "Check fence" } });
    fireEvent.change(dialog.getByLabelText("Due (optional)"), { target: { value: "2026-11-02T14:30" } });
    fireEvent.click(dialog.getByText("Assign crew or individuals (optional)"));
    fireEvent.click(dialog.getByRole("button", { name: "Individual" }));
    fireEvent.click(await dialog.findByRole("checkbox", { name: "Bob" }));
    fireEvent.click(dialog.getByRole("button", { name: "Add Task" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(JSON.parse(writes()[0][1]!.body as string).payload).toMatchObject({ assigneeUserId: 7, dueAt: new Date(2026, 10, 2, 14, 30).toISOString() });
  });
  it("gatekeepers have no assignment picker and create only unassigned tasks", async () => {
    const dialog = mount(false);
    expect(dialog.queryByText("Assign crew or individuals (optional)")).toBeNull();
    expect(vi.mocked(workHubRequest).mock.calls).toHaveLength(0);
    fireEvent.change(dialog.getByLabelText("Title"), { target: { value: "Booth light" } });
    fireEvent.click(dialog.getByRole("button", { name: "Add Task" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(JSON.parse(writes()[0][1]!.body as string).payload.assigneeUserId).toBeNull();
  });
  it.each(["Cancel", "Close add task"])("%s discards the draft without creating a task", label => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const dialog = mount(false);
    fireEvent.change(dialog.getByLabelText("Title"), { target: { value: "Discard this" } });
    fireEvent.click(dialog.getByRole("button", { name: label }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(confirm).toHaveBeenCalledOnce();
    confirm.mockReturnValue(true);
    fireEvent.click(dialog.getByRole("button", { name: label }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(writes()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Add Task" }));
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("");
    confirm.mockRestore();
  });
});

vi.mock("@/components/gate-dropdown", () => ({ GateDropdown: ({options,value,onValueChange,exactWidth,showStatus,...props}:any) => <select {...props} value={value} onChange={event=>onValueChange(event.target.value)}>{options.map((option:any)=><option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}</select> }));
