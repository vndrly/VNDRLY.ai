import {createHmac} from "node:crypto";
import {expect,it,vi} from "vitest";
import {createCrossingCapture} from "./crossing-capture";
const now=()=>new Date("2026-12-14T02:00:00.000Z"),secret="test-only";
function input(patch:Record<string,unknown>={}){const body=JSON.stringify({captureId:"a".repeat(64),visitId:3,channelId:"channel",direction:"entry",occurredAt:now().toISOString(),requestedAt:now().toISOString(),...patch});return{body,signature:createHmac("sha256",secret).update(body).digest("hex"),signingSecret:secret,now,sources:{channel:{url:"http://192.0.2.1/snapshot",authorization:"Basic test-only"}}};}
it("fetches only the configured source, without returning its address or credentials",async()=>{
 const request=vi.fn(async(_url:Parameters<typeof fetch>[0],_options?:RequestInit)=>new Response(Buffer.from([255,216,255,1]),{headers:{"content-type":"image/jpeg"}}));
 const value=await createCrossingCapture({...input(),request:request as typeof fetch});
 expect(value).toMatchObject({channelId:"channel",capturedAt:now().toISOString(),contentType:"image/jpeg"});
 expect(JSON.stringify(value)).not.toContain("192.0.2.1");expect(JSON.stringify(value)).not.toContain("Basic");
 expect(request.mock.calls[0]![0].toString()).toBe("http://192.0.2.1/snapshot");
});
it("rejects invalid signatures, stale requests, historical frames and unknown channels before fetching",async()=>{
 const request=vi.fn();
 for(const args of [{...input(),signature:"0".repeat(64)},input({requestedAt:"2026-12-14T01:58:00.000Z"}),input({occurredAt:"2026-12-14T01:59:00.000Z"}),input({channelId:"elsewhere"})])await expect(createCrossingCapture({...args,request})).rejects.toThrow();
 expect(request).not.toHaveBeenCalled();
});
