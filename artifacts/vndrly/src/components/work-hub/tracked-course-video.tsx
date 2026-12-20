import {useEffect,useRef,useState} from "react";
import {mergeVideoProgress,type VideoProgress,type VideoProgressInput} from "@workspace/api-zod/video-progress";
import type {RepositoryRecord} from "./repository-client";
type Pending=VideoProgressInput;
export default function TrackedCourseVideo({augmentation,part,owner,userId,remote,onComplete,saveProgress}:{augmentation:RepositoryRecord;part:any;owner:{type:string;id:number}|null;userId?:number;remote?:VideoProgress;onComplete:()=>void;saveProgress:(input:VideoProgressInput)=>Promise<VideoProgress>}){
 const video=useRef<HTMLVideoElement>(null);
 const key=`course-video:${owner?.type}:${owner?.id}:${userId}:${part.fileId}:${part.id}:${part.revision}`;
 const restored=useRef<Pending|undefined>(undefined);
 const [progress,setProgress]=useState<VideoProgress|undefined>(remote);
 const [notice,setNotice]=useState("");
 const pending=useRef<Pending|undefined>(undefined);const busy=useRef(false);const last=useRef<{position:number;at:number}|undefined>(undefined);const ready=useRef(false);const lastSent=useRef(0);
 const persist=()=>{if(pending.current)try{localStorage.setItem(key,JSON.stringify(pending.current));}catch{}};
 const flush=async()=>{
  if(busy.current||!pending.current||!owner)return;
  const snapshot=pending.current;pending.current=undefined;busy.current=true;
  try{
   const saved=await saveProgress(snapshot);
   setProgress(pending.current?mergeVideoProgress(saved,pending.current):saved);
   setNotice("Progress saved");
   if(!pending.current)try{localStorage.removeItem(key);}catch{}
   if(saved.complete&&!remote?.complete)onComplete();
  }catch{
   const newer=pending.current as Pending|undefined;
   pending.current={...snapshot,...newer,segments:[...snapshot.segments,...(newer?.segments??[])].slice(-200)};
   persist();setNotice("Progress saved on this device; waiting to sync.");
  }finally{busy.current=false;if(pending.current)persist();}
 };
 const sample=(credit=true)=>{
  const player=video.current;if(!player||!ready.current||!Number.isFinite(player.duration)||player.duration<=0)return;
  const now=performance.now(),before=last.current;
  const segments:[number,number][]=[];
  if(credit&&before&&!player.seeking){
   const delta=player.currentTime-before.position;
   const wall=(now-before.at)/1000;
   if(delta>0&&delta<=15&&delta<=wall*Math.max(1,player.playbackRate)+.4)segments.push([before.position,player.currentTime]);
  }
  last.current={position:player.currentTime,at:now};
  const next={position:player.currentTime,duration:player.duration,segments};
  pending.current={...next,segments:[...(pending.current?.segments??[]),...segments].slice(-200)};
  setProgress(current=>mergeVideoProgress(current,next));persist();
 };
 useEffect(()=>{
  try{const saved=JSON.parse(localStorage.getItem(key)??"null");if(saved&&Number.isFinite(saved.position)&&Array.isArray(saved.segments)){restored.current=saved;pending.current=saved;}}catch{}
  const leave=()=>{sample();void flush();};
  const visibility=()=>{if(document.visibilityState==="hidden")leave();};
  window.addEventListener("pagehide",leave);window.addEventListener("online",flush);document.addEventListener("visibilitychange",visibility);
  return()=>{leave();window.removeEventListener("pagehide",leave);window.removeEventListener("online",flush);document.removeEventListener("visibilitychange",visibility);};
 },[key]);
 return <section className="course-video-player" aria-label={`${part.title} video`}>
  <video ref={video} controls playsInline preload="metadata" aria-label={part.title} src={`/api/work-hub/file-library/${part.documentId}/video?version=${encodeURIComponent(part.fileId)}`}
   onLoadedMetadata={()=>{const player=video.current!;player.currentTime=Math.min(restored.current?.position??remote?.position??0,player.duration);ready.current=true;last.current={position:player.currentTime,at:performance.now()};if(pending.current)void flush();}}
   onPlay={()=>{last.current={position:video.current!.currentTime,at:performance.now()};}}
   onTimeUpdate={()=>{sample();if(performance.now()-lastSent.current>5000){lastSent.current=performance.now();void flush();}}}
   onSeeking={()=>{sample(false);last.current=undefined;}}
   onSeeked={()=>{sample(false);void flush();}}
   onPause={()=>{sample();void flush();}} onEnded={()=>{sample();void flush();}}
   onError={()=>setNotice("This browser could not play the video. Try an MP4 (H.264/AAC) or WebM file.")}/>
  <progress aria-label="Video watched progress" value={progress?.percent??0} max={100}/>
  <p>{progress?.percent??0}% watched{progress?.complete?" · Completed":""} · Resume at {Math.floor(progress?.position??0)} seconds</p>
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
