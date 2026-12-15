import {expect,it} from "vitest";
import {companyPolicyAttention,policyDueAt,sortCompanyPolicies} from "./company-policy-status";
const policy={kind:"acknowledgement",instanceId:"mine",completed:false,state:{status:"published",publishedAt:"2026-12-01T00:00:00Z"},assignedAt:"2026-12-10T00:00:00Z"};
it("puts pending policies ahead of signed policies, newest first",()=>{
 const rows=[{...policy,id:"signed",completed:true,createdAt:"2026-12-14T00:00:00Z"},{...policy,id:"old"},{...policy,id:"new",assignedAt:"2026-12-13T00:00:00Z"}];
 expect(sortCompanyPolicies(rows).map(p=>p.id)).toEqual(["new","old","signed"]);
 expect(rows[0].id).toBe("signed");
});
it("gives each employee 30 days from assignment and turns red at the deadline",()=>{
  const due=Date.parse("2027-01-09T00:00:00Z");
  expect(policyDueAt(policy)).toBe(due);
  expect(companyPolicyAttention([policy],due-1)).toEqual({pending:1,tone:"amber"});
  expect(companyPolicyAttention([policy],due)).toEqual({pending:1,tone:"red"});
});
it("returns to brand after signing and ignores drafts, polls and unassigned policies",()=>{
  expect(companyPolicyAttention([{...policy,completed:true},{...policy,kind:"poll"},{...policy,instanceId:null},{...policy,state:{status:"draft"}}])).toEqual({pending:0,tone:"brand"});
});
