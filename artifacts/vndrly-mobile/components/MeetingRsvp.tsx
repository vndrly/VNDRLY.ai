import React,{useEffect,useRef,useState} from 'react';
import {Platform,Text,View} from 'react-native';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import {useTranslation} from 'react-i18next';
import {WorkHubCalendarResponseInputSchema,WorkHubCalendarResponseObservationSchema,WorkHubCalendarResponseResultSchema,type WorkHubCalendarResponseInput,type WorkHubCalendarResponseObservation} from '@workspace/api-zod';
import {useAuth} from '@/hooks/use-auth';
import {apiFetch} from '@/lib/api';
import {captureAuthScope,isAuthScopeCurrent} from '@/lib/auth';
import TogglePillButton from '@/components/TogglePillButton';
import {useColors} from '@/hooks/useColors';
const words = {
  en: {
    title: "Invitation response",
    mandatory: "Mandatory attendance",
    acknowledgement: "Acknowledgement required",
    refresh: "Read current invitation",
    accept: "Review acceptance",
    decline: "Review decline",
    confirm: "Save my reviewed response",
    retry: "Check saved response and retry",
    reReview: "Review changed invitation as a new request",
    unknown:
      "Response unverified. Keep this exact request; check its saved result before retrying.",
    saved:
      "Your response was recorded. This does not join audio or grant recording consent.",
    unavailable: "Invitation response is unavailable in this current account.",
    review: "Review your response to this exact schedule:",
    scope:
      "Only recorded responses to this schedule are verified. Attendance and external invitation delivery are separate.",
    accepted: "Accepted",
    declined: "Declined",
    pending: "Pending",
    unknownResponse: "Unknown",
    host: "Current participants' recorded responses",
    own: "Your recorded response",
  },
  es: {
    title: "Respuesta a la invitación",
    mandatory: "Asistencia obligatoria",
    acknowledgement: "Confirmación de recepción obligatoria",
    refresh: "Leer invitación actual",
    accept: "Revisar aceptación",
    decline: "Revisar rechazo",
    confirm: "Guardar mi respuesta revisada",
    retry: "Consultar respuesta guardada y reintentar",
    reReview: "Revisar invitación modificada como solicitud nueva",
    unknown:
      "Respuesta sin verificar. Conserve esta solicitud exacta y consulte el resultado antes de reintentar.",
    saved:
      "Su respuesta fue guardada. Esto no inicia audio ni autoriza grabación.",
    unavailable: "La respuesta no está disponible en esta cuenta actual.",
    review: "Revise su respuesta a este horario exacto:",
    scope:
      "Solo se verifican respuestas guardadas para este horario. Asistencia y entrega externa son independientes.",
    accepted: "Aceptada",
    declined: "Rechazada",
    pending: "Pendiente",
    unknownResponse: "Desconocida",
    host: "Respuestas guardadas de participantes actuales",
    own: "Su respuesta guardada",
  },
};

type Reviewed={input:WorkHubCalendarResponseInput;title:string;startsAt:string;endsAt:string|null;timezone:string};
export default function MeetingRsvp({occurrenceId,mandatoryAttendance}:{occurrenceId:string;mandatoryAttendance?:boolean}){const {user}=useAuth();if(!user?.id||!user.activeMembershipId||!['vendor','partner','field_employee'].includes(user.role))return null;const identity=JSON.stringify([user.id,user.role,user.activeMembershipId,user.vendorId,user.partnerId]);return <Panel key={identity+occurrenceId} identity={identity} occurrenceId={occurrenceId} actor={user} mandatoryAttendance={mandatoryAttendance}/>;}
function Panel({identity,occurrenceId,actor,mandatoryAttendance}:{identity:string;occurrenceId:string;actor:NonNullable<ReturnType<typeof useAuth>['user']>;mandatoryAttendance?:boolean}){
 const {i18n}=useTranslation(),c=words[i18n.language.startsWith('es')?'es':'en'],colors=useColors(),[data,setData]=useState<WorkHubCalendarResponseObservation|null>(null),[attempt,setAttempt]=useState<Reviewed|null>(null),[canReviewAgain,setCanReviewAgain]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');const alive=useRef(true),reviewedRef=useRef<Reviewed|null>(null),sending=useRef(false),scope=useRef(captureAuthScope()),storageKey=useRef('');const current=()=>alive.current&&isAuthScopeCurrent(scope.current);
 async function persist(value:Reviewed|null){if(!storageKey.current)return;if(Platform.OS==='web'){if(value)sessionStorage.setItem(storageKey.current,JSON.stringify(value));else sessionStorage.removeItem(storageKey.current);}else if(value)await SecureStore.setItemAsync(storageKey.current,JSON.stringify(value));else await SecureStore.deleteItemAsync(storageKey.current);}
 useEffect(()=>{alive.current=true;void(async()=>{storageKey.current='meeting-response.'+await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,identity+':'+occurrenceId);try{const raw=Platform.OS==='web'?sessionStorage.getItem(storageKey.current):await SecureStore.getItemAsync(storageKey.current);if(raw){const parsed=JSON.parse(raw) as Reviewed;parsed.input=WorkHubCalendarResponseInputSchema.parse(parsed.input);if(current()&&parsed.input.occurrenceId===occurrenceId&&typeof parsed.title==='string'&&typeof parsed.startsAt==='string'&&typeof parsed.timezone==='string'){reviewedRef.current=parsed;setAttempt(parsed);}}}catch{}if(current())await load();})();return()=>{alive.current=false;};},[]);
 async function load(){try{const value=WorkHubCalendarResponseObservationSchema.parse(await apiFetch('/api/work-hub/calendar-response/'+occurrenceId+'/snapshot',undefined,scope.current));if(value.actorUserId!==actor.id||value.snapshot.occurrenceId!==occurrenceId||value.snapshot.ownerType!==(actor.role==='partner'?'partner':'vendor')||value.snapshot.ownerId!==(actor.role==='partner'?actor.partnerId:actor.vendorId)||!value.snapshot.participantUserIds.includes(actor.id)||!value.canManage&&value.responses.some(row=>row.userId!==actor.id))throw Error('Account mismatch');if(current()){setData(value);return value;}}catch{if(current()){setData(null);setMessage(c.unavailable);}}return null;}
 async function prepare(response:WorkHubCalendarResponseInput['response']){if(!data||reviewedRef.current||sending.current||busy||data.snapshot.status!=='scheduled')return;const next:Reviewed={input:WorkHubCalendarResponseInputSchema.parse({operationId:Crypto.randomUUID(),occurrenceId,expectedFingerprint:data.fingerprint,response}),title:data.snapshot.title,startsAt:data.snapshot.startsAt,endsAt:data.snapshot.endsAt,timezone:data.snapshot.timezone};reviewedRef.current=next;setAttempt(next);setMessage('');await persist(next);}
 async function validateResult(value:unknown,input:WorkHubCalendarResponseInput){const result=WorkHubCalendarResponseResultSchema.parse(value),r=result.receipt;if(!r)return null;const hash=await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,JSON.stringify({input:WorkHubCalendarResponseInputSchema.parse(input),actorUserId:actor.id}));if(r.operationId!==input.operationId||r.occurrenceId!==input.occurrenceId||r.actorUserId!==actor.id||r.response!==input.response||r.scheduleFingerprint!==input.expectedFingerprint||r.commandFingerprint!==hash)throw Error('Receipt mismatch');return r;}
 async function save(){if(!attempt||sending.current||busy)return;sending.current=true;setBusy(true);setCanReviewAgain(false);const input=attempt.input;try{const receipt=await validateResult(await apiFetch('/api/work-hub/calendar-response/readback',{method:'POST',body:JSON.stringify(input)},scope.current),input);if(!current())return;if(!receipt){const latest=await load();if(!current())return;if(!latest)throw Error('Invitation unavailable');if(latest.fingerprint!==input.expectedFingerprint||latest.snapshot.status!=='scheduled'){setCanReviewAgain(true);throw Error('Schedule changed');}const saved=await validateResult(await apiFetch('/api/work-hub/calendar-response/execute',{method:'POST',body:JSON.stringify(input)},scope.current),input);if(!saved)throw Error('Missing saved receipt');}if(!current())return;await persist(null);reviewedRef.current=null;setAttempt(null);setData(null);setMessage(c.saved);await load();}catch{if(current())setMessage(c.unknown);}finally{sending.current=false;if(current())setBusy(false);}}
 const text={color:colors.foreground,fontFamily:'Inter_400Regular',fontSize:14,lineHeight:20} as const,heading={...text,fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22} as const;const button=(label:string,action:()=>void)=><TogglePillButton height={32} textStyle={{fontFamily:'Inter_400Regular',fontSize:12,fontWeight:'400'}} disabled={busy} onPress={action}>{label}</TogglePillButton>;
 return <View accessibilityLabel={c.title} style={{marginTop:16,gap:12,borderWidth:1,borderColor:colors.border,borderRadius:8,padding:16}}><Text accessibilityRole="header" style={heading}>{c.title}</Text>{mandatoryAttendance&&<Text style={text}>{c.mandatory}</Text>}{data?.snapshot.attendanceConfirmationRequired&&<Text style={text}>{c.acknowledgement}</Text>}<Text style={text}>{c.scope}</Text>{button(c.refresh,()=>void load())}{data&&<><Text accessibilityRole="header" style={heading}>{data.canManage?c.host:c.own}</Text>{data.responses.map(row=><Text key={row.userId} style={text}>{row.userId===actor.id?c.own:'#'+row.userId} · {row.scheduleResponseVerified?row.response==='accepted'?c.accepted:c.declined:row.response==='pending'?c.pending:c.unknownResponse}</Text>)}{!attempt&&data.snapshot.status==='scheduled'&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{button(c.accept,()=>void prepare('accepted'))}{button(c.decline,()=>void prepare('declined'))}</View>}</>}{attempt&&<View style={{gap:8}}><Text style={text}>{c.review} {attempt.title} · {attempt.input.response==='accepted'?c.accepted:c.declined} · {attempt.startsAt} – {attempt.endsAt??''} ({attempt.timezone})</Text>{button(message===c.unknown?c.retry:c.confirm,()=>void save())}</View>}{canReviewAgain&&button(c.reReview,()=>{void persist(null);reviewedRef.current=null;setAttempt(null);setCanReviewAgain(false);setMessage('');})}{!!message&&<Text accessibilityLiveRegion="polite" style={text}>{message}</Text>}</View>;
}
