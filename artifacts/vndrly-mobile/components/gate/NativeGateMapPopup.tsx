import React from "react";
import {useQuery} from "@tanstack/react-query";
import {changeOverRequest} from "@/lib/change-over-api";
import {useGateSelectorOptions} from "@/lib/gate-directory";
import GateActivityStations from "./GateActivityStations";
import GateMapActivityPopupNative,{type GateMapActivityPopupData} from "./GateMapActivityPopupNative";
export default function NativeGateMapPopup({gate,userId,membershipId,es,historical,editAllowed,manageOperatingStatus,onEdit,onOpenGate}:{gate:{id:string;siteId:number;name:string;siteName:string;active?:boolean;latitude:number|null;longitude:number|null};userId:number;membershipId?:number|null;es:boolean;historical:boolean;editAllowed:boolean;manageOperatingStatus:boolean;onEdit:()=>void;onOpenGate:()=>void}){
 const query=useQuery({queryKey:["native-gate-popup-activity",userId,membershipId,gate.id,gate.siteId],queryFn:async()=>{const data=await changeOverRequest<NonNullable<GateMapActivityPopupData["activity"]>>(`/${gate.id}/map-activity`);if(data.stationId!==gate.id||data.siteId!==gate.siteId)throw Error("Gate scope mismatch");return data;},retry:false,refetchInterval:30000});
 const redacted=[401,403,404].includes((query.error as {status?:number}|null)?.status??0);
 const canReadControls = manageOperatingStatus && !historical && !redacted;
 const directory = useGateSelectorOptions(canReadControls).data;
 const station = canReadControls && directory?.gates.find(row => row.id === gate.id && row.siteId === gate.siteId);
 const scope = JSON.stringify([userId, membershipId, gate.id]);
 const controls = station && directory && directory.sites.some(site => site.id === gate.siteId && site.supervisor)
   ? <GateActivityStations key={scope} scope={scope} gates={[station]} sites={directory.sites} inline admin /> : null;
 return <GateMapActivityPopupNative onOpenGate={onOpenGate} operatingControls={controls} data={{stationId:gate.id,siteId:gate.siteId,siteName:gate.siteName,gateName:gate.name,active:gate.active!==false,latitude:gate.latitude,longitude:gate.longitude,historical,es,activity:redacted?null:query.data??null,loading:query.isPending,error:query.isError,refreshing:query.isFetching,statusLabel:gate.active===false?(es?"Inactivo":"Inactive"):(es?"Activo":"Active"),statusActionLabel:"",confirmation:"",confirmationAction:"",confirmationError:"",statusBusy:false,editAllowed}} onAction={action=>{if(action==="edit")onEdit();}}/>;
}
