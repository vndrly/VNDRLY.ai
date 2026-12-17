import NativeWorkHubModule from "@/components/work-hub/NativeWorkHubModule";
import React,{useState} from "react";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
const env=vi.hoisted(()=>({module:"files",user:{id:1,vendorId:9} as {id:number;vendorId:number}|null,membership:1}));
vi.mock("expo-router",()=>({useLocalSearchParams:()=>({module:env.module}),Redirect:({href}:any)=><div data-testid="redirect">{href}</div>}));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:env.user,activeMembershipId:env.membership})}));
vi.mock("@/lib/api",()=>({apiFetch:()=>new Promise(()=>{})}));
vi.mock("@/components/GateWebPage",()=>({default:()=>{throw Error("No web embed for native replacement pages");}}));
vi.mock("@/components/AskVPttButton",()=>({default:()=>null}));
vi.mock("@/components/InPageHeader",()=>({default:({title}:any)=><h1>{title}</h1>}));
vi.mock("@/components/implementation-a/ManagedCrews",()=>({ManagedCrews:()=> <div>Native tasks and crews controls</div>}));
vi.mock("@/components/EquipmentWorkbench",()=>({default:()=> <button>Native equipment controls</button>}));
vi.mock("@/components/work-hub/NativeFileLibrary",()=>({default:()=>{const[value,setValue]=useState("");return <input aria-label="Native file search" value={value} onChange={e=>setValue(e.target.value)}/>;}}));
import WorkHubModuleScreen from "../work-hub/[module]";
const client=()=>new QueryClient({defaultOptions:{queries:{retry:false}}});
const page=(cache:QueryClient)=><QueryClientProvider client={cache}>{["files","files-notes"].includes(env.module)?<NativeWorkHubModule module="files"/>:<WorkHubModuleScreen/>}</QueryClientProvider>;
beforeEach(()=>{env.module="files";env.user={id:1,vendorId:9};env.membership=1;});afterEach(cleanup);
it.each([["files","File Library"],["files-notes","File Library"],["assets","Equipment & Tracking"]])("paints %s with native feature controls before requests finish",(module,title)=>{env.module=module;render(page(client()));expect(screen.getByRole("heading",{name:title})).toBeTruthy();expect(screen.queryByText(/Loading|Unavailable/)).toBeNull();if(module==="assets")expect(screen.getByRole("button",{name:"Native equipment controls"})).toBeTruthy();});
it.each(["membership","user"])("clears private native input state on a %s switch",change=>{const cache=client(),view=render(page(cache));fireEvent.change(screen.getByLabelText("Native file search"),{target:{value:"private query"}});if(change==="membership")env.membership=2;else env.user={id:2,vendorId:10};view.rerender(page(cache));expect((screen.getByLabelText("Native file search") as HTMLInputElement).value).toBe("");});
it("removes native private content immediately on logout",()=>{const cache=client(),view=render(page(cache));env.user=null;view.rerender(page(cache));expect(screen.queryByLabelText("Native file search")).toBeNull();});

it("redirects the retired crew route to company administration",()=>{env.module="managed-crews";render(page(client()));expect(screen.getByTestId("redirect").textContent).toBe("/admin/tasks-crews");expect(screen.queryByText("Native tasks and crews controls")).toBeNull();});

it.each(["files","files-notes"])("routes retired %s into the Work Hub Comms file panel",module=>{env.module=module;render(<WorkHubModuleScreen/>);expect(screen.getByTestId("redirect").textContent).toBe("/work-hub?view=files");});