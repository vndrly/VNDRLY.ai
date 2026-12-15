import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
const request=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/change-over-api",()=>({changeOverRequest:request}));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{userId:1,vendorId:1054,activeMembershipId:2}})}));
vi.mock("./gate-watch-summary",()=>({default:({onCall}:{onCall:React.ReactNode})=><>{onCall}</>}));
vi.mock("./gate-coverage-map",()=>{throw new Error("Activity must not mount or import the map renderer");});
import { GateSiteActivity } from "./gate-site-activity";
afterEach(()=>{cleanup();vi.clearAllMocks();});
it("loads the original activity rows and On Call without a map or bottom card",async()=>{
  request.mockImplementation(async(path:string)=>path==="/coverage-map"?{gates:[{id:"gate",siteId:1,siteName:"Site"}],staff:[],duties:[]}: {
    site:{id:1,name:"Site"},station:{id:"gate"},snapshot:{generatedAt:"2026-12-15T00:00:00Z",metrics:{checkIns:4,checkOuts:1,onSiteVisitorRecords:3,onSiteEmployeeRecords:0,pendingAdmission:0},records:[],outstanding:[],exceptions:[],facts:[],openItems:[]}
  });
  const cache=new QueryClient({defaultOptions:{queries:{retry:false}}});
  const view=render(<QueryClientProvider client={cache}><GateSiteActivity stationId="gate" onHandoff={()=>{}}/></QueryClientProvider>);
  await waitFor(()=>expect(screen.getByTestId("dashboard-metric-checkIns").querySelector("small")?.textContent).toBe("4"));
  expect(screen.getByRole("combobox",{name:"Sort On Call"})).toBeTruthy();
  expect(view.container.querySelectorAll(".gate-panel-disclosure")).toHaveLength(7);
  expect(request).toHaveBeenCalledWith("/gate/state");
  view.unmount();cache.clear();
});
