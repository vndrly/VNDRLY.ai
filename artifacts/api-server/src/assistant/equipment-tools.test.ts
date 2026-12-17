import {expect,it} from "vitest";
import {equipmentToolRequest,EQUIPMENT_TOOL_NAMES} from "./equipment-tools";
import {resolveExecutableWorkHubToolRequest,bindWorkHubToolScope} from "./work-hub-tool-runtime";
import {toRealtimeTools} from "./tool-registry";
import {toolsForRealtime} from "./tool-packs";
import {workflowCatalogForSession} from "./workflow-catalog";
const assetId="10000000-0000-4000-8000-000000000001",operationId="10000000-0000-4000-8000-000000000002";
const session={userId:1,role:"vendor",vendorId:7,membershipRole:"admin"};
it("uses canonical equipment APIs and refuses arbitrary scope and invalid IDs",()=>{
 expect(equipmentToolRequest("query_equipment",{})).toMatchObject({method:"GET",path:"/equipment"});
 expect(equipmentToolRequest("query_equipment",{assetId})).toMatchObject({path:`/equipment/${assetId}`});
 expect(equipmentToolRequest("query_equipment",{options:true})).toMatchObject({path:"/equipment/options"});
 for(const input of [{assetId:"../other"},{vendorId:8},{assetId,options:true}])expect(equipmentToolRequest("query_equipment",input)).toHaveProperty("error");
});
it("requires server confirmation, current revisions and user condition; payload cannot overwrite the approved command",()=>{
 const command={assetId,operationId,expectedVersion:4,action:"checkout",payload:{condition:"fair",note:"Actual report"}};
 expect(resolveExecutableWorkHubToolRequest("operate_equipment",command,false,session)).toMatchObject({requiresConfirmation:true});
 expect(resolveExecutableWorkHubToolRequest("operate_equipment",command,true,session)).toMatchObject({method:"POST",path:`/equipment/${assetId}/operations`,body:{operationId,expectedVersion:4,action:"checkout",condition:"fair"}});
 for(const input of [{...command,payload:{}},{...command,expectedVersion:0},{...command,payload:{condition:"good",action:"return"}},{...command,action:"connect",payload:{}}])expect(equipmentToolRequest("operate_equipment",input)).toHaveProperty("error");
 expect(bindWorkHubToolScope(command,session,"operate_equipment")).toEqual(command);
});
it("makes every equipment operation discoverable on its product and selectable from another product",()=>{
 for(const args of [{path:"/equipment-tracking"},{path:"/equipment"},{path:"/workflows",workflow:"assets" as const}]){
 const tools=toolsForRealtime({role:"vendor",membershipRole:"admin",...args});
 for(const name of EQUIPMENT_TOOL_NAMES)expect(tools.some(tool=>tool.name===name),name).toBe(true);
 }
 for(const name of EQUIPMENT_TOOL_NAMES)expect(workflowCatalogForSession(session).some(row=>row.toolName===name&&row.packs.length>0)).toBe(true);
});
it("creates and edits equipment with exact reviewed details",()=>{
 expect(equipmentToolRequest("create_equipment",{operationId,name:"Booth",legalOwner:"Owner",equipmentType:"booth"})).toMatchObject({method:"POST",path:"/equipment",body:{operationId,name:"Booth"}});
 expect(equipmentToolRequest("update_equipment",{assetId,operationId,expectedVersion:3,trackOnMap:true})).toMatchObject({method:"PATCH",path:`/equipment/${assetId}`,body:{expectedVersion:3,trackOnMap:true}});
});

it("advertises actual equipment payload fields to voice rather than an empty strict object",()=>{
 const tool=toRealtimeTools(toolsForRealtime({...session,workflow:"assets"})).find(tool=>tool.name==="operate_equipment")!;
 const payload=(tool.parameters.properties as any).payload;
 expect(payload.properties).toHaveProperty("parentAssetId");expect(payload.properties).toHaveProperty("assignedUserId");expect(payload.properties).toHaveProperty("location");expect(payload.properties).toHaveProperty("condition");
});

it("accepts the confirmed voice transport envelope without putting it into the canonical command",()=>{
 const command={assetId,operationId,expectedVersion:4,action:"disconnect",payload:{note:"Approved drop"},idempotencyKey:"same-call",voiceSessionId:"voice-1",confirmed:true};
 const request=resolveExecutableWorkHubToolRequest("operate_equipment",command,true,session)!;expect(request).toMatchObject({method:"POST",body:{action:"disconnect",operationId,note:"Approved drop"}});if("body" in request){expect(request.body).not.toHaveProperty("confirmed");expect(request.body).not.toHaveProperty("idempotencyKey");}
 expect(resolveExecutableWorkHubToolRequest("operate_equipment",command,false,session)).toMatchObject({requiresConfirmation:true});
});

it.each(["assign","checkout","return","connect","disconnect","location"])("executes the advertised equipment %s branch through the confirmed canonical request",action=>{
 const payload=action==="connect"?{parentAssetId:operationId}:action==="location"?{activity:"working"}:action==="checkout"||action==="return"?{condition:"fair"}:{};
 const input={assetId,operationId,expectedVersion:4,action,payload};
 expect(resolveExecutableWorkHubToolRequest("operate_equipment",input,false,session)).toMatchObject({requiresConfirmation:true});
 expect(resolveExecutableWorkHubToolRequest("operate_equipment",input,true,session)).toMatchObject({method:"POST",path:`/equipment/${assetId}/operations`,body:{action,operationId}});
});
