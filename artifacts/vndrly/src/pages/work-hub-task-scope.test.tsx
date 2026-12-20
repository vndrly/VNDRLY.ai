import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {cleanup,render,screen} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {AdminTasksCrewsPage} from "./work-hub";

const env=vi.hoisted(()=>({path:"/work-hub/tasks",request:vi.fn()}));
vi.mock("wouter",()=>({useLocation:()=>[env.path,vi.fn()],useSearch:()=>"",Redirect:()=>null}));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{userId:7,role:"vendor",vendorId:1054,partnerId:null,membershipRole:"admin",availableMemberships:[{id:1,role:"admin"}],activeMembershipId:1}})}));
vi.mock("@/lib/work-hub-client",async original=>({...await original<any>(),workHubRequest:env.request}));
vi.mock("@/components/work-hub/library/assigned-cards",()=>({default:()=> <div>My training assignments</div>}));
vi.mock("@/components/work-hub/form-campaigns",()=>({default:({management}:any)=><div>{management?"Campaign management":"My campaign assignments"}</div>}));
vi.mock("@/components/implementation-a/client",()=>({implementationARequest:async()=>({sponsorships:[]})}));
afterEach(cleanup);
function mount(path:string,readAdmin:()=>any=()=>({checklists:[],forms:[],announcements:[],approvals:[]})){
 env.path=path;
 env.request.mockReset().mockImplementation(async (url:string)=>{
  if(url==="/tasks")return [{id:"mine",title:"My task",assigneeUserId:7,status:"open",priority:"normal",version:1},{id:"other",title:"Another employee task",assigneeUserId:8,status:"open",priority:"normal",version:1},{id:"unassigned",title:"Unassigned office task",assigneeUserId:null,status:"open",priority:"normal",version:1}];
  if(url.startsWith("/gate-task-hopper/options"))return {gates:[],people:[],canManage:true,canComplete:true};
  if(url.startsWith("/gate-task-hopper"))return {tasks:[],total:0,nextBefore:null};
  if(url==="/required-actions")return {checklists:[],forms:[],approvals:[]};
  if(url==="/admin/checklists")return readAdmin();
  return [];
 });
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><AdminTasksCrewsPage/></QueryClientProvider>);
}
it("shows only the administrator's own tasks on Tasks & Crews",async()=>{
 mount("/admin/tasks-crews");
 expect(await screen.findByText("My task")).toBeTruthy();
 expect(screen.queryByText("Another employee task")).toBeNull();
 expect(screen.queryByText("Unassigned office task")).toBeNull();
 expect(screen.queryByText("My training assignments")).toBeNull();
 expect(screen.queryByRole("region",{name:"Unassigned Task Hopper"})).toBeNull();
 expect(screen.queryByText("Assign task")).toBeNull();
 expect(screen.queryByRole("button",{name:"Create checklist"})).toBeNull();
 expect(screen.queryByText("Campaign management")).toBeNull();

});
it("keeps checklist editing off Tasks & Crews",async()=>{
 mount("/admin/tasks-crews");
 expect(screen.queryByText("Another employee task")).toBeNull();
 expect(screen.getByRole("region",{name:"Tasks"})).toBeTruthy();
 expect(screen.queryByRole("region",{name:"Current work crews"})).toBeNull();
 expect(screen.queryByRole("button",{name:"Modify"})).toBeNull();
 expect(screen.queryByText("My Checklists")).toBeNull();
 expect(env.request.mock.calls.some(([url])=>url==="/required-actions")).toBe(false);
});
