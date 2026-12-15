import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TicketLinkedTasks } from "./ticket-linked-tasks";

vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 7, vendorId: 2 } }) }));
afterEach(() => vi.unstubAllGlobals());
it("reads the selected ticket's linked tasks and shows their recorded hours", async () => {
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => [{ id: "task-one", title: "Inspect entry", description: "Recorded task", minutesWorked: 90 }] });
  vi.stubGlobal("fetch", request);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const view = render(<QueryClientProvider client={client}><TicketLinkedTasks ticketId={42} /></QueryClientProvider>);
  expect(await screen.findByText("Inspect entry")).toBeTruthy();
  expect(screen.getByText("Recorded task")).toBeTruthy();
  expect(request).toHaveBeenCalledWith("/api/tickets/42/linked-tasks", expect.objectContaining({ cache: "no-store", signal: expect.any(AbortSignal) }));
  expect(screen.getByLabelText("Linked tasks").textContent).toContain("1h 30m");
  view.unmount(); client.clear();
});

it("shows contributions from multiple workers and saves only the caller's additional work",async()=>{
  const rows=[7,8,9].map((id,index)=>({id:`task-${id}`,title:`Work ${id}`,description:null,minutesWorked:60,version:3,owner:{type:"vendor",id:2},canContribute:id===7,services:[{id:8,code:"W-01",name:"Welding",description:"Pipe weld"}],contributions:[{serviceId:8,workedOn:`2026-12-${12+index}`,minutesWorked:60,notes:`Weld ${index+1}`,actorUserId:id,actorName:`Worker ${id}`,recordedAt:"2026-12-15T00:00:00Z"}]}));
  const request=vi.fn(async(url,options)=>({ok:true,json:async()=>String(url).includes("work-contributions")?{resource:{taskId:"task-7"}}:rows}));vi.stubGlobal("fetch",request);
  const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});
  const view=render(<QueryClientProvider client={client}><TicketLinkedTasks ticketId={42}/></QueryClientProvider>);
  expect(await screen.findByText(/Worker 7/)).toBeTruthy();expect(screen.getByText(/Worker 8/)).toBeTruthy();expect(screen.getByText(/Worker 9/)).toBeTruthy();
  fireEvent.click(screen.getByText("Add my work"));
  fireEvent.change(screen.getByLabelText("Minutes worked"),{target:{value:"30"}});fireEvent.change(screen.getByLabelText("Work performed"),{target:{value:"Finished the final weld"}});
  fireEvent.click(screen.getByRole("button",{name:"Save work"}));
  await waitFor(()=>expect(request.mock.calls.some(([url])=>String(url).includes("work-contributions"))).toBe(true));
  const write=request.mock.calls.find(([url])=>String(url).includes("work-contributions"))!;
  expect(write[0]).toBe("/api/work-hub/tasks/task-7/work-contributions");
  expect(JSON.parse(write[1]!.body as string)).toMatchObject({expectedVersion:3,payload:{serviceId:8,minutesWorked:30,notes:"Finished the final weld"}});
  expect(request.mock.calls.some(([url])=>/submit|complete|line-items/.test(String(url)))).toBe(false);
  view.unmount();client.clear();
});
