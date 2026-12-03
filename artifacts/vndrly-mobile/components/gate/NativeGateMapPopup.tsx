import React from "react";
import {useQuery} from "@tanstack/react-query";
import {changeOverRequest} from "@/lib/change-over-api";
import GateMapActivityPopupNative,{type GateMapActivityPopupData} from "./GateMapActivityPopupNative";
export default function NativeGateMapPopup({gate,userId,membershipId,es,historical,editAllowed,onEdit,onOpenGate}:{gate:{id:string;siteId:number;name:string;siteName:string;active?:boolean;latitude:number|null;longitude:number|null};userId:number;membershipId?:number|null;es:boolean;historical:boolean;editAllowed:boolean;onEdit:()=>void;onOpenGate:()=>void}){
 const query=useQuery({queryKey:["native-gate-popup-activity",userId,membershipId,gate.id,gate.siteId],queryFn:async()=>{const data=await changeOverRequest<NonNullable<GateMapActivityPopupData["activity"]>>(`/${gate.id}/map-activity`);if(data.stationId!==gate.id||data.siteId!==gate.siteId)throw Error("Gate scope mismatch");return data;},retry:false,refetchInterval:30000});
 const redacted=[401,403,404].includes((query.error as {status?:number}|null)?.status??0);
 return <GateMapActivityPopupNative onOpenGate={onOpenGate} data={{stationId:gate.id,siteId:gate.siteId,siteName:gate.siteName,gateName:gate.name,active:gate.active!==false,latitude:gate.latitude,longitude:gate.longitude,historical,es,activity:redacted?null:query.data??null,loading:query.isPending,error:query.isError,refreshing:query.isFetching,statusLabel:gate.active===false?(es?"Inactivo":"Inactive"):(es?"Activo":"Active"),statusActionLabel:"",confirmation:"",confirmationAction:"",confirmationError:"",statusBusy:false,editAllowed}} onAction={action=>{if(action==="edit")onEdit();}}/>;
}
