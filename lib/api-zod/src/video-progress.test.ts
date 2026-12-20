import {it,expect} from "vitest";
import {VideoProgressInputSchema,mergeVideoProgress} from "./video-progress";
it("counts unique watched spans, preserves seek gaps and saves resume position",()=>{
 let state=mergeVideoProgress(undefined,{duration:30,position:10,segments:[[0,10]]});
 state=mergeVideoProgress(state,{duration:30,position:30,segments:[[25,30],[0,10]]});
 expect(state).toMatchObject({position:30,watchedSeconds:15,percent:50,complete:false});
 state=mergeVideoProgress(state,{duration:30,position:25,segments:[[10,25]]});
 expect(state).toMatchObject({watchedSeconds:30,percent:100,complete:true});
});
it("rejects impossible ranges and resets progress for a changed duration",()=>{
 expect(VideoProgressInputSchema.safeParse({duration:30,position:30,segments:[[0,30]]}).success).toBe(false);
 const old=mergeVideoProgress(undefined,{duration:15,position:15,segments:[[0,15]]});
 expect(mergeVideoProgress(old,{duration:30,position:0,segments:[]}).complete).toBe(false);
});
