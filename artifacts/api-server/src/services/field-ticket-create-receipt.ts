import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Actor = {userId:number;role:string;vendorId:number};
export class FieldTicketOperationConflict extends Error {}
export function fieldTicketFingerprint(actor: Actor, input: unknown): string {
  const ordered = (value: any): any => Array.isArray(value) ? value.map(ordered) : value && typeof value === "object"
    ? Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>[key,ordered(item)])) : value;
  return createHash("sha256").update(JSON.stringify(ordered({actor,input}))).digest("hex");
}
/** Called inside the same transaction as ticket, GPS and initial labor session. */
export async function readFieldTicketCreate<T>(tx: Transaction, actor: Actor, operationId: string, fingerprint?: string): Promise<T | null> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'field-ticket-create:'+operationId},0))`);
  const result = await tx.execute(sql`select user_id,vendor_id,tool_input,tool_output from assistant_action_audit
    where target_type='field-ticket-create' and target_id=${operationId} order by id limit 1`);
  const prior = result.rows[0] as {user_id:number;vendor_id:number;tool_input:{fingerprint:string};tool_output:T}|undefined;
  if (!prior) return null;
  if (prior.user_id !== actor.userId || prior.vendor_id !== actor.vendorId || (fingerprint !== undefined && prior.tool_input?.fingerprint !== fingerprint))
    throw new FieldTicketOperationConflict("This operation belongs to a different job request.");
  return prior.tool_output;
}
export async function saveFieldTicketCreate(tx: Transaction, actor: Actor, operationId: string, fingerprint: string, ticket: unknown) {
  await tx.execute(sql`insert into assistant_action_audit
    (user_id,actor_role,vendor_id,client_surface,input_mode,provider,tool_name,action_type,target_type,target_id,tool_input,tool_output,result_status)
    values (${actor.userId},${actor.role},${actor.vendorId},'api','device_entry','vndrly','create_field_ticket','mutation',
      'field-ticket-create',${operationId},${JSON.stringify({fingerprint})}::jsonb,${JSON.stringify(ticket)}::jsonb,'success')`);
}
