import { useState } from "react";
import { useGuidedTarget } from "./guided-target";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Users } from "lucide-react";
import { useGetVendor, getGetVendorQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Dialog } from "./ui/dialog";
import { VendorEditFlyout } from "./vendor-edit-flyout";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { BrandedCheckbox } from "./branded-checkbox";
import StaffEnrollmentControl from "./staff-enrollment-control";
import WorkforceGroupToggle from "./workforce-group-toggle";
import { siteSecurityRoleLabel, staffRoleOptions } from "@/lib/staff-profile";
import StaffingSummaryList from "./staffing-summary-list";
import RemovePill from "./remove-pill";
import { AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "./ui/alert-dialog";

type Role = "gatekeeper" | "gate_supervisor";
export type ManagedSubcontractorWorker = { id: string; userId: number; name: string; email: string; phone?: string | null; role: Role | null; status: string; siteIds: number[]; invitationState?: string | null };
type Worker = ManagedSubcontractorWorker;
type Company = { id: string; name: string; status: string; workers: Worker[] };
type Data = { items: Company[]; sites: { id: number; name: string }[] };
type Editor = { companyId: string; companyName: string; workerId?: string; name: string; email: string; role: Role; siteIds: number[]; sendInvitation: boolean };
async function request<T>(url: string, method = "GET", body?: unknown): Promise<T> {
 const response = await fetch(url, { method, credentials: "include", ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
 const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Unable to save contractor"); return data;
}
export default function ManagedSubcontractorEmployeesCard({ vendorId, embedded = false, countOnRight = false, bodyOnly = false, nextSteps }: { vendorId: number; embedded?: boolean; countOnRight?: boolean; bodyOnly?: boolean; nextSteps?: { siteId: number; onSaved: (worker: Worker, companyId: string) => void; onReturn: () => void } }) {
 const cache = useQueryClient(), base = `/api/vendors/${vendorId}/managed-subcontractors`;
 const query = useQuery({ queryKey: ["vendor-managed-subcontractors", vendorId], queryFn: () => request<Data>(base) });
 const { data: vendor } = useGetVendor(vendorId, { query: { enabled: !!vendorId, queryKey: getGetVendorQueryKey(vendorId) } });
 const [editor, setEditor] = useState<Editor | null>(null);
 const [expanded, setExpanded] = useState(bodyOnly || !!nextSteps);
 const [expandedCompanies, setExpandedCompanies] = useState<Record<string, boolean>>({});
 const [companyEditor, setCompanyEditor] = useState(false), [companyName, setCompanyName] = useState("");
 const refresh = () => cache.invalidateQueries({ predicate: q => /managed-subcontractors|staffing|workforce|shift-plans|staff-enrollments|account-next-steps/.test(JSON.stringify(q.queryKey)) });
 const mutation = useMutation({ mutationFn: async (value: Editor) => {
   let companyId = value.companyId;
   if (!companyId) throw new Error("Add or select a contractor company first");
   return request<Worker>(`${base}/${companyId}/workers${value.workerId ? `/${value.workerId}` : ""}`, value.workerId ? "PATCH" : "POST", value.workerId ? { role: value.role, siteIds: value.siteIds } : { name: value.name.trim(), ...(value.email.trim() ? { email: value.email.trim() } : {}), role: value.role, siteIds: value.siteIds, sendInvitation: value.sendInvitation });
 }, onSuccess: async (worker, value) => { setEditor(null); if (worker.id && Number.isSafeInteger(worker.userId)) nextSteps?.onSaved(worker, value.companyId); await refresh(); }, onError: () => { void refresh(); } });
 const companyMutation = useMutation({ mutationFn: async () => {
   if (query.data?.items.some(company => company.name.trim().toLowerCase() === companyName.trim().toLowerCase())) throw new Error("This contractor company is already registered here");
   return request<Company>(base, "POST", { name: companyName.trim() });
 }, onSuccess: async () => { setCompanyEditor(false); setCompanyName(""); await refresh(); } });
 const removeMutation = useMutation({ mutationFn: ({ companyId, workerId }: { companyId: string; workerId: string }) => request(`${base}/${companyId}/workers/${workerId}`, "PATCH", { status: "terminated" }), onSuccess: async () => { await refresh(); } });
 const rows = (query.data?.items ?? []).flatMap(company => company.workers.map(worker => ({ ...worker, company })));
 const active = rows.filter(worker => worker.status === "active");
 const close = () => { if (!mutation.isPending) { setEditor(null); mutation.reset(); } };
 const openNew = (company: Company) => { mutation.reset(); setEditor({ companyId: company.id, companyName: company.name, name: "", email: "", role: "gatekeeper", siteIds: nextSteps && query.data?.sites.some(site => site.id === nextSteps.siteId) ? [nextSteps.siteId] : [], sendInvitation: false }); };
 const guidanceScope = `next-steps-contracted-employees:${vendorId}`;
 const targetId = companyEditor ? "company-name" : editor ? !editor.name.trim() ? "worker-name" : !editor.siteIds.includes(nextSteps?.siteId ?? 0) ? "site-access" : "save-worker" : query.data?.items.length ? "choose-company" : "add-company";
 const prompts: Record<string,string> = { "company-name": "Enter the actual subcontractor company supplying this worker, then save the contractor.", "worker-name": "Enter the contracted worker’s name. The employer remains the company you selected.", "site-access": "Review the worker’s authorized gate sites and select the saved site before saving.", "save-worker": "Review the Site Security role and site access, then save this contracted employee. Enrollment remains your explicit choice.", "choose-company": "Choose the actual subcontractor company. Add a worker or open an existing employee under that company.", "add-company": "Add the actual subcontractor company first; this step creates only the company." };
 useGuidedTarget({ scopeId: guidanceScope, targetId, prompt: prompts[targetId] }, !!nextSteps && !query.isPending && !query.isError && !mutation.isPending && !companyMutation.isPending, editor || companyEditor ? 100 : 30);
 const Container = embedded ? "section" : Card;
 return <Container data-guidance-scope={guidanceScope} className={embedded ? "vendor-staffing-category" : undefined} data-testid={bodyOnly ? "managed-subcontractor-details" : "managed-subcontractor-employees-section"}>
  {nextSteps && <div className="p-3 space-y-2 text-sm"><p>Choose the worker’s actual subcontractor company, then add or open the employee. Review their Site Security role and authorized site access before saving. Enrollment invitations remain optional.</p><button type="button" className="vendor-mini-card-button" onClick={nextSteps.onReturn}>Return to Next Steps</button></div>}
  {!bodyOnly && <CardHeader className="flex flex-row flex-wrap justify-between items-center gap-2">
   <CardTitle>{countOnRight
    ? <><Users style={{ color: "var(--brand-primary)" }} />Vendor Managed</>
    : <WorkforceGroupToggle open={expanded} onToggle={() => setExpanded(value => !value)}><Users className="w-5 h-5 text-[var(--brand-primary)]" />Vendor Managed ({active.length})</WorkforceGroupToggle>}
   </CardTitle>
   <button data-guidance-id="add-company" type="button" className={embedded ? "vendor-staffing-add-link" : "vendor-mini-card-button"} onClick={() => { companyMutation.reset(); setCompanyName(""); setCompanyEditor(true); }} disabled={query.isLoading || query.isError}><Plus className="w-4 h-4" />Add Contractor</button>
   {countOnRight && <WorkforceGroupToggle label={`Vendor Managed (${active.length})`} open={expanded} onToggle={() => setExpanded(value => !value)}>
    ({active.length})
   </WorkforceGroupToggle>}
  </CardHeader>}
  {expanded && <CardContent className="p-0">
   {query.isLoading ? <p data-loading-copy="" className="py-2">Loading contractors…</p> : query.isError ? <p role="alert" className="py-2">Unable to load contractors. <button type="button" onClick={() => void query.refetch()}>Retry</button></p> : !query.data?.items.length ? <p className="py-2 text-sm text-muted-foreground">No contracted employees added yet</p> : <div data-guidance-id="choose-company" className="pb-2">{query.data.items.map(company => <section key={company.id} className="vendor-contractor-group">
    <div className="vendor-contractor-header"><WorkforceGroupToggle open={nextSteps ? expandedCompanies[company.id] !== false : !!expandedCompanies[company.id]} onToggle={() => setExpandedCompanies(previous => ({ ...previous, [company.id]: !(nextSteps ? previous[company.id] !== false : previous[company.id]) }))}>{company.name} ({company.workers.filter(worker => worker.status === "active").length})</WorkforceGroupToggle><button type="button" className="vendor-staffing-add-link" onClick={() => openNew(company)} disabled={company.status !== "managed"}><Plus className="w-4 h-4" />Add Contract Employee</button></div>
    {(nextSteps ? expandedCompanies[company.id] !== false : expandedCompanies[company.id]) && <StaffingSummaryList emptyText="No contracted employees added yet" people={company.workers.filter(worker => worker.status === "active").map(worker => ({
      id: worker.id, name: worker.name, email: worker.email.endsWith("@unenrolled.invalid") ? "" : worker.email, phone: worker.phone,
      role: worker.role === "gate_supervisor" ? "Site Security Supervisor" : "Site Security",
      onOpen: () => { mutation.reset(); setEditor({ companyId: company.id, companyName: company.name, workerId: worker.id, name: worker.name, email: worker.email.endsWith("@unenrolled.invalid") ? "" : worker.email, role: worker.role ?? "gatekeeper", siteIds: [...worker.siteIds], sendInvitation: false }); },
      enrollment: <StaffEnrollmentControl vendorId={vendorId} personKey={`worker:${worker.id}`} name={worker.name} email={worker.email} />,
      remove: <AlertDialog><AlertDialogTrigger asChild><RemovePill aria-label={`Remove ${worker.name}`} disabled={removeMutation.isPending} /></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remove {worker.name}?</AlertDialogTitle><AlertDialogDescription>This ends their staffing relationship with your company and revokes its gate access. Their historical records and login for other companies are retained.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => removeMutation.mutate({ companyId: company.id, workerId: worker.id })}>Remove</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>,
    }))} />}
   </section>)}</div>}
  </CardContent>}
  {removeMutation.isError && <p role="alert" className="px-4 pb-3 text-red-300">{removeMutation.error.message}</p>}
  <Dialog open={companyEditor} onOpenChange={value => { if (!companyMutation.isPending) setCompanyEditor(value); }}><VendorEditFlyout title="Add Contractor" logoSrc={vendor?.logoSquareUrl || vendor?.logoUrl || undefined} logoAlt={`${vendor?.name ?? "Company"} logo`} onClose={() => { if (!companyMutation.isPending) setCompanyEditor(false); }}>
    <form data-guidance-scope={guidanceScope} className="space-y-4" onSubmit={event => { event.preventDefault(); companyMutation.mutate(); }}>
      <p className="text-sm text-muted-foreground">Register a subcontractor company supplying workers to {vendor?.name ?? "your company"}. It does not need to be enrolled or verified yet.</p>
      <div><Label htmlFor="managed-company-name">Company name</Label><Input data-guidance-id="company-name" id="managed-company-name" required maxLength={200} value={companyName} onChange={event => setCompanyName(event.target.value)} /></div>
      {companyMutation.isError && <p role="alert" className="text-red-300">{companyMutation.error.message}</p>}
      <div className="flex gap-2"><button className="vendor-mini-card-button" type="submit" disabled={companyMutation.isPending || !companyName.trim()}>Add Contractor</button><button type="button" className="vendor-mini-card-button" disabled={companyMutation.isPending} onClick={() => setCompanyEditor(false)}>Cancel</button></div>
    </form>
  </VendorEditFlyout></Dialog>
  <Dialog open={!!editor} onOpenChange={value => { if (!value) close(); }}><VendorEditFlyout title={editor?.workerId ? "Contracted Employee Profile" : "Add Contract Employee"} logoSrc={vendor?.logoSquareUrl || vendor?.logoUrl || undefined} logoAlt={`${vendor?.name ?? "Company"} logo`} onClose={close}>
   {editor && <form data-guidance-scope={guidanceScope} className="space-y-4" onSubmit={event => { event.preventDefault(); mutation.mutate(editor); }}>
    <div><Label htmlFor="contractor-company">Subcontractor company</Label><select id="contractor-company" className="staff-type-select" disabled={!!editor.workerId} value={editor.companyId} onChange={event => setEditor({ ...editor, companyId: event.target.value })}>{query.data?.items.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}</select></div>
    <div><Label htmlFor="contractor-role">Assigned role</Label><select id="contractor-role" className="staff-type-select" value={editor.role} onChange={event => setEditor({ ...editor, role: event.target.value as Role })}>{staffRoleOptions(['gate']).filter(role => role.area === 'gate').map(role => <option key={role.label} value={role.label === 'Gate Supervisor' ? 'gate_supervisor' : 'gatekeeper'}>{siteSecurityRoleLabel(role.label)}</option>)}</select></div>
    <div><Label htmlFor="contractor-name">Employee name</Label><Input data-guidance-id="worker-name" id="contractor-name" required readOnly={!!editor.workerId} value={editor.name} onChange={event => setEditor({ ...editor, name: event.target.value })} /></div>
    <fieldset data-guidance-id="site-access"><legend>Site access</legend><p className="text-xs text-muted-foreground mb-2">Choose the sites where this contractor may staff a gate.</p>{query.data?.sites.map(site => <label key={site.id} className="flex gap-2 items-center min-h-11"><BrandedCheckbox checked={editor.siteIds.includes(site.id)} onCheckedChange={checked => setEditor({ ...editor, siteIds: checked ? [...editor.siteIds, site.id] : editor.siteIds.filter(id => id !== site.id) })} />{site.name}</label>)}</fieldset>
    {!editor.workerId && <><div><Label htmlFor="contractor-email">Email (optional)</Label><Input id="contractor-email" type="email" value={editor.email} onChange={event => setEditor({ ...editor, email: event.target.value, sendInvitation: event.target.value ? editor.sendInvitation : false })} /></div><label className="flex gap-2 items-center"><BrandedCheckbox checked={editor.sendInvitation} disabled={!editor.email.trim()} onCheckedChange={checked => setEditor({ ...editor, sendInvitation: !!checked })} />Send an enrollment invitation</label><p className="text-xs text-muted-foreground">Enrollment is optional. Adding this contractor alone sends no invitation and does not verify their qualifications.</p></>}
    {mutation.isError && <p role="alert" className="text-red-300">{mutation.error.message}</p>}
    <div className="flex gap-2"><button data-guidance-id="save-worker" type="submit" className="vendor-mini-card-button" disabled={mutation.isPending || !editor.siteIds.length}>{mutation.isPending ? "Saving…" : editor.workerId ? "Save Changes" : "Add Contract Employee"}</button><button type="button" className="vendor-mini-card-button" disabled={mutation.isPending} onClick={close}>Cancel</button></div>
   </form>}
  </VendorEditFlyout></Dialog>
 </Container>;
}
