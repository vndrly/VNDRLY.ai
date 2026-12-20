import React,{useState,type ReactElement} from 'react';
import {useMutation,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '@/hooks/use-auth';
import {useVendorTranslation as useTranslation} from './VendorTranslation';
import {translateApiError} from '../../../vndrly/src/lib/api-error';
import type {HotlistJobRow} from '../../../vndrly/src/lib/hotlist-api';
import {hotlistApi} from './TicketHotlistData';
import {useToast,HotlistBox,HotlistText,PngPillButton,Dialog,DialogContent,DialogHeader,DialogTitle,Input,Label,Textarea} from './TicketHotlistUI';
function validBidForm(form:{amountUsd:string;etaDays:string}){const amount=Number(form.amountUsd),eta=Number(form.etaDays);return !!form.amountUsd.trim()&&Number.isFinite(amount)&&amount>=0&&Math.abs(amount*100-Math.round(amount*100))<0.00001&&(!form.etaDays.trim()||(Number.isInteger(eta)&&eta>=0));}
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
    <>
      {React.cloneElement(trigger as React.ReactElement<any>,{onPress:()=>setOpen(true)})}
      <Dialog open={open} onOpenChange={setOpen}>

      <DialogContent>
        <DialogHeader><DialogTitle>{preview ? "Preview bid" : job.myBid ? "Update Bid" : "Place Bid"} — {job.title}</DialogTitle></DialogHeader>
        <HotlistBox element="form" onSubmit={(event: {preventDefault:()=>void}) => { event.preventDefault(); if (!preview && validBidForm(form)) bid.mutate(); }} className="space-y-4">
          <HotlistBox element="div"><Label>Bid Amount (USD)</Label><Input type="number" min="0" step="0.01" value={form.amountUsd} onChange={(e: {target:{value:string}}) => setForm({ ...form, amountUsd: e.target.value })} data-testid="input-bid-amount" /></HotlistBox>
          <HotlistBox element="div"><Label>ETA (days)</Label><Input type="number" min="0" value={form.etaDays} onChange={(e: {target:{value:string}}) => setForm({ ...form, etaDays: e.target.value })} data-testid="input-bid-eta" /></HotlistBox>
          <HotlistBox element="div"><Label>Notes</Label><Textarea value={form.notes} onChange={(e: {target:{value:string}}) => setForm({ ...form, notes: e.target.value })} placeholder="Crew size, scope clarifications, etc." data-testid="input-bid-notes" /></HotlistBox>
          <HotlistBox element="div" className="flex gap-2">
            <PngPillButton type="submit" color="brand" disabled={preview || bid.isPending} className="flex-1" data-testid="button-submit-bid">{bid.isPending ? "Saving..." : job.myBid ? "Update Bid" : "Submit Bid"}</PngPillButton>
            <PngPillButton type="button" color="red" onClick={() => setOpen(false)}>Cancel</PngPillButton>
          </HotlistBox>
        </HotlistBox>
      </DialogContent>
    </Dialog></>
  );
}
