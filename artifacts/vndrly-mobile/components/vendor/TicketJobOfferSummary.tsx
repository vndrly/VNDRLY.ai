import React from 'react';
import {useVendorTranslation as useTranslation} from './VendorTranslation';
import type {MarketplaceJobOffer} from '@workspace/api-client-react';
import {OfferBox,OfferText,OfferLink} from './TicketJobOfferUI';
/** Explicit commercial projection: never render the complete server record/evidence. */
export default function JobOfferSummary({
  offer,
}: {
  offer: MarketplaceJobOffer;
}) {
  const { t } = useTranslation();
  const terms = offer.commercialSnapshot;
  const display = (value: unknown) =>
    typeof value === "string" || typeof value === "number"
      ? String(value)
      : "—";
  return (
    <OfferBox element="div" className="space-y-2 text-sm">
      <OfferText element="p">
        {t("jobOffers.identity", {
          offer: offer.id,
          partner: offer.partnerId,
          site: offer.siteLocationId,
          service: offer.workTypeId,
        })}
      </OfferText>
      <OfferText element="p">{offer.scope}</OfferText>
      {terms.gateContractor === true && <OfferText element="p">{t("partnerMarketplace.gateDesignation")}</OfferText>}
      <OfferText element="p">
        {display(terms.currency)} {Number(terms.unitPrice).toFixed(2)} /{" "}
        {display(terms.unit)}
      </OfferText>
      {terms.automaticBilling === "manual_billing_required" && (
        <OfferText element="p" role="status">{t("jobOffers.manualBillingRequired")}</OfferText>
      )}
      {terms.automaticBilling === "hourly_usd" &&
        terms.billingRules != null &&
        typeof terms.billingRules === "object" && (
          <OfferText element="p">
            {t(
              "jobOffers.overtimeTerms",
              terms.billingRules as Record<string, unknown>,
            )}
          </OfferText>
        )}
      {terms.rateComponents != null &&
        typeof terms.rateComponents === "object" &&
        Object.keys(terms.rateComponents).length > 0 && (
          <OfferBox element="div">
            <OfferText element="p">{t("jobOffers.rateComponents")}</OfferText>
            <OfferText element="pre" className="whitespace-pre-wrap">
              {JSON.stringify(terms.rateComponents, null, 2)}
            </OfferText>
          </OfferBox>
        )}
      {typeof terms.commercialConditions === "string" && (
        <OfferText element="p">{terms.commercialConditions}</OfferText>
      )}
      {typeof terms.notes === "string" && <OfferText element="p">{terms.notes}</OfferText>}
      <OfferText element="p">
        {t("partnerMarketplace.crews")}: {offer.crewCount}
      </OfferText>
      <OfferText element="p">
        {t("partnerMarketplace.start")}:{" "}
        {offer.scheduledStartAt
          ? new Date(offer.scheduledStartAt).toLocaleString()
          : "—"}
      </OfferText>
      <OfferText element="p">
        {t("partnerMarketplace.end")}:{" "}
        {offer.scheduledEndAt
          ? new Date(offer.scheduledEndAt).toLocaleString()
          : "—"}
      </OfferText>
      <OfferText element="p">
        {t("partnerMarketplace.expires")}:{" "}
        {offer.expiresAt ? new Date(offer.expiresAt).toLocaleString() : "—"}
      </OfferText>
      {offer.afeReference && (
        <OfferText element="p">
          {t("partnerMarketplace.afe")}: {offer.afeReference}
        </OfferText>
      )}
      {offer.afeReference?.startsWith("PENDING-") && <OfferText element="p" role="status">{t("partnerMarketplace.temporaryAfe")}</OfferText>}
      {offer.poReference && (
        <OfferText element="p">
          {t("partnerMarketplace.po")}: {offer.poReference}
        </OfferText>
      )}
      {offer.attachments
        ?.filter((url) => url.startsWith("https://"))
        .map((url, index) => (
          <OfferLink
            className="block underline"
            key={url}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("jobOffers.attachment", { number: index + 1 })}
          </OfferLink>
        ))}
    </OfferBox>
  );
}
