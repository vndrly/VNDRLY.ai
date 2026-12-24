import { lazy, Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Package, Settings, Scan, Maximize2, Minimize2, RefreshCw, Plus, Satellite, Truck, MapPin, ShieldCheck, Clock3 } from "lucide-react";
import type { EquipmentItem } from "@workspace/api-zod";
import { MapViewport } from "../map-viewport";
import { MapLayerControls } from "../map-layer-controls";
import { GateMapRevealEquipment, EquipmentMapDetails } from "../gate-map-reveal-equipment";
import { SiteSecurityCardHeader } from "../site-security-card-header";
import { CardHeading } from "../ui/card-heading";
import SphereBackButton from "../sphere-back-button";
import { SiteComMiniButton } from "../sitecom-mini-button";
import "../gate-dashboard.css";
import "./equipment-map.css";

const MapboxMap = lazy(() => import("../mapbox-map").then(module => ({ default: module.MapboxMap })));

export const equipmentMapLocation = (item: EquipmentItem): EquipmentItem["location"] => {
  const projected = item.location;
  const fromPerson = projected?.source === "holder_phone" || projected?.holderUserId != null;
  const location = fromPerson ? (item.profile.location ? {...item.profile.location,freshness:"last_known" as const} : null) : projected;
  return location && Number.isFinite(location.latitude) && Math.abs(location.latitude) <= 90 && Number.isFinite(location.longitude) && Math.abs(location.longitude) <= 180 ? location : null;
};

export function EquipmentMap({ items, selectedId, loading, error, refreshing, onRefresh, onAdd, inventory }: {
 items: EquipmentItem[]; selectedId?: string | null; loading: boolean; error?: string; refreshing: boolean; onRefresh: () => void; onAdd?: () => void; inventory?: React.ReactNode;
}) {
 const {i18n}=useTranslation(),es=i18n.language.startsWith("es"),t=(en:string,sp:string)=>es?sp:en;
 const [selected,setSelected]=useState(selectedId??""),[equipmentIds,setEquipmentIds]=useState<string[]|null>(null),[visible,setVisible]=useState(true);
 const [settings,setSettings]=useState(false),[reveal,setReveal]=useState(false),[satellite,setSatellite]=useState(false),[dark,setDark]=useState(true),[expanded,setExpanded]=useState(false),[fit,setFit]=useState(0);
 useEffect(()=>{setSelected(selectedId??"");setEquipmentIds(null);setVisible(true);},[selectedId]);
 useEffect(()=>{if(!expanded)return;const close=(event:KeyboardEvent)=>{if(event.key==="Escape")setExpanded(false);};window.addEventListener("keydown",close);return()=>window.removeEventListener("keydown",close);},[expanded]);
 const tracked=items.filter(item=>item.profile.trackOnMap&&!["retired","merged"].includes(item.status)).map(item=>({...item,location:equipmentMapLocation(item)}));
 const shown=visible?tracked.filter(item=>item.location&&(!equipmentIds||equipmentIds.includes(item.id))):[];
 const current=shown.find(item=>item.id===selected);
 const control=(label:string,icon:React.ReactNode,run:()=>void,pressed?:boolean)=><button type="button" className="gate-map-plain-control" aria-label={label} title={label} aria-pressed={pressed} onClick={run}><SphereBackButton size={33} backStyle overlay={icon}/></button>;
 return <section className="gate-map-compact equipment-map-surface" aria-label={t("Equipment tracking map","Mapa de equipos")}>
  <SiteSecurityCardHeader className="equipment-map-heading" leading={<CardHeading as="h2"><Package aria-hidden="true"/>{t("Equipment map","Mapa de equipos")}</CardHeading>} actions={<div className="equipment-map-heading-actions">{onAdd&&<SiteComMiniButton icon={<Plus aria-hidden="true"/>} aria-label={t("Add Equipment","Agregar equipo")} title={t("Add Equipment","Agregar equipo")} onClick={onAdd}/>}<SiteComMiniButton icon={<RefreshCw aria-hidden="true"/>} aria-label={t("Refresh equipment map","Actualizar mapa")} title={t("Refresh equipment map","Actualizar mapa")} onClick={onRefresh} disabled={refreshing}/></div>}/>
  <aside className="equipment-tracking-promotion" aria-label="GPS equipment tracking service">
   <div className="equipment-tracking-promotion-copy">
    <p className="equipment-tracking-promotion-eyebrow"><Satellite aria-hidden="true"/>VNDRLY GPS TRACKING</p>
    <h3>Know where it is.<br/><span>Keep it working.</span></h3>
    <p className="equipment-tracking-promotion-lead">Your equipment is an investment. Put better visibility to work—across your vehicles, trailers, and equipment.</p>
    <ul><li><Clock3 aria-hidden="true"/><span>Less time searching</span></li><li><MapPin aria-hidden="true"/><span>Smarter equipment moves</span></li><li><ShieldCheck aria-hidden="true"/><span>Protect your investment</span></li></ul>
    <p className="equipment-tracking-promotion-options">Long-life battery-powered or hardwired GPS options designed for years of service between maintenance visits. One VNDRLY map to bring your equipment into view.</p>
   </div>
   <div className="equipment-tracking-promotion-visual" aria-hidden="true"><div className="equipment-tracking-promotion-signal"><Satellite/><span/><span/></div><div className="equipment-tracking-promotion-vehicle"><MapPin/><Truck/></div><p>YOUR EQUIPMENT.<br/><strong>IN VIEW.</strong></p></div>
  </aside>
  {inventory}
  {loading&&<p role="status">{t("Loading equipment positions…","Cargando posiciones…")}</p>}{error&&<p role="alert">{error}</p>}
  <MapViewport expanded={expanded} onExitFullscreen={()=>setExpanded(false)}><div className={expanded?"gate-map-fullscreen equipment-map-fullscreen":"equipment-map-body"}>
   <div className="gate-map-frame equipment-map-frame">
    <Suspense fallback={<div className="gate-map-canvas" style={{height:expanded?"100%":"calc(var(--gate-map-height, 420px) * 1.2)"}} role="status">{t("Loading equipment map…","Cargando mapa de equipos…")}</div>}><MapboxMap askvControlPrefix="equipment-map" showSiteLocations={false} className={`gate-map-canvas${dark?" is-dark-mode":""}`} enhancedStreetContrast recoverBasemap customZoomControls
     styleKind={satellite?"satellite":dark?"dark":"street"} height={expanded?"100%":"calc(var(--gate-map-height, 420px) * 1.2)"} zoom={shown.length?14:3} fitToData cameraRevision={fit}
     points={shown.map((item,index)=>({id:item.id,latitude:item.location!.latitude,longitude:item.location!.longitude,label:String(index+1),title:item.name,lastKnown:item.location!.freshness==="last_known",color:item.location!.freshness==="last_known"?"#6b7280":"#1E5BD0",onClick:()=>setSelected(item.id)}))}
     selectedPointId={current?.id} panToSelectedPoint
     anchoredPopup={current?{pointId:current.id,className:"gate-map-activity-popup",maxWidth:"344px",onClose:()=>setSelected(""),content:<EquipmentMapDetails item={current} items={tracked} es={es}/>}:undefined}
     topControls={<>{settings&&<MapLayerControls id="equipment-map-settings" es={es} equipmentOnly showLinks={false} onToggleLinks={()=>{}} showSiteLocations={false} onToggleSiteLocations={()=>{}} satellite={satellite} onToggleSatellite={()=>setSatellite(value=>!value)} dark={dark} onToggleDark={()=>setDark(value=>!value)}/>}{reveal&&<GateMapRevealEquipment items={tracked} visible={visible} es={es} historical={false} error={error} onRetry={onRefresh} onToggle={()=>{setVisible(value=>!value);setSelected("");setEquipmentIds(null);}} onReveal={rows=>{setEquipmentIds(rows.map(item=>item.id));setVisible(true);setSelected(rows.length===1?rows[0].id:"");setFit(value=>value+1);}} onClose={()=>setReveal(false)}/>}</>}
     bottomControls={<><div className="gate-map-control-group gate-map-settings-control">{control(t("Map settings","Configuración del mapa"),<Settings aria-hidden="true"/>,()=>{setReveal(false);setSettings(value=>!value);},settings)}{control(t("Reveal Equipment","Mostrar equipos"),<Package aria-hidden="true"/>,()=>{setSettings(false);setReveal(value=>!value);},reveal)}</div><div className="gate-map-control-group gate-map-view-controls">{control(expanded?t("Collapse map","Reducir mapa"):t("Expand map","Ampliar mapa"),expanded?<Minimize2 aria-hidden="true"/>:<Maximize2 aria-hidden="true"/>,()=>setExpanded(value=>!value),expanded)}{control(t("Fit equipment","Ver equipos"),<Scan aria-hidden="true"/>,()=>{setSelected("");setEquipmentIds(null);setVisible(true);setFit(value=>value+1);})}</div></>}/></Suspense>
   </div>
  </div></MapViewport>
  <footer>{shown.length} {t("mapped","en mapa")} · {tracked.filter(item=>!item.location).length} {t("without an equipment location","sin ubicación del equipo")}<p>{t("Recorded equipment reports. Grey markers are last-known positions. Holder-phone positions are excluded.","Informes de equipos registrados. Los marcadores grises son últimas posiciones conocidas. Se excluyen posiciones del teléfono del responsable.")}</p></footer>
 </section>;
}
