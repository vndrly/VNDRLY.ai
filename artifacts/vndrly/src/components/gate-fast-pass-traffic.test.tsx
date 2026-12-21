import React from "react";
import {render,screen,fireEvent,waitFor,cleanup} from "@testing-library/react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{userId:1,activeMembershipId:2}})}));
import {GateFastPassTraffic} from "./gate-fast-pass-traffic";
const fetchMock=vi.fn();
const row={id:"trip1",presenceState:"en_route",fastPass:{identity:{firstName:"Jane",lastName:"Driver",company:"Company",vehiclePlate:"TAG",plateState:"TX"},destinationName:"Rig",clearance:null,arrivalEtaMinutes:10}};
beforeEach(()=>{vi.stubGlobal("fetch",fetchMock);fetchMock.mockImplementation(async()=>({ok:true,json:async()=>({trips:[row]})}));});
afterEach(()=>{cleanup();vi.unstubAllGlobals();fetchMock.mockReset();});
function show(writable:boolean){return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateFastPassTraffic siteId={7} gateId="gate7" view="arrivals" writable={writable}/><p>Existing visit</p></QueryClientProvider>);}
it("shows incoming alongside existing visits and posts exact site and station for preclearance only",async()=>{
 show(true);expect(await screen.findByText("Jane Driver")).toBeTruthy();expect(screen.getByText("Existing visit")).toBeTruthy();expect(screen.getByLabelText("V/PASS")).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Pre-clear"}));await waitFor(()=>expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/gate/trip1"),expect.objectContaining({method:"POST",body:JSON.stringify({siteId:7,gateId:"gate7"})})));
 expect(fetchMock.mock.calls.every(call=>!String(call[0]).includes("checkin"))).toBe(true);
});
it("read only incoming has no clearance or edit actions",async()=>{
 show(false);await screen.findByText("Jane Driver");expect(screen.queryByRole("button",{name:"Pre-clear"})).toBeNull();expect(screen.queryByRole("button",{name:"Edit"})).toBeNull();
});
