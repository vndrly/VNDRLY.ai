import type { GateHelperDefinition } from "./gate-helper-registry";
import type { NextStepWorkflow } from "./next-steps-model";
import type { WorkflowUsage } from "./workflow-usage";
import type {CatalogOperation} from "@/hooks/use-workflow-catalog";
export type DirectoryWorkflow = { id:string; title:string; description:string; keywords:readonly string[]; access:"gate"|"office"|"admin"|"account"; category?:string; categories?:readonly string[]; operation?:CatalogOperation; helper?:GateHelperDefinition; saved?:NextStepWorkflow };
export const WORKFLOW_PRODUCT_CATEGORIES = ["Admin", "ATLAS", "Field", "Fleet", "SiteCom", "VNDRLY/U", "Work Hub"] as const;
const productLabel = (name:string) => name === "Equipment & Tracking" ? "ATLAS" : name;
/** Fleet is a product category. The Workflows page hides it until it is listed again. */
export const PAGE_HIDDEN_WORKFLOW_CATEGORIES = ["Fleet"] as const;
export function pageProductCategories(names: readonly string[]) {
  const present = new Set(names);
  return WORKFLOW_PRODUCT_CATEGORIES.filter(name => present.has(name) && !(PAGE_HIDDEN_WORKFLOW_CATEGORIES as readonly string[]).includes(name));
}
export function workflowListedOnPage(row: Pick<DirectoryWorkflow, "category" | "categories" | "helper">) {
  return !workflowSections(row).some(name => (PAGE_HIDDEN_WORKFLOW_CATEGORIES as readonly string[]).includes(name));
}
export function workflowSections(row: Pick<DirectoryWorkflow, "category" | "categories" | "helper">) {
  const listed = row.categories?.filter(name => name.length > 0);
  if (listed?.length) return [...new Set(listed.map(productLabel))];
  return [productLabel(row.category ?? (row.helper ? "SiteCom" : "Admin"))];
}
export function workflowDirectory(saved: NextStepWorkflow[], helpers: GateHelperDefinition[], permissions: { gate:boolean; office:boolean; admin:boolean },operations:CatalogOperation[]=[]) {
  const rows = new Map<string, DirectoryWorkflow>();
  for (const helper of helpers) {
    if (!permissions.gate || helper.access === "office" && !permissions.office || helper.access === "admin" && !permissions.admin) continue;
    if (helper.key === "first-watch" && !permissions.admin && !saved.some(flow=>flow.id === helper.key && flow.action)) continue;
    rows.set(helper.key,{id:helper.key,title:helper.title,description:helper.description,keywords:helper.keywords,access:helper.access,helper});
  }
  for(const flow of saved) {
    const helper = helpers.find(row=>row.key===flow.id);
    if (helper && !rows.has(flow.id) || !flow.action) continue;
    const existing=rows.get(flow.id);
    rows.set(flow.id,{...existing,id:flow.id,title:flow.title,description:flow.message || flow.description || existing?.description || flow.action.title,keywords:existing?.keywords ?? [],access:existing?.access ?? "account",saved:flow});
  }
  for(const operation of operations)rows.set(operation.id,{...operation,operation});
  return [...rows.values()].map(row=>({...row,category:row.category??(row.helper?"SiteCom":"Admin")}));
}
export function filterWorkflowDirectory(rows:DirectoryWorkflow[],query:string,access:string,usage:WorkflowUsage,sort="usage",category="all") {
  const words=query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const synonyms:Record<string,string[]>={add:["create","new","register","invite"],edit:["update","manage"],delete:["remove","cancel"],find:["view","search","query","list"]};
  const adminOffice=access==="admin-office";
  return rows.filter(row=>(access==="all" || (adminOffice ? row.access==="admin" || row.access==="office" : row.access===access)) && (category==="all" || workflowSections(row).includes(category)) && words.every(word=>{const text=`${row.title} ${row.description} ${row.keywords.join(" ")}`.toLocaleLowerCase();return [word,...(synonyms[word]??[])].some(term=>text.includes(term));}))
    .sort((a,b)=>(sort==="usage" ? (usage[b.id] ?? 0)-(usage[a.id] ?? 0) : 0) || a.title.localeCompare(b.title));
}
