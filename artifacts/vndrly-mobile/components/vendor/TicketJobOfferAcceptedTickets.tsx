import React,{useContext,useRef,useState} from 'react';
import {randomUUID} from 'expo-crypto';
import {useVendorTranslation as useTranslation} from './VendorTranslation';
import {createMarketplaceJobTicket,useListMarketplaceJobTickets,type MarketplaceJobOffer} from '@workspace/api-client-react';
import {OfferBox,OfferText,OfferLink,OfferNavigation,CardHeading,ClipboardList,TogglePillButton,TicketDateInput} from './TicketJobOfferUI';
/** Shift tickets inherit scope, vendor, service, terms and AFE from the accepted job. */
export default function AcceptedJobTickets({ offer, showCreateForm = true }: { offer: MarketplaceJobOffer; showCreateForm?: boolean }) {
  const { t } = useTranslation();
  const navigate = useContext(OfferNavigation);
  const tickets = useListMarketplaceJobTickets(offer.id);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const operation = useRef<{ fingerprint: string; key: string } | null>(null);
  const locked = useRef(false);
  return <OfferBox element="section" className="vwin-job-tickets space-y-3 rounded border p-3" aria-label={t("jobOffers.jobTickets")}>
    <CardHeading as="h4" icon={<ClipboardList aria-hidden="true" />}>{t("jobOffers.jobTickets")}</CardHeading>
    <OfferText element="p">{t("jobOffers.ticketInheritance", { job: offer.id, afe: offer.afeReference ?? "—" })}</OfferText>
    {tickets.isError && <OfferText element="p" role="alert">{t("jobOffers.ticketFailed")}</OfferText>}
    <OfferBox element="ul" className="space-y-1">{tickets.data?.items.map((ticket) => <OfferBox element="li" key={ticket.id}>
      <OfferLink className="underline" href={`/tickets/${ticket.id}`}>#{ticket.id}</OfferLink> · {ticket.status.replaceAll("_", " ")}
      {ticket.scheduledStartAt && <> · {new Date(ticket.scheduledStartAt).toLocaleString()}</>}
    </OfferBox>)}</OfferBox>
    {showCreateForm && <OfferBox element="form" className="vwin-form-stack space-y-3" onSubmit={async (event: {preventDefault:()=>void}) => {
      event.preventDefault();
      if (locked.current) return;
      const from = Date.parse(start), to = Date.parse(end);
      if (!offer.afeReference?.trim() || !Number.isFinite(from) || !Number.isFinite(to) || to <= from ||
          !offer.scheduledStartAt || !offer.scheduledEndAt || from < Date.parse(offer.scheduledStartAt) || to > Date.parse(offer.scheduledEndAt)) {
        setError(true); return;
      }
      const body = { requestedStartAt: new Date(from).toISOString(), requestedEndAt: new Date(to).toISOString() };
      const fingerprint = JSON.stringify(body);
      if (operation.current?.fingerprint !== fingerprint) operation.current = { fingerprint, key: randomUUID() };
      locked.current = true; setBusy(true); setError(false);
      try {
        const result = await createMarketplaceJobTicket(offer.id, body, { headers: { "Idempotency-Key": operation.current.key } });
        await tickets.refetch();
        navigate(`/tickets/${result.ticketId}`);
      } catch { setError(true); }
      finally { locked.current = false; setBusy(false); }
    }}>
      <OfferBox element="div" className="vwin-form-grid grid gap-3 sm:grid-cols-2">
        <OfferBox element="label" className="grid gap-1 text-sm">{t("jobOffers.ticketStart")}
          <TicketDateInput label={t("jobOffers.ticketStart")} type="datetime-local" required value={start} disabled={busy} onChange={(event: {target:{value:string}}) => setStart(event.target.value)} />
        </OfferBox>
        <OfferBox element="label" className="grid gap-1 text-sm">{t("jobOffers.ticketEnd")}
          <TicketDateInput label={t("jobOffers.ticketEnd")} type="datetime-local" required value={end} disabled={busy} onChange={(event: {target:{value:string}}) => setEnd(event.target.value)} />
        </OfferBox>
      </OfferBox>
      <OfferText element="p" className="text-sm text-muted-foreground">{t("jobOffers.ticketSchedule")}</OfferText>
      {error && <OfferText element="p" role="alert">{t("jobOffers.ticketFailed")}</OfferText>}
      <TogglePillButton color="blue" type="submit" disabled={busy || !offer.afeReference?.trim()}>{t("jobOffers.createTicket")}</TogglePillButton>
    </OfferBox>}
  </OfferBox>;
}
