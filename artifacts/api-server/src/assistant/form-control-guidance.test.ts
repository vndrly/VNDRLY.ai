import {expect,it} from "vitest";
import {toolsForRealtime} from "./tool-packs";
import {buildSystemPrompt} from "./prompts/system";
it("instructs actual model tools to review and recover registered site and poll form actions",()=>{
 const tools=toolsForRealtime({role:"partner",membershipRole:"admin",path:"/mapping"});
 const focus=tools.find(t=>t.name==="focus_control")!;
 expect(focus.description).toContain("registered web form");
 expect(focus.description).toContain("recover");
 expect(focus.description).not.toContain("staff-profile-save control only");
 const prompt=buildSystemPrompt({user:{userId:1,role:"partner",partnerId:1,membershipRole:"admin",displayName:"Synthetic",preferredLanguage:"en"},docs:[],onboarding:{active:false,orgType:"partner",currentStep:null,completedSteps:[],skippedSteps:[]},pageContext:{path:"/mapping",page:{path:"/mapping",pageControls:[{id:"button-submit-site",label:"Save site",kind:"button",saves:true,options:["review","cancel"]}]}}});
 expect(prompt).toContain("registered web form");
 expect(prompt).toContain("recover");
});
