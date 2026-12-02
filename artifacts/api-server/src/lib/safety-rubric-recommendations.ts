import type {RubricRecommendation} from '@workspace/api-zod';
type Control={id:string;title:string;href:string;reason:string;dueAt?:string|null};
type Training={familyId:string;title:string;remaining:number;href:string;deltaPoints:number|null;effortMinutes:number|null};
export function recommendRubricActions(input:{critical:Control[];overdue:Control[];training:Training[];rubric:RubricRecommendation[]},limit=3):RubricRecommendation[]{
 const controls=(items:Control[],priority:'critical'|'overdue')=>items.map(a=>({id:a.id,criterionIds:['controls-08'],title:a.title,reason:a.reason,href:a.href,priority,deltaPoints:0,effortMinutes:null,basis:'rubric' as const,conditional:true}));
 const training=input.training.map(t=>({id:`training:${t.familyId}`,criterionIds:['training-06'],title:`Complete ${t.title}`,reason:`${t.remaining} outstanding staff requirements. ${t.deltaPoints===null?'Score impact needs assessment.':`Up to ${t.deltaPoints.toFixed(2)} additional current training-credit points if all these requirements are completed; this is separate from the new rubric assessment.`}`,href:t.href,priority:'overdue' as const,deltaPoints:t.deltaPoints,effortMinutes:t.effortMinutes,basis:'legacy_training' as const,conditional:true}));
 const band={critical:0,overdue:1,improvement:2};
 const actions=[...controls(input.critical,'critical'),...controls(input.overdue,'overdue'),...training,...input.rubric];
 const rank=(a:RubricRecommendation)=>a.priority==='critical'?0:a.priority==='overdue'?(a.basis==='legacy_training'?2:1):3;
 actions.sort((a,b)=>rank(a)-rank(b) || (a.effortMinutes===null?1:0)-(b.effortMinutes===null?1:0) || (a.effortMinutes&&b.effortMinutes?((b.deltaPoints??0)/b.effortMinutes-(a.deltaPoints??0)/a.effortMinutes):((b.deltaPoints??0)-(a.deltaPoints??0))) || a.id.localeCompare(b.id));
 return [...new Map(actions.map(a=>[a.id,a])).values()].slice(0,limit);
}
