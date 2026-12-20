import "./work-crews.css";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone, Plus, Users } from "lucide-react";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { Dialog } from "@/components/ui/dialog";
import { VendorEditFlyout } from "@/components/vendor-edit-flyout";
import { useBrand } from "@/hooks/use-brand";
import { useAuth } from "@/hooks/use-auth";
import { commandEnvelope, ownerForUser, workHubRequest, type WorkHubOwner } from "@/lib/work-hub-client";
import { ProfileActionButton } from "@/components/gate-profile-chrome";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CrewAnnouncements } from "./crew-announcements";
import "../implementation-a/managed-crews.css";
import { WorkspacePanelHeading } from "./workspace-panel";

export type WorkCrew = { id: string; name: string; purpose: string; noExpiry: boolean; expiresAt: string | null; expired: boolean; members: { userId: number; name: string }[] };
type Workspace = { canManage: boolean; workers: { userId: number; name: string; lastName?: string | null }[]; crews: WorkCrew[] };
export function useWorkCrews(selectedOwner?: WorkHubOwner | null) {
  const { user } = useAuth();
  const owner = selectedOwner === undefined ? ownerForUser(user) : selectedOwner;
  const scope = user?.role === "admin" && owner ? `?orgType=${owner.type}&orgId=${owner.id}` : "";
  return useQuery<Workspace>({ queryKey: ["work-hub", "work-crews", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, owner?.type, owner?.id], queryFn: () => workHubRequest(`/work-crews${scope}`), enabled: Boolean(user && owner), refetchInterval: 15000, retry: false });
}
export function WorkCrews({ embedded = false }: { embedded?: boolean }) {
  const { user } = useAuth(), qc = useQueryClient(), brand = useBrand();
  const [companyChoice, setCompanyChoice] = useState("");
  const companies = useQuery({ queryKey: ["work-crew-companies", user?.userId, user?.activeMembershipId], enabled: user?.role === "admin", queryFn: async () => {
    const read = async (type: "vendor" | "partner") => {
      const response = await fetch(`/api/${type}s`, { credentials: "include" });
      if (!response.ok) throw new Error("Companies could not be loaded.");
      const rows = await response.json() as { id: number; name: string }[];
      return rows.map(row => ({ ...row, type, value: `${type}:${row.id}` }));
    };
    return (await Promise.all([read("vendor"), read("partner")])).flat().sort((a, b) => a.name.localeCompare(b.name));
  } });
  const company = companies.data?.find(row => row.value === companyChoice);
  const owner = user?.role === "admin" ? company ? { type: company.type, id: company.id } : null : ownerForUser(user);
  const query = useWorkCrews(owner);
  const companyQuery = user?.role === "admin" && owner ? `?orgType=${owner.type}&orgId=${owner.id}` : "";
  const [creating, setCreating] = useState(false), [announcing, setAnnouncing] = useState(false), [search, setSearch] = useState("");
  const empty = { name: "", purpose: "", userIds: [] as number[], noExpiry: false };
  const [draft, setDraft] = useState(empty), [selected, setSelected] = useState<WorkCrew | null>(null);
  const [job, setJob] = useState({ title: "", description: "", dueAt: "" }), [saved, setSaved] = useState("");
  const operations = useRef(new Map<string, ReturnType<typeof commandEnvelope>>());
  useEffect(() => { setSelected(null); setCreating(false); setAnnouncing(false); setDraft(empty); setSaved(""); operations.current.clear(); }, [user?.userId, user?.activeMembershipId, owner?.type, owner?.id]);
  function envelope(kind: string, payload: unknown) { const key=JSON.stringify([owner,kind,payload]); if(!operations.current.has(key))operations.current.set(key,commandEnvelope(owner!,payload)); return operations.current.get(key)!; }
  const create = useMutation({ mutationFn: () => workHubRequest<{ resource: { name: string } }>(`/work-crews${companyQuery}`, { method: "POST", body: JSON.stringify(envelope("create",draft)) }), onSuccess: result => { setSaved(`Work crew “${result.resource.name}” created.`); setCreating(false); setDraft(empty); operations.current.clear(); void qc.invalidateQueries({ queryKey: ["work-hub", "work-crews"] }); } });
  const assign = useMutation({ mutationFn: () => workHubRequest<{ resource: { memberCount: number } }>(`/work-crews/${selected!.id}/assign${companyQuery}`, { method: "POST", body: JSON.stringify(envelope(selected!.id,{title:job.title,description:job.description,dueAt:job.dueAt?new Date(job.dueAt).toISOString():null})) }), onSuccess: result => { setSaved(`Job assigned to all ${result.resource.memberCount} crew members.`); setSelected(null); setJob({title:"",description:"",dueAt:""}); operations.current.clear(); void qc.invalidateQueries({queryKey:["work-hub"]}); } });
  const byName=new Intl.Collator(undefined,{sensitivity:"base"});
  const workers=[...(query.data?.workers??[])].sort((a,b)=>byName.compare(a.lastName?.trim()||a.name.trim().split(/\s+/).at(-1)||a.name,b.lastName?.trim()||b.name.trim().split(/\s+/).at(-1)||b.name)||byName.compare(a.name,b.name)),crews=(query.data?.crews??[]).filter(crew=>!crew.expired);
  const crewActions = <>
    <SiteComMiniButton icon={<Plus aria-hidden="true" />} aria-label="Create work crew" title="Create work crew" disabled={!owner || query.data?.canManage!==true} onClick={()=>{setCreating(true);setSaved("");}} />
    <SiteComMiniButton icon={<Megaphone aria-hidden="true" />} aria-label="Crew announcements" title="Crew announcements" disabled={!owner || query.data?.canManage!==true} onClick={()=>setAnnouncing(true)} />
  </>;
  const companyPicker = user?.role === "admin" && <div>
    <label className="grid gap-1 text-sm">Company<select aria-label="Work crew company" className="hub-branded-field" value={companyChoice} disabled={create.isPending || assign.isPending || companies.isPending} onChange={event => setCompanyChoice(event.target.value)}><option value="">Select a company</option>{companies.data?.map(row => <option key={row.value} value={row.value}>{row.name} ({row.type})</option>)}</select></label>
    {companies.isError && <p role="alert">Companies could not be loaded. <ProfileActionButton onClick={() => void companies.refetch()}>Retry companies</ProfileActionButton></p>}
    {!owner && <p role="status">Select a company to manage its work crews.</p>}
  </div>;
  const crewBody = <>
      <div className={embedded ? "grid gap-3" : "grid gap-3 pl-7"}>
      {query.isError&&<p role="alert">Could not load work crews. Try again.</p>}
    {crews.map(crew=><article key={crew.id} className="flex min-w-0 items-center gap-3 rounded-2xl border border-white/15 p-3"><div className="min-w-0 flex-1"><h3 className="truncate font-semibold">{crew.name}</h3><p className="truncate text-sm text-muted-foreground" title={crew.members.map(member=>member.name).join(", ")}>{crew.members.map(member=>member.name).join(", ")}</p><p className="text-xs text-muted-foreground">{crew.expired?"Expired":crew.noExpiry?"Does not expire":`Expires ${new Date(crew.expiresAt!).toLocaleDateString()}`}</p></div><ProfileActionButton disabled={crew.expired || !owner || query.data?.canManage!==true} onClick={()=>{setSelected(crew);setSaved("");}}>Assign job</ProfileActionButton></article>)}
      {owner&&!query.isPending&&!query.isError&&!crews.length&&<p className="text-sm text-muted-foreground">No current work crews.</p>}
      </div>
    {selected&&<form aria-label="Assign job to crew" className="hub-form-inline grid gap-3 border-t border-white/15 pt-4" onSubmit={event=>{event.preventDefault();assign.mutate();}}><h3 className="font-semibold">Assign job to {selected.name}</h3><p className="text-sm text-muted-foreground">{selected.members.map(member=>member.name).join(", ")}</p>
      <label className="grid gap-1 text-sm">Job title<Input required maxLength={200} value={job.title} onChange={event=>setJob({...job,title:event.target.value})}/></label><label className="grid gap-1 text-sm">Job details<Textarea value={job.description} onChange={event=>setJob({...job,description:event.target.value})}/></label><label className="grid gap-1 text-sm">Due date<Input type="datetime-local" value={job.dueAt} onChange={event=>setJob({...job,dueAt:event.target.value})}/></label>
      {assign.isError&&<p role="alert">{assign.error.message}</p>}<div className="flex gap-2"><ProfileActionButton type="submit" disabled={!job.title.trim()||assign.isPending||!owner||query.data?.canManage!==true}>Assign to whole crew</ProfileActionButton><ProfileActionButton disabled={assign.isPending} onClick={()=>setSelected(null)}>Cancel</ProfileActionButton></div>
    </form>}
  </>;
  const dialogs = <>
    <Dialog open={creating} onOpenChange={value=>{if(!create.isPending)setCreating(value);}}>
      <VendorEditFlyout
        className="managed-crews-dialog work-crews-dialog"
        title="Create work crew"
        description="Crews expire after 30 days without a job assignment. Assigning a job restarts the clock."
        logoSrc={brand.logoSquareUrl||brand.logoUrl||undefined}
        logoAlt={`${brand.name} logo`}
        onClose={()=>{if(!create.isPending)setCreating(false);}}
        dismissDisabled={create.isPending}
      >
        <div className="managed-crews-page" style={{"--brand-primary":brand.primary} as CSSProperties}>
      {query.isError&&<p role="alert">Could not load the company worker pool. Try again.</p>}
    {creating&&<form aria-label="Create work crew" className="crew-dialog-form" onSubmit={event=>{event.preventDefault();create.mutate();}}>
      <label className="crew-dialog-field">Crew name<Input required maxLength={120} value={draft.name} onChange={event=>setDraft({...draft,name:event.target.value})}/></label>
      <label className="crew-dialog-field">Purpose<Textarea maxLength={2000} value={draft.purpose} onChange={event=>setDraft({...draft,purpose:event.target.value})}/></label>
      <fieldset className="crew-worker-fieldset"><legend>Company workers</legend><Input aria-label="Find company workers" placeholder="Search workers" value={search} onChange={event=>setSearch(event.target.value)}/>
        <div className="crew-worker-options">{query.isPending&&<p role="status">Loading company workers…</p>}{workers.filter(worker=>worker.name.toLowerCase().includes(search.trim().toLowerCase())).map(worker=><label key={worker.userId} className="crew-worker-choice"><input type="checkbox" checked={draft.userIds.includes(worker.userId)} onChange={event=>setDraft({...draft,userIds:event.target.checked?[...draft.userIds,worker.userId]:draft.userIds.filter(id=>id!==worker.userId)})}/><span title={worker.name}>{worker.name}{worker.userId===user?.userId?" (you)":""}</span></label>)}</div><p className="text-xs text-muted-foreground">{draft.userIds.length} selected</p>
      </fieldset>
      {create.isError&&<p role="alert">{create.error.message}</p>}
      <footer className="crew-dialog-footer">
        <label className="crew-dialog-check"><input type="checkbox" checked={draft.noExpiry} onChange={event=>setDraft({...draft,noExpiry:event.target.checked})}/>Do not expire</label>
        <div className="crew-dialog-actions">
          <ProfileActionButton type="submit" disabled={!owner||!draft.name.trim()||!draft.userIds.length||create.isPending||query.data?.canManage!==true}>Create work crew</ProfileActionButton>
          <ProfileActionButton disabled={create.isPending} onClick={()=>setCreating(false)}>Cancel</ProfileActionButton>
        </div>
      </footer>
    </form>}
        </div>
      </VendorEditFlyout>
    </Dialog>
    <Dialog open={announcing} onOpenChange={setAnnouncing}>
      <VendorEditFlyout className="managed-crews-dialog work-crews-dialog" title="Crew announcements" logoSrc={brand.logoSquareUrl||brand.logoUrl||undefined} logoAlt={`${brand.name} logo`} onClose={()=>setAnnouncing(false)} showDefaultFooter={!owner}>
        <div className="managed-crews-page" style={{"--brand-primary":brand.primary} as CSSProperties}>{owner&&<CrewAnnouncements key={`${owner.type}:${owner.id}`} owner={owner} companyQuery={companyQuery} crews={crews} onCancel={()=>setAnnouncing(false)}/>}</div>
      </VendorEditFlyout>
    </Dialog>
  </>;
  if (embedded) return <section className="ticket-crews-face work-crews-surface" aria-label="Current work crews">
    {companyPicker}
    {saved&&<p role="status">{saved}</p>}
    <div className="ticket-crew-actions">{crewActions}</div>
    <p className="text-sm text-muted-foreground">All work crews expire after 30 days of disuse.</p>
    {crewBody}
    {dialogs}
  </section>;
  return <section aria-label="Work crews" className="work-crews-surface grid gap-4">
    {companyPicker}
    {saved&&<p role="status">{saved}</p>}
    <section data-work-hub-card aria-label="Current work crews" className="p-4 space-y-4">
      <WorkspacePanelHeading title="Current work crews" subtitle="All work crews expire after 30 days of disuse." icon={Users} actions={<div className="ticket-crew-actions">{crewActions}</div>} />
      {crewBody}
    </section>
    {dialogs}
  </section>;
}
