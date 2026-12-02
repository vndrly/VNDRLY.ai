import {apiFetch} from './api';
import type {SafetyRubricProjection,RubricAssessmentEnvelope} from '@workspace/api-zod/safety-rubric';
export async function fetchSafetyRubric(){return (await apiFetch<{data:SafetyRubricProjection}>('/api/safety/rubric')).data;}
export async function fetchRubricAssessment(){return (await apiFetch<{data:RubricAssessmentEnvelope}>('/api/safety/rubric/assessment')).data;}
export async function saveRubricReview(expectedRevision:number,review:unknown){return (await apiFetch<{data:RubricAssessmentEnvelope}>('/api/safety/rubric/reviews',{method:'POST',body:JSON.stringify({expectedRevision,review})})).data;}
export async function acceptRubricAssessment(expectedRevision:number){return (await apiFetch<{data:RubricAssessmentEnvelope}>('/api/safety/rubric/accept',{method:'POST',body:JSON.stringify({expectedRevision})})).data;}
