import {createHash} from 'node:crypto';
import {z} from 'zod/v4';
import {SAFETY_RUBRIC_V2} from '@workspace/api-zod/safety-rubric-catalogue';
import {RubricCriterionReviewSchema} from '@workspace/api-zod/safety-rubric';
const inputSchema=z.object({criterionId:z.string(),rating:z.number().int().min(0).max(3).nullable(),applicability:z.enum(['applicable','not_applicable','unassessed']),rationale:z.string().trim().min(10).max(4000),observation:z.string().trim().max(4000).default(''),expiresAt:z.string().nullable().optional()});
export function prepareRubricReview(input:unknown,actorId:number,now=new Date()){
 const value=inputSchema.parse(input);
 if(!SAFETY_RUBRIC_V2.criteria.some(c=>c.id===value.criterionId))throw Error('Unknown rubric criterion');
 if(value.applicability==='applicable'&&value.rating!==null&&value.rating>0&&value.observation.length<20)throw Error('Record observed implementation evidence before awarding points.');
 if(value.expiresAt&&(!Number.isFinite(Date.parse(value.expiresAt))||Date.parse(value.expiresAt)<=now.getTime()))throw Error('Evidence expiration must be in the future.');
 const version=createHash('sha256').update(JSON.stringify({actorId,at:now.toISOString(),...value})).digest('hex');
 return RubricCriterionReviewSchema.parse({criterionId:value.criterionId,applicability:value.applicability,rating:value.applicability==='applicable'?value.rating:null,rationale:value.rationale,reviewedBy:actorId,reviewedAt:now.toISOString(),evidenceRefs:value.observation?[{id:`observation:${actorId}:${version}`,version,verified:true,description:value.observation,expiresAt:value.expiresAt??null,kind:'observation'}]:[]});
}
