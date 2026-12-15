import {render,screen} from "@testing-library/react";
import {describe,it,expect} from "vitest";
import CalendarSummaryCards from "./calendar-summary-cards";

describe("Calendar At a glance",()=>{
  it("keeps only watch and meeting rows without popup controls",()=>{
    render(<CalendarSummaryCards tasks={[{title:"Task"}]} channels={[{unreadCount:4}]}/>);
    expect(screen.getByTestId("calendar-next-watch")).toBeTruthy();
    expect(screen.getByTestId("calendar-next-meeting")).toBeTruthy();
    expect(screen.queryByText("Tasks due soon")).toBeNull();
    expect(screen.queryByText("Unread conversations")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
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
});
