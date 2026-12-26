import {it,expect,vi} from "vitest";
import {render,screen,fireEvent,within} from "@testing-library/react";
import {VendorAugmented} from "./repository-certifications";
const mocks=vi.hoisted(()=>({data:{canManageTraining:true,canAssessTraining:true,options:{people:[{userId:7,name:"Employee Seven"}]},courses:[{id:"safety-course",title:"Safety course",kind:"training"}],creators:[],augmentations:[
{id:"course",createdAt:"2026-12-20",data:{targetKind:"course",title:"Augmented safety course",requirements:[]}},
{id:"cert",createdAt:"2026-12-20",data:{targetKind:"certification",userIds:[7],baseItemId:"safety-course",title:"Company safety certification",requirements:[{id:"practical",title:"Observed rescue",kind:"practical"}]}}
]}}));
vi.mock("./repository-client",()=>({useRepository:()=>({data:mocks.data})}));
vi.mock("./augmentation-form",()=>({default:()=>null}));
vi.mock("./augmentation-completion",()=>({default:({augmentation}:any)=><span>{augmentation.data.requirements.map((part:any)=>part.title).join(", ")}</span>}));
it("replaces personal progress with the selected augmentation list and exposes practicals",async()=>{
 render(<VendorAugmented/>);
 expect(screen.queryByRole("button",{name:"Assessment Creator"})).toBeNull();
 const courseList=screen.getByRole("region",{name:"Augmented courses"});
 expect(within(courseList).getByText("Augmented safety course")).toBeTruthy();
 expect(within(courseList).queryByText("Company safety certification")).toBeNull();
 expect(screen.queryByText("My training and certifications")).toBeNull();
 fireEvent.click(screen.getByRole("tab",{name:"Augment cert"}));
 const certList=screen.getByRole("region",{name:"Augmented certifications"});
 expect(within(certList).getByText("Company safety certification")).toBeTruthy();
 expect(within(certList).queryByText("Augmented safety course")).toBeNull();
 fireEvent.click(screen.getByRole("tab",{name:"Assessments/Practicals"}));
 expect(await screen.findByRole("button",{name:"Assessment Creator"})).toBeTruthy();
 expect(screen.queryByRole("region",{name:"Augmented courses"})).toBeNull();
 fireEvent.change(screen.getByLabelText("Employee being assessed"),{target:{value:"7"}});
 expect(within(screen.getByRole("region",{name:"Assessments and practicals"})).getByText("Observed rescue")).toBeTruthy();
 expect(within(screen.getByRole("region",{name:"Assessments and practicals"})).getByRole("heading",{name:"Safety course"})).toBeTruthy();
 expect(screen.getByText("1 courses requiring assessments / practicals")).toBeTruthy();
});
