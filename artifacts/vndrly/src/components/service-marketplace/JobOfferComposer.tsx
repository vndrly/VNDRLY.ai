import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { MarketplaceRankedVendor } from "@workspace/api-client-react";
import { PngPillButton as TogglePillButton } from "@/components/png-pill-rollover";

/** Draft handoff to the offer API. Prices and eligibility are derived by the server. */
export interface CreateJobOfferInput {
  partnerId: number;
  workTypeId: number;
  vendorId: number;
  vendorCapabilityId: number;
  vendorPartnerServiceOfferId: number;
  siteLocationId: number;
  scope: string;
  requestedStartAt: string;
  requestedEndAt: string;
  crewCount: number;
  afeCode?: string;
  poNumber?: string;
  attachmentUrls: string[];
  expiresAt: string;
}

export default function JobOfferComposer({
  partnerId,
  workTypeId,
  siteLocationId,
  vendor,
  initialStartAt = "",
  initialEndAt = "",
  crewCount = 1,
  onPrepared,
  isChecking = false,
}: {
  partnerId: number;
  workTypeId: number;
  siteLocationId: number;
  vendor: MarketplaceRankedVendor;
  initialStartAt?: string;
  initialEndAt?: string;
  crewCount?: number;
  onPrepared?: (draft: CreateJobOfferInput) => void;
  isChecking?: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [form, setForm] = useState({
    scope: "",
    start: initialStartAt,
    end: initialEndAt,
    crews: String(crewCount),
    afe: "",
    po: "",
    attachments: "",
    expires: "",
  });
  const [error, setError] = useState(false);
  const [prepared, setPrepared] = useState(false);
  const field = (key: keyof typeof form, label: string, type = "text") => (
    <label className="grid gap-1 text-sm" htmlFor={`${id}-${key}`}>
      {t(`partnerMarketplace.${label}`)}
      <input
        id={`${id}-${key}`}
        type={type}
        className="rounded border bg-background p-2"
        value={form[key]}
        onChange={(e) => {
          setForm({ ...form, [key]: e.target.value });
          setPrepared(false);
        }}
      />
    </label>
  );
  return (
    <form
      className="space-y-3 rounded border p-4"
      aria-label={t("partnerMarketplace.composer")}
      onSubmit={(event) => {
        event.preventDefault();
        const start = Date.parse(form.start),
          end = Date.parse(form.end),
          expires = Date.parse(form.expires);
        const crews = Number(form.crews);
        const attachments = form.attachments
          .split(/\r?\n/)
          .map((url) => url.trim())
          .filter(Boolean);
        const validUrls = attachments.every((raw) => {
          try {
            return new URL(raw).protocol === "https:";
          } catch {
            return false;
          }
        });
        if (
          isChecking ||
          !vendor.offerable ||
          !vendor.eligibility.eligible ||
          !form.scope.trim() ||
          form.scope.trim().length > 10000 ||
          !Number.isFinite(start) ||
          !Number.isFinite(end) ||
          end <= start ||
          !Number.isFinite(expires) ||
          expires <= Date.now() ||
          expires > start ||
          !Number.isInteger(crews) ||
          crews < 1 ||
          crews > 100000 ||
          crews > vendor.eligibility.facts.availableCapacity ||
          !validUrls ||
          attachments.length > 20
        ) {
          setError(true);
          setPrepared(false);
          return;
        }
        const draft: CreateJobOfferInput = {
          partnerId,
          workTypeId,
          vendorId: vendor.vendorId,
          vendorCapabilityId: vendor.capabilityId,
          vendorPartnerServiceOfferId: vendor.offer.id,
          siteLocationId,
          scope: form.scope.trim(),
          requestedStartAt: new Date(start).toISOString(),
          requestedEndAt: new Date(end).toISOString(),
          crewCount: crews,
          attachmentUrls: attachments,
          expiresAt: new Date(expires).toISOString(),
          ...(form.afe.trim() ? { afeCode: form.afe.trim() } : {}),
          ...(form.po.trim() ? { poNumber: form.po.trim() } : {}),
        };
        setError(false);
        setPrepared(true);
        onPrepared?.(draft);
      }}
    >
      <h4 className="font-semibold">
        {t("partnerMarketplace.composer")} · {vendor.vendorName}
      </h4>
      <p className="text-sm">
        {t("partnerMarketplace.rateBasis")}: {vendor.offer.currency}{" "}
        {vendor.offer.unitPrice.toFixed(2)} / {vendor.offer.unit}
      </p>
      <p className="text-sm text-muted-foreground">
        {t("partnerMarketplace.savedTerms")}
      </p>
      {field("scope", "scope")}
      <div className="grid gap-3 sm:grid-cols-2">
        {field("start", "start", "datetime-local")}
        {field("end", "end", "datetime-local")}
        {field("crews", "crews", "number")}
        {field("expires", "expires", "datetime-local")}
        {field("afe", "afe")}
        {field("po", "po")}
      </div>
      <label className="grid gap-1 text-sm" htmlFor={`${id}-attachments`}>
        {t("partnerMarketplace.attachments")}
        <textarea
          id={`${id}-attachments`}
          className="rounded border bg-background p-2"
          value={form.attachments}
          onChange={(e) => {
            setForm({ ...form, attachments: e.target.value });
            setPrepared(false);
          }}
        />
      </label>
      {error && <p role="alert">{t("partnerMarketplace.invalidDraft")}</p>}
      <TogglePillButton
        color="blue"
        type="submit"
        disabled={
          isChecking || !vendor.offerable || !vendor.eligibility.eligible
        }
      >
        {t("partnerMarketplace.prepareDraft")}
      </TogglePillButton>
      {prepared && <p role="status">{t("partnerMarketplace.prepared")}</p>}
    </form>
  );
}
