import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { workHubRequest } from "@/lib/work-hub-client";
import { BrandedInput, WorkHubMiniCardButton } from "./chrome";
import { formatTicketTrackingNumber } from "@workspace/db/format";

export type TaskTicketSelection = { ticketId: number; serviceIds: number[] };
export type TicketService = { id: number; code: string | null; name: string; description: string | null };
export function TaskTicketPicker({ owner, value, onChange }: { owner: { type: "vendor" | "partner"; id: number }; value: TaskTicketSelection | null; onChange: (value: TaskTicketSelection | null) => void }) {
  const [number, setNumber] = useState("");
  const [search, setSearch] = useState("");
  const find = useMutation({ mutationFn: () => workHubRequest<{ id: number; siteName: string; partnerName: string; status: string; services: TicketService[] }>(`/task-ticket-options?${new URLSearchParams({ number: number.trim(), ownerType: owner.type, ownerId: String(owner.id) })}`), onSuccess: ticket => { setSearch(""); onChange({ ticketId: ticket.id, serviceIds: [] }); } });
  const query = search.toLowerCase().trim();
  return <section className="grid gap-2" aria-label="Ticket services">
    <div className="flex items-end gap-2"><label className="grid flex-1 gap-1">Ticket number<BrandedInput value={number} onChange={event => { setNumber(event.target.value); onChange(null); find.reset(); }} /></label>
      <WorkHubMiniCardButton disabled={!number.trim() || find.isPending} onClick={() => find.mutate()}>Find ticket</WorkHubMiniCardButton></div>
    {find.error && <p role="alert">{find.error.message}</p>}
    {find.data && <>
      <div><strong>{formatTicketTrackingNumber(find.data.id)} · {find.data.partnerName}</strong><p className="text-xs">{find.data.siteName}</p></div>
      <label className="grid gap-1">Services for this task<BrandedInput aria-label="Search service codes and descriptions" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <div className="grid max-h-52 gap-2 overflow-y-auto" aria-label="Partner service catalog">
        {find.data.services.filter(service => [service.code, service.name, service.description].some(text => text?.toLowerCase().includes(query))).map(service => <label key={service.id} className="flex items-start gap-2 rounded-md border p-2">
          <input type="checkbox" checked={value?.serviceIds.includes(service.id) ?? false} onChange={event => onChange({ ticketId: find.data!.id, serviceIds: event.target.checked ? [...(value?.serviceIds ?? []), service.id] : (value?.serviceIds ?? []).filter(id => id !== service.id) })} />
          <span><strong>{service.code ? `${service.code} · ` : ""}{service.name}</strong>{service.description && <span className="block text-xs">{service.description}</span>}</span>
        </label>)}
      </div>
      {!find.data.services.length && <p className="text-xs">No matching vendor services are available in this partner's catalog.</p>}
      <p className="text-xs">{value?.serviceIds.length ?? 0} selected. Work from each person and visit will accumulate on this ticket; this does not add a charge or complete the ticket.</p>
    </>}
  </section>;
}
