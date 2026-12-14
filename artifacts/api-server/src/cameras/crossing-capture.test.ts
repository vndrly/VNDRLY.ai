import {expect,it,vi} from "vitest";
import {captureCrossingFrame,signedCrossingAdapter,type CrossingCaptureContext,type CrossingFrame} from "./crossing-capture";
const context:CrossingCaptureContext={visitId:4,siteId:8,stationId:"gate",direction:"entry",occurredAt:"2026-12-14T02:00:00.000Z",ticketId:42};
const frame:CrossingFrame={channelId:"channel",capturedAt:context.occurredAt,contentType:"image/jpeg",body:Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(30)])};
it("keeps absent cameras explicit and never creates media",async()=>{
 const store=vi.fn();expect(await captureCrossingFrame(context,undefined,undefined,store)).toMatchObject({status:"unavailable"});expect(store).not.toHaveBeenCalled();
});
it("stores a real correlated frame privately through its port and returns a stable crossing identity",async()=>{
 const store=vi.fn(async()=>{}),adapter={capture:vi.fn(async()=>frame)};
 const first=await captureCrossingFrame(context,"channel",adapter,store);
 expect(first).toMatchObject({status:"captured",capturedAt:context.occurredAt,channelId:"channel",sha256:expect.stringMatching(/^[a-f0-9]{64}$/)});
 expect(store).toHaveBeenCalledWith(expect.stringMatching(/^\/objects\/uploads\//),frame);
 expect((await captureCrossingFrame(context,"channel",adapter,store)).captureId).toBe(first.captureId);
 expect((await captureCrossingFrame({...context,direction:"exit"},"channel",adapter,store)).captureId).not.toBe(first.captureId);
});
it.each([{...frame,channelId:"wrong"},{...frame,capturedAt:"2026-12-14T02:01:00.000Z"},{...frame,body:Buffer.from("demo is not an image") }])("rejects wrong camera, wrong time and non-image data without saving",async bad=>{
 const store=vi.fn();expect(await captureCrossingFrame(context,"channel",{capture:async()=>bad},store)).toMatchObject({status:"failed",reason:"camera.invalid_crossing_frame"});expect(store).not.toHaveBeenCalled();
});
it("bounds an unresponsive adapter and never stores its late frame",async()=>{
 const store=vi.fn();let resolve!:(frame:CrossingFrame)=>void;
 const result=await captureCrossingFrame(context,"channel",{capture:()=>new Promise(done=>{resolve=done;})},store,5);
 expect(result).toMatchObject({status:"failed",reason:"camera.capture_timeout"});resolve(frame);await Promise.resolve();expect(store).not.toHaveBeenCalled();
});
it("does not accept an insecure gateway transport",async()=>{
 await expect(signedCrossingAdapter("http://gateway.invalid","test").capture({...context,captureId:"capture",channelId:"channel"},new AbortController().signal)).rejects.toThrow("camera.invalid_gateway");
});
