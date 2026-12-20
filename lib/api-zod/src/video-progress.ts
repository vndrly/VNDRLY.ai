import {z} from "zod/v4";
export const VideoProgressInputSchema=z.object({
 position:z.number().finite().min(0).max(86400),duration:z.number().finite().positive().max(86400),
 segments:z.array(z.tuple([z.number().finite().min(0),z.number().finite().min(0)])).max(200),
}).superRefine((data,ctx)=>{if(data.position>data.duration+1||data.segments.some(([start,end])=>end<start||end>data.duration+1||end-start>15))ctx.addIssue({code:"custom",message:"Invalid playback segment"});});
export type VideoProgressInput=z.infer<typeof VideoProgressInputSchema>;
export type VideoProgress={position:number;duration:number;ranges:[number,number][];watchedSeconds:number;percent:number;complete:boolean};
/** Union watched spans so replaying a section never credits it twice. Seek gaps remain gaps. */
export function mergeVideoProgress(previous:VideoProgress|undefined,input:VideoProgressInput):VideoProgress{
 const ranges:[number,number][]=[];
 const compatible=previous&&Math.abs(previous.duration-input.duration)<1;
 for(const [start,end] of [...(compatible?previous.ranges:[]),...input.segments].sort((a,b)=>a[0]-b[0])){
  const clipped:[number,number]=[Math.min(start,input.duration),Math.min(end,input.duration)];
  const last=ranges.at(-1);if(last&&clipped[0]<=last[1]+0.05)last[1]=Math.max(last[1],clipped[1]);else ranges.push(clipped);
 }
 const watchedSeconds=ranges.reduce((sum,[start,end])=>sum+end-start,0);
 const complete=watchedSeconds>=input.duration-Math.min(1,input.duration*.005);
 return {position:Math.min(input.position,input.duration),duration:input.duration,ranges,watchedSeconds,percent:complete?100:Math.min(99,Math.floor(100*watchedSeconds/input.duration)),complete};
}
