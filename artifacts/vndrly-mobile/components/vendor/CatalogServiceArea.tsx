import React from 'react';
import {Alert} from 'react-native';
import {apiFetch,apiFetchRaw} from '@/lib/api';
import {useCatalogNavigation} from './CatalogNavigation';
import {CatalogBox,CatalogText,CatalogAction,Card,CardContent,CardHeader,CardTitle,Input,Dialog,DialogContent,DialogHeader,DialogTitle,Skeleton,Select,SelectContent,SelectItem,SelectTrigger,SelectValue,WorkHubMiniCardButton,ShoppingCart,Checkbox} from './CatalogNativeUI';
function useToast(){return {toast:({title}:{title:string;variant?:string})=>Alert.alert(title)}};
function CatalogLink({href,children,...props}:{href:string;children?:React.ReactNode;[key:string]:any}){const navigate=useCatalogNavigation();return <CatalogAction {...props} onPress={()=>navigate(href)}>{children}</CatalogAction>;}
import {useEffect,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useVendorTranslation as useTranslation} from './VendorTranslation';
import {useListVendorMarketplaceServiceAreas,useSaveVendorMarketplaceServiceArea,useClearVendorMarketplaceServiceAreaOverride,getListVendorMarketplaceServiceAreasQueryKey,getListVendorMarketplaceMatchingDemandQueryKey} from '@workspace/api-client-react';
import {getApiErrorCode,translateApiError} from '../../../vndrly/src/lib/api-error';
const PngPillButton=WorkHubMiniCardButton;
const hotlistApi={getOperatingArea:(vendorId:number)=>apiFetch<{vendorId:number;operatingRadiusMiles:number|null;latitude:number|null;longitude:number|null;geocodedAt:string|null;physicalAddress:string|null}>(`/api/hotlist/vendors/${vendorId}/operating-area`)};
export type ServiceAreaDraft = {
  company: string | null;
  service: string | null;
  override: boolean | null;
};

export function validServiceRadius(value: string): boolean {
  const radius = Number(value);
  return (
    !!value.trim() &&
    Number.isFinite(radius) &&
    radius > 0 &&
    radius <= 20000 &&
    Math.abs(radius * 1000 - Math.round(radius * 1000)) <= 0.000001
  );
}

/** Coordinates are read-only saved facts. Only radius and own capability identity are submitted. */
export default function ServiceAreaEditor({
  vendorId,
  capabilityId,
  draftCache,
  creating = false,
  disabled = false,
  onSaved,
  companyControlsContainer,
  companyControlsOnly = false,
}: {
  companyControlsContainer?: unknown;
  companyControlsOnly?: boolean;
  vendorId: number;
  capabilityId?: number;
  draftCache: Map<string, ServiceAreaDraft>;
  creating?: boolean;
  disabled?: boolean;
  onSaved?: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const areas = useListVendorMarketplaceServiceAreas(vendorId);
  const base = useQuery({
    queryKey: ["hotlist", "operating-area", vendorId],
    queryFn: () => hotlistApi.getOperatingArea(vendorId),
  });
  const company = areas.data?.items.find(
    (a) => a.active && !a.effectiveUntil && a.vendorCapabilityId === null,
  );
  const service = areas.data?.items.find(
    (a) =>
      a.active && !a.effectiveUntil && a.vendorCapabilityId === capabilityId,
  );
  const cacheKey = `${vendorId}:${creating ? "new" : (capabilityId ?? "company")}`;
  const cached = draftCache.get(cacheKey);
  const [companyDraft, setCompanyDraft] = useState<string | null>(
    cached?.company ?? null,
  );
  const [serviceDraft, setServiceDraft] = useState<string | null>(
    cached?.service ?? null,
  );
  const [overrideDraft, setOverrideDraft] = useState<boolean | null>(
    cached?.override ?? null,
  );
  useEffect(() => {
    draftCache.set(cacheKey, {
      company: companyDraft,
      service:
        serviceDraft ??
        ((overrideDraft ?? !!service)
          ? (service?.radiusMiles ?? company?.radiusMiles ?? null)
          : null),
      override: overrideDraft,
    });
  }, [
    draftCache,
    cacheKey,
    companyDraft,
    serviceDraft,
    overrideDraft,
    service?.radiusMiles,
    company?.radiusMiles,
  ]);
  const [error, setError] = useState<string | null>(null);
  const mutation = useSaveVendorMarketplaceServiceArea();
  const clear = useClearVendorMarketplaceServiceAreaOverride();
  const refreshCoverage = () =>
    Promise.all([
      qc.invalidateQueries({
        queryKey: getListVendorMarketplaceServiceAreasQueryKey(vendorId),
      }),
      qc.invalidateQueries({
        queryKey: getListVendorMarketplaceMatchingDemandQueryKey(vendorId),
      }),
    ]);
  const inherit = async () => {
    if (!capabilityId) return;
    setError(null);
    try {
      await clear.mutateAsync({ vendorId, capabilityId });
      await refreshCoverage();
      setOverrideDraft(false);
      setServiceDraft(null);
      toast({ title: t("marketplace.coverageSaved") });
      onSaved?.();
    } catch (e) {
      setError(translateApiError(e, t, t("marketplace.saveError")));
    }
  };
  const current = base.data;
  const verified =
    !!current?.physicalAddress?.trim() &&
    !!current.geocodedAt &&
    Number.isFinite(Date.parse(current.geocodedAt)) &&
    Date.parse(current.geocodedAt) <= Date.now() &&
    typeof current.latitude === "number" &&
    Number.isFinite(current.latitude) &&
    Math.abs(current.latitude) <= 90 &&
    typeof current.longitude === "number" &&
    Number.isFinite(current.longitude) &&
    Math.abs(current.longitude) <= 180 &&
    !(current.latitude === 0 && current.longitude === 0);
  const wholeMiles = (value: string | undefined) => value ? String(Math.round(Number(value))) : "";
  const companyRadius = companyDraft ?? wholeMiles(company?.radiusMiles);
  const serviceRadius =
    serviceDraft ?? wholeMiles(service?.radiusMiles ?? company?.radiusMiles);
  const override = overrideDraft ?? !!service;
  const save = async (id: number | null, value: string) => {
    const radiusMiles = Number(value);
    if (!validServiceRadius(value)) {
      setError(t("marketplace.radiusInvalid"));
      return;
    }
    if (!verified) {
      setError(t("marketplace.baseInvalid"));
      return;
    }
    setError(null);
    try {
      await mutation.mutateAsync({
        vendorId,
        data: { vendorCapabilityId: id, radiusMiles },
      });
      await refreshCoverage();
      toast({ title: t("marketplace.coverageSaved") });
      onSaved?.();
    } catch (e) {
      setError(
        getApiErrorCode(e) === "marketplace.verified_service_base_required"
          ? t("marketplace.baseInvalid")
          : translateApiError(e, t, t("marketplace.saveError")),
      );
    }
  };
  const companyControls = <CatalogBox element="fieldset" className="catalog-service-area-controls" disabled={disabled || mutation.isPending || clear.isPending}>
          <CatalogBox element="label" className="block text-sm">
            {t("marketplace.companyRadius")}
            <Input
              type="number"
              min="1"
              max="20000"
              step="1"
              value={companyRadius}
              onChange={(e: {target:{value:string}}) => setCompanyDraft(e.target.value)}
            />
          </CatalogBox>
          <PngPillButton
            color="blue"
            disabled={!verified}
            onClick={() => void save(null, companyRadius)}
          >
            {t("marketplace.saveCompanyCoverage")}
          </PngPillButton>
  </CatalogBox>;
  if (companyControlsOnly) return <>
    {base.isPending || areas.isPending ? <CatalogText element="p" role="status">{t("marketplace.loading")}</CatalogText>
      : base.isError || areas.isError ? <CatalogText element="p" role="alert">{t("marketplace.loadError")}</CatalogText>
      : <>{companyControls}{!verified && <CatalogText element="p" role="alert">{t("marketplace.baseInvalid")}</CatalogText>}</>}
    {error && <CatalogText element="p" role="alert">{error}</CatalogText>}
  </>;
  return (
    <CatalogBox element="fieldset"
      className="vwin-service-area space-y-3 border rounded p-4"
      disabled={disabled || mutation.isPending || clear.isPending}
    >
      <CatalogBox element="legend" className="px-1 font-semibold">
        {t("marketplace.coverage")}
      </CatalogBox>
      {base.isPending || areas.isPending ? (
        <CatalogText element="p" role="status">{t("marketplace.loading")}</CatalogText>
      ) : base.isError || areas.isError ? (
        <CatalogText element="p" role="alert">{t("marketplace.loadError")}</CatalogText>
      ) : (
        <>
          <CatalogText element="p" className="text-sm">
            {t("marketplace.serviceBase")}:{" "}
            {current?.physicalAddress || t("marketplace.noBase")}
          </CatalogText>
          {!verified && <CatalogText element="p" role="alert">{t("marketplace.baseInvalid")}</CatalogText>}
          <CatalogLink
            className="text-sm underline"
            href={`/vendors/${vendorId}`}
          >
            {t("marketplace.verifyBase")}
          </CatalogLink>
          {company && (
            <CatalogText element="p" className="text-sm">
              {t("marketplace.companyDefault", { radius: wholeMiles(company.radiusMiles) })}
            </CatalogText>
          )}
          {companyControls}
          {(capabilityId || creating) && (
            <>
              <CatalogBox element="label" className="flex gap-2 text-sm items-center">
                <Checkbox
                  checked={override}
                  disabled={!!service}
                  onCheckedChange={(checked: boolean) => setOverrideDraft(checked)}
                />
                {t("marketplace.overrideCoverage")}
              </CatalogBox>
              {!override && (
                <CatalogText element="p" className="text-sm text-muted-foreground">
                  {company
                    ? t("marketplace.inheritedCoverage")
                    : t("marketplace.companyCoverageRequired")}
                </CatalogText>
              )}
              {override && (
                <>
                  <CatalogBox element="label" className="block text-sm">
                    {t("marketplace.serviceRadius")}
                    <Input
                      type="number"
                      min="1"
                      max="20000"
                      step="1"
                      value={serviceRadius}
                      onChange={(e: {target:{value:string}}) => setServiceDraft(e.target.value)}
                    />
                  </CatalogBox>
                  {service && (
                    <>
                      <CatalogText element="p" className="text-xs text-muted-foreground">
                        {t("marketplace.savedOverride")}
                      </CatalogText>
                      <PngPillButton
                        color="blue"
                        onClick={() => void inherit()}
                      >
                        {t("marketplace.useCompanyCoverage")}
                      </PngPillButton>
                    </>
                  )}
                  {capabilityId ? (
                    <PngPillButton
                      color="blue"
                      disabled={!verified}
                      onClick={() => void save(capabilityId, serviceRadius)}
                    >
                      {t("marketplace.saveServiceCoverage")}
                    </PngPillButton>
                  ) : (
                    <CatalogText element="p" className="text-sm text-muted-foreground">
                      {t("marketplace.stagedCoverage")}
                    </CatalogText>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
      {error && (
        <CatalogText element="p" role="alert" className="text-sm text-destructive">
          {error}
        </CatalogText>
      )}
    </CatalogBox>
  );
}
