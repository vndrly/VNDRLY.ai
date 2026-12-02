import {sql} from 'drizzle-orm';
import {db} from '@workspace/db';
import {RubricAssessmentSchema,scoreSafetyRubric,type RubricAssessment,type RubricAssessmentEnvelope} from '@workspace/api-zod/safety-rubric';
import {SAFETY_RUBRIC_V2} from '@workspace/api-zod/safety-rubric-catalogue';
import {libraryAuthority,type LibraryActor} from '../work-hub/library-core';
import {prepareRubricReview} from './safety-rubric-review';
import {invalidateChangedRubricEvidence} from '../lib/safety-rubric-validity';
import {collectSafetyRubricEvidence} from '../lib/safety-rubric-evidence';
import {queueTrainingProjectionRefresh} from '../work-hub/stored-training-projections';
export type RubricState={assessment:RubricAssessment;acceptedRevision:number|null;acceptedFingerprint:string|null;acceptedAt:string|null};
export const emptyRubricAssessment=():RubricAssessment=>({catalogueVersion:SAFETY_RUBRIC_V2.version,revision:0,reviews:[]});
export function decodeRubricState(raw:unknown):RubricState{
 const s=raw as Partial<RubricState>|null;
 return {assessment:s?.assessment?RubricAssessmentSchema.parse(s.assessment):emptyRubricAssessment(),acceptedRevision:s?.acceptedRevision??null,acceptedFingerprint:s?.acceptedFingerprint??null,acceptedAt:s?.acceptedAt??null};
}
export async function readRubricAssessment(actor:LibraryActor):Promise<RubricAssessmentEnvelope>{
 const {owner,member}=await libraryAuthority(db,actor);
 const result=await db.execute(sql`SELECT rubric_state,rubric_history FROM safety_maturity_assessments WHERE org_type=${owner.type} AND org_id=${owner.id}`);
 const state=decodeRubricState(result.rows[0]?.rubric_state);
 const history=((result.rows[0]?.rubric_history??[]) as Array<{revision:number;action:string;actorId:number;at:string}>).map(({revision,action,actorId,at})=>({revision,action,actorId,at}));
 return {assessment:state.assessment,canManage:member.role==='admin',history,acceptedRevision:state.acceptedRevision,acceptedAt:state.acceptedAt};
}
export async function mutateRubricAssessment(actor:LibraryActor,input:{expectedRevision:number;action:'review'|'accept'|'draft';review?:unknown;assessment?:unknown}){
 const identity=await libraryAuthority(db,actor,true);const facts=await collectSafetyRubricEvidence(identity.owner);
 const envelope=await db.transaction(async tx=>{
 const {owner}=await libraryAuthority(tx,actor,true,true);
 if(owner.type!==identity.owner.type||owner.id!==identity.owner.id)throw Object.assign(Error('Company context changed. Reload before saving.'),{status:409});
 await tx.execute(sql`INSERT INTO safety_maturity_assessments(org_type,org_id,assessment) VALUES(${owner.type},${owner.id},'{}'::jsonb) ON CONFLICT DO NOTHING`);
 const result=await tx.execute(sql`SELECT rubric_state,rubric_revision,rubric_history FROM safety_maturity_assessments WHERE org_type=${owner.type} AND org_id=${owner.id} FOR UPDATE`);
 const row=result.rows[0],state=decodeRubricState(row.rubric_state),revision=Number(row.rubric_revision);
 if(revision!==input.expectedRevision)throw Object.assign(Error('Assessment changed. Reload before saving.'),{status:409});
 const prior=state.assessment;
 if(input.action==='review'){
 const review=prepareRubricReview(input.review,actor.userId);
 const group=SAFETY_RUBRIC_V2.criteria.find(c=>c.id===review.criterionId)!.groupId;
 review.evidenceRefs.push({id:`source:${group}`,version:facts.groupFingerprints[group],verified:true,kind:'record',expiresAt:null});
 state.assessment={...prior,revision:revision+1,reviews:[...prior.reviews.filter(r=>r.criterionId!==review.criterionId),review]};
 }else if(input.action==='draft'){
 const submitted=RubricAssessmentSchema.parse(input.assessment);
 // Drafts cannot supply trusted review signatures or fabricated verified evidence.
 state.assessment={catalogueVersion:SAFETY_RUBRIC_V2.version,revision:revision+1,reviews:submitted.reviews.map(r=>({...r,rating:null,reviewedBy:null,reviewedAt:null,evidenceRefs:[]}))};
 }else{
 const score=scoreSafetyRubric(SAFETY_RUBRIC_V2,invalidateChangedRubricEvidence(prior,facts.groupFingerprints));
 if(!score.complete||facts.coverage.provisional)throw Object.assign(Error('Complete the assessment and resolve evidence/applicability gaps before accepting.'),{status:409});
 state.assessment={...prior,revision:revision+1};state.acceptedRevision=revision+1;state.acceptedFingerprint=facts.fingerprint;state.acceptedAt=new Date().toISOString();
 }
 const score=scoreSafetyRubric(SAFETY_RUBRIC_V2,state.assessment);
 if(input.action!=='accept'){state.acceptedRevision=null;state.acceptedFingerprint=null;state.acceptedAt=null;}
 const at=new Date().toISOString();const history=[...((row.rubric_history??[]) as unknown[]),{revision:revision+1,action:input.action,actorId:actor.userId,at,selfReview:true,assessment:state.assessment,score,evidenceFingerprint:facts.fingerprint}];
 await tx.execute(sql`UPDATE safety_maturity_assessments SET rubric_state=${JSON.stringify(state)}::jsonb,rubric_revision=${revision+1},rubric_history=${JSON.stringify(history)}::jsonb WHERE org_type=${owner.type} AND org_id=${owner.id}`);
 return {assessment:state.assessment,canManage:true,history:history.map(h=>{const x=h as {revision:number;action:string;actorId:number;at:string};return {revision:x.revision,action:x.action,actorId:x.actorId,at:x.at};}),acceptedRevision:state.acceptedRevision,acceptedAt:state.acceptedAt};
 });
 await queueTrainingProjectionRefresh(`${identity.owner.type}:${identity.owner.id}`);
 return envelope;
}
