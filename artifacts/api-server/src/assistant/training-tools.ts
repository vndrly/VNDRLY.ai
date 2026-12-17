import {z} from "zod/v4";
import {LibraryAudienceSchema} from "@workspace/api-zod";
import {CatalogCredentialEditSchema} from "@workspace/api-zod/catalog-profile";
import type {Anthropic} from "@workspace/integrations-anthropic-ai/sdk";
import type {WorkHubToolRequest} from "./work-hub-tool-runtime";
const target=z.string().trim().min(1).max(200).regex(/^[a-zA-Z0-9_-]+$/);
const query=z.object({action:z.enum(["catalog","state","course","instruction","exam","requests","credentials"]),targetId:target.optional()}).strict();
const request=z.object({targetId:target}).strict();
const assign=z.object({targetId:target,audience:LibraryAudienceSchema}).strict();
const review=z.object({requestId:z.uuid(),action:z.enum(["approve","decline"]),reason:z.string().max(2000).optional()}).strict();
const credential=z.object({targetId:target,action:z.enum(["update","hide"]),payload:z.object({certNumber:z.string().trim().max(200),awardedAt:z.iso.date().nullable(),expiresAt:z.iso.date().nullable()}).strict().optional()}).strict();
const learning=z.object({targetId:target,action:z.enum(["start","visit","review","practice","answer","submit"]),sessionId:target.optional(),attemptId:z.uuid().optional(),questionId:target.optional(),option:z.number().int().nonnegative().optional(),text:z.string().trim().min(1).max(10000).optional()}).strict();
const instruction=learning.extend({action:z.enum(["start","visit","review","practice","answer"])});
const examination=learning.extend({action:z.enum(["start","answer","submit"])});
const definitions=[
 ["query_training_catalog",false,false,query,"Read the VNDRLY/U catalog, your saved enrollment/progress state, exact course, instruction, exam eligibility, pending company requests or personal credentials. Use catalog IDs from returned records. Exam reads never mean the learner passed. requests requires organization admin access on the canonical server."],
 ["request_catalog_training",true,false,request,"Request one exact VNDRLY/U course or certification for the current user after explicit confirmation. Never enroll or complete someone by inference; read query_training_catalog state afterward."],
 ["assign_catalog_training",true,true,assign,"After reading the catalog and get_library_options, confirm the exact course/certification and eligible audience before assigning VNDRLY/U training. Use current userIds/groupIds, not invented people or broad inferred audiences. Reading or assigning does not complete training; verify saved assignment state afterward."],
 ["review_catalog_training_request",true,true,review,"Review an exact pending VNDRLY/U request after reading current requests and explicit user confirmation. Approve enrolls the requesting user; decline records the actual reason. Verify the request status afterward."],
 ["record_course_instruction",true,false,instruction,"Record only the current learner's explicitly requested course instruction action after confirmation. action:start/visit/review/practice/answer; use exact sessionId and questionId from instruction reads. practice requires the learner's text and answer requires their chosen option. Never invent practice, answers or review acknowledgements and never claim completion without the canonical saved progress."],
 ["record_certification_exam",true,false,examination,"Record the current learner's explicit examination start, chosen answer or submit after confirmation. Read the exact exam first; answer/submit require its current attemptId and answer requires the actual questionId and user-chosen option. Never select answers, fabricate passing scores or bypass prerequisites. Verify the saved examination result."],
 ["manage_catalog_credential",true,false,credential,"Update the current user's recorded credential number and dates, or hide an exact existing credential, after explicit confirmation. Use actual evidence/user-supplied values; never certify training completion or fabricate a credential. Read personal credentials after saving. action:update requires payload; hide keeps the retained history."],
] as const;
export const TRAINING_TOOL_ENTRIES=definitions.map(([name,mutating,companyAdminOnly,input,description])=>({tool:{name,description,input_schema:z.toJSONSchema(input,{io:"input"}) as Anthropic.Tool["input_schema"]},family:"tasks" as const,mutating,companyAdminOnly}));
export const TRAINING_TOOL_NAMES=new Set<string>(TRAINING_TOOL_ENTRIES.map(entry=>entry.tool.name));
export function trainingToolRequest(name:string,input:Record<string,unknown>):WorkHubToolRequest|null {
 if(!TRAINING_TOOL_NAMES.has(name))return null;
 input=Object.fromEntries(Object.entries(input).filter(([key,value])=>value!==null && !["confirmed","idempotencyKey","voiceSessionId","confirmationPhrase","confirmationEventId"].includes(key)));
 try {
  if(name==="query_training_catalog"){
   const data=query.parse(input),base="/work-hub/catalog";
   const paths:Record<string,string>={catalog:base,state:base+"/training/state",requests:base+"/training/requests",credentials:"/work-hub/library/personal-energy-safety-credentials"};
   if(Object.hasOwn(paths,data.action)){if(data.targetId)throw Error();return {method:"GET",path:paths[data.action],body:{}};}
   if(!data.targetId)throw Error();
   const path=data.action==="exam"?`${base}/programs/${data.targetId}/exam`:`${base}/courses/${data.targetId}${data.action==="instruction"?"/instruction":""}`;
   return {method:"GET",path,body:{}};
  }
  if(name==="request_catalog_training")return {method:"POST",path:"/work-hub/catalog/training/requests",body:request.parse(input)};
  if(name==="assign_catalog_training")return {method:"POST",path:"/work-hub/catalog/training/assign",body:assign.parse(input)};
  if(name==="review_catalog_training_request"){const {requestId,...body}=review.parse(input);return {method:"POST",path:`/work-hub/catalog/training/requests/${requestId}`,body};}
  if(name==="record_course_instruction"||name==="record_certification_exam"){
   const {targetId,...data}=learning.parse(input),exam=name==="record_certification_exam";
   let body:Record<string,unknown>;
   if(data.action==="start")body={action:"start"};
   else if(exam){
    if(!data.attemptId||!["answer","submit"].includes(data.action))throw Error();
    body={action:data.action,attemptId:data.attemptId};
    if(data.action==="answer"){if(!data.questionId||data.option===undefined)throw Error();Object.assign(body,{questionId:data.questionId,option:data.option});}
   }else{
    if(!data.sessionId||!["visit","review","practice","answer"].includes(data.action))throw Error();
    body={action:data.action,sessionId:data.sessionId};
    if(data.action==="practice"){if(!data.text)throw Error();body.text=data.text;}
    if(data.action==="answer"){if(!data.questionId||data.option===undefined)throw Error();Object.assign(body,{questionId:data.questionId,option:data.option});}
   }
   if(Object.keys(data).some(key=>!Object.hasOwn(body,key)))throw Error();
   return {method:"POST",path:exam?`/work-hub/catalog/programs/${targetId}/exam`:`/work-hub/catalog/courses/${targetId}/instruction`,body};
  }
  const {targetId,action,payload}=credential.parse(input);
  if(action==="hide"&&payload)throw Error();
  return {method:action==="hide"?"DELETE":"PATCH",path:`/work-hub/catalog/programs/${targetId}/credential`,body:action==="hide"?{}:CatalogCredentialEditSchema.parse(payload)};
 } catch {return {error:"Choose an exact current VNDRLY/U record and valid user-provided details. Nothing was saved."};}
}
