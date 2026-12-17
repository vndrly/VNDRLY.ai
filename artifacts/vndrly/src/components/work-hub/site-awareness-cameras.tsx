import { useQueries, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import SiteComYouTubeVideo from "@/components/sitecom-youtube-video";
import type { DemoCamera } from "@/components/sitecom-demo-cameras";
import { siteComDemoCameras } from "@/lib/sitecom-demo-camera-sources";

type Channel = {id:string;name:string;enabled:boolean;status:string};
type Registry = {gateways:{status:string;devices:{name:string;status:string;channels:Channel[]}[]}[]};
export type AwarenessCamera = {id:string;name:string;siteId:number|null;siteName:string;deviceName:string;online:boolean;demo?:DemoCamera};
const recordedCameras:AwarenessCamera[]=siteComDemoCameras.map(demo=>({id:`demo-${demo.id}`,name:demo.name,siteId:null,siteName:"Recorded demo",deviceName:"",online:true,demo}));
const base = import.meta.env.BASE_URL.replace(/\/$/, "");
async function cameraRequest<T>(path:string, signal:AbortSignal, playback=false):Promise<T> {
  const response=await fetch(`${base}/api${path}`,{credentials:"include",signal,...(playback?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({protocol:"hls"})}:{})});
  if(!response.ok) throw new Error(response.status===403?"Camera access is not available for this account.":"Cameras could not be loaded.");
  return response.json();
}
export function useAwarenessCameras(sites:{id:number;name:string}[]) {
  const {user}=useAuth();
  const queries=useQueries({queries:sites.map(site=>({
    queryKey:["site-awareness-cameras",user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId,site.id],
    queryFn:({signal}:{signal:AbortSignal})=>cameraRequest<Registry>(`/sites/${site.id}/cameras`,signal),
    enabled:Boolean(user),retry:false,staleTime:30_000,refetchInterval:30_000,
  }))});
  const cameras:AwarenessCamera[]=queries.flatMap((query,index)=>(query.data?.gateways??[]).flatMap(gateway=>gateway.devices.flatMap(device=>device.channels.filter(channel=>channel.enabled).map(channel=>({
    id:channel.id,name:channel.name,siteId:sites[index].id,siteName:sites[index].name,deviceName:device.name,
    online:gateway.status==="online"&&device.status==="online"&&channel.status==="online",
  })))));
  return {cameras:[...cameras,...recordedCameras],pending:queries.some(query=>query.isPending),error:queries.find(query=>query.error)?.error};
}
export function AwarenessCameraView({camera,large=false,muted=true}:{camera:AwarenessCamera|undefined;large?:boolean;muted?:boolean}) {
  const {user}=useAuth();
  const [failed,setFailed]=useState(false);
  const playback=useQuery({
    queryKey:["site-awareness-playback",user?.userId,user?.activeMembershipId,camera?.id],
    queryFn:({signal})=>cameraRequest<{url:string;protocol:"hls";expiresAt:string}>(`/camera-channels/${camera!.id}/playback`,signal,true),
    enabled:Boolean(camera?.online&&!camera.demo&&user),retry:false,staleTime:60_000,refetchInterval:90_000,
  });
  if(!camera) return <span>No camera selected</span>;
  if(camera.demo) return <div className="hub-site-recorded-camera">
    <SiteComYouTubeVideo id={camera.demo.id} title={camera.name} muted={muted} attach={()=>{}} onState={()=>{}} onError={()=>setFailed(true)} />
    {failed && <span className="hub-site-recorded-caption">Video unavailable</span>}
  </div>;
  if(!camera.online||playback.isError||failed) return <span>Camera unavailable</span>;
  if(!playback.data) return <span>Loading camera…</span>;
  return <video key={playback.data.url} aria-label={camera.name} src={playback.data.url} autoPlay muted={muted} playsInline controls={large} onError={()=>setFailed(true)} />;
}
