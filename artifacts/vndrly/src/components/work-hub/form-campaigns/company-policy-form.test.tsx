import {render,screen,fireEvent,cleanup,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {FormCampaignConfigSchema} from "@workspace/api-zod";
const mock=vi.hoisted(()=>({data:null as any,send:vi.fn(),sendAsync:vi.fn()}));
vi.mock("./use-campaign",()=>({useCampaign:()=>({identity:"employee:company",user:{userId:7},data:mock.data??{people:[],forms:[],files:[]},query:{},mutation:{},send:mock.send,sendAsync:mock.sendAsync,uncertain:false,isCurrent:()=>true})}));
import {EmployeeForm,CampaignEditor} from "./index";
afterEach(()=>{cleanup();mock.data=null;vi.clearAllMocks();});
const policy=()=>FormCampaignConfigSchema.parse({kind:"acknowledgement",title:"PPE policy",policyText:"Wear PPE.",policyVersion:"4",durationHours:720});
it("requires explicit employee agreement before submitting the current assigned policy",()=>{
 mock.data={config:policy(),state:{status:"published"},canSubmit:true,version:0,response:null,definition:[]};
 render(<EmployeeForm policySigning id="assigned-policy" hideResults/>);
 const sign=screen.getByRole("button",{name:"Sign policy"});expect(sign.hasAttribute("disabled")).toBe(true);
 fireEvent.click(screen.getByRole("checkbox",{name:"I have read and agree to this company policy"}));
 fireEvent.click(sign);
 expect(mock.send).toHaveBeenCalledWith({path:"/form-campaigns/instances/assigned-policy/respond",payload:{acknowledged:true},version:0},expect.anything());
});
it("shows the signed timestamp and does not allow repeat signing",()=>{
 mock.data={config:policy(),state:{status:"published"},canSubmit:false,version:1,response:{submittedAt:"2026-12-14T12:00:00Z",version:1,values:{acknowledged:true}},definition:[]};
 render(<EmployeeForm policySigning id="signed-policy" hideResults/>);
 expect(screen.getByText(/Signed:/)).toBeTruthy();
 expect(screen.queryByRole("button",{name:"Sign policy"})).toBeNull();
});
it("locks the creator to policies with a 30-day grace and validates wording before saving",async()=>{
 render(<CampaignEditor policyOnly allowPolls={false} initial={{...policy(),policyText:""}} onClose={()=>{}} onSaved={()=>{}}/>);
 expect(screen.queryByTestId("poll-kind")).toBeNull();expect(screen.queryByLabelText("Poll question")).toBeNull();
 expect(screen.getByText(/Employees have 30 days/)).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Review"}));
 await waitFor(()=>expect(screen.getByRole("alert").textContent).toContain("policy wording"));
 expect(mock.sendAsync).not.toHaveBeenCalled();
});
