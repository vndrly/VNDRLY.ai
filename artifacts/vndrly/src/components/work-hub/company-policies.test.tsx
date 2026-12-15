import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
const mock=vi.hoisted(()=>({rows:[] as any[],admin:true}));
vi.mock("./form-campaigns/use-campaign",()=>({useCampaign:()=>({user:{role:"vendor",membershipRole:mock.admin?"admin":"member"},data:{campaigns:mock.rows},query:{isError:false,isPending:false}})}));
vi.mock("./form-campaigns",()=>({CampaignEditor:({policyOnly,allowPolls,onClose}:any)=><div role="dialog" aria-label="Policy creator">{policyOnly&&!allowPolls?"Policy only":"Wrong mode"}<button onClick={onClose}>Cancel editor</button></div>,EmployeeForm:({id,policySigning}:any)=><p>{policySigning?`Sign assigned policy ${id}`:"Wrong form"}</p>,OwnerProgress:()=> <p>Policy compliance</p>}));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{userId:7}})}));
vi.mock("@/hooks/use-brand",()=>({useBrand:()=>({primary:"#00b5cc"})}));
import {CompanyPoliciesButton} from "./company-policies";
const row={campaignId:"one",title:"Safety policy",kind:"acknowledgement",state:{status:"published",publishedAt:new Date().toISOString()},assignedAt:new Date().toISOString(),instanceId:"mine",completed:false,canManage:true};
function mount(){return render(<QueryClientProvider client={new QueryClient()}><div id="profile-company-policies"/><CompanyPoliciesButton/></QueryClientProvider>);}
afterEach(()=>{cleanup();mock.rows=[];mock.admin=true;});
it("opens only policies and puts compliance and signing on each selected policy",()=>{
 mock.rows=[row,{...row,campaignId:"poll",title:"Lunch poll",kind:"poll"}];mount();
 fireEvent.click(screen.getByRole("button",{name:"Company Policies"}));
 expect(screen.queryByText("Lunch poll")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Review Policy"}));
 expect(screen.queryByText("Policy compliance")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Policy administration"}));
 expect(screen.getByText("Policy compliance")).toBeTruthy();
 expect(screen.getByText("Sign assigned policy mine")).toBeTruthy();
});
it("opens policies inline and switches to a policy-only creator then returns on cancel",()=>{
 mount();fireEvent.click(screen.getByRole("button",{name:"Company Policies"}));fireEvent.click(screen.getByRole("button",{name:"Create policy"}));
 expect(screen.getByText("Policy only")).toBeTruthy();
 expect(screen.queryByRole("heading",{name:"Company Policies"})).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Cancel editor"}));
 expect(screen.getByRole("button",{name:"Create policy"})).toBeTruthy();
});
it("does not offer employee policy creation",()=>{
 mock.admin=false;mock.rows=[{...row,canManage:false}];mount();fireEvent.click(screen.getByRole("button",{name:"Company Policies"}));
 expect(screen.queryByRole("button",{name:"Create policy"})).toBeNull();
 expect(screen.getByRole("button",{name:"Review Policy"})).toBeTruthy();
});
