import { createHmac, timingSafeEqual } from "node:crypto";

export type SnapshotSource={url:string;authorization?:string};
/** Local hardware socket. Only configured channels can be fetched; camera
 * credentials/URLs remain on the gateway and are never returned to VNDRLY. */
export async function createCrossingCapture(input:{body:string;signature:string;signingSecret:string;sources:Record<string,SnapshotSource>;now?:()=>Date;request?:typeof fetch}) {
  const expected=createHmac("sha256",input.signingSecret).update(input.body).digest();
  const supplied=Buffer.from(input.signature,"hex");
  if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))throw Error("gateway.invalid_signature");
  const value=JSON.parse(input.body) as {channelId?:unknown;requestedAt?:unknown;occurredAt?:unknown;captureId?:unknown;direction?:unknown;visitId?:unknown};
  const now=input.now??(()=>new Date());
  if(typeof value.channelId!=="string"||typeof value.captureId!=="string"||!/^[a-f0-9]{64}$/.test(value.captureId)||!Number.isSafeInteger(value.visitId)||!["entry","exit"].includes(String(value.direction)))throw Error("gateway.invalid_capture");
  const requested=Date.parse(String(value.requestedAt)),occurred=Date.parse(String(value.occurredAt));
  if(!Number.isFinite(requested)||Math.abs(now().getTime()-requested)>60000)throw Error("gateway.stale_request");
  // This adapter is live snapshots only. Never relabel a present frame as a
  // historical crossing; an archive-capable hardware adapter can replace it.
  if(!Number.isFinite(occurred)||Math.abs(now().getTime()-occurred)>5000)throw Error("gateway.historical_frame_unavailable");
  const source=Object.hasOwn(input.sources,value.channelId)?input.sources[value.channelId]:undefined;
  if(!source)throw Error("gateway.snapshot_not_configured");
  const url=new URL(source.url);
  if(!["http:","https:"].includes(url.protocol)||url.username||url.password)throw Error("gateway.invalid_snapshot_url");
  const response=await (input.request??fetch)(url,{headers:source.authorization?{authorization:source.authorization}:{},redirect:"error",signal:AbortSignal.timeout(6000)});
  const contentType=response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if(!response.ok||!response.body||!["image/jpeg","image/png"].includes(contentType??""))throw Error("gateway.snapshot_unavailable");
  const reader=response.body.getReader(),chunks:Buffer[]=[];let length=0;
  try{for(;;){const {done,value:bytes}=await reader.read();if(done)break;length+=bytes.length;if(length>8*1024*1024)throw Error("gateway.snapshot_too_large");chunks.push(Buffer.from(bytes));}}
  finally{await reader.cancel();}
  return {channelId:value.channelId,capturedAt:now().toISOString(),contentType:contentType as "image/jpeg"|"image/png",imageBase64:Buffer.concat(chunks).toString("base64")};
}
