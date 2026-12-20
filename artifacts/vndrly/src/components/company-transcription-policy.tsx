import {useCallback} from 'react';
import {COMPANY_TRANSCRIPTION_COPY as copy,canAdministerCompanyPolicy,useCompanyTranscriptionPolicy,type CompanyPolicyState} from '@workspace/api-client-react/company-transcription-policy';
import {useAuth} from '@/hooks/use-auth';
import {workHubRequest,createWorkHubOperationId} from '@/lib/work-hub-client';
import {PngPillButton} from '@/components/png-pill-rollover';
import {WorkHubMiniCardButton} from '@/components/work-hub/chrome';
import {Card,CardHeader,CardTitle,CardContent} from '@/components/ui/card';
export default function CompanyTranscriptionPolicy({vendorId,partner=false,miniCard=false,embedded=false}:{vendorId?:number;partner?:boolean;miniCard?:boolean;embedded?:boolean}){
 const ActionButton=miniCard?WorkHubMiniCardButton:PngPillButton;
 const {user}=useAuth();const allowed=!partner&&canAdministerCompanyPolicy(user,vendorId);
 const request=useCallback((body?:{enabled:boolean;expectedVersion:number;operationId:string})=>workHubRequest<CompanyPolicyState>('/calls/transcription-policy',body?{method:'PUT',body:JSON.stringify(body)}:undefined),[]);
 const policy=useCompanyTranscriptionPolicy(`${user?.userId}:${user?.activeMembershipId}:${vendorId}:${partner}`,allowed,request,createWorkHubOperationId);
 if(!partner&&!allowed)return null;
 const fields = <>
 {partner?<p>{copy.partnerUnavailable}</p>:<>
 <p>{copy.scope}</p><p>{copy.disclosure}</p>
 <p role="status">{policy.busy?copy.saving:policy.state?`Company transcription ${policy.state.policy?.enabled?'enabled':'disabled'}`:policy.notice||copy.loading}</p>
 {policy.state?.policy&&<p>Policy v{policy.state.policy.version} · Administrator #{policy.state.policy.verifiedByUserId} · {policy.state.policy.effectiveAt}</p>}
 {policy.state&&!policy.state.available&&<p>{copy.unavailable}</p>}
 {policy.notice&&policy.state&&<p role="status">{policy.notice}</p>}
 {policy.review===null?<div className="vendor-profile-transcription-actions"><ActionButton color="brand" disabled={!policy.state||policy.busy} onClick={()=>policy.setReview(!policy.state?.policy?.enabled)}>{policy.state?.policy?.enabled?copy.disable:copy.enable}</ActionButton><ActionButton color="image" disabled={policy.busy} onClick={()=>void policy.refresh()}>{copy.refresh}</ActionButton></div>:<div role="group" aria-label="Review company policy"><p>{policy.review?copy.enable:copy.disable} — {copy.scope}</p><div className="vendor-profile-transcription-actions"><ActionButton color="blue" disabled={policy.busy} onClick={()=>void policy.confirm()}>{copy.confirm}</ActionButton><ActionButton color="image" disabled={policy.busy} onClick={()=>policy.setReview(null)}>{copy.cancel}</ActionButton><ActionButton color="image" disabled={policy.busy} onClick={()=>void policy.refresh()}>{copy.refresh}</ActionButton></div></div>}
 </>}</>;
 if (embedded) return fields;
 return <Card><CardHeader><CardTitle>{copy.title}</CardTitle></CardHeader><CardContent className="space-y-3">{fields}</CardContent></Card>;
}
