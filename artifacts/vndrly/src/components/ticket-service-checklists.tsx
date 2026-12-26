import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ListChecks, Plus } from "lucide-react";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { VendorEditFlyout } from "@/components/vendor-edit-flyout";
import { ModalDismissButton } from "@/components/modal-dismiss-button";
import { ProfileActionButton } from "@/components/gate-profile-chrome";
import { WorkHubMiniCardButton } from "@/components/work-hub/chrome";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import { commandEnvelope, isWorkHubAdmin, workHubRequest } from "@/lib/work-hub-client";
import "./ticket-service-checklists.css";

type Item = { id: string; label: string };
type Checklist = { id: string; name: string; currentVersion: number; items: Item[]; responses: Record<string, boolean>; status: string };
type Payload = { workTypeId: number | null; workTypeName: string | null; vendorId: number; checklists: Checklist[] };

async function readChecklists(ticketId: number): Promise<Payload> {
  const response = await fetch(`/api/tickets/${ticketId}/service-checklists`, { credentials: "include" });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.message ?? "Checklist could not be loaded");
  return body;
}

export function TicketServiceChecklists({ ticketId }: { ticketId: number }) {
  const { user } = useAuth();
  const brand = useBrand();
  const queryClient = useQueryClient();
  const canModify = isWorkHubAdmin(user);
  const [modifyOpen, setModifyOpen] = useState(false);
  const [editing, setEditing] = useState<Checklist | null>(null);
  const [draft, setDraft] = useState({ name: "", fields: "" });
  const checklists = useQuery({ queryKey: ["ticket-service-checklists", ticketId], enabled: Boolean(user && ticketId), queryFn: () => readChecklists(ticketId) });
  const data = user ? checklists.data : undefined;
  const saveResponses = useMutation({
    mutationFn: ({ id, responses }: { id: string; responses: Record<string, boolean> }) => fetch(`/api/tickets/${ticketId}/service-checklists/${id}/respond`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ responses }) }).then(async response => { if (!response.ok) throw new Error("Checklist could not be saved"); return response.json(); }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ticket-service-checklists", ticketId] }),
  });
  const publish = useMutation({
    mutationFn: () => {
      if (!data?.vendorId || !data.workTypeId) throw new Error("This ticket has no service");
      // Keep answers attached to their original item when lines move. New or
      // renamed items need a fresh identity rather than inheriting a checkmark.
      const remaining = [...(editing?.items ?? [])];
      const definition = draft.fields.split("\n").map(label => label.trim()).filter(Boolean).map(label => {
        const index = remaining.findIndex(item => item.label === label);
        const item = index >= 0 ? remaining.splice(index, 1)[0] : undefined;
        return { id: item?.id ?? crypto.randomUUID(), label, type: "checkbox", required: true };
      });
      return workHubRequest(editing ? `/admin/checklists/${editing.id}` : "/admin/checklists", { method: editing ? "PATCH" : "POST", body: JSON.stringify(commandEnvelope({ type: "vendor", id: data.vendorId }, { name: draft.name, workTypeId: data.workTypeId, definition }, crypto.randomUUID(), editing?.currentVersion)) });
    },
    onSuccess: () => { setEditing(null); setDraft({ name: "", fields: "" }); void queryClient.invalidateQueries({ queryKey: ["ticket-service-checklists", ticketId] }); },
  });
  const remove = useMutation({
    mutationFn: (id: string) => workHubRequest(`/admin/checklists/${id}`, { method: "DELETE", body: JSON.stringify(commandEnvelope({ type: "vendor", id: data!.vendorId }, {})) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ticket-service-checklists", ticketId] }),
  });
  const openCreate = () => { publish.reset(); setEditing(null); setDraft({ name: data?.workTypeName ? `${data.workTypeName} checklist` : "", fields: "Inspect equipment\nConfirm PPE\nRecord exceptions" }); setModifyOpen(true); };
  return <Card data-testid="card-ticket-checklists">
    <CardHeader className="flex flex-row items-center justify-between gap-3">
      <CardTitle className="flex items-center gap-2"><ListChecks className="w-5 h-5" style={{ color: "var(--brand-primary, #f59e0b)" }} />My Checklists</CardTitle>
      {canModify && <SiteComMiniButton icon={<Plus aria-hidden="true" />} aria-label="Add Checklist" title="Add Checklist" onClick={openCreate} />}
    </CardHeader>
    <CardContent className="space-y-3">
      {checklists.isPending && <p role="status" className="text-sm text-muted-foreground">Loading checklists…</p>}
      {checklists.isError && <p role="alert" className="text-sm text-muted-foreground">Checklist could not be loaded.</p>}
      {saveResponses.isError && <p role="alert">Checklist could not be saved. Please try again.</p>}
      {data && !data.checklists.length && <p className="text-sm text-muted-foreground">No checklist for this service.</p>}
      {data?.checklists.map(checklist => <section key={checklist.id} aria-label={checklist.name} className="space-y-2">
        <h3 className="text-sm font-semibold">{checklist.name}</h3>
        {checklist.items.map(item => <label key={item.id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={checklist.responses[item.id] === true} disabled={saveResponses.isPending} onChange={() => saveResponses.mutate({ id: checklist.id, responses: { ...checklist.responses, [item.id]: checklist.responses[item.id] !== true } })} />
          <span>{item.label}</span>
        </label>)}
      </section>)}
    </CardContent>
    {canModify && <Dialog open={modifyOpen} onOpenChange={setModifyOpen}>
      <VendorEditFlyout className="managed-crews-dialog ticket-checklist-dialog" title="Add checklist" logoSrc={brand.logoSquareUrl || brand.logoUrl || undefined} logoAlt={`${brand.name} logo`} onClose={() => setModifyOpen(false)} showDefaultFooter={false}>
        <div className="managed-crews-page space-y-4">
          <p className="text-sm text-muted-foreground">Service: {data?.workTypeName ?? "This ticket"}</p>
          {(data?.checklists ?? []).map(checklist => <div key={checklist.id} className="flex items-center justify-between gap-2">
            <span className="text-sm">{checklist.name}</span>
            <span className="flex gap-2">
              <WorkHubMiniCardButton disabled={publish.isPending || remove.isPending} onClick={() => { publish.reset(); setEditing(checklist); setDraft({ name: checklist.name, fields: checklist.items.map(item => item.label).join("\n") }); }}>Edit</WorkHubMiniCardButton>
              <WorkHubMiniCardButton data-tone="red" disabled={publish.isPending || remove.isPending} onClick={() => remove.mutate(checklist.id)}>Delete</WorkHubMiniCardButton>
            </span>
          </div>)}
          {remove.isError && <p role="alert">Checklist could not be deleted. Please try again.</p>}
          <form className="space-y-3" onSubmit={event => { event.preventDefault(); publish.mutate(); }}>
            <label className="grid gap-1 text-sm">Name<Input value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} required /></label>
            <label className="grid gap-1 text-sm">Fields (one per line)<Textarea rows={5} value={draft.fields} onChange={event => setDraft({ ...draft, fields: event.target.value })} required /></label>
            {publish.isError && <p role="alert" className="text-sm text-muted-foreground">{publish.error.message}</p>}
            <footer className="flex gap-2">
              <ProfileActionButton type="submit" color="brand" disabled={publish.isPending || !data?.workTypeId}>{editing ? "Save changes" : "Create checklist"}</ProfileActionButton>
              <ModalDismissButton disabled={publish.isPending} onClick={() => setModifyOpen(false)} />
            </footer>
          </form>
        </div>
      </VendorEditFlyout>
    </Dialog>}
  </Card>;
}
