import {it,expect} from "vitest";
import {AugmentationRequirementSchema} from "@workspace/api-zod/augmentation";
import {augmentationRequirementRevision,publicAugmentationData} from "./augmentation-requirements";
it("redacts answer keys for learners while preserving revision and question choices",()=>{
  const part=AugmentationRequirementSchema.parse({id:"00000000-0000-4000-8000-000000000001",title:"Assessment",kind:"quiz",questions:[{id:"00000000-0000-4000-8000-000000000002",prompt:"Question",options:["A","B"],correctIndex:1}]});
  const learner=publicAugmentationData({requirements:[part]},false);
  expect(learner.requirements[0].questions[0]).not.toHaveProperty("correctIndex");
  expect(learner.requirements[0].questions[0].options).toEqual(["A","B"]);
  expect(learner.requirements[0].revision).toBe(augmentationRequirementRevision(part));
  expect(publicAugmentationData({requirements:[part]},true).requirements[0].questions[0].correctIndex).toBe(1);
  expect(augmentationRequirementRevision({...part,passingScore:90})).not.toBe(augmentationRequirementRevision(part));
});
