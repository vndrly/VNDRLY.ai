import {toolsForRealtime} from "./tool-packs";
import {describe,expect,it,vi} from "vitest";
import {STAFF_PROFILE_ARGUMENTS,staffProfileRequest} from "./staff-profile-tools";
import {chatGptActionTools,chatGptReadableTools} from "./chatgpt-tool-access";
import {validateChatGptActionInput,sanitizeChatGptActionInput} from "./chatgpt-write-capabilities";
import {bindWorkHubToolScope,resolveExecutableWorkHubToolRequest} from "./work-hub-tool-runtime";
import {fleetInventoryOperationId} from "./fleet-inventory-tools";
import {runBoundTypedAskVTool} from "./askv-pending-confirmation";
vi.mock("./askv-idempotency",async()=>({...await vi.importActual("./askv-idempotency"),runPersistentAskVMutation:async(_scope:unknown,execute:()=>Promise<string>)=>({hit:false,value:await execute()})}));
const session={userId:17,role:"vendor",vendorId:4,membershipRole:"admin",activeMembershipId:8,sv:1};
const input={profileId:null,expectedFingerprint:"a".repeat(64),profile:{firstName:"Synthetic",lastName:"Worker",email:"worker@example.invalid",phone:null,jobTitle:"Gatekeeper",photoUrl:null,roles:["Gatekeeper"]},access:{operationalRoles:["gatekeeper"],siteLocationIds:[3]}};
describe("reviewed staff profile contract",()=>{
 it("does not widen any old write/read grants and requires both new consents",()=>{
  for(const scopes of [["workforce:write"],["invitations:write"],["staff_profiles:read"],["staff_profiles:write"]])expect(chatGptActionTools(session,scopes).map(t=>t.name)).not.toContain("save_staff_profile");
  expect(chatGptActionTools(session,["staff_profiles:read","staff_profiles:write"]).map(t=>t.name)).toEqual(["save_staff_profile"]);
  expect(chatGptReadableTools(session,["staff_profiles:read"]).map(t=>t.name)).toEqual(["query_staff_profiles"]);
  expect(chatGptActionTools({...session,role:"partner"},["staff_profiles:read","staff_profiles:write"])).toEqual([]);
 });
 it("rejects injected ownership, login flags, incomplete baseline and unspecified access",()=>{
  expect(()=>validateChatGptActionInput("save_staff_profile",input)).not.toThrow();
  for(const value of [{...input,owner:{id:99}},{...input,expectedFingerprint:""},{...input,profile:{...input.profile,password:"x"}},{...input,profileId:0}])expect(()=>STAFF_PROFILE_ARGUMENTS.parse(value)).toThrow();
  expect(bindWorkHubToolScope(input,session,"save_staff_profile")).toEqual(input);
  expect(sanitizeChatGptActionInput("save_staff_profile",{...input,operationId:"server-only",confirmed:true})).toEqual(input);
 });
 it("advertises actions on staff/Gate/workforce screens",()=>{
  for(const context of [{path:"/gate-map"},{path:"/vendor/field-employees"},{workflow:"workforce" as const},{workflow:"administration" as const}])expect(toolsForRealtime({role:"vendor",membershipRole:"admin",...context}).map(t=>t.name)).toEqual(expect.arrayContaining(["query_staff_profiles","save_staff_profile"]));
 });
 it("requires an explicit vendor target for platform administrators without fabricating membership",()=>{
  const admin={userId:17,role:"admin",sv:1};
  expect(resolveExecutableWorkHubToolRequest("save_staff_profile",{...input,idempotencyKey:"test"},true,admin)).toHaveProperty("error");
  expect(resolveExecutableWorkHubToolRequest("save_staff_profile",{...input,vendorId:4,idempotencyKey:"test"},true,admin)).toMatchObject({path:"/vendors/4/staff-profile-actions",body:{vendorId:4}});
 });
 it("keeps the exact original operation identity and current-company path",()=>{
  const raw={...input,idempotencyKey:"chatgpt:"+"b".repeat(64),confirmed:true};
  expect(staffProfileRequest("save_staff_profile",raw,4)).toEqual({method:"POST",path:"/vendors/4/staff-profile-actions",body:{...input,operationId:fleetInventoryOperationId(raw)}});
  expect(resolveExecutableWorkHubToolRequest("save_staff_profile",raw,false,session)).toHaveProperty("requiresConfirmation",true);
  expect(resolveExecutableWorkHubToolRequest("save_staff_profile",raw,true,{...session,activeMembershipId:undefined})).toHaveProperty("error");
 });
 it("prepares without saving and only executes the same reviewed profile after a later yes",async()=>{
  const execute=vi.fn(async(raw:unknown)=>JSON.stringify(resolveExecutableWorkHubToolRequest("save_staff_profile",raw,true,session)));
  const action={name:"save_staff_profile",input,session,conversationId:983171,turnId:1,contextKey:"/gate-map/staff",phrase:"Create this exact synthetic staff profile",execute};
  expect(JSON.parse(await runBoundTypedAskVTool(action)).requiresConfirmation).toBe(true);expect(execute).not.toHaveBeenCalled();
  expect(JSON.parse(await runBoundTypedAskVTool({...action,turnId:2,phrase:"yes"}))).toMatchObject({method:"POST",body:{...input,operationId:expect.any(String)}});
  expect(execute).toHaveBeenCalledOnce();
 });
});

describe('server-owned staff baseline in typed model review',()=>{
 it('binds a model-miscopied fingerprint to the actual read in the same actor/company/screen/conversation',async()=>{
  const scope={session,conversationId:983172,turnId:1,contextKey:'/staff',phrase:'Create profile'};
  await runBoundTypedAskVTool({...scope,name:'query_staff_profiles',input:{profileId:null},execute:async()=>JSON.stringify({ok:true,profileId:null,vendorId:4,fingerprint:input.expectedFingerprint})});
  const wrong={...input,expectedFingerprint:input.expectedFingerprint+'5e'};
  const execute=vi.fn(async(raw:unknown)=>JSON.stringify(raw));
  const preview=JSON.parse(await runBoundTypedAskVTool({...scope,name:'save_staff_profile',input:wrong,execute}));
  expect(preview.arguments.expectedFingerprint).toBe(input.expectedFingerprint);expect(execute).not.toHaveBeenCalled();
  const saved=JSON.parse(await runBoundTypedAskVTool({...scope,name:'save_staff_profile',input:wrong,execute,turnId:2,phrase:'Confirm'}));
  expect(saved.expectedFingerprint).toBe(input.expectedFingerprint);expect(execute).toHaveBeenCalledOnce();
 });
 it('never refreshes the reviewed baseline on Confirm and still requires a new review for changed profile details',async()=>{
  const scope={session,conversationId:983173,turnId:1,contextKey:'/staff',phrase:'Create profile'};
  const read=async(fingerprint:string)=>runBoundTypedAskVTool({...scope,name:'query_staff_profiles',input:{profileId:null},execute:async()=>JSON.stringify({ok:true,profileId:null,vendorId:4,fingerprint})});
  await read('b'.repeat(64));const execute=vi.fn(async(raw:unknown)=>JSON.stringify(raw));
  const preview=JSON.parse(await runBoundTypedAskVTool({...scope,name:'save_staff_profile',input,execute}));expect(preview.arguments.expectedFingerprint).toBe('b'.repeat(64));
  await read('c'.repeat(64));
  const saved=JSON.parse(await runBoundTypedAskVTool({...scope,name:'save_staff_profile',input,execute,turnId:2,phrase:'Confirm'}));expect(saved.expectedFingerprint).toBe('b'.repeat(64));
  const changed=JSON.parse(await runBoundTypedAskVTool({...scope,name:'save_staff_profile',input:{...input,profile:{...input.profile,lastName:'Changed'}},execute,turnId:3,phrase:'Confirm'}));expect(changed.requiresConfirmation).toBe(true);expect(execute).toHaveBeenCalledOnce();
 });
});

describe('staff baseline scope isolation',()=>{
 it.each(['conversation','screen','user','membership','version','role','company'])('does not borrow a read across %s',async kind=>{
  const scope={session,conversationId:984000+['conversation','screen','user','membership','version','role','company'].indexOf(kind),turnId:1,contextKey:'/staff',phrase:'Create profile'};
  await runBoundTypedAskVTool({...scope,name:'query_staff_profiles',input:{profileId:null},execute:async()=>JSON.stringify({ok:true,profileId:null,vendorId:4,fingerprint:'d'.repeat(64)})});
  const changed={...scope,...(kind==='conversation'?{conversationId:scope.conversationId+100}:kind==='screen'?{contextKey:'/other'}:{session:{...session,...(kind==='user'?{userId:99}:kind==='membership'?{activeMembershipId:99}:kind==='version'?{sv:2}:kind==='role'?{membershipRole:'office'}:{vendorId:99})}})};
  const preview=JSON.parse(await runBoundTypedAskVTool({...changed,name:'save_staff_profile',input,execute:vi.fn()}));expect(preview.arguments.expectedFingerprint).toBe(input.expectedFingerprint);
 });
 it('never stores unsuccessful or malformed baseline output',async()=>{
  const scope={session,conversationId:984200,turnId:1,contextKey:'/staff',phrase:'Create profile'};
  for(const output of [{ok:false,profileId:null,vendorId:4,fingerprint:'d'.repeat(64)},{ok:true,profileId:99,vendorId:4,fingerprint:'d'.repeat(64)},{ok:true,profileId:null,vendorId:99,fingerprint:'d'.repeat(64)},{ok:true,profileId:null,vendorId:4,fingerprint:'broken'}])await runBoundTypedAskVTool({...scope,name:'query_staff_profiles',input:{profileId:null},execute:async()=>JSON.stringify(output)});
  const preview=JSON.parse(await runBoundTypedAskVTool({...scope,name:'save_staff_profile',input,execute:vi.fn()}));expect(preview.arguments.expectedFingerprint).toBe(input.expectedFingerprint);
 });
});

describe('bounded staff baseline cache',()=>{
 it('evicts the oldest context after 256 authorized baseline reads',async()=>{
  const scope={session,conversationId:985000,turnId:1,contextKey:'/bounded-staff',phrase:'Create profile'};
  for(let index=0;index<257;index++)await runBoundTypedAskVTool({...scope,conversationId:scope.conversationId+index,name:'query_staff_profiles',input:{profileId:null},execute:async()=>JSON.stringify({ok:true,profileId:null,vendorId:4,fingerprint:'e'.repeat(64)})});
  const first=JSON.parse(await runBoundTypedAskVTool({...scope,name:'save_staff_profile',input,execute:vi.fn()}));expect(first.arguments.expectedFingerprint).toBe(input.expectedFingerprint);
  const newest=JSON.parse(await runBoundTypedAskVTool({...scope,conversationId:scope.conversationId+256,name:'save_staff_profile',input,execute:vi.fn()}));expect(newest.arguments.expectedFingerprint).toBe('e'.repeat(64));
 });
});

