import React,{useRef,useState} from 'react';
import {randomUUID} from 'expo-crypto';
import {useVendorTranslation as useTranslation} from './VendorTranslation';
import {useListVendorMarketplaceJobOffers,getMarketplaceJobOffer,reviewMarketplaceJobOffer,acceptMarketplaceJobOffer,declineMarketplaceJobOffer,type MarketplaceJobOffer} from '@workspace/api-client-react';
import {openIosAdminRoute} from '@/lib/ios-admin-host';
import {OfferBox,OfferText,OfferLink,OfferNavigation,SiteComMiniButton,RefreshCw,PngPillButton,CardHeading} from './TicketJobOfferUI';
import JobOfferSummary from './TicketJobOfferSummary';
import AcceptedJobTickets from './TicketJobOfferAcceptedTickets';
export default function VendorJobOfferInbox({
  vendorId,
  embedded = false,
  onNavigate,
}: {
  vendorId: number;
  embedded?: boolean;
  onNavigate?:(path:string)=>void;
}) {
  const { t } = useTranslation();
  const navigate = onNavigate ?? openIosAdminRoute;
  const inbox = useListVendorMarketplaceJobOffers(vendorId);
  const [selected, setSelected] = useState<MarketplaceJobOffer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const operation = useRef<{
    offerId: number;
    version: number;
    key: string;
  } | null>(null);
  const locked = useRef(false);
  const isOpen = (offer: MarketplaceJobOffer) =>
    ["offered", "vendor_reviewing"].includes(offer.status) &&
    !!offer.expiresAt &&
    Date.parse(offer.expiresAt) > Date.now();
  const run = async (action: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(false);
    try {
      await action();
    } catch {
      setSelected(null);
      setError(true);
      await inbox.refetch();
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };
  const decide = (action: "accept" | "decline") =>
    run(async () => {
      if (!selected || !isOpen(selected)) throw new Error("Expired offer");
      if (action === "accept") {
        if (
          operation.current?.offerId !== selected.id ||
          operation.current.version !== selected.version
        )
          operation.current = {
            offerId: selected.id,
            version: selected.version,
            key: randomUUID(),
          };
        const result = await acceptMarketplaceJobOffer(
          selected.id,
          { version: selected.version },
          { headers: { "Idempotency-Key": operation.current.key } },
        );
        setSelected(null);
        void inbox.refetch();
        navigate(`/tickets/${result.ticketId}`);
      } else {
        await declineMarketplaceJobOffer(selected.id, {
          version: selected.version,
        });
        setSelected(null);
        await inbox.refetch();
      }
    });
  return (
    <OfferNavigation.Provider value={navigate}><OfferBox element="section" data-card-layout
      className={`marketplace-job-inbox space-y-3 ${embedded ? "marketplace-job-inbox-embedded" : "rounded border p-4"}`}
      aria-label={t("jobOffers.inbox")}
    >
      <OfferBox element="header" className="marketplace-job-inbox-header">
      <CardHeading as="h2" className="font-semibold">{embedded ? "Job Offers" : t("jobOffers.inbox")}</CardHeading>
      <SiteComMiniButton
        icon={<RefreshCw aria-hidden="true" />}
        aria-label={t("jobOffers.refresh")}
        title={t("jobOffers.refresh")}
        disabled={busy || inbox.isFetching}
        onClick={() => {
          setSelected(null);
          void inbox.refetch();
        }}
      />
      </OfferBox>
      {(error || inbox.isError) && <OfferText element="p" role="alert">{t("jobOffers.changed")}</OfferText>}
      {inbox.isLoading && <OfferText element="p" role="status">{t("jobOffers.loading")}</OfferText>}
      {inbox.data?.items.length === 0 && <OfferText element="p">{t("jobOffers.empty")}</OfferText>}
      {inbox.data?.items.map((offer) => (
        <OfferBox element="article" key={offer.id} className="space-y-2 rounded border p-3">
          <OfferText element="p">
            {t("jobOffers.offerNumber", { number: offer.id })} ·{" "}
            {t(`jobOffers.status.${offer.status}`)}
          </OfferText>
          <OfferText element="p">{offer.scope}</OfferText>
          {isOpen(offer) && (
            <PngPillButton
              color="blue"
              disabled={busy || inbox.isFetching}
              type="button"
              onClick={() =>
                void run(async () => {
                  const current = await getMarketplaceJobOffer(offer.id);
                  if (!isOpen(current))
                    throw new Error("Offer is no longer open");
                  setSelected(
                    current.status === "offered"
                      ? await reviewMarketplaceJobOffer(current.id, {
                          version: current.version,
                        })
                      : current,
                  );
                })
              }
            >
              {t("jobOffers.review")}
            </PngPillButton>
          )}
          {offer.createdTicketId && (
            <OfferLink className="underline" href={`/tickets/${offer.createdTicketId}`}>
              {t("jobOffers.openTicket")}
            </OfferLink>
          )}
          {offer.status === "accepted" && <AcceptedJobTickets offer={offer} showCreateForm={false} />}
        </OfferBox>
      ))}
      {selected && (
        <OfferBox element="section" data-card-layout
          aria-label={t("jobOffers.confirmAccept")}
          className="space-y-3 rounded border p-3"
        >
          <CardHeading as="h3">{t("jobOffers.confirmAccept")}</CardHeading>
          <JobOfferSummary offer={selected} />
          <PngPillButton
            color="green"
            type="button"
            disabled={busy || inbox.isFetching || !isOpen(selected)}
            onClick={() => void decide("accept")}
          >
            {t("jobOffers.accept")}
          </PngPillButton>
          <PngPillButton
            color="red"
            type="button"
            disabled={busy || inbox.isFetching || !isOpen(selected)}
            onClick={() => void decide("decline")}
          >
            {t("jobOffers.decline")}
          </PngPillButton>
        </OfferBox>
      )}
    </OfferBox></OfferNavigation.Provider>
  );
}
