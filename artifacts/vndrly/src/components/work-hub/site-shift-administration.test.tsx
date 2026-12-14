import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {afterEach,beforeEach,describe,it,expect,vi} from "vitest";
import SiteShiftAdministration from "./site-shift-administration";
const state=vi.hoisted(()=>({user:{userId:1,role:"vendor",membershipRole:"admin",vendorId:5},request:vi.fn()}));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:state.user})}));
vi.mock("@workspace/api-client-react",()=>({useListVendors:()=>({data:[]}),useListPartners:()=>({data:[]})}));
vi.mock("./coverage-gaps",()=>({CoverageGaps:()=> <div>Coverage board</div>}));
vi.mock("@/lib/work-hub-client",async original=>({...await original<any>(),workHubRequest:state.request}));
vi.mock("./sitecom-fullscreen",()=>({SiteComFullscreen:({children}:any)=><>{children}</>}));
vi.mock("@/components/gate-dropdown",()=>({GateDropdown:({options,value,onValueChange,...props}:any)=><select {...props} value={value} onChange={e=>onValueChange(e.target.value)}>{options.map((o:any)=><option key={o.value} value={o.value}>{o.label}</option>)}</select>}));
afterEach(cleanup);
beforeEach(()=>{state.user.membershipRole="admin";state.request.mockReset().mockImplementation(async(path:string)=>path.includes("/schedule?")?{shifts:[],people:[{id:7,name:"Mechanic One"}],busy:[],readOnly:true}:{sites:[{id:9,name:"North site"}]});});
function mount(company=true){return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><SiteShiftAdministration gateDefinitions={company}/></QueryClientProvider>);}
describe("SiteCom administration card",()=>{
 it("stays inline when the browser denies true fullscreen",async()=>{
  const previous=document.documentElement.requestFullscreen;
  const request=vi.fn().mockRejectedValue(new Error("denied"));document.documentElement.requestFullscreen=request;
  try{mount();fireEvent.click(screen.getByRole("button",{name:"Expand Administrative functions to full screen"}));expect(await screen.findByRole("alert")).toBeTruthy();expect(request).toHaveBeenCalledOnce();expect(screen.getByRole("button",{name:"Expand Administrative functions to full screen"}).getAttribute("aria-pressed")).toBe("false");expect(screen.queryByRole("button",{name:"Exit Administrative functions fullscreen"})).toBeNull();}
  finally{document.documentElement.requestFullscreen=previous;}
 });
 it("is hidden for a company without Site Security",()=>{mount(false);expect(screen.queryByText("Administrative functions")).toBeNull();});
 it("is hidden from non-admin staff",()=>{state.user.membershipRole="field_employee";mount();expect(screen.queryByText("Administrative functions")).toBeNull();});
 it("shows the SiteCom heading above the embedded coverage board",()=>{mount();expect(screen.getByRole("heading",{name:"SiteCom"})).toBeTruthy();expect(screen.getByRole("region",{name:"Coverage Gaps"}).textContent).toContain("Coverage board");expect(screen.getByRole("button",{name:"Expand Administrative functions to full screen"})).toBeTruthy();});
 it("keeps site and staff in Shift Assignments with one-time dates hidden by default",async()=>{mount();await screen.findByRole("option",{name:"North site"});fireEvent.change(screen.getByLabelText("Site location"),{target:{value:"9"}});await screen.findByRole("option",{name:"Mechanic One"});expect(screen.queryByLabelText("Schedule from")).toBeNull();fireEvent.click(screen.getByLabelText("Recurring assignment"));expect(screen.getByLabelText("Schedule from")).toBeTruthy();expect(screen.getByRole("heading",{name:"Shift pickup"})).toBeTruthy();expect(screen.queryByRole("heading",{name:"Weekly responsibilities"})).toBeNull();});
});
