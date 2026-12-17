import { useState } from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { TaskTicketPicker, type TaskTicketSelection } from "./task-ticket-picker";
const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/work-hub-client", () => ({ workHubRequest: request }));
vi.mock("./chrome", () => ({ BrandedInput: (props: any) => <input {...props} />, WorkHubMiniCardButton: (props: any) => <button type="button" {...props} /> }));
afterEach(() => { cleanup(); request.mockReset(); });
function Harness() { const [value, setValue] = useState<TaskTicketSelection | null>(null); return <><TaskTicketPicker owner={{type:"vendor",id:4}} value={value} onChange={setValue}/><output>{JSON.stringify(value)}</output></>; }
it("resolves an existing ticket, searches actual catalog codes and descriptions, and keeps multiple selected services", async () => {
  request.mockResolvedValue({id:42,partnerName:"Example partner",siteName:"Example site",services:[{id:8,code:"W-01",name:"Welding",description:"Pipe weld"},{id:9,code:"I-02",name:"Inspection",description:"Inspect completed joints"}]});
  render(<QueryClientProvider client={new QueryClient()}><Harness/></QueryClientProvider>);
  fireEvent.change(screen.getByLabelText("Ticket number"),{target:{value:"#42"}});
  fireEvent.click(screen.getByRole("button",{name:"Find ticket"}));
  expect(await screen.findByText(/Example partner/)).toBeTruthy();
  expect(request).toHaveBeenCalledWith(expect.stringContaining("ownerId=4"));
  fireEvent.change(screen.getByLabelText("Search service codes and descriptions"),{target:{value:"W-01"}});
  fireEvent.click(screen.getByRole("checkbox",{name:/W-01/}));
  fireEvent.change(screen.getByLabelText("Search service codes and descriptions"),{target:{value:"completed joints"}});
  expect(screen.queryByRole("checkbox",{name:/W-01/})).toBeNull();
  fireEvent.click(screen.getByRole("checkbox",{name:/I-02/}));
  expect(screen.getByText('{"ticketId":42,"serviceIds":[8,9]}')).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Ticket number"),{target:{value:"43"}});
  expect(screen.getByText("null")).toBeTruthy();
  expect(screen.queryByText(/Example partner/)).toBeNull();
});
it("shows a lookup failure without inventing a partner or services", async () => {
  request.mockRejectedValue(Error("Ticket not found"));
  render(<QueryClientProvider client={new QueryClient()}><Harness/></QueryClientProvider>);
  fireEvent.change(screen.getByLabelText("Ticket number"),{target:{value:"99"}});fireEvent.click(screen.getByRole("button",{name:"Find ticket"}));
  expect(await screen.findByRole("alert")).toHaveProperty("textContent","Ticket not found");
  expect(screen.queryByRole("checkbox")).toBeNull();
});
