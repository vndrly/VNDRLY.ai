import {it,expect} from "vitest";
import {selectAssessmentQuestions} from "./augmentation-assessments";
import {AugmentationRequirementSchema} from "@workspace/api-zod/augmentation";
it("draws the configured number of unique questions from the company bank",()=>{
 const ids=["00000000-0000-4000-8000-000000000001","00000000-0000-4000-8000-000000000002","00000000-0000-4000-8000-000000000003"];
 const part=AugmentationRequirementSchema.parse({id:ids[0],title:"Company bank",kind:"quiz",questionCount:2,questions:ids.map(id=>({id,prompt:"Safe?",options:["True","False"],correctIndex:0}))});
 const selected=selectAssessmentQuestions(part,()=>0);
 expect(selected).toHaveLength(2);expect(new Set(selected).size).toBe(2);expect(selected.every(id=>ids.includes(id))).toBe(true);
 expect(selected).not.toEqual(ids.slice(0,2));
});
