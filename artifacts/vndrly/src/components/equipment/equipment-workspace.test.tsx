import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {afterEach,expect,it,vi} from "vitest";
import {EquipmentWorkspace} from "./equipment-workspace";
import {equipmentFixture} from "./fixture.test-data";
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{userId:7,vendorId:1,activeMembershipId:1}})}));
vi.mock("./client",()=>({equipmentRequest:vi.fn(async()=>({equipment:[{...equipmentFixture,profile:{...equipmentFixture.profile,photoUrls:["/equipment-photo.jpg"]}}],capabilities:{canManage:true}})),equipmentPhoto:(url:string)=>url}));
vi.mock("./equipment-form",()=>({EquipmentForm:()=>null}));
afterEach(cleanup);
it("renders equipment summaries without mounting hidden photos and mounts them when opened",async()=>{
 const view=render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><EquipmentWorkspace/></QueryClientProvider>);
 expect(await screen.findByText("Gate trailer")).toBeTruthy();
 expect(view.container.querySelectorAll("img")).toHaveLength(0);
 const record=view.container.querySelector("details.equipment-record") as HTMLDetailsElement;
 record.open=true;
 fireEvent(record,new Event("toggle"));
 expect(screen.getByRole("img",{name:"Gate trailer"}).getAttribute("src")).toBe("/equipment-photo.jpg");
});
