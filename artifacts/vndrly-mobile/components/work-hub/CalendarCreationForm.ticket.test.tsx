import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ api: vi.fn(), navigate: vi.fn() }));
vi.mock("expo-router", () => ({ router: { push: m.navigate } }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "10000000-0000-4000-8000-000000000003" }));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ primary: "#00bcd4" }) }));
vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ name: "Synthetic company", logoUrl: null, logoSquareUrl: null }) }));
vi.mock("@/lib/auth", () => ({ captureAuthScope: () => ({ generation: 1 }) }));
vi.mock("@/lib/api", () => ({ apiFetch: (...args: unknown[]) => m.api(...args) }));
vi.mock("react-native", async original => ({ ...await original<typeof import("react-native")>(), View: ({ children }: any) => <div>{children}</div>, Text: ({ children }: any) => <span>{children}</span>, ScrollView: ({ children }: any) => <div>{children}</div> }));
vi.mock("@/components/DismissibleModal", () => ({ default: ({ children }: any) => <div role="dialog">{children}</div> }));
vi.mock("@/components/ProfileMiniCardButton", () => ({ default: ({ children, disabled, loading, onPress }: any) => <button disabled={disabled || loading} onClick={onPress}>{children}</button> }));
vi.mock("./WorkHubMiniCardButton", () => ({ default: ({ children, disabled, onPress }: any) => <button disabled={disabled} onClick={onPress}>{children}</button> }));
vi.mock("./TaskDueField", () => ({ default: ({ value, onChange }: any) => <input aria-label="Due (optional)" type="datetime-local" value={value} onChange={event => onChange(event.target.value)} /> }));
vi.mock("./CalendarStaffingControls", () => ({
  StaffingInput: ({ label, value, onChange, disabled }: any) => <label>{label}<input aria-label={label} value={value} disabled={disabled} onChange={event => onChange(event.target.value)} /></label>,
  StaffingSelect: ({ label, value, options, onChange }: any) => <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>{options.map((option: any) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>,
  StaffingCheck: ({ label, checked, onPress, disabled }: any) => <label>{label}<input type="checkbox" aria-label={label} checked={checked} onChange={onPress} disabled={disabled} /></label>,
  StaffingNote: ({ children }: any) => <p>{children}</p>,
}));
import CalendarCreationForm from "./CalendarCreationForm";
afterEach(() => { cleanup(); m.api.mockReset(); m.navigate.mockReset(); });
function setup() {
  m.api.mockImplementation(async (path: string, options?: RequestInit) => {
    if (options?.method === "POST") return { resource: { id: "saved" } };
    if (path.includes("task-ticket-options")) return { id: 42, partnerName: "Synthetic partner", siteName: "Synthetic field site", services: [
      { id: 10, code: "WELD", name: "Welding", description: "Weld the pipe" }, { id: 11, code: "TEST", name: "Inspection", description: "Pressure test" },
    ] };
    return [];
  });
  const saved = vi.fn(), close = vi.fn();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><CalendarCreationForm kind="Task" owner={{ type: "vendor", id: 12 }} selectedDay="" onSaved={saved} onClose={close} /></QueryClientProvider>);
  return { saved, close };
}
it("requires selected existing-ticket services and sends them without creating a ticket or charge", async () => {
  const { saved } = setup();
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Field work" } });
  fireEvent.click(screen.getByLabelText("Attach to ticket"));
  expect((screen.getByRole("button", { name: "Add Task" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Ticket number"), { target: { value: "42" } });
  fireEvent.click(screen.getByRole("button", { name: "Find ticket" }));
  await screen.findByText(/Synthetic partner/);
  fireEvent.change(screen.getByLabelText("Search service codes and descriptions"),{target:{value:"WELD"}});
  fireEvent.click(screen.getByLabelText("WELD · Welding"));
  fireEvent.change(screen.getByLabelText("Search service codes and descriptions"), { target: { value: "Pressure" } });
  fireEvent.click(screen.getByLabelText("TEST · Inspection"));
  fireEvent.click(screen.getByRole("button", { name: "Add Task" }));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  const writes = m.api.mock.calls.filter(([, options]) => options?.method === "POST");
  expect(writes).toHaveLength(1); expect(writes[0][0]).toBe("/api/work-hub/tasks");
  expect(JSON.parse(writes[0][1].body).payload).toMatchObject({ title: "Field work", assigneeUserId: null, ticket: { ticketId: 42, serviceIds: [10, 11] } });
  expect(m.navigate).toHaveBeenCalledWith("/ticket/42");
});
it("invalidates the service selection when the ticket number changes", async () => {
  setup(); fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Field work" } }); fireEvent.click(screen.getByLabelText("Attach to ticket"));
  fireEvent.change(screen.getByLabelText("Ticket number"), { target: { value: "42" } }); fireEvent.click(screen.getByRole("button", { name: "Find ticket" }));
  await screen.findByText(/Synthetic partner/); fireEvent.change(screen.getByLabelText("Search service codes and descriptions"),{target:{value:"WELD"}}); fireEvent.click(screen.getByLabelText("WELD · Welding"));
  fireEvent.change(screen.getByLabelText("Ticket number"), { target: { value: "43" } });
  expect((screen.getByRole("button", { name: "Add Task" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByText(/Synthetic partner/)).toBeNull();
});
it("requires a named individual for the Ticket Assignment Builder and never sends an unassigned save",async()=>{
 const saved=vi.fn();m.api.mockImplementation(async(path:string,options?:RequestInit)=>options?.method==='POST'?{resource:{id:'saved'}}:path.endsWith('/people')?[{id:8,displayName:'Amy'},{id:7,displayName:'Zoe'}]:[]);
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><CalendarCreationForm kind="Task" requireAssignment owner={{type:'vendor',id:12}} selectedDay="" onSaved={saved} onClose={()=>{}}/></QueryClientProvider>);
 fireEvent.change(screen.getByLabelText('Title'),{target:{value:'Assigned work'}});
 expect((screen.getByRole('button',{name:'Add Task'}) as HTMLButtonElement).disabled).toBe(true);
 const amy=await screen.findByRole('checkbox',{name:'Amy'});expect(screen.queryByRole('switch',{name:'Crew / Individual'})).toBeNull();
 fireEvent.click(amy);fireEvent.click(screen.getByRole('button',{name:'Add Task'}));
 await waitFor(()=>expect(saved).toHaveBeenCalledOnce());
 const writes=m.api.mock.calls.filter(([,options])=>options?.method==='POST');expect(writes).toHaveLength(1);expect(JSON.parse(writes[0][1].body).payload).toMatchObject({assigneeUserId:8,title:'Assigned work'});
 expect(m.api.mock.calls.some(([path])=>path==='/api/work-hub/crews')).toBe(false);
});
