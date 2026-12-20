import React from 'react';
import {Alert} from 'react-native';
import {apiFetch,apiFetchRaw} from '@/lib/api';
import {useCatalogNavigation} from './CatalogNavigation';
import {CatalogBox,CatalogText,CatalogAction,Card,CardContent,CardHeader,CardTitle,Input,Dialog,DialogContent,DialogHeader,DialogTitle,Skeleton,Select,SelectContent,SelectItem,SelectTrigger,SelectValue,WorkHubMiniCardButton,ShoppingCart,Checkbox} from './CatalogNativeUI';
function useToast(){return {toast:({title}:{title:string;variant?:string})=>Alert.alert(title)}};
function CatalogLink({href,children,...props}:{href:string;children?:React.ReactNode;[key:string]:any}){const navigate=useCatalogNavigation();return <CatalogAction {...props} onPress={()=>navigate(href)}>{children}</CatalogAction>;}
import {useEffect,useMemo,useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {useAuth} from '@/hooks/use-auth';
import {Feather} from '@expo/vector-icons';
const Pencil=(_props:Record<string,unknown>)=> <Feather name="edit-2" size={20}/>;
type ServicesItem = {
  id: number;
  partnerId: number;
  partnerName: string;
  name: string;
  category: string | null;
  selected: boolean;
  unitPrice: string | null;
  unit: "per_hour" | "per_day" | "per_job" | "lump_sum" | null;
  currency: string | null;
  notes: string | null;
};

const UNIT_LABELS: Record<NonNullable<ServicesItem["unit"]>, string> = {
  per_hour: "per hour",
  per_day: "per day",
  per_job: "per job",
  lump_sum: "lump sum",
};

function formatPrice(item: ServicesItem): string {
  if (!item.unitPrice) return "—";
  const n = Number(item.unitPrice);
  const formatted = Number.isFinite(n)
    ? new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: (item.currency || "USD").toUpperCase(),
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(n)
    : item.unitPrice;
  return item.unit ? `${formatted} ${UNIT_LABELS[item.unit]}` : formatted;
}

const PRICING_UNIT_OPTIONS = [
  "per_hour",
  "per_day",
  "per_job",
  "lump_sum",
] as const;

// Small modal that lets a vendor admin (or system admin) put a price on
// a row that's currently rendering the amber "No price" placeholder.
// The dedicated price endpoint updates only this selection.
function ServicePriceEditModal({
  vendorId,
  item,
  open,
  onOpenChange,
}: {
  vendorId: number;
  item: ServicesItem;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const base = "";
  const qc = useQueryClient();
  const { toast } = useToast();
  const [unitPrice, setUnitPrice] = useState(item.unitPrice ?? "");
  const [unit, setUnit] = useState<NonNullable<ServicesItem["unit"]> | "">(
    item.unit ?? "",
  );
  const [notes, setNotes] = useState(item.notes ?? "");
  // Per-edit free-text reason captured for the audit trail. Sent
  // only on the target row so passing siblings through doesn't
  // overwrite their prior `last_price_change_reason`.
  const [priceChangeReason, setPriceChangeReason] = useState("");
  useEffect(() => {
    if (open) {
      setUnitPrice(item.unitPrice ?? "");
      setUnit(item.unit ?? "");
      setNotes(item.notes ?? "");
      setPriceChangeReason("");
    }
  }, [open, item]);

  const save = useMutation({
    mutationFn: async () => {
      const trimmedReason = priceChangeReason.trim();
      const res = await apiFetchRaw(`${base}/api/vendors/${vendorId}/work-types/${item.id}/price`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partnerId: item.partnerId,
          unitPrice: unitPrice.trim(),
          unit: unit === "" ? null : unit,
          currency: "USD",
          notes: notes.trim() || null,
          ...(trimmedReason ? { priceChangeReason: trimmedReason } : {}),
        }),
      });
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
          const j = await res.json();
          msg = j.error || msg;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
    },
    onSuccess: () => {
      toast({ title: `Price saved for ${item.name}` });
      qc.invalidateQueries({ queryKey: ["vendor-services-pricing", vendorId] });
      onOpenChange(false);
    },
    onError: (e: Error) =>
      toast({ title: e.message, variant: "destructive" }),
  });

  const canSubmit =
    !save.isPending &&
    unitPrice.trim() !== "" &&
    Number.isFinite(Number(unitPrice));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Change Pricing — {item.name}</DialogTitle>
        </DialogHeader>
        <CatalogBox element="div" className="space-y-3">
          <CatalogBox element="div" className="vendor-pricing-fields grid grid-cols-2 gap-2">
            <CatalogBox element="label" className="text-xs space-y-1">
              <CatalogText element="span" className="text-muted-foreground">Price</CatalogText>
              <Input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                placeholder="0.00"
                value={unitPrice}
                onChange={(e: {target:{value:string}}) => setUnitPrice(e.target.value)}
                data-testid={`input-edit-price-${item.id}`}
              />
            </CatalogBox>
            <CatalogBox element="label" className="text-xs space-y-1">
              <CatalogText element="span" className="text-muted-foreground">Unit</CatalogText>
              <Select
                value={unit === "" ? "__none__" : unit}
                onValueChange={(v) =>
                  setUnit(
                    v === "__none__"
                      ? ""
                      : (v as NonNullable<ServicesItem["unit"]>),
                  )
                }
              >
                <SelectTrigger data-testid={`select-edit-unit-${item.id}`}>
                  <SelectValue placeholder="Unit" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">—</SelectItem>
                  {PRICING_UNIT_OPTIONS.map((u) => (
                    <SelectItem key={u} value={u}>
                      {UNIT_LABELS[u]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CatalogBox>
          </CatalogBox>
          <CatalogBox element="label" className="text-xs space-y-1 block">
            <CatalogText element="span" className="text-muted-foreground">Notes (optional)</CatalogText>
            <Input
              value={notes}
              onChange={(e: {target:{value:string}}) => setNotes(e.target.value)}
              maxLength={500}
              data-testid={`input-edit-notes-${item.id}`}
            />
          </CatalogBox>
          <CatalogBox element="label" className="text-xs space-y-1 block">
            <CatalogText element="span" className="text-muted-foreground">
              Reason for change (optional)
            </CatalogText>
            <Input
              value={priceChangeReason}
              onChange={(e: {target:{value:string}}) => setPriceChangeReason(e.target.value)}
              maxLength={500}
              placeholder="e.g. quarterly rate increase, new supplier contract"
              data-testid={`input-price-change-reason-${item.id}`}
            />
          </CatalogBox>
          <CatalogText element="p" className="text-xs text-muted-foreground">
            Saved to this partner's services and pricing.
          </CatalogText>
        </CatalogBox>
        <CatalogBox element="div" className="flex items-stretch gap-2 pt-2">
          <WorkHubMiniCardButton data-tone="red" onClick={() => onOpenChange(false)} data-testid={`button-cancel-edit-price-${item.id}`}>Cancel</WorkHubMiniCardButton>
          <WorkHubMiniCardButton
            className="flex-1"
            onClick={() => save.mutate()}
            disabled={!canSubmit}
            data-testid={`button-save-price-${item.id}`}
          >
            {save.isPending ? "Saving…" : "Save price"}
          </WorkHubMiniCardButton>
        </CatalogBox>
      </DialogContent>
    </Dialog>
  );
}

export default function VendorServicesAndPricingCard({ vendorId, summary = false, onEditService }: { vendorId: number; summary?: boolean; onEditService?: (id: number) => void }) {
  const base = "";
  const { user } = useAuth();
  // Mirrors the server-side `requireVendorAdmin` gate on the work-types
  // PUT: VNDRLY system admin, OR a userOrgMembership row for this vendor
  // with role 'admin'. We check `availableMemberships` here so vendor
  // non-admin users (field/foreman/office) don't see an affordance the
  // server will reject. Server is still authoritative.
  const canEdit =
    user?.role === "admin" ||
    (user?.role === "vendor" && user.vendorId === vendorId && (user?.availableMemberships ?? []).some(
      (m) =>
        m.orgType === "vendor" && m.orgId === vendorId && m.role === "admin",
    ));

  const { data, isLoading, isError } = useQuery({
    queryKey: ["vendor-services-pricing", vendorId, user?.partnerId, user?.role],
    queryFn: async () => {
      const res = await apiFetchRaw(`${base}/api/vendors/${vendorId}/work-types`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as { vendorId: number; items: ServicesItem[] };
    },
    enabled: !!vendorId,
  });

  const allSelected = useMemo(
    () => (data?.items ?? []).filter((it) => it.selected),
    [data],
  );
  const grouped = useMemo(() => {
    const map = new Map<string, ServicesItem[]>();
    for (const it of allSelected) {
      const key = it.name.trim();
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(it);
    }
    return Array.from(map.entries())
      .map(([service, items]) => [service, items.sort((a, b) => a.partnerName.localeCompare(b.partnerName))] as const)
      .sort((a, b) => a[0].localeCompare(b[0]));
  }, [allSelected]);

  const selectedCount = grouped.length;
  const missingPriceCount = grouped.reduce(
    (acc, [, items]) => acc + items.filter((i) => !i.unitPrice).length,
    0,
  );

  const [editing, setEditing] = useState<ServicesItem | null>(null);

  if (summary) return (
    <CatalogBox element="section" className="catalog-pricing-summary" aria-label="Services & Pricing summary">
      <CatalogText element="h3" style={{fontSize:17,lineHeight:22,fontFamily:"Inter_700Bold",fontWeight:"700"}}>Services &amp; Pricing summary ({selectedCount})</CatalogText>
      <CatalogBox element="div" className="catalog-pricing-summary-results">
        {isLoading ? <CatalogText element="p">Loading services…</CatalogText> : isError ? <CatalogText element="p" role="alert">Could not load services.</CatalogText> : grouped.length === 0 ? <CatalogText element="p">No services selected.</CatalogText> : grouped.map(([service, items]) => (
          <CatalogBox element="div" className="catalog-pricing-summary-service" key={service}>
            <CatalogBox element="h4"><CatalogAction type="button" onClick={() => onEditService?.(items[0].id)}><CatalogText style={{fontSize:12,lineHeight:18,fontFamily:"Inter_700Bold",fontWeight:"700"}}>{service}</CatalogText></CatalogAction></CatalogBox>
            {items.map(item => <CatalogAction type="button" className="catalog-pricing-summary-rate" key={item.id} onClick={() => onEditService?.(item.id)} aria-label={`Edit ${service} for ${item.partnerName}`}>
              <CatalogText element="span" style={{fontSize:12,lineHeight:18}}>{item.partnerName}</CatalogText>
              <CatalogText element="span" style={{fontSize:12,lineHeight:18}}>{item.unitPrice ? formatPrice(item) : "No price"}</CatalogText>
            </CatalogAction>)}
          </CatalogBox>
        ))}
      </CatalogBox>
    </CatalogBox>
  );

  return (
    <Card className="vendor-services-pricing-card">
      <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
        <CardTitle className="flex items-center gap-2">
          <ShoppingCart className="w-5 h-5" style={{ color: "var(--brand-primary)" }} />
          Services &amp; Pricing ({selectedCount})
        </CardTitle>
        <CatalogBox element="div" className="flex items-center gap-2">
        {canEdit ? (
          <CatalogLink
            href={`/vendor-catalog?vendorId=${vendorId}`}
            className="vendor-mini-card-button"
            data-testid="link-manage-vendor-catalog"
          >
            <Pencil className="w-4 h-4 shrink-0" aria-hidden="true" />
            Add/Update Services/Prices
          </CatalogLink>
        ) : null}
        {missingPriceCount > 0 ? (
          <CatalogText element="span"
            className="text-xs text-amber-700"
            data-testid="text-services-missing-price-count"
          >
            {missingPriceCount} without a price
          </CatalogText>
        ) : null}
        </CatalogBox>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        {isLoading ? (
          <CatalogBox element="div" className="space-y-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-6 w-full" />
            ))}
          </CatalogBox>
        ) : isError ? (
          <CatalogText element="p" className="text-sm text-destructive">Could not load services.</CatalogText>
        ) : grouped.length === 0 ? (
          <CatalogText element="p"
            className="text-sm text-muted-foreground"
            data-testid="text-services-empty"
          >
            No services have been selected for this partner.
          </CatalogText>
        ) : (
          <CatalogBox element="div" className="space-y-4">
            {grouped.map(([service, items]) => (
              <CatalogBox element="details" key={service} open className="vendor-partner-group" data-testid="service-partner-group">
                <CatalogBox element="summary">
                  {service}
                  <CatalogText element="span" className="ml-auto tabular-nums">{new Set(items.map(item => item.partnerId)).size}</CatalogText>
                </CatalogBox>
                <CatalogBox element="div" className="rounded-xl border-2 border-[color:var(--brand-primary)] bg-[#242426] text-[#ececec] divide-y divide-white/10">
                  {items.map((it) => (
                    <CatalogBox element="div"
                      key={it.id}
                      className="grid grid-cols-[1fr_auto] items-start gap-3 px-3 py-2"
                      data-testid={`row-service-${it.id}`}
                    >
                      <CatalogBox element="div" className="min-w-0">
                        <CatalogBox element="div" className="text-sm font-medium truncate">{it.partnerName}</CatalogBox>
                        {it.notes ? (
                          <CatalogBox element="div"
                            className="text-xs text-muted-foreground whitespace-pre-wrap"
                            data-testid={`text-service-notes-${it.id}`}
                          >
                            {it.notes}
                          </CatalogBox>
                        ) : null}
                      </CatalogBox>
                      <CatalogBox element="div"
                        className="text-sm font-mono text-right whitespace-nowrap"
                        data-testid={`text-service-price-${it.id}`}
                      >
                        {it.unitPrice ? (
                          formatPrice(it)
                        ) : canEdit ? (
                          <CatalogAction
                            type="button"
                            onClick={() => setEditing(it)}
                            className="italic hover:underline transition-colors"
                            style={{ color: "var(--brand-primary)" }}
                            data-testid={`button-set-price-${it.id}`}
                          >
                            No price
                          </CatalogAction>
                        ) : (
                          <CatalogText element="span"
                            className="italic"
                            style={{ color: "var(--brand-primary)" }}
                          >
                            No price
                          </CatalogText>
                        )}
                      </CatalogBox>
                    </CatalogBox>
                  ))}
                </CatalogBox>
              </CatalogBox>
            ))}
          </CatalogBox>
        )}
      </CardContent>
      {editing && (
        <ServicePriceEditModal
          vendorId={vendorId}
          item={editing}
          open={!!editing}
          onOpenChange={(v) => !v && setEditing(null)}
        />
      )}
    </Card>
  );
}
