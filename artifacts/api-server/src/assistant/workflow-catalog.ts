import { toolsForRole, type AskVToolDefinition } from "./tool-registry";
import { toolsForRealtime, VOICE_WORKFLOWS } from "./tool-packs";

/** Internal pack selection/progress protocols are not user workflows. */
export const INTERNAL_WORKFLOW_TOOLS = new Set(["select_tool_pack", "read_gate_task", "update_gate_task"]);
export type CatalogWorkflow = { id:string; title:string; description:string; keywords:string[]; access:"admin"|"office"|"account"; category:string; categories:string[]; toolName:string; action?:string; requiredFields:string[]; confirmation:boolean; mutating:boolean; packs:string[]; destination?:string; steps?:string[] };
const words=(value:string)=>value.replaceAll("_"," ").replace(/\bwork hub\b/g,"Work Hub");
const title=(value:string)=>{const text=words(value);return text.charAt(0).toUpperCase()+text.slice(1);};
function displayTitle(tool:AskVToolDefinition,action?:string){
  const subject=tool.name.replace(/^(query|lookup|list|get|find|manage|prepare|confirm|set|propose)_/,"").replace(/_action$/,"").replace(/^react_/,"reaction_");
  if(action)return title(`${tool.mutating?"":"view_"}${action}_${subject}`);
  return title(tool.name.replace(/^(query|lookup|list|get|find)_/,"view_").replace(/^propose_/,"prepare_"));
}
function displayDescription(tool:AskVToolDefinition,action?:string){
  const first=tool.description.split(/(?<=[.!?])\s/)[0];
  if(/operationId|UUID|server-owned|call this tool|consequential Work Hub write/i.test(first))return `${tool.mutating?"Review and prepare":"View"} ${words(action??tool.name.replace(/^(query|set|propose|manage)_/,"")).replace(/_action$/,"")} for your current account.${tool.mutating?" Confirm the details before saving.":""}`;
  return first;
}
function category(tool:AskVToolDefinition) {
  const name=tool.name;
  if (/fleet|cargo|yard_order/.test(name))return "Fleet";
  if (/library|training|certification|course|credential/.test(name))return "VNDRLY/U";
  if (/asset|equipment|custody|inventory/.test(name))return "Equipment & Tracking";
  if (/gate|visitor|visit_|plate|watch|handoff/.test(name))return "SiteCom";
  if (tool.workHubFamily==="administration" || /onboarding|account|subscription|invitation|import|staff_profile/.test(name))return "Admin";
  if (/ticket/.test(name))return "Field";
  return "Work Hub";
}
/** Extra headings for one registry row when the same operation matches another product. */
export function displayCategories(tool: AskVToolDefinition) {
  const primary = category(tool);
  const name = tool.name;
  const extra = [
    /fleet|cargo|yard_order/.test(name) ? "Fleet" : "",
    /library|training|certification|course|credential/.test(name) ? "VNDRLY/U" : "",
    /asset|equipment|custody|inventory/.test(name) ? "Equipment & Tracking" : "",
    /gate|visitor|visit_|plate|watch|handoff/.test(name) ? "SiteCom" : "",
    tool.workHubFamily==="administration" || /onboarding|account|subscription|invitation|import|staff_profile/.test(name) ? "Admin" : "",
    /ticket/.test(name) && primary !== "Fleet" && primary !== "SiteCom" ? "Field" : "",
  ].filter((label): label is string => label.length > 0 && label !== primary);
  return [primary, ...extra];
}
export function productWorkflowDefinition(tool:AskVToolDefinition,action?:string){
 const product=category(tool);
 const paths:Record<string,string>={"Work Hub":"/work-hub","Field":"/work-hub","SiteCom":"/site-security","VNDRLY/U":"/vndrly-u","Equipment & Tracking":"/equipment-tracking"};
 const destination=paths[product];if(!destination)return {};
 const opened=product==="Field"?"Work Hub":product;
 const task=displayTitle(tool,action);
 return {destination,steps:[
  `Open ${opened} and check the current company, access and selected record.`,
  `Read the current ${product} record and available choices before preparing ${task.toLowerCase()}. Preserve existing values and ask for missing facts.`,
  tool.mutating?`Prepare the exact change with ${words(tool.name)}${action?` (${words(action)})`:""}. Let the user review and correct the details, then obtain explicit confirmation before saving.`:`Run ${words(tool.name)}${action?` (${words(action)})`:""} with the user's requested filters and current authorized context.`,
  tool.mutating?"Verify the saved canonical result. An opened page, prefilled form or pending request is not completion; reconcile uncertain results before retrying.":"Show the returned results and explain any missing or incomplete data. Reading never completes an assignment or changes a record.",
 ]};
}
export function workflowCatalogForSession(session:{role?:string;membershipRole?:string|null}) {
  if(!["admin","partner","vendor","field_employee"].includes(session.role??""))return [];
  const packs=new Map<string,string[]>();
  for(const workflow of VOICE_WORKFLOWS)for(const tool of toolsForRealtime({...session,role:session.role,workflow}))packs.set(tool.name,[...(packs.get(tool.name)??[]),workflow]);
  return toolsForRole(session.role).filter(tool=>!INTERNAL_WORKFLOW_TOOLS.has(tool.name) && (!tool.companyAdminOnly || session.membershipRole==="admin")).flatMap(tool=>{
    const properties=tool.inputSchema.properties as Record<string,{enum?:unknown[]}>|undefined;
    const actions=properties?.action?.enum?.filter((action):action is string=>typeof action==="string");
    const variants=actions?.length ? actions : [undefined];
    const required=Array.isArray(tool.inputSchema.required) ? tool.inputSchema.required.filter((field):field is string=>typeof field==="string"&&field!=="action") : [];
    return variants.map(action=>({
      id:`operation:${tool.name}${action ? `:${action}`:""}`,
      title:displayTitle(tool,action),
      description:displayDescription(tool,action),
      keywords:[words(tool.name),tool.description,...(action?[words(action)]:[])],
      access:tool.companyAdminOnly ? "admin" as const : tool.roles.includes("field_employee")||tool.roles.includes("any") ? "account" as const : "office" as const,
      ...productWorkflowDefinition(tool,action),category:category(tool),categories:displayCategories(tool),toolName:tool.name,...(action?{action}:{}),requiredFields:required.map(words),
      confirmation:tool.confirmation==="required",mutating:tool.mutating,packs:[...new Set(packs.get(tool.name)??[])],
    }));
  }).sort((a,b)=>a.title.localeCompare(b.title));
}
