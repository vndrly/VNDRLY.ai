import {expect,it,vi} from "vitest";
import {launchWorkflowOperation} from "./launch-workflow-operation";
vi.mock("@/components/guidance-surface",()=>({selectGuidance:vi.fn()}));
it("hands the real selected operation and required fields to V while preserving explicit confirmation",()=>{
 let prompt="";window.addEventListener("vndrly-guidance-askv",event=>{prompt=(event as CustomEvent).detail.workflowPrompt;},{once:true});
 launchWorkflowOperation({id:"operation:manage_task:create",toolName:"manage_task",action:"create",title:"Create task",description:"Create work",keywords:[],category:"Work Hub",access:"account",packs:["tasks"],requiredFields:["title","assignee"],confirmation:true,mutating:true},"launch-test");
 expect(prompt).toContain("manage_task with action create");expect(prompt).toContain("title, assignee");expect(prompt).toContain("explicit confirmation");expect(prompt).toContain("verify the saved result");
});
