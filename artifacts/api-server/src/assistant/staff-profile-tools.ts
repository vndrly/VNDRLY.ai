import { fleetInventoryOperationId } from "./fleet-inventory-tools";
import { z } from "zod/v4";
import type { AskVToolDefinition } from "./tool-registry";
export const STAFF_PROFILE_TOOL_NAMES = ["query_staff_profiles", "save_staff_profile"] as const;
export const STAFF_PROFILE_FIELDS = z.object({
 firstName:z.string().trim().min(1).max(200), lastName:z.string().trim().min(1).max(200),
 email:z.email().max(320), phone:z.string().max(50).nullable(), jobTitle:z.string().max(200).nullable(),
 photoUrl:z.string().max(2000).nullable(), roles:z.array(z.string().min(1).max(200)).max(50),
}).strict();
export const STAFF_PROFILE_ARGUMENTS = z.object({
 vendorId:z.number().int().positive().optional(),
 profileId:z.number().int().positive().nullable(), expectedFingerprint:z.string().regex(/^[a-f0-9]{64}$/),
 profile:STAFF_PROFILE_FIELDS,
 access:z.object({operationalRoles:z.array(z.enum(["office","field_employee","foreman","gatekeeper","gate_supervisor"])).max(5),siteLocationIds:z.array(z.number().int().positive()).max(500)}).strict(),
}).strict();
export const STAFF_PROFILE_QUERY = z.object({vendorId:z.number().int().positive().optional(),profileId:z.number().int().positive().nullable().optional(),operationId:z.uuid().optional(),after:z.number().int().positive().optional()}).strict().refine(value=>!(value.operationId&&(value.profileId!==undefined||value.after!==undefined))&&!(value.after!==undefined&&value.profileId!==undefined),"Choose a profile, receipt or bounded roster page");
export const STAFF_PROFILE_TOOLS:AskVToolDefinition[] = [
 {name:"query_staff_profiles",description:"Read the authorized vendor company staff profiles (platform administrators must supply exact vendorId), one exact profile with its current access/fingerprint, or the original save receipt by operationId. profileId null returns a new-profile baseline and currently authorized site IDs. This is staff profile data, not login enrollment or an invitation. ChatGPT requires staff_profiles:read.",inputSchema:{...z.toJSONSchema(STAFF_PROFILE_QUERY),type:"object"},roles:["admin","vendor"],mutating:false,confirmation:"none",execution:"server",risk:"read",pack:"role",auditTarget:"profile"},
 {name:"save_staff_profile",description:"Prepare exact staff profile creation or edit and complete operational role/site-access replacement in the authorized vendor company. Platform administrators must supply exact vendorId; vendor sessions use only their current company. Read query_staff_profiles first; preserve the exact profileId (null for new), expectedFingerprint, profile and access. Show every change and wait for explicit approval through the existing authenticated action flow. Profile and access save atomically. Reuse the original operation/action identity after an uncertain result and inspect its receipt; never issue a fresh create to retry. This creates no login, credentials, invitation or message. ChatGPT requires separate staff_profiles:read and staff_profiles:write consent; existing workforce/invitation grants do not authorize this action.",inputSchema:{...z.toJSONSchema(STAFF_PROFILE_ARGUMENTS),type:"object"},roles:["admin","vendor"],mutating:true,confirmation:"required",execution:"server",risk:"high",pack:"role",auditTarget:"profile"},
];
export function staffProfileRequest(name:string,raw:Record<string,unknown>,vendorId:number){
 if(name==="query_staff_profiles"){const args=STAFF_PROFILE_QUERY.parse(raw);const q=new URLSearchParams();if(args.profileId!==undefined)q.set("profileId",String(args.profileId));if(args.operationId)q.set("operationId",args.operationId);if(args.after!==undefined)q.set("after",String(args.after));return{method:"GET" as const,path:`/vendors/${vendorId}/staff-profile-actions${q.size?`?${q}`:""}`,body:{}};}
 const {operationId,confirmed:_confirmed,idempotencyKey:_key,voiceSessionId:_voice,...fields}=raw;
 return {method:"POST" as const,path:`/vendors/${vendorId}/staff-profile-actions`,body:{...STAFF_PROFILE_ARGUMENTS.parse(fields),operationId:fleetInventoryOperationId(raw)}};
}
