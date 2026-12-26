import { Redirect } from "wouter";
import { canAccessWorkflows } from "@/lib/workflows-access";
import {useAskVSurfaceControls} from "@/hooks/use-askv-surface-controls";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Waypoints, Search } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import {useWorkflowCatalog} from "@/hooks/use-workflow-catalog";
import {launchWorkflowOperation,workflowOperationGuide} from "@/lib/launch-workflow-operation";
import {embeddedGatePage} from "@/lib/gate-dashboard-session";
import PageBackButton from "@/components/page-back-button";
import { useNextSteps } from "@/components/next-steps";
import { selectGuidance } from "@/components/guidance-surface";
import { WorkHubMiniCardButton, BrandedInput, BrandedSelect } from "@/components/work-hub/chrome";
import { registeredGateHelpers, subscribeGateHelpers, gateHelpersRevision } from "@/lib/gate-helper-registry";
import "@/lib/gate-operational-helpers";
import { workflowDirectory, filterWorkflowDirectory, pageProductCategories, workflowListedOnPage, workflowSections, type DirectoryWorkflow } from "@/lib/workflow-directory";
import { readWorkflowUsage, WORKFLOW_USAGE_CHANGED } from "@/lib/workflow-usage";
import "@/components/work-hub/home.css";
import "./workflows.css";

export default function WorkflowsPage() {
  const { user, isLoading } = useAuth();
  if (isLoading) return null;
  if (!canAccessWorkflows(user)) return <Redirect to="/work-hub" replace />;
  return <AllowedWorkflowsPage />;
}

function AllowedWorkflowsPage() {
  const { user } = useAuth();
  const next = useNextSteps();
  const catalog=useWorkflowCatalog();
  const helperRevision=useSyncExternalStore(subscribeGateHelpers,gateHelpersRevision,gateHelpersRevision);
  const [query,setQuery]=useState("");
  const [access,setAccess]=useState("all");
  const [sort,setSort]=useState("usage");
  const [category,setCategory]=useState("all");
  const [notice,setNotice]=useState("");
  const [revision,setRevision]=useState(0);
  useEffect(()=>{const update=()=>setRevision(value=>value+1); window.addEventListener(WORKFLOW_USAGE_CHANGED,update);window.addEventListener("storage",update);return()=>{window.removeEventListener(WORKFLOW_USAGE_CHANGED,update);window.removeEventListener("storage",update);};},[]);
  const scope=next?.scope ?? "";
  const usage=useMemo(()=>readWorkflowUsage(scope),[scope,revision]);
  const admin=Boolean(next?.canManageStaff);
  const office=admin || user?.vendorRole==="office" || user?.vendorRole==="gate_supervisor";
  const rows=useMemo(()=>workflowDirectory(next?.workflows ?? [],registeredGateHelpers(),{gate:Boolean(user?.vendorId && next?.canRunWorkflows),office,admin},catalog.data??[]).filter(workflowListedOnPage),[next?.workflows,next?.canRunWorkflows,user?.vendorId,office,admin,catalog.data,helperRevision]);
  const categories=useMemo(()=>pageProductCategories(rows.flatMap(workflowSections)),[rows]);
  const visible=filterWorkflowDirectory(rows,query,access,usage,sort,category);
  const groups=useMemo(()=>{
    const byCategory=new Map<string,DirectoryWorkflow[]>();
    for(const row of visible){
      for(const name of workflowSections(row)){
        if(category!=="all" && name!==category)continue;
        byCategory.set(name,[...byCategory.get(name)??[],row]);
      }
    }
    return [...byCategory.entries()].sort(([a],[b])=>a.localeCompare(b));
  },[visible,category]);
  function launch(row:DirectoryWorkflow) {
    if(!next)return;
    if(next.selected && next.selected.id!==row.id && next.selected.kind!=="card-guide") {setNotice("Finish or stop the active workflow before starting another.");return;}
    if(row.operation){const guide=workflowOperationGuide(row.operation);if(guide&&!next.showCardGuide(guide)){setNotice("Finish or stop the active workflow before starting another.");return;}setNotice("");launchWorkflowOperation(row.operation,scope);return;}
    const started=row.helper ? next.startHelper(row.helper.key,row.saved?.context ?? undefined) : Boolean(row.saved);
    if(!started){setNotice("This workflow is not available in the current company context.");return;}
    if(!row.helper && row.saved)next.select(row.saved);
    setNotice("");selectGuidance("steps");next.show();
  }
  useAskVSurfaceControls(()=>[
    {id:"workflow-search",label:"Search workflows",kind:"text",value:query,run:value=>{setQuery(value);return {ok:true,message:"Workflow search updated."};}},
    ...([{id:"workflow-access",label:"Filter workflows",value:access,options:["all","admin-office"],set:setAccess},{id:"workflow-product",label:"Product workflows",value:category,options:["all",...categories],set:setCategory},{id:"workflow-sort",label:"Sort workflows",value:sort,options:["usage","name"],set:setSort}]).map(control=>({id:control.id,label:control.label,kind:"choice" as const,value:control.value,options:control.options,run:(value:string)=>{control.set(value);return {ok:true,message:"Workflow filter updated."};}})),
    {id:"workflow-open",label:"Open a matching workflow",kind:"choice",options:visible.map(row=>row.id),disabled:!next,run:id=>{const row=visible.find(row=>row.id===id);if(!row)return {ok:false,message:"Choose a currently matching workflow."};launch(row);return {ok:true,message:"Workflow launch requested. No business change has been submitted."};}},
  ]);
  return <div className="work-hub-home workflows-page" data-embedded={embeddedGatePage||undefined}>
    <header className="workflows-heading"><PageBackButton fallbackHref="/work-hub"/><Waypoints aria-hidden="true"/><h1>Workflows</h1></header>
    <section className="hub-home-card workflow-registry" aria-label="Workflow registry">
      <header className="hub-card-heading"><span className="hub-card-icon"><Waypoints aria-hidden="true"/></span><div><h2>Workflows</h2></div></header>
      <div className="workflow-registry-filters">
        <label className="workflow-registry-search"><Search aria-hidden="true"/><BrandedInput aria-label="Search workflows" placeholder="What do you want to do?" value={query} onChange={event=>setQuery(event.target.value)}/></label>
        <BrandedSelect aria-label="Filter workflows" value={access} onChange={event=>setAccess(event.target.value)}><option value="all">All Workflows</option><option value="admin-office">Admin Only</option></BrandedSelect>
        <BrandedSelect aria-label="Product workflows" value={category} onChange={event=>setCategory(event.target.value)}><option value="all">All products</option>{categories.map(name=><option key={name} value={name}>{name}</option>)}</BrandedSelect>
        <BrandedSelect aria-label="Sort workflows" value={sort} onChange={event=>setSort(event.target.value)}><option value="usage">Most used</option><option value="name">Name</option></BrandedSelect>
      </div>
      {notice&&<p role="alert">{notice}</p>}
      {catalog.isError&&<p role="alert">The full workflow catalog could not be loaded. <WorkHubMiniCardButton onClick={()=>void catalog.refetch()}>Retry catalog</WorkHubMiniCardButton></p>}
      {catalog.isPending&&<p role="status">Loading the full workflow catalog…</p>}
      {next?.isError&&<p role="alert">Saved workflows could not be refreshed. <WorkHubMiniCardButton onClick={()=>void next.refresh()}>Retry</WorkHubMiniCardButton></p>}
      {next?.canRunWorkflows&&next.isPending&&<p role="status">Loading saved workflows…</p>}
      <p className="workflow-result-count" role="status">{visible.length} {visible.length===1?"workflow":"workflows"}</p>
      <div className="workflow-registry-groups">{groups.map(([name,items])=><section key={name} className="workflow-registry-group" aria-label={`${name} workflows`}><h3>{name}</h3><ul className="workflow-registry-list">{items.map(row=><li key={row.id}><button className="workflow-registry-row" type="button" onClick={()=>launch(row)}><span><strong>{row.title}</strong><small>{row.description}</small></span><span className="workflow-usage">{usage[row.id] ? `${usage[row.id]} uses` : ""}</span></button></li>)}</ul></section>)}</div>
      {!visible.length&&!(next?.canRunWorkflows&&next.isPending)&&<p role="status">{query || access!=="all" ? "No workflows match your search and filters." : "No workflows are available for your current account."}</p>}
    </section>
  </div>;
}
