import { z } from "zod/v4";

export const AugmentationRequirementSchema = z.object({
  id: z.uuid(),
  title: z.string().trim().min(1).max(160),
  kind: z.enum(["acknowledge", "video", "supervisor", "practical", "quiz"]),
  documentId: z.uuid().optional(),
  fileId: z.uuid().optional(),
  targetId:z.string().min(1).max(100).optional(),
  fileName:z.string().max(500).optional(),
  contentType:z.string().max(200).optional(),
  assessorUserIds: z.array(z.number().int().positive()).max(100).default([]),
  passingScore: z.number().int().min(1).max(100).default(80),
  questionCount:z.number().int().min(1).max(100).optional(),
  allowNotApplicable:z.boolean().default(false),
  criteria:z.array(z.object({id:z.uuid(),label:z.string().trim().min(1).max(1000)})).max(100).default([]),
  questions: z.array(z.object({
    id: z.uuid(), prompt: z.string().trim().min(1).max(2000),
    options: z.array(z.string().trim().min(1).max(1000)).min(2).max(8),
    correctIndex: z.number().int().min(0),
  }).refine(q => q.correctIndex < q.options.length, "Choose a valid correct answer")).max(100).default([]),
}).superRefine((r,ctx) => {
  if (["acknowledge","video"].includes(r.kind) && !r.documentId)
    ctx.addIssue({code:"custom",message:"Choose or upload material for this part"});
  if(r.questionCount&&r.questionCount>r.questions.length)ctx.addIssue({code:"custom",message:"Questions per assessment cannot exceed the bank size"});
  if (r.kind === "quiz" && !r.questions.length)
    ctx.addIssue({code:"custom",message:"Add at least one assessment question"});
});
export const AugmentationRequirementsSchema = z.array(AugmentationRequirementSchema).max(100)
  .refine(parts => new Set(parts.map(p=>p.id)).size === parts.length, "Required part IDs must be unique");
export type AugmentationRequirement = z.infer<typeof AugmentationRequirementSchema>;
export function gradeAugmentationAssessment(part: AugmentationRequirement, answers: number[]) {
  if (part.kind !== "quiz" || answers.length !== part.questions.length ||
    answers.some((answer,i)=>!Number.isInteger(answer)||answer<0||answer>=part.questions[i].options.length))
    throw new Error("Answer every assessment question");
  const correct = part.questions.filter((q,i)=>q.correctIndex===answers[i]).length;
  const score = Math.round(correct / part.questions.length * 100);
  return {score,passed:score>=part.passingScore};
}

export const SupervisorItemResultSchema=z.object({criterionId:z.uuid(),complete:z.boolean(),notes:z.string().trim().max(4000),notApplicable:z.boolean().default(false)});
export function supervisorItemResults(part:AugmentationRequirement,input:unknown,outcome:"pass"|"fail"|"reassess"|"in_progress"){
 const results=z.array(SupervisorItemResultSchema).max(100).parse(input??[]);
 const criteria=part.criteria??[];
 if(results.length!==criteria.length||new Set(results.map(item=>item.criterionId)).size!==criteria.length||results.some(item=>!criteria.some(criterion=>criterion.id===item.criterionId)))throw new Error("Record each assessment item once");
 if(results.some(item=>item.notApplicable&&(!part.allowNotApplicable||!item.notes.trim())))throw new Error("Not applicable requires creator permission and a recorded reason");
 if(outcome==="pass"&&criteria.length&&results.some(item=>(!item.complete&&!item.notApplicable)||!item.notes.trim()))throw new Error("Complete every assessment item and record its skill assessment before passing");
 return criteria.map(criterion=>({...results.find(item=>item.criterionId===criterion.id)!,label:criterion.label}));
}

export type AssessmentState="awaiting_assessment"|"in_progress"|"needs_reassessment"|"complete";
export function assessmentProgress(part:AugmentationRequirement,result?:{outcome?:string;itemResults?:unknown;createdAt?:string;assessedAt?:string},cycleStart?:string){
 if(!result||cycleStart&&Date.parse(result.assessedAt??result.createdAt??"")<Date.parse(cycleStart))return {state:"awaiting_assessment" as AssessmentState,completed:0,total:part.criteria.length||1,percent:0};
 let items:z.infer<typeof SupervisorItemResultSchema>[]=[];try{items=z.array(SupervisorItemResultSchema).parse(result.itemResults??[]);}catch{}
 const completed=part.criteria.length?part.criteria.filter(criterion=>items.some(item=>item.criterionId===criterion.id&&(item.complete||part.allowNotApplicable&&item.notApplicable)&&!!item.notes.trim())).length:result.outcome==="pass"?1:0;
 const total=part.criteria.length||1;
 const state:AssessmentState=result.outcome==="pass"&&completed===total?"complete":["fail","reassess"].includes(result.outcome??"")?"needs_reassessment":"in_progress";
 return {state,completed,total,percent:Math.round(100*completed/total)};
}
