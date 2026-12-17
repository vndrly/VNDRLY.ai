import {useAskVSurfaceControls} from "@/hooks/use-askv-surface-controls";
import { useState } from "react";
import { Eye, Maximize2, Minimize2, Volume2, VolumeX } from "lucide-react";
import { useGateSelectorOptions } from "@/hooks/use-gate-selector-options";
import { GateDropdown } from "@/components/gate-dropdown";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { SiteComFullscreen } from "./sitecom-fullscreen";
import { Dialog } from "@/components/ui/dialog";
import { VendorEditFlyout } from "@/components/vendor-edit-flyout";
import { useBrand } from "@/hooks/use-brand";
import { AwarenessCameraView, useAwarenessCameras } from "./site-awareness-cameras";

export default function SiteAwarenessCard() {
  const choices = useGateSelectorOptions();
  const [gateId, setGateId] = useState("");
  const [count, setCount] = useState("4");
  const [expanded,setExpanded] = useState(false);
  const [selectedCameras,setSelectedCameras] = useState<string[]>([]);
  const [openCamera,setOpenCamera] = useState<number|null>(null);
  const [modalExpanded,setModalExpanded] = useState(false);
  const [cameraSound,setCameraSound] = useState<Record<string,boolean>>({});
  const brand=useBrand();
  const selectedSite=choices.data?.gates.find(gate=>gate.id===gateId)?.siteId;
  const registry=useAwarenessCameras((choices.data?.sites??[]).filter(site=>!selectedSite||site.id===selectedSite));
  const cameras=registry.cameras.filter(camera=>!selectedSite||camera.siteId===selectedSite);
  const maxViews=cameras.length?Math.min(4,cameras.length):4;
  const visibleCount=Math.min(Number(count),maxViews);
  const cameraAt=(index:number)=>cameras.find(camera=>camera.id===selectedCameras[index])??cameras[index];
  const modalCamera=openCamera===null?undefined:cameraAt(openCamera);
  const options = (choices.data?.sites ?? []).flatMap(site =>
    (choices.data?.gates ?? []).filter(gate => gate.siteId === site.id).map(gate => ({value:gate.id,label:`${site.name} | ${gate.name}`})));
  useAskVSurfaceControls(()=>[
    {id:"awareness-gate",label:"Site | Gate",kind:"choice",value:gateId,options:["",...options.map(option=>option.value)],run:value=>{setGateId(value);return {ok:true,message:"Site awareness selection changed."};}},
    {id:"awareness-count",label:"Camera view count",kind:"choice",value:String(visibleCount),options:Array.from({length:maxViews},(_,i)=>String(i+1)),run:value=>{setCount(value);return {ok:true,message:"Camera count changed."};}},
    {id:"awareness-fullscreen",label:"Site awareness fullscreen",kind:"choice",value:expanded?"on":"off",options:["on","off"],run:value=>{setExpanded(value==="on");return {ok:true,message:"Site awareness view changed."};}},
    ...Array.from({length:visibleCount},(_,index)=>({id:`awareness-camera-${index+1}`,label:`Camera view ${index+1}`,kind:"choice" as const,value:cameraAt(index)?.id,options:cameras.map(camera=>camera.id),run:(value:string)=>{setSelectedCameras(previous=>{const next=[...previous];next[index]=value;return next;});return {ok:true,message:"Camera source selected. Playback availability remains shown on screen."};}})),
    {id:"awareness-open",label:"Open a camera in larger view",kind:"choice",options:Array.from({length:visibleCount},(_,i)=>String(i+1)),run:value=>{setModalExpanded(false);setOpenCamera(Number(value)-1);return {ok:true,message:"Camera viewer opened."};}},
  ]);
  return <SiteComFullscreen expanded={expanded} onExit={()=>setExpanded(false)} title="Site awareness" icon={Eye}><section className={`hub-home-card hub-site-awareness${expanded ? " hub-site-awareness-expanded" : ""}`} aria-label="Site awareness">
    <header className="hub-site-awareness-heading">
      <div className="app-card-heading"><Eye aria-hidden="true" /><h2>Site awareness</h2></div>
      <div className="hub-site-awareness-controls">
        <div className="hub-site-awareness-count"><GateDropdown aria-label="1 through 4" showStatus={false} value={String(visibleCount)} onValueChange={setCount}
          options={Array.from({length:maxViews},(_,index)=>String(index+1)).map(value=>({value,label:value}))} /></div>
        <div className="hub-site-awareness-selector"><GateDropdown aria-label="Site | Gate" showStatus={false} value={gateId} onValueChange={setGateId}
          options={[{value:"",label:"Site | Gate (All)"},...options]} /></div>
        <SiteComMiniButton aria-label={expanded ? "Exit Site awareness fullscreen" : "Expand Site awareness to full screen"} title={expanded ? "Exit full screen" : "Full screen"} aria-pressed={expanded}
          icon={expanded ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />} onClick={()=>setExpanded(value=>!value)} />
      </div>
    </header>
    <div className="hub-site-awareness-panels" role="group" aria-label="Site awareness panels" style={{gridTemplateColumns:`repeat(${visibleCount}, minmax(0, 1fr))`}}>
      {Array.from({length:visibleCount},(_,index)=>{const camera=cameraAt(index);return <div className="hub-site-camera-slot" key={index}>
        <GateDropdown aria-label={`Camera view ${index+1}`} value={camera?.id??""} onValueChange={value=>setSelectedCameras(current=>{const next=[...current];next[index]=value;return next;})}
          options={[{value:"",label:"Select camera",disabled:true},...cameras.map(item=>({value:item.id,label:item.demo?item.name:`${item.siteName} | ${item.name}`}))]} />
        <button type="button" className="hub-site-awareness-panel" data-testid="site-awareness-panel" aria-label={`Open ${camera?.name??`camera ${index+1}`} in larger view`} onClick={()=>{setModalExpanded(false);setOpenCamera(index);}}>
          <AwarenessCameraView key={camera?.id??"empty"} camera={camera} />
        </button>
      </div>;})}
    </div>
    {registry.error && cameras.length===0 && <p className="hub-site-camera-message">{registry.error.message}</p>}
    <Dialog open={openCamera!==null} onOpenChange={open=>{if(!open)setOpenCamera(null);}}>
      <VendorEditFlyout className={`hub-site-camera-modal${modalExpanded?" hub-site-camera-modal-expanded":""}`} title={modalCamera?.name??"Camera view"} description={modalCamera?.demo?undefined:modalCamera?.siteName} logoSrc={brand.logoSquareUrl||brand.logoUrl||undefined} logoAlt={`${brand.name??"Company"} logo`} onClose={()=>setOpenCamera(null)} protectDraft={false} showCloseButton={false}
        dismissLabel="Close" headerAction={<div className="hub-site-camera-modal-controls">
          <SiteComMiniButton id="awareness-modal-fullscreen" data-askv-action="activate" data-askv-saves="false" aria-label={modalExpanded?"Exit camera fullscreen":"Expand camera to full screen"} aria-pressed={modalExpanded} icon={modalExpanded?<Minimize2 />:<Maximize2 />} onClick={()=>setModalExpanded(value=>!value)} />
          <SiteComMiniButton id="awareness-modal-sound" data-askv-action="activate" data-askv-saves="false" aria-label={modalCamera&&cameraSound[modalCamera.id]?"Mute camera sound":"Unmute camera sound"} aria-pressed={Boolean(modalCamera&&cameraSound[modalCamera.id])} icon={modalCamera&&cameraSound[modalCamera.id]?<Volume2 />:<VolumeX />} onClick={()=>{if(modalCamera)setCameraSound(current=>({...current,[modalCamera.id]:!current[modalCamera.id]}));}} />
        </div>}>
        <div className="hub-site-camera-large"><AwarenessCameraView key={modalCamera?.id??"empty"} camera={modalCamera} large muted={!modalCamera||!cameraSound[modalCamera.id]} /></div>
      </VendorEditFlyout>
    </Dialog>
  </section></SiteComFullscreen>;
}
