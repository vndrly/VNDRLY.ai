import {render as renderView,screen,fireEvent} from "@testing-library/react";
import {describe,it,expect,vi} from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import CalendarSummaryCards from "./calendar-summary-cards";
const request = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({user:{userId:42,activeMembershipId:9,vendorId:10}}) }));
vi.mock("@/lib/work-hub-client", () => ({ workHubRequest: request }));
const render = (content: ReactNode) => {
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  return renderView(content,{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>});
};

describe("Calendar At a glance",()=>{
  it("keeps only watch and meeting rows without popup controls",()=>{
    render(<CalendarSummaryCards tasks={[{title:"Task"}]} channels={[{unreadCount:4}]}/>);
    expect(screen.getByTestId("calendar-next-watch")).toBeTruthy();
    expect(screen.getByTestId("calendar-next-meeting")).toBeTruthy();
    expect(screen.queryByText("Tasks due soon")).toBeNull();
    expect(screen.queryByText("Unread conversations")).toBeNull();
    expect(screen.getByRole("button",{name:"My Ticket Assignments"}).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("shows only the earliest upcoming date once in each row",()=>{
    const past=new Date(Date.now()-3600000).toISOString(),soon=new Date(Date.now()+3600000).toISOString(),later=new Date(Date.now()+7200000).toISOString();
    const records=[{startsAt:later},{startsAt:past},{startsAt:soon}];
    render(<CalendarSummaryCards shifts={records} meetings={records}/>);
    for(const id of ["calendar-next-watch","calendar-next-meeting"]){
      const row=screen.getByTestId(id);
      expect(row.textContent?.split(new Date(soon).toLocaleString())).toHaveLength(2);
      expect(row.textContent).not.toContain(new Date(later).toLocaleString());
    }
  });
  it("distinguishes unavailable data from an empty schedule",()=>{
    const view=render(<CalendarSummaryCards scheduleUnavailable/>);
    expect(screen.getAllByText("Unavailable")).toHaveLength(2);
    view.rerender(<CalendarSummaryCards/>);
    expect(screen.getAllByText("Nothing scheduled")).toHaveLength(2);
  });
  it("expands assigned tasks as a table and collapses without fetching before opening", async () => {
    request.mockReset().mockResolvedValue([{id:"task-a",ticketNumber:321,title:"Inspect pump",description:"Check pressure",siteName:"North site",dueAt:null,priority:"high",status:"in_progress"}]);
    render(<CalendarSummaryCards />);
    expect(request).not.toHaveBeenCalled();
    const toggle=screen.getByRole("button",{name:"My Ticket Assignments"});
    fireEvent.click(toggle);
    expect(await screen.findByText("Inspect pump")).toBeTruthy();
    expect(screen.getByRole("table",{name:"My assigned tasks"})).toBeTruthy();
    for(const text of ["321","North site","in progress"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getAllByRole("columnheader").map(header=>header.textContent)).toEqual(["Ticket number","Task","Site","Due date","Status"]);
    expect(screen.queryByText("Check pressure")).toBeNull();
    expect(screen.queryByText("high")).toBeNull();
    expect(request).toHaveBeenCalledWith("/tasks?calendar=mine",expect.anything());
    fireEvent.click(toggle);
    expect(screen.queryByRole("table")).toBeNull();
  });
});
