// Exact web Service Catalog UI and workflows, expressed with native primitives.
import React,{useEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import {Alert} from 'react-native';
import {router,useLocalSearchParams} from 'expo-router';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {useVendorTranslation as useTranslation} from './VendorTranslation';
import {translateApiError} from '../../../vndrly/src/lib/api-error';
import {useGetVendorWorkTypeSiteAfes,getGetVendorWorkTypeSiteAfesQueryKey,useGetVendorSiteAfes,getGetVendorSiteAfesQueryKey,useGetVendor,getGetVendorQueryKey} from '@workspace/api-client-react';
import {useAuth as useMobileAuth} from '@/hooks/use-auth';
import {useBrand} from '@/hooks/use-brand';
import {apiFetch} from '@/lib/api';
import {useAdmin} from '../../../vwin-admin-native/src/shared/context';
import {PageBackButton} from './analytics-native-ui';
import {CatalogBox,CatalogText,CatalogAction,Card,CardContent,CardFooter,CardHeader,CardTitle,CardHeading,Skeleton,Checkbox,Input,Select,SelectContent,SelectItem,SelectTrigger,SelectValue,Dialog,DialogContent,DialogHeader,DialogTitle,AlertCircle,Info,Search,ShoppingCart,ShieldCheck,WorkHubMiniCardButton,GreyButton,AfePill,type CatalogContentHandle} from './CatalogNativeUI';
import ServiceAreaEditor,{type ServiceAreaDraft} from './CatalogServiceArea';
import VendorServicesAndPricingCard from './CatalogPricingSummary';
import {CatalogNavigationProvider} from './CatalogNavigation';
function useAuth(){const auth=useMobileAuth();return {...auth,user:auth.user?{...auth.user,userId:auth.user.id}:null};}
function useToast(){return {toast:({title,description}:{title:string;description?:string;variant?:string})=>Alert.alert(title,description)}};
const UNIT_OPTIONS = ["per_hour", "per_day", "per_job", "lump_sum"] as const;
type Unit = (typeof UNIT_OPTIONS)[number];
type WorkTypeRow = {
    id: number;
    partnerId: number;
    partnerName: string;
    name: string;
    category: string | null;
    description?: string | null;
    aliases?: string[];
    selected: boolean;
    unitPrice: string | null;
    unit: Unit | null;
    currency: string | null;
    notes: string | null;
};
// Per-row pricing draft we mutate locally before hitting PUT.
type PricingDraft = {
    selected: boolean;
    unitPrice: string;
    unit: Unit | "";
    currency: string;
    notes: string;
};
const jsonFetch = apiFetch;
function rowToDraft(wt: WorkTypeRow): PricingDraft {
    return {
        selected: wt.selected,
        unitPrice: wt.unitPrice ?? "",
        unit: (wt.unit ?? "") as Unit | "",
        currency: "USD",
        notes: wt.notes ?? "",
    };
}
function draftsEqual(a: PricingDraft, b: PricingDraft): boolean {
    return (a.selected === b.selected &&
        a.unitPrice.trim() === b.unitPrice.trim() &&
        a.unit === b.unit &&
        a.currency === b.currency &&
        a.notes.trim() === b.notes.trim());
}
export default function VendorCatalog() { return <ServiceCatalogWorkspace />; }
export function VendorServiceCatalogCard({onNavigate}:{onNavigate?:(href:string)=>void}={}) { const {navigate}=useAdmin();return <CatalogNavigationProvider value={onNavigate??navigate}><CatalogBox className="current-theme-page current-theme-legacy" element="div"><ServiceCatalogWorkspace embedded/></CatalogBox></CatalogNavigationProvider>; }
function ServiceCatalogWorkspace({ embedded = false }: {
    embedded?: boolean;
}) {
    const { user } = useAuth();
    const params = useLocalSearchParams<{
        vendorId?: string;
        q?: string;
        partner?: string;
    }>();
    const { features } = useAdmin();
    const brand = useBrand();
    const menuBrandStyle = { "--brand-primary": brand.primary } as CSSProperties;
    const { t } = useTranslation();
    const { toast } = useToast();
    const qc = useQueryClient();
    // Vendor users self-edit; system admins can edit any vendor by adding
    // ?vendorId=N. We surface this so support can fix things up without
    // impersonating a vendor login.
    const queryVendorId = params.vendorId ? parseInt(params.vendorId, 10) : null;
    const vendorId = user?.role === "vendor" ? user.vendorId : queryVendorId ?? null;
    const { data: vendorRecord } = useGetVendor(vendorId ?? 0, {
        query: { enabled: !!vendorId, queryKey: getGetVendorQueryKey(vendorId ?? 0) },
    });
    const queryKey = ["vendor-work-types", vendorId];
    const { data, isLoading, error } = useQuery({
        queryKey,
        queryFn: () => jsonFetch<{
            vendorId: number;
            items: WorkTypeRow[];
        }>(`/api/vendors/${vendorId}/work-types`),
        enabled: !!vendorId,
    });
    // Bulk site-AFE fetch for the entire vendor. Powers the inline AFE
    // pills on each work type row so we don't have to fire a per-row
    // request just to learn whether to render them. The modal still uses
    // the per-work-type endpoint so we keep authoritative ordering and
    // can paginate later if a single vendor ever has thousands of sites.
    const { data: bulkAfes, isLoading: isLoadingBulkAfes, } = useGetVendorSiteAfes(vendorId ?? 0, {
        query: {
            enabled: !!vendorId,
            queryKey: getGetVendorSiteAfesQueryKey(vendorId ?? 0),
        },
    });
    // Count distinct sites per service, independently of shared/missing AFEs
    // and multiple assignments at the same site.
    const afesByWorkType = useMemo(() => {
        const m = new Map<number, {
            uniqueAfes: {
                afe: string;
                siteNames: string[];
            }[];
            siteIds: Set<number>;
        }>();
        for (const it of bulkAfes?.items ?? []) {
            let entry = m.get(it.workTypeId);
            if (!entry) {
                entry = { uniqueAfes: [], siteIds: new Set() };
                m.set(it.workTypeId, entry);
            }
            entry.siteIds.add(it.siteLocationId);
            if (it.afe) {
                let group = entry.uniqueAfes.find((g) => g.afe === it.afe);
                if (!group) {
                    group = { afe: it.afe, siteNames: [] };
                    entry.uniqueAfes.push(group);
                }
                group.siteNames.push(it.siteName);
            }
        }
        return m;
    }, [bulkAfes]);
    // Partner-by-work-type mapping powers the partner filter dropdown.
    // It only reflects vendor↔partner relationships that already exist
    // via SWAs, so a brand-new vendor sees an empty dropdown — that's
    // intentional, the filter only makes sense once the vendor has been
    // assigned somewhere.
    const partnersQueryKey = ["vendor-work-type-partners", vendorId];
    const { data: partnersData } = useQuery({
        queryKey: partnersQueryKey,
        queryFn: () => jsonFetch<{
            vendorId: number;
            partners: {
                id: number;
                name: string;
            }[];
            workTypePartners: {
                workTypeId: number;
                partnerId: number;
            }[];
            partnerWorkTypes: {
                partnerId: number;
                workTypeId: number;
            }[];
        }>(`/api/vendors/${vendorId}/work-type-partners`),
        enabled: !!vendorId,
    });
    // Persist the filter state in the URL so a vendor's last selection
    // (and shareable filtered links) survives page reloads. We initialize
    // from the query string on mount and write back via
    // history.replaceState so we don't pollute the browser back stack.
    const initialFilters = { q: params.q ?? "", partner: params.partner && /^\d+$/.test(params.partner) ? params.partner : "__all__" };
    const [search, setSearch] = useState<string>(initialFilters.q);
    const finderScrollRef = useRef<CatalogContentHandle>(null);
    const coverageDrafts = useRef(new Map<string, ServiceAreaDraft>());
    const [summaryEditId, setSummaryEditId] = useState<number | null>(null);
    useEffect(() => {
        if (summaryEditId === null)
            return;
        finderScrollRef.current?.scrollToTestId(`work-type-row-${summaryEditId}`);
        finderScrollRef.current?.focusTestId(`input-price-${summaryEditId}`);
        setSummaryEditId(null);
    }, [summaryEditId, search]);
    const [partnerFilter, setPartnerFilter] = useState<string>(initialFilters.partner);
    useEffect(() => { router.setParams({ q: search.trim() || undefined, partner: partnerFilter !== "__all__" ? partnerFilter : undefined }); }, [search, partnerFilter]);
    // Reverse-index workTypeId → Set<partnerId> for O(1) filter checks.
    const workTypePartnerMap = useMemo(() => {
        const m = new Map<number, Set<number>>();
        for (const wp of partnersData?.workTypePartners ?? []) {
            if (!m.has(wp.workTypeId))
                m.set(wp.workTypeId, new Set());
            m.get(wp.workTypeId)!.add(wp.partnerId);
        }
        return m;
    }, [partnersData]);
    const filteredItems = useMemo(() => {
        const all = data?.items ?? [];
        const needle = search.trim().toLowerCase();
        const partnerId = partnerFilter === "__all__" ? null : Number(partnerFilter);
        return all.filter((wt) => {
            if (needle) {
                const hay = `${wt.name} ${wt.category ?? ""} ${wt.description ?? ""} ${(wt.aliases ?? []).join(" ")}`.toLowerCase();
                if (!hay.includes(needle))
                    return false;
            }
            if (partnerId !== null) {
                const partners = workTypePartnerMap.get(wt.id);
                if (!partners || !partners.has(partnerId))
                    return false;
            }
            return true;
        });
    }, [data, search, partnerFilter, workTypePartnerMap]);
    const filterActive = search.trim().length > 0 || partnerFilter !== "__all__";
    // Local draft state, keyed by workTypeId. We diverge from the server
    // version while editing and reset whenever the server snapshot
    // changes (e.g. another tab saved different selections).
    const [drafts, setDrafts] = useState<Record<number, PricingDraft>>({});
    useEffect(() => {
        if (!data)
            return;
        const next: Record<number, PricingDraft> = {};
        for (const wt of data.items)
            next[wt.id] = rowToDraft(wt);
        setDrafts(next);
    }, [data]);
    const setDraft = (id: number, patch: Partial<PricingDraft>): void => {
        setDrafts((prev) => ({
            ...prev,
            [id]: { ...prev[id], ...patch },
        }));
    };
    // Task #788 — when a partner is selected, surface the work types
    // that partner pays *some* vendor for but this vendor hasn't
    // selected yet. Drives the "Recommended for this partner" section
    // so the vendor can opt in with one click and grow their book of
    // business. We respect the search needle so the recommendations
    // stay aligned with the rest of the list.
    const recommendedItems = useMemo(() => {
        if (partnerFilter === "__all__")
            return [] as WorkTypeRow[];
        const partnerId = Number(partnerFilter);
        if (!Number.isFinite(partnerId))
            return [] as WorkTypeRow[];
        const partnerWtIds = new Set((partnersData?.partnerWorkTypes ?? [])
            .filter((p) => p.partnerId === partnerId)
            .map((p) => p.workTypeId));
        if (partnerWtIds.size === 0)
            return [] as WorkTypeRow[];
        // Use draft state (not the server snapshot) so a recommended row
        // disappears immediately after the vendor clicks Add, even before
        // the next save round-trip.
        const selectedIds = new Set((data?.items ?? [])
            .filter((wt) => (drafts[wt.id]?.selected ?? wt.selected))
            .map((wt) => wt.id));
        const needle = search.trim().toLowerCase();
        return (data?.items ?? []).filter((wt) => {
            if (!partnerWtIds.has(wt.id))
                return false;
            if (selectedIds.has(wt.id))
                return false;
            if (needle) {
                const hay = `${wt.name} ${wt.category ?? ""} ${wt.description ?? ""} ${(wt.aliases ?? []).join(" ")}`.toLowerCase();
                if (!hay.includes(needle))
                    return false;
            }
            return true;
        });
    }, [data, partnerFilter, partnersData, search]);
    // AFE-by-site modal — purely informational, never mutates drafts.
    const [afeModalWorkType, setAfeModalWorkType] = useState<WorkTypeRow | null>(null);
    const grouped = useMemo(() => {
        const map = new Map<string, WorkTypeRow[]>();
        for (const wt of filteredItems) {
            const key = wt.category?.trim() || t("vendorCatalog.uncategorized");
            if (!map.has(key))
                map.set(key, []);
            map.get(key)!.push(wt);
        }
        return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    }, [filteredItems, t]);
    const initialDrafts = useMemo(() => {
        const m: Record<number, PricingDraft> = {};
        for (const wt of data?.items ?? [])
            m[wt.id] = rowToDraft(wt);
        return m;
    }, [data]);
    const dirty = useMemo(() => {
        for (const id of Object.keys(drafts)) {
            const a = drafts[Number(id)];
            const b = initialDrafts[Number(id)];
            if (!b || !draftsEqual(a, b))
                return true;
        }
        return false;
    }, [drafts, initialDrafts]);
    const selectedCount = useMemo(() => Object.values(drafts).filter((d) => d.selected).length, [drafts]);
    const missingPriceCount = useMemo(() => Object.values(drafts).filter((d) => d.selected && d.unitPrice.trim() === "").length, [drafts]);
    const save = useMutation({
        mutationFn: () => {
            const items = Object.entries(drafts)
                .filter(([id, d]) => d.selected && (partnerFilter === "__all__" ||
                data?.items.find(row => row.id === Number(id))?.partnerId === Number(partnerFilter)))
                .map(([id, d]) => ({
                workTypeId: Number(id),
                unitPrice: d.unitPrice.trim() === "" ? null : d.unitPrice.trim(),
                unit: d.unit === "" ? null : d.unit,
                currency: "USD",
                notes: d.notes.trim() === "" ? null : d.notes.trim(),
            }));
            return jsonFetch<{
                vendorId: number;
                added: number;
                removed: number;
                updated: number;
            }>(`/api/vendors/${vendorId}/work-types`, {
                method: "PUT",
                body: JSON.stringify({ items, ...(partnerFilter === "__all__" ? {} : { partnerId: Number(partnerFilter) }) }),
            });
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey });
            void qc.invalidateQueries({ queryKey: ["vendor-services-pricing", vendorId] });
            void qc.invalidateQueries({ queryKey: ["account-next-steps"] });
            toast({ title: t("vendorCatalog.savedToast") });
        },
        onError: (e: Error) => toast({
            title: translateApiError(e, t, t("vendorCatalog.saveFailedToast")),
            variant: "destructive",
        }),
    });
    if (!vendorId) {
        return (<CatalogBox className="container max-w-3xl py-8" element="div">
        <CatalogText className="text-sm text-muted-foreground" element="p">
          {t("vendorCatalog.noVendor")}
        </CatalogText>
      </CatalogBox>);
    }
    return (<CatalogBox className={embedded ? "current-theme-legacy" : "container max-w-3xl py-8 space-y-4"} testID="page-vendor-catalog" element="div">
      {!embedded && <CatalogBox className="vendor-catalog-heading flex items-center gap-4" element="div">
        <PageBackButton fallbackHref="/"/>
        <CatalogText className="text-2xl font-semibold flex items-center gap-2" testID="text-page-title" element="h1">
          <ShoppingCart className="w-6 h-6" style={{ color: "var(--brand-primary)" }}/>
          {t("vendorCatalog.pageTitle", { defaultValue: "Services & Rates Catalog" })}
        </CatalogText>
      </CatalogBox>}
      {missingPriceCount > 0 ? (<CatalogText className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3" testID="banner-set-rates" element="p">
          {t("vendorCatalog.onboardingRatesBanner")}{" "}
          <CatalogText className="font-medium" element="span">
            {t("vendorCatalog.missingPriceHelp")}
          </CatalogText>
        </CatalogText>) : null}
      {(embedded || user?.role !== "vendor") && <Card id="service-catalog-finder">
        <CardHeader>
          <CardHeading icon={<Search aria-hidden="true"/>}>
            {t("vendorCatalog.finderTitle")}
          </CardHeading>
          <CatalogText className="text-xs text-muted-foreground" element="p">
            {t("vendorCatalog.subtitle")}
          </CatalogText>
          <CatalogBox className="flex flex-col sm:flex-row gap-2" testID="vendor-catalog-filters" element="div">
            <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("vendorCatalog.searchPlaceholder")} accessibilityLabel={t("vendorCatalog.searchPlaceholder")} className="rounded-full border-2 border-[color:var(--brand-primary)] bg-white sm:flex-1 focus-visible:ring-[color:var(--brand-primary)]" testID="input-search-work-types"/>
            <Select value={partnerFilter} onValueChange={setPartnerFilter} disabled={(partnersData?.partners.length ?? 0) === 0}>
              <SelectTrigger className="rounded-full border-2 border-[color:var(--brand-primary)] bg-white sm:w-[220px] focus:ring-[color:var(--brand-primary)]" accessibilityLabel={t("vendorCatalog.partnerFilterLabel")} testID="select-partner-filter">
                <SelectValue placeholder={t("vendorCatalog.partnerFilterPlaceholder")}/>
              </SelectTrigger>
              <SelectContent className="sitecom-exact-width-menu vendor-catalog-menu" style={menuBrandStyle} align="start" collisionPadding={8}>
                <SelectItem value="__all__">
                  {t("vendorCatalog.allPartners")}
                </SelectItem>
                {(partnersData?.partners ?? []).map((p) => (<SelectItem key={p.id} value={String(p.id)}>
                    {p.name}
                  </SelectItem>))}
              </SelectContent>
            </Select>
          </CatalogBox>
        </CardHeader>
        <CardContent ref={finderScrollRef} className="catalog-finder-scroll overflow-y-auto space-y-6">
          {isLoading ? (<CatalogBox className="space-y-3" element="div">
              {[1, 2, 3].map((i) => (<Skeleton key={i} className="h-8 w-full"/>))}
            </CatalogBox>) : error ? (<CatalogText className="text-sm text-destructive" element="p">
              {(error as Error).message}
            </CatalogText>) : grouped.length === 0 && recommendedItems.length === 0 ? (<CatalogText className="text-sm text-muted-foreground" testID={filterActive ? "text-no-filter-matches" : "text-empty-catalog"} element="p">
              {filterActive
                    ? t("vendorCatalog.noFilterMatches")
                    : t("vendorCatalog.empty")}
            </CatalogText>) : (<>
            {recommendedItems.length > 0 ? (<CatalogBox data-card-layout className="space-y-2 rounded border p-3" style={{
                        background: "color-mix(in srgb, var(--brand-primary) 6%, white)",
                        borderColor: "color-mix(in srgb, var(--brand-primary) 35%, white)",
                    }} testID="section-recommended-for-partner" element="div">
                <CatalogBox className="flex items-center justify-between gap-2" element="div">
                  <CatalogBox className="space-y-0.5" element="div">
                    <CardHeading as="h3" className="text-sm font-semibold" style={{ color: "var(--brand-primary)" }}>
                      {t("vendorCatalog.recommendedTitle", {
                        count: recommendedItems.length,
                    })}
                    </CardHeading>
                    <CatalogText className="text-xs text-muted-foreground" element="p">
                      {t("vendorCatalog.recommendedSubtitle")}
                    </CatalogText>
                  </CatalogBox>
                  <WorkHubMiniCardButton data-tone="blue" onClick={() => {
                        setDrafts((prev) => {
                            const next = { ...prev };
                            for (const wt of recommendedItems) {
                                next[wt.id] = {
                                    ...(next[wt.id] ?? rowToDraft(wt)),
                                    selected: true,
                                };
                            }
                            return next;
                        });
                    }} className="px-3 shrink-0" testID="button-add-all-recommended">
                    {t("vendorCatalog.recommendedAddAll")}
                  </WorkHubMiniCardButton>
                </CatalogBox>
                <CatalogBox className="space-y-1" element="div">
                  {recommendedItems.map((wt) => (<CatalogBox key={wt.id} className="flex items-center justify-between gap-2 rounded border bg-card px-2 py-1.5" testID={`recommended-row-${wt.id}`} element="div">
                      <CatalogBox className="min-w-0 text-sm" element="div">
                        <CatalogText className="truncate" element="span">{wt.name}</CatalogText>
                        {wt.category ? (<CatalogText className="ml-2 text-xs text-muted-foreground" element="span">
                            {wt.category}
                          </CatalogText>) : null}
                        <CatalogText className="ml-2 inline-flex items-center gap-1 text-[11px] font-medium" style={{ color: "var(--brand-primary)" }} testID={`badge-not-in-catalog-${wt.id}`} element="span">
                          <AlertCircle className="w-3 h-3"/>
                          {t("vendorCatalog.notInYourCatalog")}
                        </CatalogText>
                      </CatalogBox>
                      <WorkHubMiniCardButton data-tone="blue" onClick={() => setDrafts((prev) => ({
                            ...prev,
                            [wt.id]: {
                                ...(prev[wt.id] ?? rowToDraft(wt)),
                                selected: true,
                            },
                        }))} className="px-3 shrink-0" testID={`button-add-recommended-${wt.id}`}>
                        {t("vendorCatalog.recommendedAdd")}
                      </WorkHubMiniCardButton>
                    </CatalogBox>))}
                </CatalogBox>
              </CatalogBox>) : null}
            {grouped.map(([category, items]) => (<CatalogBox key={category} className="catalog-category space-y-2" element="div">
                <CardHeading as="h3" className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                  {category}
                </CardHeading>
                <CatalogBox className="space-y-2" element="div">
                  {items.map((wt) => {
                        const draft = drafts[wt.id] ?? rowToDraft(wt);
                        const id = `wt-${wt.id}`;
                        const afeInfo = afesByWorkType.get(wt.id);
                        const uniqueAfes = afeInfo?.uniqueAfes ?? [];
                        const inlineAfes = uniqueAfes.slice(0, 3);
                        const siteCount = afeInfo?.siteIds.size ?? 0;
                        return (<CatalogBox key={wt.id} className="catalog-service-card" testID={`work-type-row-${wt.id}`} data-selected={draft.selected} element="div">
                        <CatalogBox className="catalog-service-heading flex items-start gap-3" element="div">
                          <Checkbox id={id} checked={draft.selected} onCheckedChange={(v) => setDraft(wt.id, { selected: !!v })} testID={`work-type-checkbox-${wt.id}`} className="mt-1 border-[var(--brand-primary)] data-[state=checked]:bg-[var(--brand-primary)] data-[state=checked]:border-[var(--brand-primary)] data-[state=checked]:text-white"/>
                          <CatalogBox className="flex-1 min-w-0 space-y-1" element="div">
                            <CatalogBox className="catalog-service-title-row" element="div">
                            <CatalogAction onPress={() => setAfeModalWorkType(wt)} className="text-left text-sm hover:underline focus:outline-none focus:underline w-full" testID={`button-open-afe-modal-${wt.id}`} title={t("vendorCatalog.openAfeModal")}>
                              <CatalogText className="inline-flex items-center gap-1" element="span">
                                <CatalogText className="break-words" element="span">{wt.name}</CatalogText>
                                <Info className="w-3.5 h-3.5 text-muted-foreground shrink-0"/>
                              </CatalogText>
                            </CatalogAction>
                            {partnerFilter === "__all__" && <CatalogText className="text-xs text-muted-foreground" element="p">{wt.partnerName}</CatalogText>}
                            {siteCount > 0 && !isLoadingBulkAfes ? (<CatalogAction onPress={() => setAfeModalWorkType(wt)} className="catalog-service-more text-muted-foreground hover:underline" testID={`button-afe-more-${wt.id}`} title={t("vendorCatalog.openAfeModal")}>
                                {t("vendorCatalog.moreAfes", { count: siteCount })}
                              </CatalogAction>) : null}
                            </CatalogBox>
                            {isLoadingBulkAfes ? (<Skeleton className="h-5 w-32" testID={`afe-pills-loading-${wt.id}`}/>) : inlineAfes.length > 0 ? (<CatalogBox className="flex flex-wrap items-center gap-1.5" testID={`afe-pills-${wt.id}`} element="div">
                                {inlineAfes.map(({ afe, siteNames }) => {
                                    const count = siteNames.length;
                                    const tooltip = count > 1
                                        ? t("vendorCatalog.afeSitesTooltip", { count, sites: siteNames.join(", ") })
                                        : t("vendorCatalog.afeSiteTooltip", { site: siteNames[0] ?? "" });
                                    return (<AfePill key={afe} testID={`inline-pill-afe-${wt.id}-${afe}`} title={tooltip}>
                                      {afe}
                                      {count > 1 ? <CatalogText className="ml-1 opacity-90" testID={`inline-pill-afe-count-${wt.id}-${afe}`} element="span">{t("vendorCatalog.afeSiteCount", { count })}</CatalogText> : null}
                                    </AfePill>);
                                })}
                              </CatalogBox>) : null}
                          </CatalogBox>
                          {draft.selected && draft.unitPrice.trim() === "" ? (<CatalogText className="inline-flex items-center gap-1 text-xs shrink-0" style={{ color: "var(--brand-primary)" }} testID={`badge-missing-price-${wt.id}`} title={t("vendorCatalog.missingPriceHelp")} element="span">
                              <AlertCircle className="w-3.5 h-3.5"/>
                              {t("vendorCatalog.missingPrice")}
                            </CatalogText>) : null}
                        </CatalogBox>
                        {draft.selected ? (<CatalogBox className="catalog-pricing-fields mt-3 grid grid-cols-1 sm:grid-cols-[140px_140px_100px] gap-2" element="div">
                            <CatalogBox className="text-xs space-y-1" element="label">
                              <CatalogText className="text-muted-foreground" element="span">
                                {t("vendorCatalog.priceLabel")}
                              </CatalogText>
                              <Input type="number" inputMode="decimal" min="0" step="0.01" placeholder={t("vendorCatalog.pricePlaceholder")} value={draft.unitPrice} onChange={(e) => setDraft(wt.id, {
                                    unitPrice: e.target.value,
                                })} className="bg-white" testID={`input-price-${wt.id}`}/>
                            </CatalogBox>
                            <CatalogBox className="text-xs space-y-1" element="label">
                              <CatalogText className="text-muted-foreground" element="span">
                                {t("vendorCatalog.unitLabel")}
                              </CatalogText>
                              <Select value={draft.unit || "__none__"} onValueChange={(v) => setDraft(wt.id, {
                                    unit: v === "__none__" ? "" : (v as Unit),
                                })}>
                                <SelectTrigger className="bg-white" testID={`select-unit-${wt.id}`}>
                                  <SelectValue placeholder={t("vendorCatalog.unitLabel")}/>
                                </SelectTrigger>
                                <SelectContent className="sitecom-exact-width-menu vendor-catalog-menu" style={menuBrandStyle} align="start" collisionPadding={8}>
                                  <SelectItem value="__none__">—</SelectItem>
                                  {UNIT_OPTIONS.map((u) => (<SelectItem key={u} value={u}>
                                      {t(`vendorCatalog.units.${u}`)}
                                    </SelectItem>))}
                                </SelectContent>
                              </Select>
                            </CatalogBox>
                            <CatalogBox className="text-xs space-y-1 sm:col-span-3" element="label">
                              <CatalogText className="text-muted-foreground" element="span">
                                {t("vendorCatalog.notesLabel")}
                              </CatalogText>
                              <Input placeholder={t("vendorCatalog.notesPlaceholder")} value={draft.notes} onChange={(e) => setDraft(wt.id, { notes: e.target.value })} maxLength={500} className="bg-white" testID={`input-notes-${wt.id}`}/>
                            </CatalogBox>
                          </CatalogBox>) : null}
                      </CatalogBox>);
                    })}
                </CatalogBox>
              </CatalogBox>))}
            </>)}

        </CardContent>
          <CardFooter className="vwin-catalog-footer flex items-center justify-end gap-2 pt-2 border-t">
            <CatalogText className="text-xs text-muted-foreground mr-auto" testID="text-selected-count" element="span">
              {t("vendorCatalog.selectedCount", { count: selectedCount })}
              {missingPriceCount > 0 ? (<CatalogText className="ml-2" style={{ color: "var(--brand-primary)" }} testID="text-missing-price-count" element="span">
                  · {t("vendorCatalog.missingPrice")} ({missingPriceCount})
                </CatalogText>) : null}
            </CatalogText>
            {dirty ? (<WorkHubMiniCardButton data-tone="blue" onClick={() => save.mutate()} disabled={save.isPending} className="px-3" testID="button-save-work-types">
                {save.isPending
                    ? t("vendorCatalog.saving")
                    : t("vendorCatalog.save")}
              </WorkHubMiniCardButton>) : (<WorkHubMiniCardButton disabled testID="button-save-work-types">
                {t("vendorCatalog.save")}
              </WorkHubMiniCardButton>)}
          </CardFooter>
          {features.semanticServiceMarketplaceEnabled &&
                (user?.role === "admin" || user?.availableMemberships?.some(membership => membership.orgType === "vendor" && membership.orgId === vendorId && membership.role === "admin")) &&
                <CatalogBox className="catalog-service-area-footer" element="div"><ServiceAreaEditor key={vendorId} vendorId={vendorId} draftCache={coverageDrafts.current} companyControlsOnly/></CatalogBox>}
          <VendorServicesAndPricingCard vendorId={vendorId} summary onEditService={id => {
                setSearch("");
                setPartnerFilter("__all__");
                setSummaryEditId(id);
            }}/>
      </Card>}

      <VendorWorkTypeAfeModal vendorId={vendorId} workType={afeModalWorkType} onOpenChange={(open) => {
            if (!open)
                setAfeModalWorkType(null);
        }}/>

    </CatalogBox>);
}
function VendorWorkTypeAfeModal({ vendorId, workType, onOpenChange, }: {
    vendorId: number;
    workType: WorkTypeRow | null;
    onOpenChange: (open: boolean) => void;
}) {
    const { t } = useTranslation();
    const open = workType !== null;
    const workTypeId = workType?.id ?? 0;
    const { data, isLoading, isError } = useGetVendorWorkTypeSiteAfes(vendorId, workTypeId, {
        query: {
            enabled: open && workTypeId > 0,
            queryKey: getGetVendorWorkTypeSiteAfesQueryKey(vendorId, workTypeId),
        },
    });
    const items = data?.items ?? [];
    return (<Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} testID="dialog-vendor-afe">
        <DialogHeader>
          <DialogTitle testID="text-vendor-afe-title">
            <ShieldCheck />
            {workType?.name ?? t("vendorCatalog.afeModal.title")}
          </DialogTitle>
        </DialogHeader>

        <CatalogBox className="space-y-2" element="div">
          {isLoading ? (<CatalogBox className="space-y-2" testID="state-vendor-afe-loading" element="div">
              {[1, 2, 3].map((i) => (<Skeleton key={i} className="h-10 w-full"/>))}
            </CatalogBox>) : isError ? (<CatalogText className="text-sm text-destructive" testID="state-vendor-afe-error" element="p">
              {t("vendorCatalog.afeModal.error")}
            </CatalogText>) : items.length === 0 ? (<CatalogText className="text-sm text-muted-foreground" testID="state-vendor-afe-empty" element="p">{t("vendorCatalog.afeModal.empty")}</CatalogText>) : (<CatalogBox className="rounded border divide-y" element="div">
              <CatalogBox className="vendor-afe-row grid grid-cols-[1fr_auto] items-center gap-3 px-3 py-2 text-xs font-semibold text-muted-foreground uppercase tracking-wide" element="div">
                <CatalogText element="span">{t("vendorCatalog.afeModal.siteHeader")}</CatalogText>
                <CatalogText element="span">{t("vendorCatalog.afeModal.afeHeader")}</CatalogText>
              </CatalogBox>
              {items.map((it) => (<CatalogBox key={it.assignmentId} className="vendor-afe-row grid grid-cols-[1fr_auto] items-center gap-3 px-3 py-2" testID={`row-vendor-afe-${it.assignmentId}`} element="div">
                  <CatalogBox className="min-w-0" testID={`text-site-${it.assignmentId}`} element="div">
                    <CatalogBox className="text-sm font-medium truncate" element="div">
                      <CatalogText className="font-mono text-xs text-muted-foreground mr-2" element="span">
                        {it.siteCode}
                      </CatalogText>
                      {it.siteName}
                    </CatalogBox>
                    {it.partnerName ? (<CatalogBox className="text-xs text-muted-foreground truncate" element="div">
                        {it.partnerName}
                      </CatalogBox>) : null}
                  </CatalogBox>
                  {it.afe ? (<AfePill testID={`pill-afe-${it.assignmentId}`}>
                      {it.afe}
                    </AfePill>) : (<CatalogText className="text-xs text-muted-foreground italic" testID={`text-no-afe-${it.assignmentId}`} element="span">
                      {t("vendorCatalog.afeModal.noAfe")}
                    </CatalogText>)}
                </CatalogBox>))}
            </CatalogBox>)}
        </CatalogBox>
      </DialogContent>
    </Dialog>);
}
