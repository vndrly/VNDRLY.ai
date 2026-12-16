import { ModalTextInput as TextInput } from "@/components/ModalDraft";
import React,{useCallback,useEffect,useRef,useState} from "react";
import {useFocusEffect} from "expo-router";
import {View,Text,AppState,Platform,useWindowDimensions} from "react-native";
import {useTranslation} from "react-i18next";
import {createWorkdayController,WorkdayScopeSchema,workdayPreferenceForRole} from "@workspace/api-zod";
import {useAuth} from "@/hooks/use-auth";import {useBrand} from "@/hooks/use-brand";
import {captureAuthScope,isAuthScopeCurrent} from "@/lib/auth";import {apiFetch} from "@/lib/api";
import {openNativeFleetWorkStorage} from "@/lib/fleet-work-journal-native";
import {changeNativeDuty} from "@/lib/native-operations";
import * as Crypto from "expo-crypto";
import ShiftPill from "@/components/ShiftPill";
import WorkdayStatusSwitch from "./WorkdayStatusSwitch";
import OnCallPill from "./OnCallPill";
import PickupShiftPill from "./PickupShiftPill";
type Controller=ReturnType<typeof createWorkdayController>;
function WorkdayCard({children,webCard}:{children:React.ReactNode;webCard:boolean}) {
 const brand=useBrand(),{i18n}=useTranslation();
 return <View accessibilityLabel={(i18n?.language??"en").startsWith("es")?"Jornada laboral":"Workday"} style={{paddingVertical:8,paddingHorizontal:webCard?12:8,borderWidth:2,borderColor:brand.primary,borderRadius:webCard?12:10,backgroundColor:"#242426",gap:8}}>{children}</View>;
}
export default function WorkdayControls({watchControl,centerControl,webCard=false,watchCard,showSelectors=true,showSyncLabels=true,onShiftChange}:{watchControl?:React.ReactNode;centerControl?:React.ReactNode;webCard?:boolean;watchCard?:(child:React.ReactNode)=>React.ReactElement;showSelectors?:boolean;showSyncLabels?:boolean;onShiftChange?:(active:boolean)=>void}={}){const {user,activeMembership}=useAuth();if(!user||!activeMembership)return null;if(!showSelectors&&!onShiftChange)return watchCard ? watchCard(watchControl) : <WorkdayCard webCard={webCard}><View style={{alignItems:"center"}}>{watchControl}</View></WorkdayCard>;const identity=JSON.stringify([activeMembership.orgType,activeMembership.orgId,user.id,activeMembership.id]);return <Controls watchControl={watchControl} centerControl={centerControl} webCard={webCard} watchCard={watchCard} showSelectors={showSelectors} showSyncLabels={showSyncLabels} onShiftChange={onShiftChange} key={identity} identity={identity} userId={user.id} memberId={activeMembership.id} orgType={activeMembership.orgType} orgId={activeMembership.orgId}/>;}
function Controls({identity,userId,memberId,orgType,orgId,watchControl,centerControl,webCard,watchCard,showSelectors,showSyncLabels,onShiftChange}:{watchControl?:React.ReactNode;centerControl?:React.ReactNode;webCard:boolean;watchCard?:(child:React.ReactNode)=>React.ReactElement;showSelectors:boolean;showSyncLabels:boolean;onShiftChange?:(active:boolean)=>void;identity:string;userId:number;memberId:number;orgType:"vendor"|"partner";orgId:number}){
 const {user,activeMembership}=useAuth();
 const pickup=workdayPreferenceForRole({...user,membershipRole:activeMembership?.role})==="pickup-shifts";
 const {i18n}=useTranslation(),es=(i18n?.language??"en").startsWith("es"),alive=useRef(true),auth=useRef(captureAuthScope()),controller=useRef<Controller|null>(null),lock=useRef(false);
 const [state,setState]=useState<Awaited<ReturnType<Controller["read"]>>|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[recoveryReason,setRecoveryReason]=useState("");
 useEffect(()=>{if(state)onShiftChange?.(state.onShift===true);},[state?.onShift,onShiftChange]);
 const wide=useWindowDimensions().width>=768;
 const inlineControl=centerControl??(wide?watchControl:null);
 const current=()=>alive.current&&isAuthScopeCurrent(auth.current);
 const http=(path:string,body?:unknown)=>apiFetch(`/api/work-hub/workday${path}`,body?{method:"POST",body:JSON.stringify(body)}:{},auth.current);
 const refresh=async()=>{if(!current()||!controller.current||lock.current)return;lock.current=true;try{const next=await controller.current.sync({read:id=>http(`/operations/${id}`),send:command=>http("/events",command),current:()=>http("")});if(current())setState(next);}finally{lock.current=false;}};
 const refreshInBackground=()=>{
  const scope=auth.current;
  void refresh().catch(error=>{
   if(alive.current&&isAuthScopeCurrent(scope)&&auth.current===scope)setMessage(error instanceof Error?error.message:"Workday unavailable");
  });
 };
 const refreshRef=useRef(refreshInBackground);refreshRef.current=refreshInBackground;
 useFocusEffect(useCallback(()=>{refreshRef.current();},[]));
 useEffect(()=>{if(Platform.OS!=="web")return;const refresh=()=>refreshRef.current();window.addEventListener("focus",refresh);window.addEventListener("online",refresh);return()=>{window.removeEventListener("focus",refresh);window.removeEventListener("online",refresh);};},[]);
 useEffect(()=>{alive.current=true;auth.current=captureAuthScope();void(async()=>{try{
  const {storage}=await openNativeFleetWorkStorage(`workday-account:${identity}`,current);let value:unknown,online=true;
  try{value=await http("");}catch(error){online=false;const prior=await storage.transaction(tx=>tx.get("workday-index","last-scope"));if(!prior)throw Error((error as {status?:number})?.status===404?(es?"El registro de turnos no está disponible en este entorno.":"Shift tracking is unavailable in this environment."):(es?"No se pudo cargar el estado del turno. Inténtalo de nuevo.":"Shift status could not be loaded. Try again."));value={scope:JSON.parse(prior),workday:null};}
  const scope=WorkdayScopeSchema.parse((value as {scope:unknown}).scope);if(scope.userId!==userId||scope.membershipId!==memberId||scope.owner.type!==orgType||scope.owner.id!==orgId)throw Error("Original workday employer changed");
  const active=createWorkdayController({scope,storage,isCurrent:current,uuid:()=>Crypto.randomUUID()});controller.current=active;const cached=await active.read();if(online||!cached.cached)await active.cacheCurrent(value);if(current())setState(await active.read());await refresh();
 }catch(error){if(current())setMessage(error instanceof Error?error.message:"Workday unavailable");}})();const subscription=AppState.addEventListener("change",value=>{if(value==="active")refreshRef.current();});return()=>{alive.current=false;subscription.remove();};},[identity]);
 async function recover(){if(!controller.current||busy||!recoveryReason.trim())return;setBusy(true);try{await controller.current.recoverPrior({read:id=>http(`/operations/${id}`),send:command=>http("/events",command),authorize:(scope,reason)=>http("/reauthorize",{scope,reason})},recoveryReason);await refresh();}catch(e){setMessage(String(e));}finally{setBusy(false);}}
 async function record(){if(!controller.current||lock.current||busy)return;setBusy(true);let ending=false;try{await refresh();ending=(await controller.current.read()).onShift;
  await controller.current.record(ending?"end_shift":"start_shift",new Date(),Intl.DateTimeFormat().resolvedOptions().timeZone);if(current()){setState(await controller.current.read());setMessage(showSyncLabels ? es?"Guardado; sincronizando":"Saved; synchronizing" : "");}
  // Local End of Day stops shift collection promptly even while its canonical
  // clock intent waits offline. Existing separate On Call consent is preserved.
  if(orgType==="vendor")void changeNativeDuty(ending?"end":"start").then(()=>import("@/lib/duty-background-location")).then(module=>module.synchronizeDutyBackgroundLocation()).catch(()=>undefined);
  await refresh();
  onShiftChange?.((await controller.current.read()).onShift===true);
 }catch(error){if(current())setMessage(error instanceof Error?error.message:"Workday unavailable");}finally{if(current())setBusy(false);}}
 if(!showSelectors)return watchCard ? watchCard(watchControl) : <WorkdayCard webCard={webCard}><View style={{alignItems:"center"}}>{watchControl}</View></WorkdayCard>;
 return <WorkdayCard webCard={webCard}>
 <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}><View style={inlineControl?{flex:1,alignItems:"flex-start"}:undefined}><WorkdayStatusSwitch accessibilityLabel={es?"Turno":"Shift"} active={state?.onShift===true} disabled={busy||!state||state.held} label={state?.onShift?(es?"Finalizar turno":"End Shift"):(es?"Iniciar turno":"Start Shift")} onPress={()=>void record()} webCard={webCard}/></View>{inlineControl?<View style={{flex:2,minWidth:0,alignItems:"center"}}>{inlineControl}</View>:null}<View style={inlineControl?{flex:1,alignItems:"flex-end"}:undefined}>{pickup?<PickupShiftPill webCard={webCard}/>:<OnCallPill shiftActive={state?.onShift===true} webCard={webCard}/>}</View></View>
 {watchControl&&!wide ? <View style={{alignItems:"center"}}>{watchControl}</View> : null}
 {state?.priorPending?<View><Text style={{color:"#ffffff"}}>{state.priorPending} {es?"originales de sesiones anteriores":"originals from earlier sign-ins"}</Text><TextInput accessibilityLabel={es?"Motivo de recuperación":"Recovery reason"} value={recoveryReason} onChangeText={setRecoveryReason} style={{color:"#ffffff"}}/><ShiftPill active={false} disabled={busy||!recoveryReason.trim()} label={es?"Recuperar originales":"Recover originals"} onPress={()=>void recover()}/></View>:null}
 {showSyncLabels&&state?.pending?<Text style={{color:"#f8fafc"}}>{state.pending} {es?"pendientes de sincronizar":"pending sync"}</Text>:null}{state?.held?<Text accessibilityRole="alert" style={{color:"#ffffff"}}>{es?"Revisión necesaria; originales conservados":"Review needed; originals retained"}</Text>:null}{message&&!state?.pending&&(showSyncLabels||message!==(es?"Guardado; sincronizando":"Saved; synchronizing"))?<Text style={{color:"#e2e8f0",fontSize:12}}>{message}</Text>:null}
 </WorkdayCard>;
}
