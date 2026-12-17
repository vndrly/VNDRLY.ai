import { z } from "zod/v4";
import { CreateEquipmentSchema, UpdateEquipmentSchema, EquipmentOperationSchema } from "@workspace/api-zod";
import type { Anthropic } from "@workspace/integrations-anthropic-ai/sdk";
import type { WorkHubToolRequest } from "./work-hub-tool-runtime";
const id = z.uuid();
const reads = z.object({ assetId: id.optional(), options: z.boolean().optional() }).strict();
const create = CreateEquipmentSchema.extend({operationId: z.uuid()});
const update = UpdateEquipmentSchema.extend({assetId:id});
const fields=EquipmentOperationSchema.shape;
const operationPayload=z.object({assignedUserId:fields.assignedUserId,ticketId:fields.ticketId,taskId:fields.taskId,parentAssetId:fields.parentAssetId,activity:fields.activity,location:fields.location,condition:fields.condition.removeDefault().optional(),photos:fields.photos.removeDefault().optional(),expectedReturnAt:fields.expectedReturnAt,note:fields.note}).strict();
const operate = z.object({assetId:id, operationId:z.uuid(), expectedVersion:z.number().int().positive(), action:z.enum(["assign","checkout","return","connect","disconnect","location"]), payload:operationPayload}).strict();
const definitions = [
 ["query_equipment", false, reads, "Read Equipment & Tracking records or exact assetId, including current version, capabilities, holds, connected equipment, assignment and recorded location. options:true returns currently authorized people, tickets, tasks and sites. This is the product equipment API, not the older Inventory custody API. Never infer physical presence or live GPS from a saved location."],
 ["create_equipment", true, create, "Create Equipment & Tracking after reviewing exact user-provided name, legal owner, equipment type, identifiers, tracking preference and approved photo references. Requires explicit confirmation and operationId. Never invent ownership, identifiers or photo evidence."],
 ["update_equipment", true, update, "Edit an exact Equipment & Tracking record after reading query_equipment. Supply assetId, current expectedVersion, stable operationId and only the reviewed changes. Requires explicit user confirmation; tracking preference does not create a live location provider."],
 ["operate_equipment", true, operate, "After reading exact equipment and query_equipment options, prepare assign, checkout, return, connect, disconnect or location/activity. Supply current expectedVersion and stable operationId. payload uses the existing EquipmentOperation fields: assignedUserId, ticketId, taskId, parentAssetId, activity, location, condition, photos, expectedReturnAt, note. Checkout/return require the actual user-supplied condition, never a guessed default. Locations require actual observedAt, source and coordinates; never invent GPS or inspection evidence. Requires exact-value explicit confirmation. Read the saved record afterward; resolve uncertain results before retrying with the same operationId."],
] as const;
export const EQUIPMENT_TOOL_ENTRIES = definitions.map(([name,mutating,input,description])=>({tool:{name,description,input_schema:z.toJSONSchema(input,{io:"input"}) as Anthropic.Tool["input_schema"]},family:"tasks" as const,mutating}));
export const EQUIPMENT_TOOL_NAMES = new Set<string>(EQUIPMENT_TOOL_ENTRIES.map(entry=>entry.tool.name));
export function equipmentToolRequest(name:string,input:Record<string,unknown>):WorkHubToolRequest|null {
 if(!EQUIPMENT_TOOL_NAMES.has(name))return null;
 input=Object.fromEntries(Object.entries(input).filter(([key,value])=>value!==null && !["confirmed","idempotencyKey","voiceSessionId","confirmationPhrase","confirmationEventId"].includes(key)));
 try {
  if(name==="query_equipment") {const args=reads.parse(input);if(args.assetId && args.options)throw Error();return {method:"GET",path:args.options?"/equipment/options":args.assetId?`/equipment/${args.assetId}`:"/equipment",body:{}};}
  if(name==="create_equipment")return {method:"POST",path:"/equipment",body:create.parse(input)};
  if(name==="update_equipment"){const {assetId,...body}=update.parse(input);return {method:"PATCH",path:`/equipment/${assetId}`,body};}
  const rawPayload=input.payload;
  const cleanedPayload=rawPayload&&typeof rawPayload==="object"&&!Array.isArray(rawPayload)?Object.fromEntries(Object.entries(rawPayload).filter(([key,value])=>value!==null||["assignedUserId","ticketId","taskId"].includes(key))):rawPayload;
  const {assetId,payload,...command}=operate.parse({...input,payload:cleanedPayload});
  if(["checkout","return"].includes(command.action)&&!Object.hasOwn(payload,"condition"))throw Error();
  if(Object.keys(payload).some(key=>["operationId","expectedVersion","action","assetId"].includes(key)))throw Error();
  const body=EquipmentOperationSchema.parse({...payload,...command});
  return {method:"POST",path:`/equipment/${assetId}/operations`,body};
 } catch {return {error:"Read the exact authorized equipment, current version and available choices, then supply valid user-provided details. Nothing was saved."};}
}
