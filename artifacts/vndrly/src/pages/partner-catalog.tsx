import PageBackButton from "@/components/page-back-button";
import { useAuth } from "@/hooks/use-auth";
import { useTranslation } from "react-i18next";
import { ShoppingCart } from "lucide-react";
import { CARD_TITLE_ICON_CLASS } from "@/components/ui/card";
import { useBrand } from "@/hooks/use-brand";
import { PartnerProductServiceCatalogCard } from "@/pages/partner-detail";
import PartnerCatalogImport from "@/components/service-marketplace/PartnerCatalogImport";
import PartnerAcceptedJobs from "@/components/service-marketplace/PartnerAcceptedJobs";

export default function PartnerCatalogPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const brand = useBrand();
  const iconStyle = { color: brand.isOrgBranded ? brand.primary : "#f59e0b" };
  const partnerId = user?.partnerId;
  const canManage =
    user?.role === "admin" ||
    (user?.availableMemberships ?? []).some(
      (m) =>
        m.orgType === "partner" && m.orgId === partnerId && m.role === "admin",
    );

  if (user && !partnerId) {
    return (
      <div className="p-6 text-muted-foreground">
        {t("partners.productServiceCatalog.partnerOnly")}
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6" data-testid="page-partner-catalog">
      <div className="flex items-center gap-3">
        <PageBackButton fallbackHref="/partners" />
        <h1 className="text-2xl font-semibold flex items-center gap-2">
          <ShoppingCart className={CARD_TITLE_ICON_CLASS} style={iconStyle} />
          {t("partners.productServiceCatalog.title")}
        </h1>
      </div>
      {(!user || canManage) && <PartnerCatalogImport key={partnerId} partnerId={partnerId ?? undefined} />}
      <PartnerProductServiceCatalogCard
        partnerId={partnerId ?? 0}
        enabled={Boolean(user && partnerId)}
        canManage={!user || canManage}
        canAddToCatalog={!user || canManage || user.role === "admin"}
        showMarketplace={
          import.meta.env.VITE_SEMANTIC_SERVICE_MARKETPLACE_ENABLED === "true"
        }
      />
      {import.meta.env.VITE_SEMANTIC_SERVICE_MARKETPLACE_ENABLED === "true" && <PartnerAcceptedJobs partnerId={partnerId ?? 0} />}
    </div>
  );
}
