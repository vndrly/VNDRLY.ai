import {useSearch} from "wouter";
import {useAskVSurfaceControls} from "@/hooks/use-askv-surface-controls";
import { lazy, Suspense, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Package, Plus, RefreshCw, ChevronRight } from "lucide-react";
import { EquipmentListResponseSchema, type EquipmentItem } from "@workspace/api-zod";
import { useAuth } from "@/hooks/use-auth";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import "@/components/sitecom-surface.css";
import { CardHeading } from "@/components/ui/card-heading";
import { EquipmentForm, type EquipmentAction } from "./equipment-form";
import { equipmentPhoto, equipmentRequest } from "./client";
import { equipmentTypes, equipmentActivities, equipmentSource } from "./labels";
import "./equipment.css";
import { EquipmentSelect } from "./equipment-select";
const EquipmentMap = lazy(() => import("./equipment-map").then(module => ({default:module.EquipmentMap})));
export function EquipmentWorkspace({fileLibrary=false,withMap=false,categories}:{fileLibrary?:boolean;withMap?:boolean;categories?:readonly string[]}={}){
 const {user}=useAuth(),{i18n}=useTranslation(),es=i18n.language.startsWith("es"),t=(a:string,b:string)=>es?b:a,qc=useQueryClient();
 const identity=JSON.stringify([user?.userId,user?.vendorId,user?.partnerId,user?.activeMembershipId]);
 const [form,setForm]=useState<{item?:EquipmentItem;action:EquipmentAction}|null>(null),[search,setSearch]=useState("");
 const [choice,setChoice]=useState("");
 const [expanded,setExpanded]=useState<Set<string>>(()=>new Set());
 const query=useQuery({queryKey:["equipment",identity],queryFn:async({signal})=>EquipmentListResponseSchema.parse(await equipmentRequest("",{signal})),enabled:!!user,retry:false,refetchInterval:withMap?30000:false});
 useEffect(()=>{setForm(null);setSearch("");setExpanded(new Set());setChoice("");},[identity]);
 const selectedId=new URLSearchParams(useSearch()).get("equipmentId"),items=categories?(query.data?.equipment??[]).filter(item=>categories.includes(item.category)):query.data?.equipment??[];
 useEffect(()=>{setChoice(selectedId??"");},[selectedId,identity]);
 const trackedItems=items.filter(item=>item.profile.trackOnMap&&!["retired","merged"].includes(item.status));
 const matches=(item:EquipmentItem)=>[item.name,item.category,...item.aliases.map(a=>a.value)].join(" ").toLowerCase().includes(search.toLowerCase());
 const activeId=withMap?choice:selectedId;
 const saved=async()=>{await qc.invalidateQueries({queryKey:["equipment"]});await qc.invalidateQueries({queryKey:["implementation-a","assets"]});};
 useAskVSurfaceControls(()=>[
  {id:"equipment-search",label:"Find equipment",kind:"text",value:search,run:value=>{setSearch(value);return {ok:true,message:"Equipment search updated."};}},
  {id:"equipment-add",label:"Add Equipment",kind:"button",options:["activate"],disabled:!query.data||query.isError,run:()=>{setForm({action:"add"});return {ok:true,message:"Equipment draft opened. Nothing saved."};}},
  ...items.flatMap(item=>{
   const actions:EquipmentAction[]=[...(item.capabilities.canManage?["edit","assign"] as const:[]),...(item.capabilities.canCheckout?["checkout"] as const:[]),...(item.capabilities.canReturn?["return"] as const:[]),...(item.capabilities.canOperate?[item.profile.parentAssetId?"disconnect" as const:"connect" as const,"location" as const]:[])];
   return [{id:`equipment-${item.id}`,label:item.name,kind:"choice" as const,options:["open",...actions],run:(value:string)=>{if(value==="open")setExpanded(previous=>new Set([...previous,item.id]));else setForm({item,action:value as EquipmentAction});return {ok:true,message:"Equipment tool opened for review. Nothing saved."};}}];
  }),
 ]);
 const inventory = (
 <section id={withMap?"equipment-inventory":undefined} className={withMap?"equipment-map-inventory":"equipment-workspace"} aria-label={t("Equipment","Equipo")}>
 {!withMap&&<header className="equipment-heading"><CardHeading as="h2"><Package aria-hidden="true"/>{t("Equipment","Equipo")}</CardHeading><div className="equipment-actions">{!withMap&&<button type="button" className="equipment-mini" onClick={()=>setForm({action:"add"})}><Plus size={14}/>{t("Add Equipment","Agregar equipo")}</button>}<SiteComMiniButton aria-label={t("Refresh equipment","Actualizar equipos")} title={t("Refresh equipment","Actualizar equipos")} icon={<RefreshCw aria-hidden="true"/>} onClick={()=>void query.refetch()} /></div></header>}
 <div className={withMap?"equipment-map-filter-row":undefined}>
 <label className="equipment-form">{t(withMap?"Filter equipment":"Find equipment",withMap?"Filtrar equipo":"Buscar equipo")}<input type="search" value={search} onChange={e=>{setSearch(e.target.value);if(withMap)setChoice("");}} placeholder={t("Name, type or identifier","Nombre, tipo o identificador")}/></label>
 {withMap&&<label className="equipment-form">{t("Tracked equipment","Equipos en seguimiento")}<EquipmentSelect aria-label={t("Tracked equipment","Equipos en seguimiento")} value={choice} onChange={e=>{setChoice(e.target.value);setExpanded(e.target.value?new Set([e.target.value]):new Set());}}><option value="">{t(trackedItems.length?"Choose equipment…":"No tracked equipment",trackedItems.length?"Elegir equipo…":"No hay equipos en seguimiento")}</option>{trackedItems.filter(matches).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</EquipmentSelect></label>}
 </div>
 {query.isPending&&<p role="status">{t("Loading equipment…","Cargando equipos…")}</p>}{query.isError&&<p role="alert">{query.error.message}</p>}
 {!withMap&&query.isSuccess&&!items.length&&<p>{t("No equipment recorded yet.","Todavía no hay equipos registrados.")}</p>}
 {items.filter(item=>withMap?item.id===choice:matches(item)).map(item=><details className="equipment-record" key={item.id} open={item.id===activeId||expanded.has(item.id)} onToggle={event=>{const open=event.currentTarget.open;setExpanded(previous=>{if(previous.has(item.id)===open)return previous;const next=new Set(previous);if(open)next.add(item.id);else next.delete(item.id);return next;});}}>
 <summary><span><CardHeading as="h3" icon={<Package aria-hidden="true"/>}>{item.name}</CardHeading><small>{equipmentTypes[item.profile.equipmentType][es?1:0]} · {equipmentActivities[item.profile.activity][es?1:0]}</small></span><span className="equipment-record-state">{item.profile.trackOnMap?t("Tracked","En mapa"):t("Not mapped","Sin mapa")}<ChevronRight aria-hidden="true"/></span></summary>
 {(expanded.has(item.id)||item.id===activeId)&&<div className="equipment-record-body">
 <div className="equipment-photos">{item.profile.photoUrls.map(url=><img key={url} src={equipmentPhoto(url)} alt={item.name}/>)}</div>
 {item.aliases.length>0&&<p>{item.aliases.map(a=>`${a.jurisdiction?a.jurisdiction+".":""}${a.value}`).join(" · ")}</p>}
 <p>{t("Custody","Custodia")}: {item.currentHolderDisplayName??t("Checked in","Devuelto")} · {item.status}</p>
 {item.profile.assignedUserId&&<p>{t("Assigned to","Asignado a")}: #{item.profile.assignedUserId}</p>}
 {item.profile.ticketId&&<a href={`/tickets/${item.profile.ticketId}`}>Ticket #{item.profile.ticketId}</a>}{item.profile.taskId&&<a href={`/work-hub/tasks?taskId=${item.profile.taskId}`}>{t("Open task","Abrir tarea")}</a>}
 {item.profile.parentAssetId&&<p>{t("Connected to","Conectado a")}: {items.find(row=>row.id===item.profile.parentAssetId)?.name??item.profile.parentAssetId}</p>}
 <p>{item.location?<>{item.location.freshness==="last_known"?t("Last known","Última conocida"):t("Current report","Informe actual")}: {item.location.label??`${item.location.latitude.toFixed(5)}, ${item.location.longitude.toFixed(5)}`} · {equipmentSource(item.location.source,es)} · {new Date(item.location.observedAt).toLocaleString()}</>:t("Location unavailable","Ubicación no disponible")}</p>
 {item.holds.map(hold=><p key={hold.id} role="status">{t("Hold","Retención")}: {hold.reason}</p>)}
 <a href={`/equipment-tracking?equipmentId=${encodeURIComponent(item.id)}`}>{t("View on map","Ver en mapa")}</a>
 <div className="equipment-actions">{item.capabilities.canManage&&<><button className="equipment-mini" onClick={()=>setForm({item,action:"edit"})}>{t("Edit / Track","Editar / Mapa")}</button><button className="equipment-mini" onClick={()=>setForm({item,action:"assign"})}>{t("(Re)Assign","(Re)Asignar")}</button></>}{item.capabilities.canCheckout&&<button className="equipment-mini" onClick={()=>setForm({item,action:"checkout"})}>{t("Check Out","Retirar")}</button>}{item.capabilities.canReturn&&<button className="equipment-mini" onClick={()=>setForm({item,action:"return"})}>{t("Check In","Devolver")}</button>}{item.capabilities.canOperate&&<><button className="equipment-mini" onClick={()=>setForm({item,action:item.profile.parentAssetId?"disconnect":"connect"})}>{item.profile.parentAssetId?t("Disconnect / Drop","Desconectar / Dejar"):t("Connect","Conectar")}</button><button className="equipment-mini" onClick={()=>setForm({item,action:"location"})}>{t("Location / Activity","Ubicación / Actividad")}</button></>}</div>
 <details><summary>{t("Equipment history","Historial del equipo")} ({item.profile.history.length})</summary><ol className="equipment-history">{[...item.profile.history].reverse().map(event=><li key={event.operationId}><strong>{event.action}</strong> · {new Date(event.occurredAt).toLocaleString()}{event.ticketId&&<> · Ticket #{event.ticketId}</>}{event.taskId&&<> · {t("Task","Tarea")}</>}{event.note&&<p>{event.note}</p>}{event.location&&<small>{event.location.latitude.toFixed(5)}, {event.location.longitude.toFixed(5)}</small>}</li>)}</ol></details>
 </div>}</details>)}
 {form&&<EquipmentForm key={`${identity}:${form.item?.id??"new"}:${form.action}`} {...form} items={items} identity={identity} onClose={()=>setForm(null)} onSaved={saved} fileLibrary={fileLibrary} mapSurface={withMap}/>}
 </section>);
 return withMap?<Suspense fallback={<p role="status">{t("Loading equipment map…","Cargando mapa de equipos…")}</p>}><EquipmentMap key={identity} items={items} selectedId={activeId} loading={query.isPending} error={query.isError?query.error.message:undefined} refreshing={query.isFetching} onRefresh={()=>void query.refetch()} onAdd={()=>setForm({action:"add"})} inventory={inventory}/></Suspense>:inventory;
}
