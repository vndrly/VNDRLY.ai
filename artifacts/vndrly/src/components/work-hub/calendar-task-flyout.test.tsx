import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CalendarTaskFlyout from "./calendar-task-flyout";
import { workHubRequest } from "@/lib/work-hub-client";

vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ primary: "#eabf38", name: "GateGo", logoSquareUrl: "/logo.png" }) }));
vi.mock("@/components/ui/dialog", async () => ({ Dialog: (await import("@radix-ui/react-dialog")).Root }));
vi.mock("@/lib/work-hub-client", async () => ({ ...await vi.importActual("@/lib/work-hub-client"), workHubRequest: vi.fn(async (path: string) => path === "/people" ? [{ id: 7, displayName: "Bob", onShift: true }] : path === "/crews" ? [{ id: "crew-1", name: "Booth crew" }] : path.includes("/members") ? [{ userId: 7 }] : {}) }));
afterEach(() => { cleanup(); vi.mocked(workHubRequest).mockClear(); });
function mount(canAssign = true, requireAssignment = false) {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CalendarTaskFlyout owner={{ type: "vendor", id: 1115 }} canAssign={canAssign} requireAssignment={requireAssignment} /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Add Task" }));
  return within(screen.getByRole("dialog"));
}
const writes = () => vi.mocked(workHubRequest).mock.calls.filter(([, options]) => options?.method === "POST");
describe("Add Task flyout", () => {
  it("loads platform Admin assignment choices from the selected company and sends that owner",async()=>{
    const original=vi.mocked(workHubRequest).getMockImplementation()!;
    vi.mocked(workHubRequest).mockImplementation(async(path,options)=>path==='/work-crews?orgType=partner&orgId=55'?{workers:[{userId:9,name:'Company worker'}],crews:[]}:path==='/tasks'&&options?.method==='POST'?{resource:{id:'new-task'}}:original(path,options));
    try{
      render(<QueryClientProvider client={new QueryClient()}><CalendarTaskFlyout owner={{type:'partner',id:55}} canAssign requireAssignment companyScope /></QueryClientProvider>);
      fireEvent.click(screen.getByRole('button',{name:'Add Task'}));
      fireEvent.change(screen.getByLabelText('Title'),{target:{value:'Selected company assignment'}});
      fireEvent.click(screen.getByText('Assign individuals'));fireEvent.click(await screen.findByRole('checkbox',{name:'Company worker'}));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Add Task'}));
      await waitFor(()=>expect(writes()).toHaveLength(1));
      expect(JSON.parse(writes()[0][1]!.body as string)).toMatchObject({owner:{type:'partner',id:55},payload:{assigneeUserId:9}});
      expect(vi.mocked(workHubRequest).mock.calls.some(([path])=>path==='/people')).toBe(false);
    }finally{vi.mocked(workHubRequest).mockImplementation(original);}
  });
  it("requires an assignee for ticket assignments before submitting", async () => {
    const dialog=mount(true,true);
    expect(dialog.queryByRole("button",{name:/^Close/})).toBeNull();
    fireEvent.change(dialog.getByLabelText("Title"),{target:{value:"Required assignment"}});
    const submit=dialog.getByRole("button",{name:"Add Task"});
    expect(submit.hasAttribute("disabled")).toBe(true);
    expect(dialog.queryByText("Assign (optional)")).toBeNull();
    fireEvent.submit(dialog.getByRole("form"));
    expect(await dialog.findByRole("alert")).toBeTruthy();
    expect(writes()).toHaveLength(0);
    fireEvent.click(dialog.getByText("Assign individuals"));
    expect(dialog.queryByText("Assign",{exact:true})).toBeNull();
    expect(dialog.queryByRole("button",{name:"Crew"})).toBeNull();
    expect(vi.mocked(workHubRequest).mock.calls.some(([path])=>path==="/crews")).toBe(false);
    fireEvent.click(await dialog.findByRole("checkbox",{name:"Bob"}));
    expect(submit.hasAttribute("disabled")).toBe(false);
    fireEvent.click(submit);
    await waitFor(()=>expect(writes()).toHaveLength(1));
    expect(JSON.parse(writes()[0][1]!.body as string).payload.assigneeUserId).toBe(7);
  });
  it("selects services on the existing ticket before saving the attached task", async () => {
    const original = vi.mocked(workHubRequest).getMockImplementation()!;
    vi.mocked(workHubRequest).mockImplementation(async(path,options) => path.startsWith("/task-ticket-options?") ? {id:42,partnerName:"Example partner",siteName:"Existing site",services:[{id:8,code:"W-01",name:"Weld",description:"Pipe weld"},{id:9,code:"H2S",name:"H2S monitoring",description:"Gas monitoring"}]} : path === "/tasks" && options?.method === "POST" ? {resource:{id:"saved-task",title:"Repair barrier"}} : original(path,options));
    try {
      const dialog=mount(false);
      fireEvent.change(dialog.getByLabelText("Title"),{target:{value:"Repair barrier"}});
      fireEvent.click(dialog.getByRole("checkbox",{name:"Attach to ticket"}));
      expect(dialog.getByRole("button",{name:"Add Task"}).hasAttribute("disabled")).toBe(true);
      fireEvent.change(dialog.getByLabelText("Ticket number"),{target:{value:"42"}});
      fireEvent.click(dialog.getByRole("button",{name:"Find ticket"}));
      const serviceSearch=await dialog.findByRole("textbox",{name:"Search service codes and descriptions"});
      expect(dialog.queryByLabelText("Partner service catalog")).toBeNull();
      fireEvent.change(serviceSearch,{target:{value:"H2S"}});
      expect(await dialog.findByRole("checkbox",{name:/H2S/})).toBeTruthy();
      expect(dialog.queryByRole("checkbox",{name:/W-01/})).toBeNull();
      fireEvent.change(serviceSearch,{target:{value:"Weld"}});
      expect(await dialog.findByRole("checkbox",{name:/W-01/})).toBeTruthy();
      expect(dialog.queryByRole("checkbox",{name:/H2S/})).toBeNull();
      fireEvent.change(serviceSearch,{target:{value:""}});
      expect(dialog.queryByLabelText("Partner service catalog")).toBeNull();
      fireEvent.change(serviceSearch,{target:{value:"Weld"}});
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
    const due = dialog.getByRole("button", {name:"Choose due (optional) date and time"});
    expect(due.textContent).toBe("");
    fireEvent.click(due);
    const picker=within(dialog.getByRole("region",{name:"Due (optional) date and time picker"}));
    fireEvent.click(picker.getByRole("button",{name:/^Today/}));
    fireEvent.change(picker.getByRole("combobox",{name:"Hour"}),{target:{value:"2"}});
    fireEvent.change(picker.getByRole("combobox",{name:"Minute"}),{target:{value:"30"}});
    fireEvent.change(picker.getByRole("combobox",{name:"AM or PM"}),{target:{value:"PM"}});
    fireEvent.click(due);
    fireEvent.click(dialog.getByText("Assign crew or individuals (optional)"));
    fireEvent.click(dialog.getByRole("button", { name: "Individual" }));
    fireEvent.click(await dialog.findByRole("checkbox", { name: "Bob" }));
    fireEvent.click(dialog.getByRole("button", { name: "Add Task" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const expectedDue=new Date();expectedDue.setHours(14,30,0,0);
    expect(JSON.parse(writes()[0][1]!.body as string).payload).toMatchObject({ assigneeUserId: 7, dueAt: expectedDue.toISOString() });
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
