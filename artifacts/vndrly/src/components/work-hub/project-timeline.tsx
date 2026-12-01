import { CheckSquare2, Plus } from "lucide-react";
import { useMemo, useState } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BrandedSelect, WorkHubCardTitle, WorkHubMiniCardButton } from "./chrome";

type Row = Record<string, any>;
const displayDate = (value: unknown) => value ? new Date(String(value)).toLocaleString() : "No date";
const displayMoney = (value: unknown) => value == null ? null : new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(Number(value));

export default function ProjectTimeline({ items, canManage, onCreate, unavailable = false }: {
  items: Row[]; canManage: boolean; onCreate: () => void; unavailable?: boolean;
}) {
  const [days, setDays] = useState("90");
  const [preview, setPreview] = useState<Row | null>(null);
  const projects = useMemo(() => {
    const end = Date.now() + Number(days) * 86_400_000;
    return items.filter((item) => item.calendarType === "project" && new Date(item.startsAt).getTime() <= end);
  }, [days, items]);

  return <>
    <Card className="border-2 border-[color:var(--brand-primary)] bg-white">
      <CardHeader>
        <div className="hub-project-timeline-header flex flex-wrap items-center justify-between gap-3">
          <CardTitle><WorkHubCardTitle icon={CheckSquare2}>Project timeline</WorkHubCardTitle></CardTitle>
          <div className="hub-project-timeline-controls flex items-center gap-2">
            <BrandedSelect aria-label="Project timeline range" value={days} onChange={(event) => setDays(event.target.value)}><option value="30">30 days</option><option value="60">60 days</option><option value="90">90 days</option></BrandedSelect>
            {canManage && <WorkHubMiniCardButton onClick={onCreate}><Plus className="h-4 w-4" />Create Project</WorkHubMiniCardButton>}
          </div>
        </div>
      </CardHeader>
      <CardContent className="grid gap-3">
        {projects.map((item) => <button type="button" key={`timeline-${item.id}`} onClick={() => setPreview(item)} className="group relative rounded-xl border-2 border-[color:var(--brand-primary)] bg-white p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]" aria-label={`Preview ${item.title}`}>
          <div className="flex justify-between gap-3"><div><span className="text-xs uppercase text-muted-foreground">{item.projectName} · {String(item.milestoneStatus ?? "upcoming").replaceAll("_", " ")}</span><h3 className="font-semibold text-black">{item.title}</h3><p className="text-xs">{displayDate(item.startsAt)} – {displayDate(item.endsAt)}</p></div><strong>{item.percentComplete ?? 0}%</strong></div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-[var(--brand-primary)]" style={{ width: `${Math.max(0, Math.min(100, Number(item.percentComplete ?? 0)))}%` }} /></div>
          <div className="pointer-events-none absolute left-4 right-4 top-full z-20 mt-2 hidden rounded-xl border-2 border-[color:var(--brand-primary)] bg-white p-3 text-xs text-black shadow-xl group-hover:block group-focus-visible:block">
            <strong>{item.ownerDisplayName ?? "Unassigned owner"}</strong>
            {item.instructions && <p className="mt-1">{item.instructions}</p>}
            {item.dependencyTitle && <p className="mt-1">Handoff: {item.dependencyTitle}</p>}
            <p className="mt-1 text-muted-foreground">Click for the full milestone.</p>
          </div>
        </button>)}
        {unavailable && <p role="status" className="py-6 text-center text-sm text-muted-foreground">Project schedule unavailable. Try again when connected.</p>}
        {!unavailable && !projects.length && <p className="py-6 text-center text-sm text-muted-foreground">No shared project milestones in this range.</p>}
      </CardContent>
    </Card>
    <Dialog open={Boolean(preview)} onOpenChange={(open) => { if (!open) setPreview(null); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{preview?.title}</DialogTitle><DialogDescription>{preview?.projectName ?? "Project milestone"}</DialogDescription></DialogHeader>
        {preview && <dl className="grid gap-3 text-sm sm:grid-cols-2"><div><dt className="text-muted-foreground">Dates</dt><dd>{displayDate(preview.startsAt)} – {displayDate(preview.endsAt)}</dd></div><div><dt className="text-muted-foreground">Status</dt><dd>{String(preview.milestoneStatus ?? "upcoming").replaceAll("_", " ")}</dd></div><div><dt className="text-muted-foreground">Completion</dt><dd>{preview.percentComplete ?? 0}%</dd></div><div><dt className="text-muted-foreground">Owner</dt><dd>{preview.ownerDisplayName ?? "Unassigned"}</dd></div>{preview.siteName && <div><dt className="text-muted-foreground">Location</dt><dd>{preview.siteName}</dd></div>}{preview.instructions && <div className="sm:col-span-2"><dt className="text-muted-foreground">Instructions</dt><dd>{preview.instructions}</dd></div>}{preview.dependencyTitle && <div className="sm:col-span-2"><dt className="text-muted-foreground">Related handoff</dt><dd>{preview.dependencyTitle}</dd></div>}{preview.blockers && <div className="sm:col-span-2"><dt className="text-muted-foreground">Blockers</dt><dd>{preview.blockers}</dd></div>}{preview.ticketNumber && <div><dt className="text-muted-foreground">Ticket</dt><dd>{preview.ticketNumber}</dd></div>}{preview.afeCode && <div><dt className="text-muted-foreground">AFE</dt><dd>{preview.afeCode}</dd></div>}{displayMoney(preview.budgetAmount) && <div><dt className="text-muted-foreground">Budget</dt><dd>{displayMoney(preview.budgetAmount)}</dd></div>}{displayMoney(preview.budgetUsedAmount) && <div><dt className="text-muted-foreground">Budget used</dt><dd>{displayMoney(preview.budgetUsedAmount)}</dd></div>}{displayMoney(preview.invoicedAmount) && <div><dt className="text-muted-foreground">Invoiced</dt><dd>{displayMoney(preview.invoicedAmount)}</dd></div>}{preview.invoiceReference && <div><dt className="text-muted-foreground">Invoice</dt><dd>{preview.invoiceReference}</dd></div>}</dl>}
      </DialogContent>
    </Dialog>
  </>;
}
