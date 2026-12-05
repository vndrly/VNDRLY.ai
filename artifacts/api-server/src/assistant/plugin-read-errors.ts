import type { SessionPayload } from '../lib/session';

/** Safe eligibility explanations only. Canonical handlers still recheck persisted authority. */
export function pluginReadEligibilityError(name: string, session: Partial<SessionPayload>, scopes: readonly string[]): {ok:false;code:string;error:string;status:number} | null {
 const failure=(code:string,error:string)=>({ok:false as const,code,error,status:403});
 if(name==='query_invoice_activity') {
  if(!scopes.includes('finance:read')) return failure('assistant_connection.scope_required','This read requires finance:read consent.');
  if(!session.userId || !session.activeMembershipId || !session.sv ||
   !(session.role==='vendor' && session.vendorId || session.role==='partner' && session.partnerId))
   return failure('assistant_connection.company_context_required','Invoice chronology requires a current vendor or partner company membership. This connection has no eligible company context; no invoice history was read.');
 }
 if(name==='get_work_hub_gate_locations') {
  if(!scopes.includes('work_hub:read')) return failure('assistant_connection.scope_required','This read requires work_hub:read consent.');
  if(!session.userId || session.role!=='vendor' || !session.vendorId || session.membershipRole!=='admin' || session.managedSubcontractor)
   return failure('gate_locations.vendor_admin_required','Gate location administration requires a current vendor organization administrator. For authorized operational gate discovery, use query_gate_stations; that read checks its own access.');
 }
 return null;
}
