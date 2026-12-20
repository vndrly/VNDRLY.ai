import {it,expect,vi} from "vitest";
import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import AugmentationCompletion from "./augmentation-completion";
const mocks=vi.hoisted(()=>({save:vi.fn().mockResolvedValue({})}));
vi.mock("./repository-client",()=>({useRepository:()=>({user:{userId:1},save:mocks.save,data:{canAssessTraining:true,options:{people:[{userId:2,name:"Employee"}]},augmentationResults:[]}})}));
vi.mock("./course-video-player",()=>({default:()=>null}));
vi.mock("./files",()=>({WorkHubFiles:()=>null}));
it("turns creator lines into individual completion and skill-note entries",async()=>{
 render(<AugmentationCompletion mode="assessor" augmentation={{id:"a",createdBy:1,createdAt:"",updatedAt:"",data:{userIds:[2],requirements:[{id:"p",title:"Skills",kind:"supervisor",revision:"r",criteria:[{id:"one",label:"Inspect equipment"},{id:"two",label:"Safe shutdown"}]}]}}}/>);
 fireEvent.click(screen.getByText(/Skills ·/));
 fireEvent.change(screen.getByLabelText("Employee"),{target:{value:"2"}});
 for(const label of ["Inspect equipment","Safe shutdown"]){fireEvent.click(screen.getByLabelText(`Completed: ${label}`));fireEvent.change(screen.getByLabelText(`Skill assessment: ${label}`),{target:{value:`Observed ${label}`}});}
 fireEvent.change(screen.getByLabelText("Result"),{target:{value:"pass"}});
 fireEvent.click(screen.getByText("Record assessment result"));
 await waitFor(()=>expect(mocks.save).toHaveBeenCalledOnce());
 expect(mocks.save.mock.calls[0][0].payload.itemResults).toEqual([{criterionId:"one",complete:true,notes:"Observed Inspect equipment",notApplicable:false},{criterionId:"two",complete:true,notes:"Observed Safe shutdown",notApplicable:false}]);
});
