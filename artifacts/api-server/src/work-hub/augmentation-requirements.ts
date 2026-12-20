import {createHash} from "node:crypto";
import {AugmentationRequirementSchema,type AugmentationRequirement} from "@workspace/api-zod/augmentation";

export function augmentationRequirementRevision(part:AugmentationRequirement) {
  const canonical=AugmentationRequirementSchema.parse(part);
  return createHash("sha256").update(JSON.stringify({...canonical,criteria:canonical.criteria?.length?canonical.criteria:undefined,allowNotApplicable:canonical.allowNotApplicable||undefined})).digest("hex");
}
export function publicAugmentationData(data:Record<string,any>,canManage:boolean) {
  return {...data,requirements:(data.requirements??[]).map((part:AugmentationRequirement)=>({...part,revision:augmentationRequirementRevision(part),questions:canManage?part.questions:part.questions.map(({correctIndex,...question})=>question)}))};
}
