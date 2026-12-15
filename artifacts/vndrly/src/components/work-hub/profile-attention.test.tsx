import {cleanup,render,screen,waitFor} from "@testing-library/react";
import {afterEach,it,expect,vi} from "vitest";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
const mock=vi.hoisted(()=>({accepted:[] as {document:string;version:string}[]}));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{userId:7}})}));
vi.mock("@/components/gate-profile-chrome",()=>({profileRequest:()=>Promise.resolve({versions:{eula:"1",privacy:"1",terms:"1"},accepted:mock.accepted})}));
import {PlatformAgreementsButton} from "./profile-attention";
afterEach(()=>{cleanup();mock.accepted=[];});
function mount(){render(<QueryClientProvider client={new QueryClient()}><PlatformAgreementsButton open={false} onClick={()=>{}}/></QueryClientProvider>);}
it("draws attention when a required current agreement has not been accepted",async()=>{
 mock.accepted=[{document:"eula",version:"old"}];mount();
 const button=screen.getByRole("button",{name:"Platform Agreements and Settings"});
 await waitFor(()=>expect(button.title).toContain("need acceptance"));
 expect(button.parentElement?.className).toContain("profile-attention-pulse");
});
it("does not pulse when all required current agreements are accepted",async()=>{
 mock.accepted=["eula","privacy","terms"].map(document=>({document,version:"1"}));mount();
 const button=screen.getByRole("button",{name:"Platform Agreements and Settings"});
 await waitFor(()=>expect(button.title).toBe("Platform Agreements and Settings"));
 expect(button.parentElement?.className).not.toContain("profile-attention-pulse");
});
