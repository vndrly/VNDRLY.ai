import {z} from 'zod/v4';
import {SAFETY_RUBRIC_V2} from './safety-rubric-catalogue';
export const RubricEvidenceRefSchema=z.object({id:z.string().min(1).max(200),version:z.string().min(1).max(200),verified:z.boolean(),description:z.string().max(4000).optional(),expiresAt:z.string().nullable(),kind:z.enum(['observation','training','record']).default('record')});
export type RubricEvidenceRef=z.infer<typeof RubricEvidenceRefSchema>;
export const RubricCriterionReviewSchema=z.object({criterionId:z.string().min(1),applicability:z.enum(['applicable','not_applicable','unassessed']),rating:z.number().int().min(0).max(3).nullable(),rationale:z.string().max(4000),evidenceRefs:z.array(RubricEvidenceRefSchema).max(100),reviewedBy:z.number().int().positive().nullable(),reviewedAt:z.string().nullable()});
export type RubricCriterionReview=z.infer<typeof RubricCriterionReviewSchema>;
export const RubricAssessmentSchema=z.object({catalogueVersion:z.string(),revision:z.number().int().nonnegative(),reviews:z.array(RubricCriterionReviewSchema)}).refine(a=>new Set(a.reviews.map(r=>r.criterionId)).size===a.reviews.length,'Duplicate criterion reviews');
export type RubricAssessment=z.infer<typeof RubricAssessmentSchema>;
export type RubricActionChange=RubricCriterionReview;
export type RubricCatalogue=typeof SAFETY_RUBRIC_V2;
export function scoreSafetyRubric(catalogue:RubricCatalogue,input:unknown,asOf=new Date()) {
 const assessment=RubricAssessmentSchema.parse(input);
 if(assessment.catalogueVersion!==catalogue.version)throw Error('Rubric version mismatch');
 const ids=new Set(catalogue.criteria.map(c=>c.id));
 if(assessment.reviews.some(r=>!ids.has(r.criterionId)))throw Error('Unknown rubric criterion');
 const reviews=new Map(assessment.reviews.map(r=>[r.criterionId,r]));
 const explanations=catalogue.criteria.map(c=>{
  const r=reviews.get(c.id);
  const reviewed=!!r?.reviewedBy&&!!r.reviewedAt&&Number.isFinite(Date.parse(r.reviewedAt))&&Date.parse(r.reviewedAt)<=asOf.getTime();
  const justified=reviewed&&!!r?.rationale.trim();
  const validEvidence=!!r?.evidenceRefs.length&&r.evidenceRefs.every(e=>e.verified&&(!e.expiresAt||(Number.isFinite(Date.parse(e.expiresAt))&&Date.parse(e.expiresAt)+(e.expiresAt.length===10?86400000:0)>asOf.getTime())));
  const excluded=r?.applicability==='not_applicable'&&justified;
  const assessed=!excluded&&r?.applicability==='applicable'&&r.rating!==null&&justified&&(r.rating===0||validEvidence);
  return {criterionId:c.id,groupId:c.groupId,title:c.title,state:excluded?'not_applicable':assessed?'assessed':'unassessed',rating:assessed?r!.rating:null,rationale:r?.rationale??'',evidenceRefs:r?.evidenceRefs??[]};
 });
 const groups=catalogue.groups.map(g=>{
  const all=explanations.filter(c=>c.groupId===g.id),applicable=all.filter(c=>c.state!=='not_applicable'),assessed=applicable.filter(c=>c.state==='assessed');
  const earned=applicable.length?assessed.reduce((sum,c)=>sum+(c.rating??0)/3,0)/applicable.length*g.weight:0;
  const possible=applicable.length?earned+(applicable.length-assessed.length)/applicable.length*g.weight:g.weight;
  return {...g,earnedPoints:earned,possiblePoints:possible,required:applicable.length,assessed:assessed.length,excluded:all.length-applicable.length,complete:applicable.length>0&&assessed.length===applicable.length};
 });
 const total=groups.reduce((s,g)=>s+g.required,0),count=groups.reduce((s,g)=>s+g.assessed,0);
 const clean=(n:number)=>Math.abs(n-100)<1e-10?100:n;
 return {catalogueVersion:catalogue.version,revision:assessment.revision,earnedPoints:clean(groups.reduce((s,g)=>s+g.earnedPoints,0)),possiblePoints:clean(groups.reduce((s,g)=>s+g.possiblePoints,0)),assessedCoverage:total?count/total:0,complete:groups.every(g=>g.complete),groups,explanations};
}
export type RubricScore=ReturnType<typeof scoreSafetyRubric>;
export function simulateRubricAction(catalogue:RubricCatalogue,assessment:RubricAssessment,changes:RubricActionChange[],asOf=new Date()){
 const reviews=new Map(assessment.reviews.map(r=>[r.criterionId,r]));for(const change of changes)reviews.set(change.criterionId,change);
 const before=scoreSafetyRubric(catalogue,assessment,asOf),score=scoreSafetyRubric(catalogue,{...assessment,reviews:[...reviews.values()]},asOf);
 return {deltaPoints:score.earnedPoints-before.earnedPoints,score};
}
export type RubricRecommendation={id:string;criterionIds:string[];title:string;reason:string;href:string;priority:'critical'|'overdue'|'improvement';deltaPoints:number|null;effortMinutes:number|null;basis:'rubric'|'legacy_training';conditional:boolean};
export type SafetyRubricProjection={catalogue:RubricCatalogue;assessment:RubricAssessment;score:RubricScore;recommendations:RubricRecommendation[];asOf:string;evidenceFingerprint:string;acceptedRevision:number|null;acceptedFingerprint:string|null;acceptedAt:string|null;active:boolean};
export type RubricAssessmentEnvelope={assessment:RubricAssessment;canManage:boolean;history:{revision:number;action:string;actorId:number;at:string}[];acceptedRevision:number|null;acceptedAt:string|null};
