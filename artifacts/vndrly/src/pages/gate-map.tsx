import { useLayoutEffect, useRef, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import ContentPaneBackLink from "@/components/content-pane-back-link";
import { GateCoverageMap } from "@/components/gate-coverage-map";
import GateCreateCard from "@/components/gate-create-card";
import { useGateSelection } from "@/lib/gate-selection";
import { FIELD_OPS_PAGE_CLASS } from "@/lib/field-ops-content-pane";

function FullscreenAskV() {
  const { t } = useTranslation();
  const target = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    window.dispatchEvent(new CustomEvent("vndrly-gate-map-askv", { detail: { target: target.current, open } }));
    return () => { window.dispatchEvent(new CustomEvent("vndrly-gate-map-askv", { detail: null })); };
  }, [open]);
  return <>
    <button type="button" className="gate-history-filter ml-auto" aria-expanded={open} onClick={() => setOpen(value => !value)}>
      {open ? t("common.close", { defaultValue: "Close" }) : "Ask V"}
    </button>
    <div ref={target} hidden={!open} className="basis-full max-h-[30dvh] overflow-auto" />
  </>;
}

export default function GateMapPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const selection = useGateSelection(user);
  const selectedSiteId = selection?.siteId ? Number(selection.siteId) : undefined;
  const pageHeader = (close?: () => void) => <header id={close ? "gate-map-expanded-page-header-native-slot" : "gate-map-page-header-native-slot"} className="gate-page-heading gate-map-page-header flex flex-wrap items-center gap-3">
    <ContentPaneBackLink href="/gate/change-over" onClick={close} ariaLabel={close ? t("common.close", { defaultValue: "Close expanded map" }) : t("common.back", { defaultValue: "Back" })} testId={close ? "button-close-expanded-map" : "button-back"} vectorArrow />
    <MapPin aria-hidden="true" className="h-5 w-5 shrink-0 text-[var(--brand-primary)]" />
    <h1 className="text-2xl font-bold tracking-tight">{t("gateNav.map")}</h1>
    {close && <FullscreenAskV />}
  </header>;
  return (
    <div className={`${FIELD_OPS_PAGE_CLASS} gate-map-page space-y-5`}>
      {pageHeader()}
      <GateCoverageMap key={[user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId].join(":")} showGateSelector showGateSelectorCard showActivityFooter={false} expandedHeader={pageHeader} fullscreenAccessory={<FullscreenAskV />} />
      <GateCreateCard key={`${selectedSiteId ?? "all"}:${selection?.stationId ?? ""}`} initialSiteId={selectedSiteId} initialGateId={selection?.stationId || undefined} />
    </div>
  );
}
