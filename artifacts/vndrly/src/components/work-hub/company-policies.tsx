import { useEffect, useState, type CSSProperties } from "react";
import { FileCheck2, SlidersHorizontal } from "lucide-react";
import { z } from "zod/v4";
import { FormCampaignConfigSchema, FormCampaignSummarySchema, type FormCampaignConfig } from "@workspace/api-zod";
import { useQueryClient } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { AppModalHeader } from "@/components/app-modal-header";
import { ProfileActionButton } from "@/components/gate-profile-chrome";
import { PILL_COLORS } from "@/lib/pill-colors";
import { isWorkHubAdmin } from "@/lib/work-hub-client";
import { useCampaign } from "./form-campaigns/use-campaign";
import { CampaignEditor, EmployeeForm, OwnerProgress } from "./form-campaigns";
import { companyPolicyAttention, policyDueAt, sortCompanyPolicies } from "./company-policy-status";
import { useProfileAttention } from "./profile-attention";

const listSchema=z.object({campaigns:z.array(FormCampaignSummarySchema)});
export function CompanyPoliciesButton() {
  const api=useCampaign("/form-campaigns?includeArchivedPolicies=true",v=>listSchema.parse(v));
  const cache=useQueryClient();
  const [panelHost,setPanelHost]=useState<HTMLElement|null>(null);
  useEffect(()=>{setPanelHost(document.getElementById("profile-company-policies"));},[]);
  const policies=sortCompanyPolicies(api.data?.campaigns.filter(p=>p.kind==="acknowledgement")??[]);
  const [archived,setArchived]=useState(false);
  const visiblePolicies=policies.filter(p=>Boolean(p.state.archived)===archived);
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),60000);return()=>clearInterval(timer);},[]);
  const status=companyPolicyAttention(policies,now);
  const attention=useProfileAttention(status.pending>0);
  const [open,setOpen]=useState(false),[selected,setSelected]=useState<string|null>(null);
  const [showAdmin,setShowAdmin]=useState(false);
  useEffect(()=>setShowAdmin(false),[selected]);
  const [editor,setEditor]=useState<{config:FormCampaignConfig;id?:string;version?:number}|null>(null);
  const policy=policies.find(p=>p.campaignId===selected);
  const admin=isWorkHubAdmin(api.user);
  const refresh=()=>void cache.invalidateQueries({queryKey:["form-campaign"]});
  const createPolicy=()=>{setOpen(false);setEditor({config:FormCampaignConfigSchema.parse({kind:"acknowledgement",title:"Company policy",policyVersion:"1",durationHours:720,audience:{mode:"all_active",userIds:[],rolling:true}})});};
  return <>
    <span {...attention} style={status.tone!=="brand"?{"--brand-primary":PILL_COLORS[status.tone]} as CSSProperties:undefined}>
      <SiteComMiniButton icon={<FileCheck2 aria-hidden/>} aria-label="Company Policies" title={api.query.isError?"Company Policies · Status unavailable":status.pending?`Company Policies · ${status.pending} unsigned${status.tone==="red"?" · Overdue":" · Within grace period"}`:"Company Policies"} aria-expanded={open} aria-controls="profile-company-policies" onClick={()=>setOpen(value=>!value)} />
    </span>
    {open&&panelHost&&createPortal(<section className="hub-company-policy-dialog hub-company-policy-panel" aria-label="Company Policies">
        <AppModalHeader className="hub-company-policy-header">
          <h2><FileCheck2 aria-hidden/>Company Policies</h2>
          <p>Review and sign your company policies.</p>
        </AppModalHeader>
        <div className="hub-policy-tabs" role="tablist" aria-label="Policy lists"><ProfileActionButton role="tab" aria-selected={!archived} onClick={()=>{setArchived(false);setSelected(null);}}>All policies</ProfileActionButton><ProfileActionButton role="tab" aria-selected={archived} onClick={()=>{setArchived(true);setSelected(null);}}>Archived</ProfileActionButton>{admin&&<ProfileActionButton className="hub-policy-create-action" onClick={createPolicy}>Create policy</ProfileActionButton>}</div>
        <div className="hub-company-policy-list">
          {api.query.isPending&&<p role="status">Loading company policies…</p>}
          {api.query.isError&&<p role="alert">Company policies could not load. <ProfileActionButton onClick={()=>void api.query.refetch()}>Retry</ProfileActionButton></p>}
          {!api.query.isPending&&!api.query.isError&&!visiblePolicies.length&&<p>{archived ? "No archived policies." : "No company policies have been assigned."}</p>}

          {!selected&&visiblePolicies.map(p=><article key={p.campaignId}><div className="hub-company-policy-card-heading"><div className="hub-company-policy-card-label"><h3 className="hub-company-policy-card-title"><FileCheck2 aria-hidden/>{p.title}</h3>{(archived||p.state.status==="draft")&&<small>{archived ? "Archived" : "Draft"}</small>}</div>{!archived&&<ProfileActionButton onClick={()=>setSelected(p.campaignId)}>Review Policy</ProfileActionButton>}</div><p>{p.description || "No description provided."}</p>{p.state.status!=="draft"&&<small>{p.completed?"Signed":p.instanceId?`Unsigned${policyDueAt(p)?` · Sign by ${new Date(policyDueAt(p)!).toLocaleDateString()}`:""}`:"Not assigned to you"}</small>}</article>)}
          {policy&&<section className="hub-policy-actual-card">
            {admin&&policy.canManage&&<div className="hub-policy-admin-toggle"><SiteComMiniButton icon={<SlidersHorizontal aria-hidden/>} aria-label="Policy administration" title="Policy administration" aria-expanded={showAdmin} onClick={()=>setShowAdmin(value=>!value)}/></div>}
            {policy.instanceId ? <EmployeeForm policySigning id={policy.instanceId} onSubmitted={refresh} hideResults/> : <div className="hub-policy-actual-summary"><h3 className="hub-company-policy-card-title"><FileCheck2 aria-hidden/>{policy.title}</h3><p>{policy.description || "No description provided."}</p></div>}
            {admin&&policy.canManage&&showAdmin&&<div className="hub-policy-admin-content"><OwnerProgress policyView id={policy.campaignId} fallbackTitle={policy.title} onEdit={(config,version)=>{setOpen(false);setEditor({config,id:policy.campaignId,version});}} onDeleted={()=>{setSelected(null);refresh();}}/></div>}
          </section>}
        </div>
      <div className="modal-safe-footer"><ProfileActionButton onClick={()=>setOpen(false)}>Close</ProfileActionButton></div>
    </section>,panelHost)}
    {editor&&<CampaignEditor policyOnly allowPolls={false} initial={editor.config} id={editor.id} version={editor.version} onClose={()=>{setEditor(null);setOpen(true);}} onSaved={id=>{setEditor(null);setSelected(id);setOpen(true);refresh();}}/>}
  </>;
}
