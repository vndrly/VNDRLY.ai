import {createHash} from "node:crypto";
import {z} from "zod/v4";
import type {SessionPayload} from "../lib/session";
export const SiteComCreateToolSchema=z.object({partnerId:z.number().int().positive(),siteName:z.string().trim().min(1).max(200),gateName:z.string().trim().min(1).max(80),address:z.string().trim().max(500).optional(),idempotencyKey:z.string().trim().min(1).max(200)}).strict();
/** Device acquires GPS and submits via the existing company-authorized canonical API. No model GPS. */
export function siteComCreateIntent(raw:unknown,session:SessionPayload,conversationId?:number){
 if(session.role!=="vendor"||!session.vendorId||!session.userId||session.managedSubcontractor)return {ok:false,error:"Current vendor administrator access is required."};
 const input=SiteComCreateToolSchema.parse(raw);
 const hex=createHash("sha256").update(JSON.stringify(["sitecom-create",session.userId,session.vendorId,conversationId??null,input.idempotencyKey])).digest("hex");
 const operationId=`${hex.slice(0,8)}-${hex.slice(8,12)}-5${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
 const {idempotencyKey,...fields}=input;
 return {ok:true,execution:"client",status:"awaiting_device_submission",intent:{name:"create_sitecom_gate",arguments:{...fields,operationId,beginCheckIns:true,expectedActor:{userId:session.userId,vendorId:session.vendorId,activeMembershipId:session.activeMembershipId??null}}},message:"Create on the current check-in/check-out card using actual device GPS. Await its saved receipt before reporting creation."};
}
