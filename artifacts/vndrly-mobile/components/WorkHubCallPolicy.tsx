import React,{useCallback} from 'react';
import {Text,View} from 'react-native';
import {randomUUID} from 'expo-crypto';
import {COMPANY_TRANSCRIPTION_COPY as copy,canAdministerCompanyPolicy,useCompanyTranscriptionPolicy,type CompanyPolicyState} from '@workspace/api-client-react/company-transcription-policy';
import ProfileMiniCardButton from './ProfileMiniCardButton';
import {useAuth} from '@/hooks/use-auth';
import {useColors} from '@/hooks/useColors';
import {captureAuthScope} from '@/lib/auth';
import {apiFetch} from '@/lib/api';
export default function WorkHubCallPolicy(){
 const {user}=useAuth(),colors=useColors();const partner=Boolean(user?.partnerId&&!user?.vendorId),allowed=canAdministerCompanyPolicy(user);
 const request=useCallback((body?:{enabled:boolean;expectedVersion:number;operationId:string})=>apiFetch<CompanyPolicyState>('/api/work-hub/calls/transcription-policy',body?{method:'PUT',body:JSON.stringify(body)}:undefined,captureAuthScope()),[]);
 const policy=useCompanyTranscriptionPolicy(`${user?.id}:${user?.activeMembershipId}:${user?.vendorId}:${user?.partnerId}`,allowed,request,randomUUID);
 if(!allowed&&!partner)return null;
 return <View accessibilityLabel={copy.title} style={{gap:12,padding:16,borderWidth:1,borderColor:colors.primary,borderRadius:12,backgroundColor:colors.card}}>
 <Text accessibilityRole="header" style={{color:colors.text,fontWeight:'700'}}>{copy.title}</Text>
 {partner?<Text style={{color:colors.text}}>{copy.partnerUnavailable}</Text>:<>
 <Text style={{color:colors.text}}>{copy.scope}</Text><Text style={{color:colors.mutedForeground}}>{copy.disclosure}</Text>
 <Text accessibilityRole="text" style={{color:colors.text}}>{policy.busy?copy.saving:policy.state?`Company transcription ${policy.state.policy?.enabled?'enabled':'disabled'}`:policy.notice||copy.loading}</Text>
 {policy.state?.policy&&<Text style={{color:colors.text}}>Policy v{policy.state.policy.version} · Administrator #{policy.state.policy.verifiedByUserId} · {policy.state.policy.effectiveAt}</Text>}
 {policy.state&&!policy.state.available&&<Text style={{color:colors.mutedForeground}}>{copy.unavailable}</Text>}
 {policy.notice&&policy.state&&<Text accessibilityRole="text" style={{color:colors.text}}>{policy.notice}</Text>}
 {policy.review===null?<ProfileMiniCardButton borderColor={colors.primary} disabled={!policy.state||policy.busy} onPress={()=>policy.setReview(!policy.state?.policy?.enabled)}>{policy.state?.policy?.enabled?copy.disable:copy.enable}</ProfileMiniCardButton>:<View accessibilityLabel="Review company policy"><Text style={{color:colors.text}}>{policy.review?copy.enable:copy.disable} — {copy.scope}</Text><ProfileMiniCardButton borderColor={colors.primary} disabled={policy.busy} onPress={()=>void policy.confirm()}>{copy.confirm}</ProfileMiniCardButton><ProfileMiniCardButton borderColor={colors.primary} disabled={policy.busy} onPress={()=>policy.setReview(null)}>{copy.cancel}</ProfileMiniCardButton></View>}
 <ProfileMiniCardButton borderColor={colors.primary} disabled={policy.busy} onPress={()=>void policy.refresh()}>{copy.refresh}</ProfileMiniCardButton>
 </>}
 </View>;
}
