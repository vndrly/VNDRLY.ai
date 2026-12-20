import {it,expect,vi} from "vitest";
import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import CompanyTrainingAssessments from "./company-training-assessments";

const mocks=vi.hoisted(()=>({save:vi.fn().mockResolvedValue({})}));
vi.mock("./repository-client",()=>({useRepository:()=>({save:mocks.save,data:{
 canManageTraining:true,canAssessTraining:true,options:{people:[]},augmentations:[],
 courses:[{id:"course",title:"Safety course",kind:"training"}],
 certificationOptions:[{id:"cert",title:"Safety certification",kind:"bundle"}],
}})}));

it.each([["course","course"],["cert","certification"]])("creates a company test-bank augmentation for a fresh %s",async(baseId,targetKind)=>{
 mocks.save.mockClear();render(<CompanyTrainingAssessments/>);
 fireEvent.click(screen.getByRole("button",{name:"Test Bank Creator"}));
 expect(screen.getByRole("option",{name:"Safety course"})).toBeTruthy();
 expect(screen.getByRole("option",{name:"Safety certification"})).toBeTruthy();
 fireEvent.change(screen.getByLabelText("Course or certification"),{target:{value:baseId}});
 fireEvent.change(screen.getByLabelText("Company assessment title"),{target:{value:"Company safety test"}});
 fireEvent.click(screen.getByText("Add true/false question"));
 fireEvent.change(screen.getByLabelText("Question 1 text"),{target:{value:"Stop work when unsafe?"}});
 fireEvent.change(screen.getByLabelText("Question 1 correct answer"),{target:{value:"0"}});
 fireEvent.click(screen.getByRole("button",{name:"Save company test bank"}));
 await waitFor(()=>expect(mocks.save).toHaveBeenCalledOnce());
 expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({action:"augment",version:null,
  payload:expect.objectContaining({baseItemId:baseId,targetKind,required:true,
   requirements:[expect.objectContaining({kind:"quiz",title:"Company safety test",questions:[expect.objectContaining({prompt:"Stop work when unsafe?",options:["True","False"],correctIndex:0})]})]})}));
});
