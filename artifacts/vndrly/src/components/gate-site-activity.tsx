import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { expandDeviceStaff } from "@workspace/gate-booth";
import { useAuth } from "@/hooks/use-auth";
import { changeOverRequest } from "@/lib/change-over-api";
import { sortGateMapStaff, type StaffSort } from "@/lib/gate-map-staff-sort";
import type { Coverage } from "./gate-coverage-map";
import { GateMapActivityPanel } from "./gate-map-activity-panel";
import { GateOnCallRow } from "./gate-on-call-row";

/** The existing activity card owns its reads independently of the map view. */
export function GateSiteActivity({stationId,onHandoff}:{stationId:string;onHandoff:()=>void}) {
  const {user}=useAuth(),{i18n}=useTranslation(),es=i18n.language.startsWith("es");
  const coverage=useQuery({queryKey:["gate-coverage-map",user?.userId,user?.activeMembershipId,null],queryFn:()=>changeOverRequest<Coverage>("/coverage-map"),enabled:!!user?.vendorId,retry:false,staleTime:10000,refetchInterval:30000});
  const [callSort,setCallSort]=useState<StaffSort>("nearest");
  const [origin,setOrigin]=useState<{latitude:number;longitude:number}|null>(null);
  const [locationError,setLocationError]=useState("");
  const requestedOrigin=useRef(false);
  useEffect(()=>{
    if(callSort!=="nearest"||requestedOrigin.current)return;
    requestedOrigin.current=true;
    const failed=()=>setLocationError(es?"No se pudo obtener su ubicación; lista por nombre.":"Your location could not be obtained; showing names in order.");
    if(!navigator.geolocation){failed();return;}
    navigator.geolocation.getCurrentPosition(p=>setOrigin({latitude:p.coords.latitude,longitude:p.coords.longitude}),failed,{maximumAge:60000,timeout:10000});
  },[callSort,es]);
  const people=sortGateMapStaff(expandDeviceStaff(coverage.data?.staff??[]).filter(person=>person.onCall&&!person.onWatch&&!coverage.data?.duties.some(duty=>duty.userId===person.userId)),callSort,origin,es?"es":"en");
  if(!user)return null;
  return <GateMapActivityPanel contentOnly gates={coverage.data?.gates??[]} selectedGateId={stationId} userId={user.userId} membershipId={user.activeMembershipId} onHandoff={onHandoff}
    onCall={<GateOnCallRow es={es} callSort={callSort} sortOnCall={setCallSort} ready={coverage.isSuccess} locationError={locationError} onCallPeople={people} focusStaff={person=>window.dispatchEvent(new CustomEvent("gate-native-map-action",{detail:{action:"point",id:`staff:${person.userId}${person.deviceId?":device:"+encodeURIComponent(person.deviceId):""}`}}))}/>}/>;
}
