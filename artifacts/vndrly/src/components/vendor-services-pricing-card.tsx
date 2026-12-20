import "./vendor-services-pricing-card.css";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Pencil, ShoppingCart } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WorkHubMiniCardButton } from "@/components/work-hub/chrome";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";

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
  const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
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
      const res = await fetch(`${base}/api/vendors/${vendorId}/work-types/${item.id}/price`, {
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
        <div className="space-y-3">
          <div className="vendor-pricing-fields grid grid-cols-2 gap-2">
            <label className="text-xs space-y-1">
              <span className="text-muted-foreground">Price</span>
              <Input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                placeholder="0.00"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                data-testid={`input-edit-price-${item.id}`}
              />
            </label>
            <label className="text-xs space-y-1">
              <span className="text-muted-foreground">Unit</span>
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
            </label>
          </div>
          <label className="text-xs space-y-1 block">
            <span className="text-muted-foreground">Notes (optional)</span>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
              data-testid={`input-edit-notes-${item.id}`}
            />
          </label>
          <label className="text-xs space-y-1 block">
            <span className="text-muted-foreground">
              Reason for change (optional)
            </span>
            <Input
              value={priceChangeReason}
              onChange={(e) => setPriceChangeReason(e.target.value)}
              maxLength={500}
              placeholder="e.g. quarterly rate increase, new supplier contract"
              data-testid={`input-price-change-reason-${item.id}`}
            />
          </label>
          <p className="text-xs text-muted-foreground">
            Saved to this partner's services and pricing.
          </p>
        </div>
        <div className="flex items-stretch gap-2 pt-2">
          <WorkHubMiniCardButton data-tone="red" onClick={() => onOpenChange(false)} data-testid={`button-cancel-edit-price-${item.id}`}>Cancel</WorkHubMiniCardButton>
          <WorkHubMiniCardButton
            className="flex-1"
            onClick={() => save.mutate()}
            disabled={!canSubmit}
            data-testid={`button-save-price-${item.id}`}
          >
            {save.isPending ? "Saving…" : "Save price"}
          </WorkHubMiniCardButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function VendorServicesAndPricingCard({ vendorId, summary = false, onEditService }: { vendorId: number; summary?: boolean; onEditService?: (id: number) => void }) {
  const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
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
      const res = await fetch(`${base}/api/vendors/${vendorId}/work-types`, {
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
    <section className="catalog-pricing-summary" aria-label="Services & Pricing summary">
      <h3>Services &amp; Pricing summary ({selectedCount})</h3>
      <div className="catalog-pricing-summary-results">
        {isLoading ? <p>Loading services…</p> : isError ? <p role="alert">Could not load services.</p> : grouped.length === 0 ? <p>No services selected.</p> : grouped.map(([service, items]) => (
          <div className="catalog-pricing-summary-service" key={service}>
            <h4><button type="button" onClick={() => onEditService?.(items[0].id)}>{service}</button></h4>
            {items.map(item => <button type="button" className="catalog-pricing-summary-rate" key={item.id} onClick={() => onEditService?.(item.id)} aria-label={`Edit ${service} for ${item.partnerName}`}>
              <span>{item.partnerName}</span>
              <span>{item.unitPrice ? formatPrice(item) : "No price"}</span>
            </button>)}
          </div>
        ))}
      </div>
    </section>
  );

  return (
    <Card className="vendor-services-pricing-card">
      <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
        <CardTitle className="flex items-center gap-2">
          <ShoppingCart className="w-5 h-5" style={{ color: "var(--brand-primary)" }} />
          Services &amp; Pricing ({selectedCount})
        </CardTitle>
        <div className="flex items-center gap-2">
        {canEdit ? (
          <Link
            href={`/vendor-catalog?vendorId=${vendorId}`}
            className="vendor-mini-card-button"
            data-testid="link-manage-vendor-catalog"
          >
            <Pencil className="w-4 h-4 shrink-0" aria-hidden="true" />
            Add/Update Services/Prices
          </Link>
        ) : null}
        {missingPriceCount > 0 ? (
          <span
            className="text-xs text-amber-700"
            data-testid="text-services-missing-price-count"
          >
            {missingPriceCount} without a price
          </span>
        ) : null}
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        {isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-6 w-full" />
            ))}
          </div>
        ) : isError ? (
          <p className="text-sm text-destructive">Could not load services.</p>
        ) : grouped.length === 0 ? (
          <p
            className="text-sm text-muted-foreground"
            data-testid="text-services-empty"
          >
            No services have been selected for this partner.
          </p>
        ) : (
          <div className="space-y-4">
            {grouped.map(([service, items]) => (
              <details key={service} open className="vendor-partner-group" data-testid="service-partner-group">
                <summary>
                  {service}
                  <span className="ml-auto tabular-nums">{new Set(items.map(item => item.partnerId)).size}</span>
                </summary>
                <div className="rounded-xl border-2 border-[color:var(--brand-primary)] bg-[#242426] text-[#ececec] divide-y divide-white/10">
                  {items.map((it) => (
                    <div
                      key={it.id}
                      className="grid grid-cols-[1fr_auto] items-start gap-3 px-3 py-2"
                      data-testid={`row-service-${it.id}`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{it.partnerName}</div>
                        {it.notes ? (
                          <div
                            className="text-xs text-muted-foreground whitespace-pre-wrap"
                            data-testid={`text-service-notes-${it.id}`}
                          >
                            {it.notes}
                          </div>
                        ) : null}
                      </div>
                      <div
                        className="text-sm font-mono text-right whitespace-nowrap"
                        data-testid={`text-service-price-${it.id}`}
                      >
                        {it.unitPrice ? (
                          formatPrice(it)
                        ) : canEdit ? (
                          <button
                            type="button"
                            onClick={() => setEditing(it)}
                            className="italic hover:underline transition-colors"
                            style={{ color: "var(--brand-primary)" }}
                            data-testid={`button-set-price-${it.id}`}
                          >
                            No price
                          </button>
                        ) : (
                          <span
                            className="italic"
                            style={{ color: "var(--brand-primary)" }}
                          >
                            No price
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            ))}
          </div>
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
