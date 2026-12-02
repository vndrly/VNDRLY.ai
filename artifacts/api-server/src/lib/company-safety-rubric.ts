import {sql} from 'drizzle-orm';
import {db} from '@workspace/db';
import {type WorkHubOwner} from '@workspace/api-zod';
import {scoreSafetyRubric,simulateRubricAction,type SafetyRubricProjection,type RubricRecommendation} from '@workspace/api-zod/safety-rubric';
import {SAFETY_RUBRIC_V2} from '@workspace/api-zod/safety-rubric-catalogue';
import {invalidateChangedRubricEvidence} from './safety-rubric-validity';
import {decodeRubricState} from '../services/safety-rubric-assessments';
import {collectSafetyRubricEvidence} from './safety-rubric-evidence';
import {recommendRubricActions} from './safety-rubric-recommendations';
import {storedTrainingProjection} from '../work-hub/stored-training-projections';
export async function storedCompanySafetyRubric(owner:WorkHubOwner):Promise<SafetyRubricProjection>{
 return storedTrainingProjection(`${owner.type}:${owner.id}:safety-rubric:v2`,async()=>{
 const now=new Date(),facts=await collectSafetyRubricEvidence(owner);
 const rows=await db.execute(sql`SELECT rubric_state FROM safety_maturity_assessments WHERE org_type=${owner.type} AND org_id=${owner.id}`);
 const state=decodeRubricState(rows.rows[0]?.rubric_state);state.assessment=invalidateChangedRubricEvidence(state.assessment,facts.groupFingerprints);const score=scoreSafetyRubric(SAFETY_RUBRIC_V2,state.assessment,now);
 const rubric:RubricRecommendation[]=score.explanations.filter(e=>e.state!=='not_applicable'&&(e.rating??0)<3).map(e=>{
 const changes={criterionId:e.criterionId,applicability:'applicable' as const,rating:3,rationale:'Conditional simulation of full verified implementation.',reviewedBy:1,reviewedAt:now.toISOString(),evidenceRefs:[{id:'simulation-only',version:'1',verified:true,expiresAt:null,kind:'observation' as const}]};
 const delta=simulateRubricAction(SAFETY_RUBRIC_V2,state.assessment,[changes],now).deltaPoints;
 return {id:`rubric:${e.criterionId}`,criterionIds:[e.criterionId],title:`${e.state==='unassessed'?'Assess':'Improve'} ${e.title.toLowerCase()}`,reason:'Potential new-rubric credit only after the required implementation evidence is reviewed. This does not award legacy training points.',href:`/safety-rubric#${e.criterionId}`,priority:'improvement',deltaPoints:delta,effortMinutes:null,basis:'rubric',conditional:true};
 });
 const active=score.complete&&!facts.coverage.provisional&&state.acceptedRevision===state.assessment.revision&&state.acceptedFingerprint===facts.fingerprint;
 return {catalogue:SAFETY_RUBRIC_V2,assessment:state.assessment,score,recommendations:recommendRubricActions({...facts,rubric}),asOf:now.toISOString(),evidenceFingerprint:facts.fingerprint,acceptedRevision:state.acceptedRevision,acceptedFingerprint:state.acceptedFingerprint,acceptedAt:state.acceptedAt,active};
 });
}
