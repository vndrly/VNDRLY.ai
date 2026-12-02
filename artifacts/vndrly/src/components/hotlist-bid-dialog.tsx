import { useState, type ReactElement } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { translateApiError } from "@/lib/api-error";
import { hotlistApi, type HotlistJobRow } from "@/lib/hotlist-api";
import { PngPillButton } from "@/components/png-pill-rollover";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function HotlistBidDialog({ job, trigger, preview = false }: {
  job: Pick<HotlistJobRow, "id" | "title" | "myBid">;
  trigger: ReactElement;
  preview?: boolean;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { t } = useTranslation();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    amountUsd: job.myBid?.amountUsd ?? "",
    etaDays: job.myBid?.etaDays != null ? String(job.myBid.etaDays) : "",
    notes: job.myBid?.notes ?? "",
  });
  const bid = useMutation({
    mutationFn: () => hotlistApi.bid(job.id, { amountUsd: parseFloat(form.amountUsd), etaDays: form.etaDays ? parseInt(form.etaDays) : null, notes: form.notes || null }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hotlist", "list", "vendor", user?.vendorId] });
      setOpen(false);
      toast({ title: job.myBid ? "Bid updated" : "Bid placed" });
    },
    onError: (error) => toast({ title: translateApiError(error, t, t("hotlist.errorToasts.bidFailed")), variant: "destructive" }),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{preview ? "Preview bid" : job.myBid ? "Update Bid" : "Place Bid"} — {job.title}</DialogTitle></DialogHeader>
        <form onSubmit={(event) => { event.preventDefault(); if (!preview) bid.mutate(); }} className="space-y-4">
          <div><Label>Bid Amount (USD)</Label><Input required type="number" min="0" step="0.01" value={form.amountUsd} onChange={(e) => setForm({ ...form, amountUsd: e.target.value })} data-testid="input-bid-amount" /></div>
          <div><Label>ETA (days)</Label><Input type="number" min="0" value={form.etaDays} onChange={(e) => setForm({ ...form, etaDays: e.target.value })} data-testid="input-bid-eta" /></div>
          <div><Label>Notes</Label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Crew size, scope clarifications, etc." data-testid="input-bid-notes" /></div>
          <div className="flex gap-2">
            <PngPillButton type="submit" color="brand" disabled={preview || bid.isPending} className="flex-1" data-testid="button-submit-bid">{bid.isPending ? "Saving..." : job.myBid ? "Update Bid" : "Submit Bid"}</PngPillButton>
            <PngPillButton type="button" color="red" onClick={() => setOpen(false)}>Cancel</PngPillButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
