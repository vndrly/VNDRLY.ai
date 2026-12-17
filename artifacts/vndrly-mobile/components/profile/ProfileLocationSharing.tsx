import React from 'react';
import {Platform,Text,View} from 'react-native';
import * as Location from 'expo-location';
import {GateRow,gateStyle,useGateCopy} from '@/components/gate/GateChrome';
import ProfileMiniCardButton from '@/components/ProfileMiniCardButton';
import StatusShield from '../StatusShield';
import {useGateQuery} from '@/hooks/use-gate-query';
import {useColors} from '@/hooks/useColors';
import {apiFetch} from '@/lib/api';
import {captureAuthScope,isAuthScopeCurrent} from '@/lib/auth';
import {acceptConsent,setConsentDeclined} from '@/lib/locationConsent';
import {updateNativeConsent} from '@/lib/native-operations';
import {startLiveLocationReporter,stopLiveLocationReporter} from '@/lib/liveLocationReporter';

export default function ProfileLocationSharing({open,onOpenChange,header,vendorContext,agreementVersion,agreementAccepted=false,agreementAcceptedAt,compact=false,onSaved}:{open:'location'|'stop'|null;onOpenChange:(panel:'location'|'stop'|null)=>void;header:(title:string)=>React.ReactNode;vendorContext:boolean;agreementVersion?:string;agreementAccepted?:boolean;agreementAcceptedAt?:string;compact?:boolean;onSaved:()=>Promise<unknown>}){
 const c=useGateCopy(),colors=useColors(),consents=useGateQuery<{consents:{deviceId:string;revokedAt:string|null}[]}>('/api/location-consents/me'),[busy,setBusy]=React.useState(false),[error,setError]=React.useState('');
 const active=consents.data?.consents.filter(row=>!row.revokedAt)??[],sharing=consents.data?active.length>0:undefined,label=c('Location Sharing Agreement','Acuerdo para compartir la ubicación');
 async function change(){
  if(busy)return;
  setBusy(true);setError('');
  const scope=captureAuthScope();
  const check=()=>{if(!isAuthScopeCurrent(scope))throw Error(c('Account changed. Reopen location settings.','La cuenta cambió. Vuelve a abrir la configuración de ubicación.'));};
  try{
   check();
   if(sharing){
    await stopLiveLocationReporter();check();
    if(vendorContext){await updateNativeConsent(false);check();}
    await setConsentDeclined(true);check();
    await apiFetch('/api/location-consents',{method:'DELETE'},scope);check();
   }else{
    let permission=await Location.getForegroundPermissionsAsync();check();
    if(permission.status!=='granted'){permission=await Location.requestForegroundPermissionsAsync();check();}
    if(permission.status!=='granted')throw Error(c('Location unavailable on this device.','Ubicación no disponible en este dispositivo.'));
    if(Platform.OS!=='web'){
     const background=await Location.getBackgroundPermissionsAsync();check();
     if(background.status!=='granted'){await Location.requestBackgroundPermissionsAsync();check();}
    }
    await acceptConsent();check();
    if(vendorContext){await updateNativeConsent(true);check();}
    await setConsentDeclined(false);check();
    await apiFetch('/api/personal-agreements',{method:'POST',body:JSON.stringify({document:'location_sharing',version:agreementVersion,accepted:true})},scope);check();
    await startLiveLocationReporter();check();
    await onSaved();check();
   }
   await consents.refetch({throwOnError:true});
  }catch(cause){setError(cause instanceof Error?cause.message:'Could not save.');}
  finally{setBusy(false);}
 }
 return <><GateRow label={label} icon={open==='location'?'chevron-down':'chevron-right'} expanded={open==='location'} onPress={()=>{setError('');onOpenChange(open==='location'?null:'location');}} trailing={<StatusShield status={sharing===undefined?'grey':sharing?'green':'red'} label={c(sharing?'Location sharing on':'Location sharing off',sharing?'Ubicación activada':'Ubicación desactivada')}/>}/>
 {open==='location'&&<View style={{borderWidth:1,borderColor:colors.primary,borderRadius:12,padding:12,gap:compact?8:12,marginTop:4,marginBottom:12}}>{header(label)}<Text style={[gateStyle.text,{fontFamily:'Inter_700Bold',fontWeight:'700'}]}>{c('On-duty location and notifications','Ubicación y notificaciones durante el turno')}</Text><Text selectable style={gateStyle.text}>{c('VNDRLY uses your location during active work to record site arrivals and departures, verify site activity, and share your work location with authorized operations staff. Browser location permissions control access on this device.','VNDRLY usa su ubicación durante el trabajo activo para registrar llegadas y salidas, verificar la actividad en el sitio y compartir su ubicación laboral con personal autorizado. Los permisos del navegador controlan el acceso en este dispositivo.')}</Text><Text selectable style={gateStyle.text}>{c('Accepting this agreement does not turn on location sharing, change notification settings, or enroll you in SMS.','Aceptar este acuerdo no activa el uso compartido de ubicación, cambia las notificaciones ni lo inscribe en SMS.')}</Text>{agreementAccepted&&<Text style={gateStyle.text}>{c('Accepted','Aceptado')}{agreementAcceptedAt?` · ${new Date(agreementAcceptedAt).toLocaleString()}`:''}</Text>}<Text style={gateStyle.text}>{c("Manage location sharing for your signed-in devices. You can change this browser's location permission in its site settings.","Administre la ubicación compartida por sus dispositivos. Puede cambiar el permiso de ubicación de este navegador en la configuración del sitio.")}</Text>{(error||consents.error)&&<Text accessibilityRole="alert" style={gateStyle.text}>{error||consents.error?.message}</Text>}{!active.length&&!consents.isPending&&!consents.isError&&<Text style={gateStyle.text}>{c('No devices are sharing location.','Ningún dispositivo comparte ubicación.')}</Text>}<View style={{alignItems:'flex-start'}}><ProfileMiniCardButton borderColor={colors.primary} disabled={busy||consents.isPending||consents.isError} onPress={()=>void change()}>{sharing?c('Turn sharing off','Desactivar ubicación compartida'):c('Turn sharing on','Activar ubicación compartida')}</ProfileMiniCardButton></View></View>}
 </>;
}
