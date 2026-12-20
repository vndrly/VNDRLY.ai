import {beforeEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import AugmentationForm from "./augmentation-form";
const mocks=vi.hoisted(()=>({save:vi.fn().mockResolvedValue({})}));
vi.mock("./repository-client",()=>({useRepository:()=>({save:mocks.save,pending:false,data:{courses:[{id:"00000000-0000-4000-8000-000000000001",title:"Gatekeeping",kind:"training"},{id:"00000000-0000-4000-8000-000000000003",title:"Site Safety Certification",kind:"bundle"}],options:{people:[{userId:8,name:"Supervisor"}]}}})}));
vi.mock("./repository-audience",()=>({emptyAudience:{userIds:[9]},RepositoryAudience:()=>null}));
vi.mock("./files",()=>({WorkHubFiles:({onSelectDocument}:any)=><button type="button" onClick={()=>onSelectDocument({id:"00000000-0000-4000-8000-000000000002",data:{name:"Site study guide"}})}>Select guide</button>}));
beforeEach(()=>{mocks.save.mockClear();vi.spyOn(window,"confirm").mockReturnValue(true);});
it("keeps Assessment Creator out of the course augmentation card",()=>{
 render(<AugmentationForm onClose={()=>{}}/>);
 expect(screen.queryByRole("button",{name:"Assessment Creator"})).toBeNull();
 expect(screen.queryByLabelText("Assessment title")).toBeNull();
 expect(screen.getByLabelText("Course",{exact:true})).toBeTruthy();
});
it("saves course materials without assignments or a renewal field",async()=>{
 render(<AugmentationForm onClose={()=>{}}/>);
 fireEvent.change(screen.getByLabelText("Course",{exact:true}),{target:{value:"00000000-0000-4000-8000-000000000001"}});
 fireEvent.click(screen.getByText("Choose from Library"));fireEvent.click(screen.getByText("Select guide"));
 fireEvent.click(screen.getByText("Save augmentation"));
 await waitFor(()=>expect(mocks.save).toHaveBeenCalledOnce());
 expect(mocks.save.mock.calls[0][0].payload.documentIds).toEqual(["00000000-0000-4000-8000-000000000002"]);
 expect(mocks.save.mock.calls[0][0].payload).not.toHaveProperty("audience");
 expect(screen.queryByLabelText("Renewal")).toBeNull();
});
