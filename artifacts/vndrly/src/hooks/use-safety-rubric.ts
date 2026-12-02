import {useQuery} from '@tanstack/react-query';
import {useAuth} from './use-auth';
import type {SafetyRubricProjection,RubricAssessmentEnvelope} from '@workspace/api-zod/safety-rubric';
export async function safetyRubricRequest<T>(path='',body?:unknown,method='POST'):Promise<T>{
 const response=await fetch(`${import.meta.env.BASE_URL.replace(/\/$/,'')}/api/safety/rubric${path}`,{credentials:'include',...(body===undefined?{}:{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 const data=await response.json();if(!response.ok)throw Error(data.message??'Safety Rubric unavailable');return data.data as T;
}
export function useSafetyRubric(){const {user}=useAuth();return useQuery({queryKey:['safety-rubric',user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId],queryFn:()=>safetyRubricRequest<SafetyRubricProjection>(),enabled:!!user?.userId,retry:false,refetchInterval:60000});}
export function useRubricAssessment(){const {user}=useAuth();return useQuery({queryKey:['safety-rubric-assessment',user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId],queryFn:()=>safetyRubricRequest<RubricAssessmentEnvelope>('/assessment'),enabled:!!user?.userId,retry:false});}
