import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { MarketplaceRankedVendor } from "@workspace/api-client-react";
import { Dialog } from "@/components/ui/dialog";
import { VendorEditFlyout } from "@/components/vendor-edit-flyout";
import { catalogRequest } from "./catalog-handshake-client";
type Profile = {
  company: {
    name: string;
    logoSquareUrl: string | null;
    logoUrl: string | null;
    blurb: string | null;
    businessPhone: string | null;
    hoursOfOperation: string | null;
    operatingRadiusMiles: number | null;
  };
  services: {
    id: number;
    name: string;
    definition: string;
    rates: ({ unitPrice: number; unit: string; currency: string } | null)[];
  }[];
};
export default function VendorPublicProfileButton({
  vendor,
}: {
  vendor: MarketplaceRankedVendor;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useTranslation();
  const profile = useQuery({
    queryKey: ["marketplace-public-profile", vendor.vendorId],
    queryFn: () =>
      catalogRequest<Profile>(
        `/service-catalog/vendors/${vendor.vendorId}/profile`,
      ),
    enabled: open,
    retry: false,
  });
  return (
    <>
      <button
        type="button"
        className="text-left hover:text-[var(--brand-primary)]"
        onClick={() => setOpen(true)}
        aria-label={t("catalogHandshake.openProfile", {
          name: vendor.vendorName,
        })}
      >
        {vendor.vendorName}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <VendorEditFlyout
          title={profile.data?.company.name ?? vendor.vendorName}
          logoSrc={
            profile.data?.company.logoSquareUrl ||
            profile.data?.company.logoUrl ||
            undefined
          }
          logoAlt={`${vendor.vendorName} logo`}
          onClose={() => setOpen(false)}
        >
          <div className="catalog-handshake space-y-3">
            {profile.isPending && (
              <p role="status">{t("catalogHandshake.loading")}</p>
            )}
            {profile.isError && (
              <p role="alert">
                {t("catalogHandshake.loadError")}{" "}
                <button onClick={() => void profile.refetch()}>
                  {t("catalogHandshake.retry")}
                </button>
              </p>
            )}
            <p>
              {vendor.rating === null
                ? t("partnerMarketplace.notYetRated")
                : t("partnerMarketplace.ratingValue", {
                    rating: vendor.rating,
                    count: vendor.reviewCount,
                  })}
            </p>
            {profile.data && (
              <>
                <p>{profile.data.company.blurb}</p>
                {profile.data.company.businessPhone && (
                  <a
                    href={`tel:${profile.data.company.businessPhone.replace(/[^\d+]/g, "")}`}
                  >
                    {profile.data.company.businessPhone}
                  </a>
                )}
                <p>{profile.data.company.hoursOfOperation}</p>
                {profile.data.services.map((service) => (
                  <details key={service.id} className="catalog-service-row">
                    <summary>{service.name}</summary>
                    <p>{service.definition}</p>
                    {service.rates.map(
                      (rate, i) =>
                        rate && (
                          <p key={i}>
                            {rate.currency} {Number(rate.unitPrice).toFixed(2)}{" "}
                            / {rate.unit}
                          </p>
                        ),
                    )}
                  </details>
                ))}
                <p className="text-xs">
                  {t("catalogHandshake.advertisedNotice")}
                </p>
              </>
            )}
            <button
              className="vendor-mini-card-button"
              onClick={() => setOpen(false)}
            >
              {t("catalogHandshake.close")}
            </button>
          </div>
        </VendorEditFlyout>
      </Dialog>
    </>
  );
}
