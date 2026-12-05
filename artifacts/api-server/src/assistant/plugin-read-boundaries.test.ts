import { expect, it } from 'vitest';
import { resolveExecutableWorkHubToolRequest } from './work-hub-tool-runtime';
import { pluginReadEligibilityError } from './plugin-read-errors';

it('forwards exact task company and cursor without rewriting actor authority', () => {
 const result=resolveExecutableWorkHubToolRequest('list_work_hub_tasks',{ownerOrgType:'vendor',ownerOrgId:1115,cursor:'11111111-1111-4111-8111-111111111111',limit:25,status:'open'},false,{userId:834,role:'admin'});
 expect(result).toMatchObject({method:'GET',path:'/work-hub/tasks?paginated=1&ownerOrgType=vendor&ownerOrgId=1115&cursor=11111111-1111-4111-8111-111111111111&limit=25&status=open'});
});
it('explains current company requirements without suggesting an authority bypass',()=>{
 const admin={userId:834,role:'admin'};
 expect(pluginReadEligibilityError('query_invoice_activity',admin,['finance:read'])).toMatchObject({code:'assistant_connection.company_context_required',status:403});
 expect(pluginReadEligibilityError('get_work_hub_gate_locations',admin,['work_hub:read'])).toMatchObject({code:'gate_locations.vendor_admin_required',status:403});
 expect(pluginReadEligibilityError('query_invoice_activity',{userId:1,role:'vendor',vendorId:1115,activeMembershipId:2,sv:1},['finance:read'])).toBeNull();
 expect(pluginReadEligibilityError('get_work_hub_gate_locations',{userId:1,role:'vendor',vendorId:1115,membershipRole:'admin'},['work_hub:read'])).toBeNull();
 expect(pluginReadEligibilityError('query_invoice_activity',admin,[])).toMatchObject({code:'assistant_connection.scope_required'});
});
it('rejects incomplete or invalid task company filters before making a request',()=>{
 for(const input of [{ownerOrgType:'vendor'},{ownerOrgId:1115},{ownerOrgType:'platform',ownerOrgId:1115},{ownerOrgType:'vendor',ownerOrgId:-1}])
  expect(resolveExecutableWorkHubToolRequest('list_work_hub_tasks',input,false,{userId:834,role:'admin'})).toMatchObject({error:expect.any(String)});
});
