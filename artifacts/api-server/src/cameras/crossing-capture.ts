import { createHash, createHmac, randomUUID } from "node:crypto";
import { z } from "zod/v4";
import { pool } from "@workspace/db";
import type { SessionPayload } from "../lib/session";
import { getObjectStore } from "../lib/objectStore";
import { ChangeOverError, requireChangeOverAccess, requireGateOperatingContext } from "../services/gate-change-over";

export type CrossingCaptureContext = { visitId:number; siteId:number; stationId:string; direction:"entry"|"exit"; occurredAt:string; ticketId?:number };
export type CrossingFrame = { channelId:string; capturedAt:string; contentType:"image/jpeg"|"image/png"; body:Buffer };
export type CrossingCaptureResult = { status:"captured"|"unavailable"|"failed"; reason?:string; captureId:string; channelId?:string; objectPath?:string; sha256?:string; capturedAt?:string };
export type CrossingCameraAdapter = { capture(context:CrossingCaptureContext & {captureId:string;channelId:string},signal:AbortSignal):Promise<CrossingFrame> };

/** Adapter socket: only real, time-correlated frames become evidence. Playback
 * and demo videos never implement this interface. No adapter means unavailable. */
export async function captureCrossingFrame(context:CrossingCaptureContext, channelId:string|undefined, adapter:CrossingCameraAdapter|undefined,
  store:(path:string,frame:CrossingFrame)=>Promise<void>, timeoutMs=8000):Promise<CrossingCaptureResult> {
  const captureId=createHash("sha256").update(JSON.stringify([context.visitId,context.stationId,context.direction,context.occurredAt,channelId??null])).digest("hex");
  if(!channelId||!adapter)return {status:"unavailable",reason:"camera.capture_not_configured",captureId,channelId};
  const controller=new AbortController();
  let timer:ReturnType<typeof setTimeout>|undefined;
  try {
    const frame=await Promise.race([adapter.capture({...context,captureId,channelId},controller.signal),new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error("camera.capture_timeout"));},timeoutMs);})]);
    const time=Date.parse(frame.capturedAt), crossing=Date.parse(context.occurredAt);
    const jpeg=frame.body[0]===0xff&&frame.body[1]===0xd8&&frame.body[2]===0xff;
    const png=frame.body.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    if(frame.channelId!==channelId || !Number.isFinite(time)||!Number.isFinite(crossing)||Math.abs(time-crossing)>5000 || frame.body.length<16 || frame.body.length>8*1024*1024 || !(frame.contentType==="image/jpeg"&&jpeg||frame.contentType==="image/png"&&png))throw Error("camera.invalid_crossing_frame");
    const objectPath=`/objects/uploads/${randomUUID()}`;
    await store(objectPath,frame);
    return {status:"captured",captureId,channelId,objectPath,sha256:createHash("sha256").update(frame.body).digest("hex"),capturedAt:frame.capturedAt};
  } catch(error) {
    return {status:"failed",reason:error instanceof Error&&error.message.startsWith("camera.")?error.message:"camera.capture_failed",captureId,channelId};
  } finally {clearTimeout(timer);controller.abort();}
}

const bindingsSchema=z.record(z.string().uuid(),z.object({entry:z.uuid().optional(),exit:z.uuid().optional()}).strict());
const responseSchema=z.object({channelId:z.uuid(),capturedAt:z.iso.datetime(),contentType:z.enum(["image/jpeg","image/png"]),imageBase64:z.string().max(12*1024*1024)}).strict();

/** Uses the existing enrolled gateway and signing pattern. The future gateway
 * implements POST /v1/crossing-captures; no browser camera credentials or URLs. */
export function signedCrossingAdapter(baseUrl:string,secret:string):CrossingCameraAdapter {
  return {async capture(context,signal){
    const target=new URL("/v1/crossing-captures",baseUrl);
    if(target.protocol!=="https:"||target.username||target.password)throw Error("camera.invalid_gateway");
    const body=JSON.stringify({...context,requestedAt:new Date().toISOString()});
    const response=await fetch(target,{method:"POST",redirect:"error",headers:{"content-type":"application/json","x-vndrly-signature":createHmac("sha256",secret).update(body).digest("hex")},body,signal});
    if(!response.ok||!response.body)throw Error("camera.capture_unavailable");
    const reader=response.body.getReader(),chunks:Buffer[]=[];let length=0;
    try {for(;;){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>12*1024*1024)throw Error("camera.capture_too_large");chunks.push(Buffer.from(value));}}
    finally {await reader.cancel();}
    const frame=responseSchema.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    return {...frame,body:Buffer.from(frame.imageBase64,"base64")};
  }};
}

/** Called only after an actual saved crossing, or an explicit retry of that
 * same crossing. Serializes replicas and stores the result beside existing
 * Gate evidence. A missing camera never changes admission, labor or tickets. */
export async function captureRecordedCrossing(session:SessionPayload,input:{visitId:number;stationId:string;direction:"entry"|"exit"}):Promise<CrossingCaptureResult> {
  if(!session.userId||session.publicDemo||session.realm==="demo")throw new ChangeOverError(403,"capture.forbidden","Authenticated operating Gate required");
  const c=await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[`crossing-capture:${input.visitId}:${input.direction}`]);
    const visit=(await c.query("SELECT * FROM site_visits WHERE id=$1",[input.visitId])).rows[0];
    if(!visit)throw new ChangeOverError(404,"capture.not_found","Crossing unavailable");
    await requireChangeOverAccess(c,session,visit.site_location_id,{stationId:input.stationId});
    await requireGateOperatingContext(session,visit.site_location_id,input.stationId,c);
    const evidence=input.direction==="entry"?visit.check_in_gps_evidence:visit.check_out_gps_evidence;
    const stationId=evidence?.gateStationId??visit.gate_station_id;
    const occurred=input.direction==="entry"?visit.observed_arrival_at??visit.check_in_time:visit.check_out_time;
    if(stationId!==input.stationId||!occurred||["pending","denied"].includes(visit.admission_status))throw new ChangeOverError(409,"capture.crossing_required","A saved physical crossing at this Gate is required");
    const station=(await c.query("SELECT topology FROM gate_stations WHERE id=$1",[stationId])).rows[0];
    if(station?.topology?.area)throw new ChangeOverError(409,"capture.outer_gate_required","Use the actual perimeter crossing for site entry/exit proof");
    const context:CrossingCaptureContext={...input,siteId:visit.site_location_id,occurredAt:new Date(occurred).toISOString(),ticketId:visit.gate_capture?.ticketId};
    let channelId:string|undefined;
    try {channelId=bindingsSchema.parse(JSON.parse(process.env.SITECOM_CAPTURE_BINDINGS??"{}"))[stationId]?.[input.direction];} catch {/* Invalid/unconfigured bindings never manufacture evidence. */}
    const prior=visit.gate_capture?.automaticCapture?.[input.direction];
    if(prior?.status==="captured"&&prior.stationId===stationId&&prior.occurredAt===context.occurredAt) {await c.query("COMMIT");return prior;}
    const channel=channelId?(await c.query(`SELECT g.id AS gateway_id,g.playback_base_url FROM camera_channels ch JOIN camera_devices d ON d.id=ch.device_id JOIN camera_gateways g ON g.id=d.gateway_id
      WHERE ch.id=$1 AND ch.enabled=true AND ch.status='online' AND d.status='online' AND g.site_location_id=$2 AND g.status='online' AND g.revoked_at IS NULL AND g.last_seen_at>now()-interval '90 seconds'`,[channelId,context.siteId])).rows[0]:null;
    const secret=process.env.CAMERA_CAPTURE_SIGNING_SECRET;
    const adapter=channel?.playback_base_url&&secret?signedCrossingAdapter(channel.playback_base_url,secret):undefined;
    const result=await captureCrossingFrame(context,channelId,adapter,(path,frame)=>getObjectStore().putObject(path,frame.contentType,frame.body,{owner:String(session.userId),visibility:"private",purpose:"gate-evidence"}));
    // Re-read under the row lock so concurrent manual evidence is preserved.
    const latest=(await c.query("SELECT gate_capture FROM site_visits WHERE id=$1 FOR UPDATE",[input.visitId])).rows[0]?.gate_capture??{};
    const receivedAt=new Date().toISOString();
    const image=result.status==="captured"?{objectPath:result.objectPath,originalPath:result.objectPath,kind:"vehicle",phase:input.direction,capturedAt:result.capturedAt,sha256:result.sha256,originalSha256:result.sha256,receivedAt,recordedByUserId:session.userId,channelId,captureId:result.captureId}:null;
    const images=latest.images??[];
    if(image&&images.filter((i:{phase?:string})=>(i.phase??"entry")===input.direction).length>=12)throw new ChangeOverError(409,"capture.photo_limit","The crossing already has twelve photos");
    const capture={...latest,receivedAt:latest.receivedAt??receivedAt,recordedByUserId:latest.recordedByUserId??session.userId,images:image?[...images,image]:images,automaticCapture:{...latest.automaticCapture,[input.direction]:{...result,stationId,occurredAt:context.occurredAt}}};
    await c.query("UPDATE site_visits SET gate_capture=$2::jsonb WHERE id=$1",[input.visitId,JSON.stringify(capture)]);
    await c.query("INSERT INTO camera_audit_log(site_location_id,actor_user_id,gateway_id,action,target_type,target_id,details) VALUES($1,$2,$3,$4,'gate_crossing',$5,$6::jsonb)",[context.siteId,session.userId,channel?.gateway_id??null,`crossing.capture.${result.status}`,String(input.visitId),JSON.stringify({...context,...result})]);
    await c.query("COMMIT");return result;
  } catch(error){await c.query("ROLLBACK");throw error;} finally {c.release();}
}
