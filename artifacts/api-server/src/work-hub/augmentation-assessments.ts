import {randomInt} from "node:crypto";
import type {AugmentationRequirement} from "@workspace/api-zod/augmentation";
export function selectAssessmentQuestions(part:AugmentationRequirement,pick:(maximum:number)=>number=randomInt){
 const ids=part.questions.map(question=>question.id);
 for(let index=ids.length-1;index>0;index--){const other=pick(index+1);[ids[index],ids[other]]=[ids[other],ids[index]];}
 return ids.slice(0,part.questionCount??ids.length);
}
