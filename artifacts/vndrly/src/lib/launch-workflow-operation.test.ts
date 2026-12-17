import {expect,it,vi} from "vitest";
import {launchWorkflowOperation,workflowOperationGuide} from "./launch-workflow-operation";
vi.mock("@/components/guidance-surface",()=>({selectGuidance:vi.fn()}));
it("hands the real selected operation and required fields to V while preserving explicit confirmation",()=>{
 let prompt="";window.addEventListener("vndrly-guidance-askv",event=>{prompt=(event as CustomEvent).detail.workflowPrompt;},{once:true});
 launchWorkflowOperation({id:"operation:manage_task:create",toolName:"manage_task",action:"create",title:"Create task",description:"Create work",keywords:[],category:"Work Hub",access:"account",packs:["tasks"],requiredFields:["title","assignee"],confirmation:true,mutating:true},"launch-test");
 expect(prompt).toContain("manage_task with action create");expect(prompt).toContain("title, assignee");expect(prompt).toContain("explicit confirmation");expect(prompt).toContain("verify the saved result");
});

it("uses the updated workflow definition for both Next Steps and the Ask V handoff",()=>{
 const operation={id:"operation:operate_equipment:connect",toolName:"operate_equipment",action:"connect",title:"Connect equipment",description:"Connect a saved record",keywords:[],category:"Equipment & Tracking",access:"account" as const,packs:["assets"],requiredFields:["assetId","parentAssetId"],confirmation:true,mutating:true,destination:"/equipment-tracking",steps:["Read the selected record.","Review the parent equipment.","Confirm before saving.","Verify saved connection."]};
 expect(workflowOperationGuide(operation)).toMatchObject({id:operation.id,kind:"card-guide",steps:operation.steps,action:{href:"/equipment-tracking"}});
 let prompt="";window.addEventListener("vndrly-guidance-askv",event=>{prompt=(event as CustomEvent).detail.workflowPrompt;},{once:true});launchWorkflowOperation(operation,"updated-guide");
 for(const step of operation.steps)expect(prompt).toContain(step);
 expect(prompt).toContain("/equipment-tracking");expect(prompt).toContain("operate_equipment with action connect");
 expect(workflowOperationGuide({...operation,destination:undefined})).toBeNull();
});
