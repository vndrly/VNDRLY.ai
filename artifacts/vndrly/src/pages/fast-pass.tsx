import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { History, RefreshCw, Truck, Users } from "lucide-react";
import { StartFieldTripSchema, type FastPassTripState } from "@workspace/api-zod/implementation-a/trips";
import { useAuth } from "@/hooks/use-auth";
import { CardHeading } from "@/components/ui/card-heading";
import { BrandedInput, BrandedSelect } from "@/components/work-hub/chrome";
import { PlateStatePicker } from "@/components/plate-state-picker";
import { normalizePlateState } from "@workspace/plate-state";
import { ProfileActionButton } from "@/components/gate-profile-chrome";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import PageBackButton from "@/components/page-back-button";
import "@/components/current-theme-page.css";
import "./office-sot.css";
import "./fast-pass.css";
const EquipmentWorkspace = lazy(() => import("@/components/equipment/equipment-workspace").then(module => ({ default: module.EquipmentWorkspace })));

type Options = {
  owner:{type:"vendor"|"partner";id:number}; userId:number; firstName:string; lastName:string; company:string;
  vehicles:{id:string;name:string;vehiclePlate:string;plateState:string}[];
  rigs?:{id:string;name:string}[];
  drivers?:{id:number;name:string;cdlRecorded?:boolean;cdlExpirationDate?:string|null}[];
  sites:{id:number;name:string;destinations:{id:string;name:string}[]}[];
};
type Trip = {id:string;version:number;presenceState:string;trackingState:string;siteLocationId:number;fastPass:FastPassTripState|null};
type HistoryRow = {id:string;site:string;vehicle:string|null;startedAt:string;checkInTime:string|null;checkOutTime:string|null;fastPass:FastPassTripState};
const base=import.meta.env.BASE_URL.replace(/\/$/,"");
class VPassRequestError extends Error { constructor(message:string,readonly status:number){super(message);} }
async function request<T>(path:string,body?:unknown,signal?:AbortSignal,deviceId?:string):Promise<T>{
  const response=await fetch(base+"/api/"+path,{credentials:"include",signal,...(body===undefined?{}:{method:"POST",body:JSON.stringify(body)}),headers:{"content-type":"application/json",...(deviceId?{"x-vndrly-device-id":deviceId}:{})}});
  const value=await response.json().catch(()=>null);
  if(!response.ok)throw new VPassRequestError(value?.message??value?.error??"V/PASS could not be updated. Please refresh and try again.",response.status);
  return value as T;
}
function deviceId(){const key="vndrly.deviceId";let id=localStorage.getItem(key);if(!id){id=crypto.randomUUID();localStorage.setItem(key,id);}return id;}
const dateText=(value:string|null|undefined)=>value?new Date(value).toLocaleString():"—";

export default function FastPassPage(){
  const {user}=useAuth();const [path]=useLocation();
  const identity=`${user?.userId}:${user?.activeMembershipId}:${user?.vendorId}:${user?.partnerId}`;
  if(path==="/fleet/equipment"||path.startsWith("/fleet/equipment/"))return <div className="office-sot-page current-theme-page current-theme-legacy fast-pass-page"><header className="fast-pass-heading"><PageBackButton fallbackHref="/fleet"/><Truck aria-hidden="true"/><h1>V/PASS · Trucks & rigs</h1></header><Suspense fallback={<p role="status">Loading equipment…</p>}><EquipmentWorkspace key={identity} categories={["truck","trailer","vehicle"]}/></Suspense></div>;
  return <FastPassWorkspace key={identity} identity={identity} enabled={Boolean(user)}/>;
}

function FastPassWorkspace({identity,enabled}:{identity:string;enabled:boolean}){
  const options=useQuery({queryKey:["fast-pass-options",identity],enabled,queryFn:({signal})=>request<Options>("implementation-a/fast-pass/options",undefined,signal),retry:false});
  const active=useQuery({queryKey:["fast-pass-active",identity],enabled,queryFn:({signal})=>request<Trip|null>("implementation-a/trips/active",undefined,signal),refetchInterval:15000,retry:false});
  const history=useQuery({queryKey:["fast-pass-history",identity],enabled,queryFn:({signal})=>request<{trips:HistoryRow[];before:string|null}>("implementation-a/fast-pass/history",undefined,signal),retry:false});
  const [vehicle,setVehicle]=useState(""),[rig,setRig]=useState(""),[site,setSite]=useState(""),[destination,setDestination]=useState("");
  const [plate,setPlate]=useState(""),[state,setState]=useState(""),[cdl,setCdl]=useState(""),[arrival,setArrival]=useState(""),[departure,setDeparture]=useState("");
  const [consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[sharing,setSharing]=useState(false);
  const live=useRef(true),watch=useRef<number|null>(null),pending=useRef<ReturnType<typeof StartFieldTripSchema.parse>|null>(null),current=useRef<Trip|null>(null),locationBusy=useRef(false);
  current.current=active.data?.fastPass?active.data:null;
  useEffect(()=>{live.current=true;return()=>{live.current=false;if(watch.current!==null)navigator.geolocation.clearWatch(watch.current);};},[]);
  const selectedSite=options.data?.sites.find(row=>String(row.id)===site);
  const refresh=()=>Promise.all([options.refetch(),active.refetch(),history.refetch()]);
  function stopSharing(){if(watch.current!==null)navigator.geolocation.clearWatch(watch.current);watch.current=null;setSharing(false);}
  function shareLocation(){
    if(!navigator.geolocation){setError("Location sharing is unavailable in this browser.");return;}
    if(watch.current!==null)return;
    setSharing(true);
    watch.current=navigator.geolocation.watchPosition(async sample=>{
      const trip=current.current;
      if(!live.current||locationBusy.current||!trip||trip.trackingState!=="active"||sample.coords.accuracy>100||Date.now()-sample.timestamp>120000||sample.timestamp>Date.now()+30000)return;
      locationBusy.current=true;
      try{
        const updated=await request<{trip:Trip}>(`implementation-a/trips/${trip.id}/location`,{expectedVersion:trip.version,latitude:sample.coords.latitude,longitude:sample.coords.longitude,accuracyMeters:sample.coords.accuracy,speedMps:sample.coords.speed!=null&&sample.coords.speed>=0?sample.coords.speed:null,recordedAt:new Date(sample.timestamp).toISOString()},undefined,deviceId());
        if(!live.current)return;current.current=updated.trip;await active.refetch();setSharing(true);
      }catch(cause){if(live.current){stopSharing();setError(cause instanceof Error?cause.message:"Location sharing stopped.");}}
      finally{locationBusy.current=false;}
    },()=>{if(live.current){stopSharing();setError("Location permission is required to share your approach with the gate.");}},{enableHighAccuracy:true,maximumAge:10000,timeout:20000});
  }
  async function start(){
    if(busy||!options.data||!consent)return;setError("");setBusy(true);
    try{
      const data=options.data;
      pending.current??=StartFieldTripSchema.parse({operationId:crypto.randomUUID(),owner:data.owner,driverUserId:data.userId,vehicleAssetId:vehicle||null,siteLocationId:Number(site),destinationSource:"confirmed",fastPass:{identity:{firstName:data.firstName,lastName:data.lastName,company:data.company,vehiclePlate:plate,plateState:state,...(cdl?{cdlNumber:cdl}:{})},destinationId:destination||null,rigAssetId:rig||null,...(arrival?{plannedArrivalAt:new Date(arrival).toISOString()}:{}),...(departure?{plannedDepartureAt:new Date(departure).toISOString()}:{})}});
      const id=deviceId();await request("location-consents",{deviceId:id});if(!live.current)return;
      const trip=await request<Trip>("implementation-a/trips",pending.current);if(!live.current)return;
      pending.current=null;current.current=trip;await refresh();if(live.current)shareLocation();
    }catch(cause){if(cause instanceof VPassRequestError&&cause.status<500)pending.current=null;if(live.current)setError(cause instanceof Error?cause.message:"Could not start V/PASS.");}
    finally{if(live.current)setBusy(false);}
  }
  async function requestExit(){const trip=current.current;if(!trip||busy)return;setBusy(true);setError("");try{await request(`implementation-a/fast-pass/${trip.id}/checkout`,{});if(live.current)await refresh();}catch(cause){if(live.current)setError(cause instanceof Error?cause.message:"Could not request exit.");}finally{if(live.current)setBusy(false);}}
  const driver=options.data?.drivers?.find(row=>row.id===options.data?.userId);
  return <div className="current-theme-page current-theme-legacy fast-pass-page fast-pass-sot" inert={!enabled}>
    <header className="fast-pass-heading"><PageBackButton fallbackHref="/"/><Truck aria-hidden="true"/><h1>V/PASS</h1><SiteComMiniButton aria-label="Refresh V/PASS" title="Refresh" icon={<RefreshCw size={16}/>} onClick={()=>void refresh()}/></header>
    <section data-card-layout><CardHeading icon={<Users aria-hidden="true"/>}>Company & drivers</CardHeading><p>{options.data?.company??"Loading company…"}</p><p>{options.data?[options.data.firstName,options.data.lastName].join(" "):"Loading driver…"}</p>{driver&&<p>{driver.cdlRecorded?`CDL on file${driver.cdlExpirationDate?` · expires ${driver.cdlExpirationDate}`:""}`:"CDL record needs review"}</p>}<div className="fast-pass-actions"><a className="vendor-mini-card-button fast-pass-action-link" href="/">Company & staffing</a><a className="vendor-mini-card-button fast-pass-action-link" href="/fleet/equipment">Trucks & rigs</a></div></section>
    <section data-card-layout><CardHeading icon={<Truck aria-hidden="true"/>}>Your trip</CardHeading>
      {active.data?.fastPass?<><p>{active.data.fastPass.destinationName} · {active.data.presenceState.replaceAll("_"," ")}</p><p>{active.data.fastPass.clearance?"Gate clearance recorded":"Awaiting gate clearance"} · {active.data.fastPass.arrivalEtaMinutes==null?"Arrival estimate unavailable":`${Math.ceil(active.data.fastPass.arrivalEtaMinutes)} minutes away`}</p><p>Planned in: {dateText(active.data.fastPass.plannedArrivalAt)} · out: {dateText(active.data.fastPass.plannedDepartureAt)}</p><div className="fast-pass-actions"><ProfileActionButton disabled={sharing} onClick={shareLocation}>{sharing?"Sharing trip location":"Share trip location"}</ProfileActionButton><ProfileActionButton disabled={!sharing} onClick={stopSharing}>Stop sharing</ProfileActionButton>{active.data.presenceState==="on_site"&&<ProfileActionButton disabled={busy||!!active.data.fastPass.checkoutRequestedAt} onClick={()=>void requestExit()}>Request gate exit</ProfileActionButton>}</div></>:<form onSubmit={event=>{event.preventDefault();void start();}}><fieldset disabled={busy||!!pending.current} className="fast-pass-fields">
        <label>Truck<BrandedSelect aria-label="Truck" value={vehicle} onChange={event=>{setVehicle(event.target.value);const row=options.data?.vehicles.find(item=>item.id===event.target.value);if(row){setPlate(row.vehiclePlate);setState(row.plateState);}}}><option value="">Choose truck</option>{options.data?.vehicles.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</BrandedSelect></label>
        <label>Rig / trailer<BrandedSelect aria-label="Rig or trailer" value={rig} onChange={event=>setRig(event.target.value)}><option value="">None</option>{options.data?.rigs?.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</BrandedSelect></label>
        <label>Truck plate<BrandedInput required value={plate} onChange={event=>setPlate(event.target.value)}/></label><div className="fast-pass-field"><label htmlFor="fast-pass-plate-state">Plate state</label><PlateStatePicker triggerId="fast-pass-plate-state" value={normalizePlateState(state)} onChange={setState} preferredStates={options.data?.vehicles.map(row=>row.plateState)??[]} disabled={busy||!!pending.current} gateLayout/></div>
        <label>CDL number<BrandedInput value={cdl} onChange={event=>setCdl(event.target.value)} autoComplete="off"/></label>
        <label>Site<BrandedSelect aria-label="Site" value={site} onChange={event=>{setSite(event.target.value);setDestination("");}}><option value="">Choose site</option>{options.data?.sites.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</BrandedSelect></label>
        {<label>Destination<BrandedSelect aria-label="Destination" disabled={!enabled || !selectedSite} value={destination} onChange={event=>setDestination(event.target.value)}><option value="">Site entrance</option>{selectedSite?.destinations.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</BrandedSelect></label>}
        <label>Planned arrival<BrandedInput type="datetime-local" data-empty={!arrival} required value={arrival} onChange={event=>setArrival(event.target.value)}/></label><label>Planned departure<BrandedInput type="datetime-local" data-empty={!departure} required value={departure} onChange={event=>setDeparture(event.target.value)}/></label>
      </fieldset><label className="fast-pass-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={event=>setConsent(event.target.checked)}/>Share my location with the authorized gate while this trip is active.</label><ProfileActionButton type="submit" disabled={busy||!consent||!options.data||!site}>{busy?"Starting…":"Start pre-check-in"}</ProfileActionButton></form>}
      {(error||options.isError||active.isError)&&<p role="alert">{error||(options.error??active.error)?.message}</p>}
    </section>
    <section data-card-layout><CardHeading icon={<History aria-hidden="true"/>}>Trip history</CardHeading>{history.isError&&<p role="alert">{history.error.message}</p>}{history.isPending&&<p>Loading history…</p>}{history.data?.trips.map(row=><article key={row.id}><strong>{row.site}</strong><p>{row.vehicle??row.fastPass?.identity.vehiclePlate} · {dateText(row.startedAt)}</p><p>In: {dateText(row.checkInTime)} · Out: {dateText(row.checkOutTime)}</p></article>)}{history.data&&!history.data.trips.length&&<p>No V/PASS trips yet.</p>}</section>
  </div>;
}
