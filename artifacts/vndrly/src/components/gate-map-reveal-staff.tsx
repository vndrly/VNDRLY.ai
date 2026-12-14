import { deviceStaffPointId } from "@workspace/gate-booth";
import { useEffect, useRef } from "react";
import { Crosshair, Users, X } from "lucide-react";
import { CardHeading } from "./ui/card-heading";

export type RevealStaffPerson={locationReason?:string;deviceId?:string;compliance?:{color:"red"|"amber"|"green";reasons:string[]};userId:number;name:string;role?:string;roles?:string[];membershipRole?:string|null;vendorManaged?:boolean;groups?:{id:string;name:string}[];fresh:boolean;demonstration?:boolean;lastKnown?:boolean;location:{latitude:number;longitude:number;capturedAt:string}|null};
export const hasMapLocation=(person:Pick<RevealStaffPerson,"fresh"|"location"|"demonstration"|"lastKnown"|"locationReason">)=>Boolean(!["sharing_off","off_duty","work_device_not_authorized"].includes(person.locationReason??"")&&(person.fresh||person.demonstration||person.lastKnown)&&person.location);
export function GateMapRevealStaff({people,es,staffVisible,onToggleVisibility,onReveal,onClose}:{people:RevealStaffPerson[];es:boolean;staffVisible:boolean;onToggleVisibility:()=>void;onReveal:(people:RevealStaffPerson[])=>void;onClose:()=>void}) {
  const ref=useRef<HTMLElement>(null),c=(en:string,spanish:string)=>es?spanish:en;
  useEffect(()=>{
    const outside=(event:PointerEvent)=>{if(!document.querySelector("[data-overlay-task]:not([hidden])")&&event.target instanceof Element&&!event.target.closest("[data-guidance-surface],.next-steps-panel")&&!ref.current?.contains(event.target)&&!event.target.closest('[data-map-reveal-toggle]'))onClose();};
    const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"&&!event.defaultPrevented&&!document.querySelector("[data-overlay-task]:not([hidden])")&&!(event.target instanceof Element&&event.target.closest("[data-guidance-surface],.next-steps-panel"))){event.stopPropagation();onClose();}};
    document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);
    return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);};
  },[onClose]);
  const available=(rows:RevealStaffPerson[])=>rows.filter(hasMapLocation);
  const admin=(person:RevealStaffPerson)=>person.membershipRole==="admin"||person.roles?.includes("Administrative Team");
  const categories=[
    {key:"all",title:c("All","Todos"),rows:people},
    {key:"admin",title:c("Administrative Team","Equipo administrativo"),rows:people.filter(person=>admin(person)&&!person.vendorManaged)},
    {key:"office",title:c("Office Staff","Personal de oficina"),rows:people.filter(person=>!admin(person)&&!person.vendorManaged&&["office","both"].includes(person.role??""))},
    {key:"gate",title:c("Site Security staff","Guardias"),rows:people.filter(person=>!person.vendorManaged&&["gatekeeper","gate_supervisor"].includes(person.role??""))},
  ];
  const groups=[...new Map(people.flatMap(person=>person.groups??[]).map(group=>[group.id,group])).values()].sort((a,b)=>a.name.localeCompare(b.name));
  const personList=(rows:RevealStaffPerson[])=> <ul>{rows.map(person=><li key={deviceStaffPointId(person)}><button type="button" disabled={!hasMapLocation(person)} onClick={()=>onReveal([person])}>{person.name}<small>{!hasMapLocation(person) ? c("Location unavailable","Ubicación no disponible") : person.demonstration ? c("Sample location","Ubicación de ejemplo") : person.lastKnown ? c("Last known location","Última ubicación conocida") : c("Location current","Ubicación actual")}{hasMapLocation(person) && person.location?.capturedAt ? ` · ${new Date(person.location.capturedAt).toLocaleTimeString()}` : ""}</small></button></li>)}{!rows.length&&<li className="gate-map-reveal-empty">{c("No staff in this category","Sin personal en esta categoría")}</li>}</ul>;
  const category=(key:string,title:string,rows:RevealStaffPerson[])=><details key={key} className="gate-map-reveal-group"><summary><span>{title} ({rows.length})</span><button type="button" aria-label={c(`Reveal ${title}`,`Mostrar ${title}`)} title={c("Show shared locations","Mostrar ubicaciones compartidas")} disabled={!available(rows).length} onClick={event=>{event.preventDefault();event.stopPropagation();onReveal(available(rows));}}><Crosshair aria-hidden="true"/></button></summary>{personList(rows)}</details>;
  return <section data-overlay-tool ref={ref} className="gate-map-reveal-card" aria-label={c("Reveal Staff","Mostrar personal")}>
    <div className="gate-map-reveal-heading"><CardHeading as="h3"><Users aria-hidden="true"/>{c("Reveal Staff","Mostrar personal")}</CardHeading>
  <button type="button" className="gate-map-reveal-visibility" aria-label={c(staffVisible?"Hide staff locations":"Show staff locations",staffVisible?"Ocultar ubicaciones del personal":"Mostrar ubicaciones del personal")} aria-pressed={staffVisible} data-guidance-id="staff-visibility" onClick={onToggleVisibility}>{c(staffVisible?"HIDE":"SHOW",staffVisible?"OCULTAR":"MOSTRAR")}</button></div><button className="gate-map-reveal-close" type="button" aria-label={c("Close Reveal Staff","Cerrar Mostrar personal")} onClick={onClose}><X aria-hidden="true"/></button>
    {categories.map(item=>category(item.key,item.title,item.rows))}
    <details className="gate-map-reveal-group"><summary>{c("Groups","Grupos")} ({groups.length})</summary>{groups.map(group=>category(group.id,group.name,people.filter(person=>person.groups?.some(row=>row.id===group.id))))}{!groups.length&&<p className="gate-map-reveal-empty">{c("No groups available","No hay grupos disponibles")}</p>}</details>
    {category("individuals",c("Individuals","Personas"),people)}
    {category("managed",c("Vendor Managed","Administrados por proveedor"),people.filter(person=>person.vendorManaged))}
  </section>;
}
