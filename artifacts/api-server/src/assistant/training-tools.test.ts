import {expect,it} from "vitest";
import {trainingToolRequest,TRAINING_TOOL_NAMES} from "./training-tools";
import {resolveExecutableWorkHubToolRequest} from "./work-hub-tool-runtime";
import {toolsForRealtime} from "./tool-packs";
const session={userId:1,role:"vendor",membershipRole:"admin"};
it("reads actual product catalog, course, saved state and eligible options",()=>{
 for(const [action,path] of [["catalog","/work-hub/catalog"],["state","/work-hub/catalog/training/state"],["requests","/work-hub/catalog/training/requests"],["credentials","/work-hub/library/personal-energy-safety-credentials"]])expect(trainingToolRequest("query_training_catalog",{action})).toMatchObject({method:"GET",path});
 expect(trainingToolRequest("query_training_catalog",{action:"instruction",targetId:"course-1"})).toMatchObject({path:"/work-hub/catalog/courses/course-1/instruction"});
 expect(trainingToolRequest("query_training_catalog",{action:"exam",targetId:"VUC003"})).toMatchObject({path:"/work-hub/catalog/programs/VUC003/exam"});
 expect(trainingToolRequest("query_training_catalog",{action:"course",targetId:"../other"})).toHaveProperty("error");
});
it("requires exact confirmation and current authority before assigning or changing training",()=>{
 const input={targetId:"VUC003",audience:{mode:"selected",userIds:[2],groupIds:[]}};
 expect(resolveExecutableWorkHubToolRequest("assign_catalog_training",input,false,session)).toMatchObject({requiresConfirmation:true});
 expect(resolveExecutableWorkHubToolRequest("assign_catalog_training",input,true,session)).toMatchObject({method:"POST",path:"/work-hub/catalog/training/assign",body:input});
 expect(resolveExecutableWorkHubToolRequest("assign_catalog_training",input,true,{...session,membershipRole:"member"})).toHaveProperty("error");
 expect(trainingToolRequest("manage_catalog_credential",{targetId:"VUC003",action:"update",payload:{certNumber:"Provided",awardedAt:"2026-12-17",expiresAt:"2026-12-01"}})).toHaveProperty("error");
});
it("requires real learner choices and exact attempt/session IDs, without an automatic completion action",()=>{
 expect(trainingToolRequest("record_certification_exam",{targetId:"VUC003",action:"answer"})).toHaveProperty("error");
 expect(trainingToolRequest("record_course_instruction",{targetId:"course-1",action:"practice",sessionId:"session-1"})).toHaveProperty("error");
 expect(trainingToolRequest("record_course_instruction",{targetId:"course-1",action:"complete"})).toHaveProperty("error");
 expect(trainingToolRequest("record_course_instruction",{targetId:"course-1",action:"answer",sessionId:"session-1",questionId:"question-1",option:2})).toMatchObject({body:{action:"answer",sessionId:"session-1",questionId:"question-1",option:2}});
});
it("offers all training operations on both current product paths and through task selection",()=>{
 for(const args of [{path:"/vndrly-u"},{path:"/work-hub/library"},{path:"/workflows",workflow:"training" as const}])for(const name of TRAINING_TOOL_NAMES)expect(toolsForRealtime({...session,...args}).some(tool=>tool.name===name),name).toBe(true);
});

it("preserves server confirmation authority with native voice transport fields",()=>{
 const input={targetId:"VUC003",confirmed:true,idempotencyKey:"same-call",voiceSessionId:"voice-1"};
 expect(resolveExecutableWorkHubToolRequest("request_catalog_training",input,true,session)).toMatchObject({method:"POST",body:{targetId:"VUC003"}});
 expect(resolveExecutableWorkHubToolRequest("request_catalog_training",input,false,session)).toMatchObject({requiresConfirmation:true});
});
