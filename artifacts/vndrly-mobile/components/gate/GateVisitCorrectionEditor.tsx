import { PlateStatePicker } from "@/components/PlateStatePicker";
import { normalizePlateState } from "@workspace/plate-state";
import React, { useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Crypto from "expo-crypto";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { changeOverRequest } from "@/lib/change-over-api";
import WorkHubMiniCardButton from "../work-hub/WorkHubMiniCardButton";

const fields = [["firstName","First name"],["lastName","Last name"],["company","Company"],["vehiclePlate","Vehicle plate"],["plateState","Issuing state"]] as const;
type Details = Record<(typeof fields)[number][0],string>;
export default function GateVisitCorrectionEditor({visitId,scope,renderActions}:{visitId:number;scope:{siteId:number;gateId:string};renderActions?:(action:React.ReactNode)=>React.ReactNode}) {
  const cache=useQueryClient();
  const {primary}=useColors();
  const {user,activeMembershipId}=useAuth();
  const [draft,setDraft]=useState<Details|null>(null),[saving,setSaving]=useState(false);
  const lock=useRef(false),command=useRef<{key:string;payload:string}|null>(null);
  const visit=useQuery({queryKey:["gate-correction-source",user?.id,activeMembershipId,visitId,scope.siteId,scope.gateId],queryFn:()=>apiFetch<Partial<Details>>(`/api/visits/${visitId}`),staleTime:30000,refetchOnWindowFocus:false,retry:false});
  const save=async()=>{
    if(!draft||lock.current||!draft.firstName.trim()||!draft.lastName.trim())return;
    lock.current=true;setSaving(true);
    const payload=JSON.stringify(draft);
    if(command.current?.payload!==payload)command.current={key:Crypto.randomUUID(),payload};
    try{
      await changeOverRequest("/visit-corrections",{...scope,visitId,action:"edit",operationId:command.current!.key,details:draft});
      setDraft(null); command.current=null;
      await Promise.all(["gate-correction-source","gate-log-report","native-gate-log-record-detail","native-gate-log-crossing-photos","gatekeeper-visits","gatekeeper-recent-visits","gatekeeper-departures","gate-area-traffic","change-over-state"].map(key=>cache.invalidateQueries({queryKey:[key]})));
      
    }catch{/* Retain the unsaved draft without a page status banner. */}
    finally{lock.current=false;setSaving(false);}
  };
  const actions=(action:React.ReactNode)=>renderActions ? renderActions(action) : action;
  if(!draft)return actions(<WorkHubMiniCardButton disabled={!visit.data} onPress={()=>visit.data&&setDraft(Object.fromEntries(fields.map(([key])=>[key,visit.data[key]??""])) as Details)}>{renderActions ? "Edit" : "Edit visit details"}</WorkHubMiniCardButton>);
  return <View accessibilityLabel="Edit visit details" style={{gap:8}}>
    {fields.map(([key,label])=><View key={key} style={{gap:4}}><Text style={{color:"#ccc",fontSize:12}}>{label}</Text>{key==="plateState" ? <PlateStatePicker value={normalizePlateState(draft.plateState)} onChange={value=>setDraft({...draft,plateState:value})} preferredStates={[]}/> : <TextInput accessibilityLabel={label} value={draft[key]} maxLength={key==="company"?200:key==="vehiclePlate"?32:100} onChangeText={value=>setDraft({...draft,[key]:value})} style={{height:36,paddingHorizontal:12,borderRadius:999,borderWidth:2,borderColor:primary,backgroundColor:"#303236",color:"#ececec",fontSize:14,fontFamily:"Inter_400Regular"}}/>}</View>)}
    {actions(<View style={{flexDirection:"row",justifyContent:"flex-end",gap:8}}>{!renderActions && <WorkHubMiniCardButton disabled={saving} onPress={()=>setDraft(null)}>Cancel</WorkHubMiniCardButton>}<WorkHubMiniCardButton disabled={saving||!draft.firstName.trim()||!draft.lastName.trim()} onPress={()=>void save()}>Save changes</WorkHubMiniCardButton></View>)}
  </View>;
}
