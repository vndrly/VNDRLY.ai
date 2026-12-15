import {cleanup,render,screen} from "@testing-library/react";
import {afterEach,expect,it} from "vitest";
import {AskVHoursChart} from "./askv-hours-chart";
afterEach(cleanup);
it("renders the returned weekly figures and flags incomplete shifts",()=>{
 render(<AskVHoursChart calls={[{name:"query_my_work_history",output:JSON.stringify({kind:"weekly_work_hours",timezone:"America/Chicago",source:"Recorded shifts",weeks:[{week:"2026-12-07",hours:32.5}],incompleteShifts:[{}],note:"Open shifts excluded"})}]}/>);
 expect(screen.getByRole("figure",{name:"Recorded hours by week"})).toBeTruthy();
 expect(screen.getByText("32.50 h")).toBeTruthy();
 expect(screen.getByText(/incomplete shift/)).toBeTruthy();
});
it("does not turn a failed tool output into a chart",()=>{
 render(<AskVHoursChart calls={[{name:"query_my_work_history",output:'{"error":"Unavailable"}'}]}/>);
 expect(screen.queryByTestId("askv-hours-chart")).toBeNull();
});
