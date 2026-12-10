import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import AskVPttButton from "@/components/AskVPttButton";
import DismissibleModal from "@/components/DismissibleModal";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import SphereBackButton from "@/components/SphereBackButton";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { pageBack } from "@/lib/page-back";
import { pageSideInset } from "@/lib/screen-insets";

const UNITS = ["per_hour", "per_day", "per_job", "lump_sum"] as const;
type Unit = (typeof UNITS)[number];
const UNIT_LABEL: Record<string, string> = { per_hour: "Per hour", per_day: "Per day", per_job: "Per job", lump_sum: "Lump sum" };
const OFFER_STATUS: Record<string, string> = { draft: "Draft", offered: "Offered", vendor_reviewing: "Under review", accepted: "Accepted", declined: "Declined", expired: "Expired", withdrawn: "Withdrawn" };
const REASONS: Record<string, string> = {
  UNAUTHORIZED: "Access is unavailable", COMPANY_INACTIVE: "Company is inactive", CAPABILITY_INACTIVE: "Capability is inactive",
  SERVICE_MATCH_INACTIVE: "Service match is pending or inactive", OFFER_INACTIVE: "Set an active partner rate",
  SERVICE_AREA_MISSING: "Service coverage is missing", SERVICE_AREA_AMBIGUOUS: "Service coverage needs review",
  SERVICE_AREA_INVALID: "Verify the saved service base", SITE_COORDINATES_INVALID: "Partner site coordinates need verification",
  OUT_OF_SERVICE_AREA: "Out of Service Area", COMPLIANCE_STALE: "Compliance documents need review",
  CREDENTIAL_MISSING: "Required credentials are missing", INSUFFICIENT_CAPACITY: "Insufficient crew capacity",
  UNAVAILABLE: "Unavailable for new work", RELATIONSHIP_REQUIRED: "An approved operating relationship is required",
  RELATIONSHIP_RESTRICTED: "The partner must deliberately reopen this restricted relationship before new work can be accepted",
};

type WorkTypeRow = { id: number; partnerId: number; partnerName: string; name: string; category: string | null; selected: boolean; unitPrice: string | null; unit: Unit | null; currency: string | null; notes: string | null };
type Draft = { selected: boolean; unitPrice: string; unit: Unit | ""; currency: string; notes: string };
type Offer = { id: number; status: string; expiresAt: string | null; scope: string; createdTicketId: number | null; version: number; partnerId: number; siteLocationId: number; workTypeId: number; crewCount: number; scheduledStartAt: string | null; scheduledEndAt: string | null; afeReference: string | null; commercialSnapshot: Record<string, unknown> };
type Capability = { id: number; name: string; description: string | null; capacity: number; qualifications?: { description?: string } | null; defaultRateCard?: { unitPrice?: number; unit?: string; currency?: string } | null; defaultUnit?: string | null; active: boolean; mapping?: { status?: string; canonicalServiceName?: string | null; explanation?: string | null } | null };
type Area = { active: boolean; effectiveUntil?: string | null; vendorCapabilityId: number | null; radiusMiles: number };
type Demand = { capabilityId: number; workTypeId: number; partnerName: string; name: string; description?: string | null; requiredCertifications: string[]; locations: { state?: string | null }[]; approximateDemand: number; eligibility: { eligible: boolean; reasonCodes: string[] }; ownOffer?: Rate | null };
type Rate = { active: boolean; effectiveUntil?: string | null; vendorCapabilityId: number; workTypeId: number; unitPrice: string | number; unit: string; currency: string; notes?: string | null; commercialConditions?: string | null; capacity: number; availability?: { available?: boolean }; rateComponents?: unknown };

const toDraft = (row: WorkTypeRow): Draft => ({ selected: row.selected, unitPrice: row.unitPrice ?? "", unit: row.unit ?? "", currency: row.currency ?? "USD", notes: row.notes ?? "" });
const sameDraft = (a: Draft, b: Draft) => a.selected === b.selected && a.unitPrice.trim() === b.unitPrice.trim() && a.unit === b.unit && a.currency === b.currency && a.notes.trim() === b.notes.trim();
const textOf = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback;
const openOffer = (offer: Offer) => ["offered", "vendor_reviewing"].includes(offer.status) && !!offer.expiresAt && Date.parse(offer.expiresAt) > Date.now();
const validRadius = (value: string) => { const radius = Number(value); return !!value.trim() && Number.isFinite(radius) && radius > 0 && radius <= 20000 && Math.abs(radius * 1000 - Math.round(radius * 1000)) <= 0.000001; };

export default function ServicesRatesPage() {
  const { user } = useAuth();
  const { primary } = useColors();
  const vendorId = user?.vendorId ?? 0;
  const marketplaceAdmin = user?.role === "admin" || !!user?.availableMemberships?.some((membership) => membership.id === user.activeMembershipId && membership.orgType === "vendor" && membership.orgId === vendorId && membership.role === "admin");
  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#3a3d42" }} contentContainerStyle={{ paddingHorizontal: pageSideInset(16), paddingTop: 12, paddingBottom: 28, gap: 12 }} keyboardShouldPersistTaps="handled">
      <View style={row}>
        <SphereBackButton size={40} onPress={() => pageBack()} />
        <Text accessibilityRole="header" style={title}>Services & Rates Catalog</Text>
        <AskVPttButton logo testID="vendor-catalog-askv" />
      </View>
      {vendorId ? <>
        {marketplaceAdmin ? <JobOffers vendorId={vendorId} primary={primary} /> : null}
        {marketplaceAdmin ? <Marketplace vendorId={vendorId} primary={primary} /> : null}
        <Catalog vendorId={vendorId} primary={primary} />
      </> : <Text style={muted}>You must be signed in as a vendor to manage work types.</Text>}
    </ScrollView>
  );
}

function Catalog({ vendorId, primary }: { vendorId: number; primary: string }) {
  const qc = useQueryClient();
  const workTypes = useQuery({ queryKey: ["vendor-work-types", vendorId], queryFn: () => apiFetch<{ items: WorkTypeRow[] }>(`/api/vendors/${vendorId}/work-types`) });
  const partners = useQuery({ queryKey: ["vendor-work-type-partners", vendorId], queryFn: () => apiFetch<{ partners: { id: number; name: string }[]; workTypePartners: { workTypeId: number; partnerId: number }[]; partnerWorkTypes: { partnerId: number; workTypeId: number }[] }>(`/api/vendors/${vendorId}/work-type-partners`) });
  const afes = useQuery({ queryKey: ["vendor-site-afes", vendorId], queryFn: () => apiFetch<{ items: { workTypeId: number; afe: string | null; siteName: string }[] }>(`/api/vendors/${vendorId}/site-afes`) });
  const [search, setSearch] = useState("");
  const [partnerFilter, setPartnerFilter] = useState("__all__");
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [afeWorkType, setAfeWorkType] = useState<WorkTypeRow | null>(null);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (workTypes.data) setDrafts(Object.fromEntries(workTypes.data.items.map((row) => [row.id, toDraft(row)]))); }, [workTypes.data]);
  const partnerMap = useMemo(() => {
    const map = new Map<number, Set<number>>();
    for (const link of partners.data?.workTypePartners ?? []) {
      if (!map.has(link.workTypeId)) map.set(link.workTypeId, new Set());
      map.get(link.workTypeId)!.add(link.partnerId);
    }
    return map;
  }, [partners.data]);
  const afeMap = useMemo(() => {
    const map = new Map<number, { unique: { afe: string; sites: string[] }[]; missing: number }>();
    for (const item of afes.data?.items ?? []) {
      let entry = map.get(item.workTypeId);
      if (!entry) { entry = { unique: [], missing: 0 }; map.set(item.workTypeId, entry); }
      if (item.afe) {
        let group = entry.unique.find((row) => row.afe === item.afe);
        if (!group) { group = { afe: item.afe, sites: [] }; entry.unique.push(group); }
        group.sites.push(item.siteName);
      } else entry.missing += 1;
    }
    return map;
  }, [afes.data]);
  const filtered = (workTypes.data?.items ?? []).filter((row) => {
    const needle = search.trim().toLowerCase();
    if (needle && !`${row.name} ${row.category ?? ""}`.toLowerCase().includes(needle)) return false;
    if (partnerFilter !== "__all__" && !partnerMap.get(row.id)?.has(Number(partnerFilter))) return false;
    return true;
  });
  const recommended = useMemo(() => {
    if (partnerFilter === "__all__") return [] as WorkTypeRow[];
    const partnerId = Number(partnerFilter);
    const wanted = new Set((partners.data?.partnerWorkTypes ?? []).filter((row) => row.partnerId === partnerId).map((row) => row.workTypeId));
    const needle = search.trim().toLowerCase();
    return (workTypes.data?.items ?? []).filter((row) => wanted.has(row.id) && !(drafts[row.id]?.selected ?? row.selected) && (!needle || `${row.name} ${row.category ?? ""}`.toLowerCase().includes(needle)));
  }, [partnerFilter, partners.data, workTypes.data, drafts, search]);
  const grouped = useMemo(() => {
    const map = new Map<string, WorkTypeRow[]>();
    for (const row of filtered) {
      const key = row.category?.trim() || "Uncategorized";
      map.set(key, [...(map.get(key) ?? []), row]);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [filtered]);
  const dirty = (workTypes.data?.items ?? []).some((row) => drafts[row.id] && !sameDraft(drafts[row.id], toDraft(row)));
  const selectedCount = Object.values(drafts).filter((draft) => draft.selected).length;
  const missingPrice = Object.values(drafts).filter((draft) => draft.selected && draft.unitPrice.trim() === "").length;
  const partnerName = partners.data?.partners.find((partner) => String(partner.id) === partnerFilter)?.name ?? "All partners";
  const save = async () => {
    setSaving(true); setNotice("");
    try {
      const items = Object.entries(drafts).filter(([id, draft]) => draft.selected && (partnerFilter === "__all__" || workTypes.data?.items.find((row) => row.id === Number(id))?.partnerId === Number(partnerFilter))).map(([id, draft]) => ({ workTypeId: Number(id), unitPrice: draft.unitPrice.trim() || null, unit: draft.unit || null, currency: draft.currency.trim() || "USD", notes: draft.notes.trim() || null }));
      await apiFetch(`/api/vendors/${vendorId}/work-types`, { method: "PUT", body: JSON.stringify({ items, ...(partnerFilter === "__all__" ? {} : { partnerId: Number(partnerFilter) }) }) });
      await qc.invalidateQueries({ queryKey: ["vendor-work-types", vendorId] });
      setNotice("Work types saved");
    } catch (error) { setNotice(textOf(error, "Could not save work types")); }
    finally { setSaving(false); }
  };
  return <View style={[card, { borderColor: primary }]}><View style={{ gap: 8, padding: 12 }}>
    <Text style={muted}>Select every service your company performs and set rates. Partners use this for approvals, site assignments, and Hotlist matching.</Text>
    {missingPrice > 0 ? <Text style={body}>Set unit prices for the services you selected during onboarding. Selected work types without a price still appear in the catalog but can't be matched to an SWA.</Text> : null}
    <TextInput accessibilityLabel="Search work types…" value={search} onChangeText={setSearch} placeholder="Search work types…" placeholderTextColor="#b3b3b3" style={input} />
    <ProfileMiniCardButton borderColor={primary} disabled={(partners.data?.partners.length ?? 0) === 0} onPress={() => setPartnerOpen(true)}>{`Filter by partner: ${partnerName}`}</ProfileMiniCardButton>
    {workTypes.isLoading ? <Text style={muted}>Loading…</Text> : workTypes.error ? <Text style={alert}>{textOf(workTypes.error, "Could not load work types")}</Text> : grouped.length === 0 && recommended.length === 0 ? <Text style={muted}>{search.trim() || partnerFilter !== "__all__" ? "No work types match your filters." : "No work types are configured yet. Ask a VNDRLY admin to add some."}</Text> : <>
      {recommended.length > 0 ? <View style={[tile, { borderColor: primary }]}>
        <Text style={cardTitle}>{`Recommended for this partner (${recommended.length})`}</Text>
        <Text style={muted}>This partner is paying other vendors for these work types but you haven't selected them yet. Add them to grow your book of business.</Text>
        <ProfileMiniCardButton borderColor={primary} onPress={() => setDrafts((current) => { const next = { ...current }; for (const row of recommended) next[row.id] = { ...(next[row.id] ?? toDraft(row)), selected: true }; return next; })}>Add all</ProfileMiniCardButton>
        {recommended.map((row) => <View key={row.id} style={serviceRow}><Text style={body}>{row.name}{row.category ? ` · ${row.category}` : ""} · Not in your catalog</Text><ProfileMiniCardButton borderColor={primary} onPress={() => setDrafts((current) => ({ ...current, [row.id]: { ...(current[row.id] ?? toDraft(row)), selected: true } }))}>Add</ProfileMiniCardButton></View>)}
      </View> : null}
      {grouped.map(([category, items]) => <View key={category} style={{ gap: 8 }}>
        <Text style={muted}>{category.toUpperCase()}</Text>
        {items.map((row) => {
          const draft = drafts[row.id] ?? toDraft(row);
          const info = afeMap.get(row.id);
          const inline = info?.unique.slice(0, 3) ?? [];
          const overflow = Math.max((info?.unique.length ?? 0) - inline.length, 0) + (info?.missing ?? 0);
          return <View key={row.id} style={[tile, { borderColor: draft.selected ? primary : "#5b5b60" }]}>
            <View style={rowStyle}>
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: draft.selected }} onPress={() => setDrafts((current) => ({ ...current, [row.id]: { ...(current[row.id] ?? draft), selected: !draft.selected } }))}><Feather name={draft.selected ? "check-square" : "square"} size={20} color={primary} /></Pressable>
              <Pressable accessibilityLabel="View AFE codes for this work type" onPress={() => setAfeWorkType(row)} style={{ flex: 1 }}><Text style={body}>{row.name}</Text>{partnerFilter === "__all__" ? <Text style={muted}>{row.partnerName}</Text> : null}</Pressable>
              {draft.selected && draft.unitPrice.trim() === "" ? <Text style={{ color: primary, fontSize: 12 }}>No price set</Text> : null}
            </View>
            {inline.length || overflow ? <View style={actions}>{inline.map((pill) => <Text key={pill.afe} style={muted}>{pill.sites.length > 1 ? `${pill.afe} × ${pill.sites.length}` : pill.afe}</Text>)}{overflow > 0 ? <ProfileMiniCardButton borderColor={primary} onPress={() => setAfeWorkType(row)}>{`+${overflow} more`}</ProfileMiniCardButton> : null}</View> : null}
            {draft.selected ? <View style={{ gap: 8 }}>
              <Field label="Unit price" value={draft.unitPrice} keyboardType="decimal-pad" onChangeText={(unitPrice) => setDrafts((current) => ({ ...current, [row.id]: { ...draft, unitPrice } }))} />
              <Text style={muted}>Unit</Text>
              <View style={actions}>{["", ...UNITS].map((unit) => <ProfileMiniCardButton key={unit || "none"} borderColor={draft.unit === unit ? primary : "#5b5b60"} onPress={() => setDrafts((current) => ({ ...current, [row.id]: { ...draft, unit: unit as Unit | "" } }))}>{unit ? UNIT_LABEL[unit] : "—"}</ProfileMiniCardButton>)}</View>
              <Field label="Currency" value={draft.currency} onChangeText={(currency) => setDrafts((current) => ({ ...current, [row.id]: { ...draft, currency: currency.toUpperCase().slice(0, 3) } }))} />
              <Field label="Notes" value={draft.notes} onChangeText={(notes) => setDrafts((current) => ({ ...current, [row.id]: { ...draft, notes: notes.slice(0, 500) } }))} />
            </View> : null}
          </View>;
        })}
      </View>)}
    </>}
    <View style={serviceRow}><Text style={muted}>{`${selectedCount} selected`}{missingPrice > 0 ? ` · No price set (${missingPrice})` : ""}</Text><ProfileMiniCardButton borderColor={primary} disabled={!dirty || saving} onPress={() => void save()}>{saving ? "Saving..." : "Save changes"}</ProfileMiniCardButton></View>
    {notice ? <Text style={body}>{notice}</Text> : null}
    <FormModal visible={partnerOpen} title="Filter by partner" onClose={() => setPartnerOpen(false)} primary={primary}>
      <ProfileMiniCardButton borderColor={primary} onPress={() => { setPartnerFilter("__all__"); setPartnerOpen(false); }}>All partners</ProfileMiniCardButton>
      {(partners.data?.partners ?? []).map((partner) => <ProfileMiniCardButton key={partner.id} borderColor={primary} onPress={() => { setPartnerFilter(String(partner.id)); setPartnerOpen(false); }}>{partner.name}</ProfileMiniCardButton>)}
    </FormModal>
    <AfeModal vendorId={vendorId} workType={afeWorkType} primary={primary} onClose={() => setAfeWorkType(null)} />
  </View></View>;
}

function AfeModal({ vendorId, workType, primary, onClose }: { vendorId: number; workType: WorkTypeRow | null; primary: string; onClose: () => void }) {
  const sites = useQuery({ queryKey: ["vendor-work-type-afes", vendorId, workType?.id], enabled: !!workType, queryFn: () => apiFetch<{ items: { assignmentId: number; siteCode: string; siteName: string; partnerName?: string | null; afe: string | null }[] }>(`/api/vendors/${vendorId}/work-types/${workType?.id}/site-afes`) });
  return <FormModal visible={!!workType} title={workType?.name ?? "AFE codes by site"} onClose={onClose} primary={primary}>
    <Text style={muted}>{`Category: ${workType?.category?.trim() || "Uncategorized"}`}</Text>
    <Text style={muted}>Sites where you are assigned to perform this work type, with the AFE code on file for each.</Text>
    {sites.isLoading ? <Text style={muted}>Loading…</Text> : sites.error ? <Text style={alert}>Could not load AFE codes. Please try again.</Text> : (sites.data?.items.length ?? 0) === 0 ? <Text style={muted}>No sites are currently assigned to your company for this product/service.</Text> : sites.data?.items.map((item) => <View key={item.assignmentId} style={serviceRow}><Text style={body}>{`${item.siteCode} ${item.siteName}`}</Text><Text style={muted}>{item.afe || "No AFE"}</Text></View>)}
  </FormModal>;
}

function JobOffers({ vendorId, primary }: { vendorId: number; primary: string }) {
  const router = useRouter();
  const offers = useQuery({ queryKey: ["vendor-job-offers", vendorId], queryFn: () => apiFetch<{ items: Offer[] }>(`/api/service-marketplace/vendors/${vendorId}/job-offers`) });
  const [selected, setSelected] = useState<Offer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const operation = useRef<{ offerId: number; version: number; key: string } | null>(null);
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await action(); } catch (caught) { setSelected(null); setError(textOf(caught, "The offer could not be confirmed. Refresh the saved facts and review the current terms before trying again.")); await offers.refetch(); }
    finally { setBusy(false); }
  };
  return <Card title="Job offers" icon="inbox" primary={primary}>
    {error || offers.error ? <Text style={alert}>{error || "The offer could not be confirmed. Refresh the saved facts and review the current terms before trying again."}</Text> : null}
    <ProfileMiniCardButton borderColor={primary} disabled={busy} onPress={() => { setSelected(null); void offers.refetch(); }}>Refresh offers</ProfileMiniCardButton>
    {offers.isLoading ? <Text style={muted}>Loading job offers…</Text> : offers.data?.items.length === 0 ? <Text style={muted}>No job offers yet.</Text> : offers.data?.items.map((offer) => <View key={offer.id} style={[tile, { borderColor: primary }]}>
      <Text style={body}>{`Offer #${offer.id} · ${OFFER_STATUS[offer.status] ?? offer.status}`}</Text>
      <Text style={body}>{offer.scope}</Text>
      {openOffer(offer) ? <ProfileMiniCardButton borderColor={primary} disabled={busy} onPress={() => void run(async () => {
        const current = await apiFetch<Offer>(`/api/service-marketplace/job-offers/${offer.id}`);
        if (!openOffer(current)) throw new Error("Offer is no longer open");
        setSelected(current.status === "offered" ? await apiFetch<Offer>(`/api/service-marketplace/job-offers/${current.id}/review`, { method: "POST", body: JSON.stringify({ version: current.version }) }) : current);
      })}>Review offer</ProfileMiniCardButton> : null}
      {offer.createdTicketId ? <ProfileMiniCardButton borderColor={primary} onPress={() => router.push(`/tracking/${offer.createdTicketId}` as never)}>Open tracking ticket</ProfileMiniCardButton> : null}
      {offer.status === "accepted" ? <AcceptedTickets offer={offer} primary={primary} /> : null}
    </View>)}
    {selected ? <View style={[tile, { borderColor: primary }]}>
      <Text style={cardTitle}>Confirm acceptance</Text>
      <Text style={body}>{`Offer #${selected.id} · Partner #${selected.partnerId} · Site #${selected.siteLocationId} · Service #${selected.workTypeId}`}</Text>
      <Text style={body}>{selected.scope}</Text>
      <Text style={body}>{`${String(selected.commercialSnapshot.currency ?? "—")} ${Number(selected.commercialSnapshot.unitPrice).toFixed(2)} / ${String(selected.commercialSnapshot.unit ?? "—")}`}</Text>
      <Text style={muted}>{`Crews: ${selected.crewCount}`}</Text>
      <ProfileMiniCardButton borderColor={primary} disabled={busy || !openOffer(selected)} onPress={() => void run(async () => {
        if (!operation.current || operation.current.offerId !== selected.id || operation.current.version !== selected.version) operation.current = { offerId: selected.id, version: selected.version, key: crypto.randomUUID() };
        const result = await apiFetch<{ ticketId: number }>(`/api/service-marketplace/job-offers/${selected.id}/accept`, { method: "POST", headers: { "Idempotency-Key": operation.current.key }, body: JSON.stringify({ version: selected.version }) });
        setSelected(null); void offers.refetch(); router.push(`/tracking/${result.ticketId}` as never);
      })}>Confirm and accept</ProfileMiniCardButton>
      <ProfileMiniCardButton borderColor="#ef4444" disabled={busy || !openOffer(selected)} onPress={() => void run(async () => { await apiFetch(`/api/service-marketplace/job-offers/${selected.id}/decline`, { method: "POST", body: JSON.stringify({ version: selected.version }) }); setSelected(null); await offers.refetch(); })}>Decline offer</ProfileMiniCardButton>
    </View> : null}
  </Card>;
}

function AcceptedTickets({ offer, primary }: { offer: Offer; primary: string }) {
  const router = useRouter();
  const tickets = useQuery({ queryKey: ["job-offer-tickets", offer.id], queryFn: () => apiFetch<{ items: { id: number; status: string; scheduledStartAt?: string | null }[] }>(`/api/service-marketplace/job-offers/${offer.id}/tickets`) });
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const operation = useRef<{ fingerprint: string; key: string } | null>(null);
  const create = async () => {
    const from = Date.parse(start), to = Date.parse(end);
    if (!offer.afeReference?.trim() || !Number.isFinite(from) || !Number.isFinite(to) || to <= from || !offer.scheduledStartAt || !offer.scheduledEndAt || from < Date.parse(offer.scheduledStartAt) || to > Date.parse(offer.scheduledEndAt)) { setError(true); return; }
    const body = { requestedStartAt: new Date(from).toISOString(), requestedEndAt: new Date(to).toISOString() };
    const fingerprint = JSON.stringify(body);
    if (operation.current?.fingerprint !== fingerprint) operation.current = { fingerprint, key: crypto.randomUUID() };
    setBusy(true); setError(false);
    try {
      const result = await apiFetch<{ ticketId: number }>(`/api/service-marketplace/job-offers/${offer.id}/tickets`, { method: "POST", headers: { "Idempotency-Key": operation.current.key }, body: JSON.stringify(body) });
      await tickets.refetch();
      router.push(`/tracking/${result.ticketId}` as never);
    } catch { setError(true); }
    finally { setBusy(false); }
  };
  return <View style={{ gap: 8 }}>
    <Text style={cardTitle}>Tickets for this job</Text>
    <Text style={muted}>{`Job #${offer.id} · Partner-assigned AFE: ${offer.afeReference ?? "—"}. Each ticket keeps this job and its accepted terms.`}</Text>
    {tickets.data?.items.map((ticket) => <ProfileMiniCardButton key={ticket.id} borderColor={primary} onPress={() => router.push(`/tracking/${ticket.id}` as never)}>{`#${ticket.id} · ${ticket.status.replaceAll("_", " ")}`}</ProfileMiniCardButton>)}
    <Field label="Shift start" value={start} onChangeText={setStart} />
    <Field label="Shift end" value={end} onChangeText={setEnd} />
    <Text style={muted}>The shift must be within the accepted job dates.</Text>
    {error ? <Text style={alert}>The ticket could not be created or loaded. Check the job dates and AFE, then try again.</Text> : null}
    <ProfileMiniCardButton borderColor={primary} disabled={busy || !offer.afeReference?.trim()} onPress={() => void create()}>Create job ticket</ProfileMiniCardButton>
  </View>;
}

function Marketplace({ vendorId, primary }: { vendorId: number; primary: string }) {
  const qc = useQueryClient();
  const capabilities = useQuery({ queryKey: ["vendor-capabilities", vendorId], queryFn: () => apiFetch<{ items: Capability[] }>(`/api/service-marketplace/vendors/${vendorId}/capabilities`) });
  const [selected, setSelected] = useState<number | "new" | null>(null);
  const [draft, setDraft] = useState({ name: "", description: "", capacity: "1", qualifications: "", price: "", unit: "per_hour", currency: "USD" });
  const [preview, setPreview] = useState<{ key: string; status: string; canonicalServiceName?: string | null; explanation?: string | null; matchingPartnerCount: number | null } | null>(null);
  const [coverage, setCoverage] = useState<{ radius: string; override: boolean } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [offset, setOffset] = useState(0);
  const saved = capabilities.data?.items.find((item) => item.id === selected);
  const wordingDirty = !!saved && (draft.name.trim() !== saved.name || draft.description.trim() !== (saved.description ?? ""));
  const activeMatch = !!saved?.active && saved.mapping?.status === "active" && !wordingDirty;
  const demand = useQuery({ queryKey: ["vendor-matching-demand", vendorId, offset], enabled: activeMatch, queryFn: () => apiFetch<{ items: Demand[] }>(`/api/service-marketplace/vendors/${vendorId}/matching-demand?limit=50&offset=${offset}`) });
  const previewKey = JSON.stringify([draft.name.trim(), draft.description.trim() || null]);
  const edit = (value: number | "new") => {
    const item = capabilities.data?.items.find((row) => row.id === value);
    setSelected(value); setPreview(null); setError(""); setOffset(0);
    setDraft({ name: item?.name ?? "", description: item?.description ?? "", capacity: String(item?.capacity ?? 1), qualifications: String(item?.qualifications?.description ?? ""), price: String(item?.defaultRateCard?.unitPrice ?? ""), unit: item?.defaultRateCard?.unit ?? item?.defaultUnit ?? "per_hour", currency: item?.defaultRateCard?.currency ?? "USD" });
  };
  const save = async () => {
    const crews = Number(draft.capacity);
    if (!draft.name.trim() || !Number.isInteger(crews) || crews < 1 || crews > 100000 || (draft.price.trim() && (!/^\d+(\.\d{1,2})?$/.test(draft.price.trim()) || Number(draft.price) > 9999999999.99)) || !draft.unit.trim() || !/^[A-Z]{3}$/.test(draft.currency) || (selected === "new" && preview?.key !== previewKey) || (coverage?.override && !validRadius(coverage.radius))) {
      setError(coverage?.override && !validRadius(coverage.radius) ? "Enter a radius greater than 0 and no more than 20,000 miles, with up to three decimals." : "Enter a service name, 1–100,000 crews, a valid rate unit and currency, and a nonnegative price with no more than two decimals.");
      return;
    }
    setBusy(true); setError("");
    try {
      const data = { name: draft.name.trim(), description: draft.description.trim() || null, capacity: crews, defaultUnit: draft.unit, defaultRateCard: draft.price.trim() ? { unitPrice: Number(draft.price), unit: draft.unit, currency: draft.currency } : null, qualifications: { ...saved?.qualifications, description: draft.qualifications.trim() }, ...(selected === "new" ? { active: true } : {}) };
      const result = await apiFetch<Capability>(selected === "new" ? `/api/service-marketplace/vendors/${vendorId}/capabilities` : `/api/service-marketplace/vendors/${vendorId}/capabilities/${selected}`, { method: selected === "new" ? "POST" : "PATCH", body: JSON.stringify(data) });
      if (selected === "new" && coverage?.override) await apiFetch(`/api/service-marketplace/vendors/${vendorId}/service-areas`, { method: "PUT", body: JSON.stringify({ vendorCapabilityId: result.id, radiusMiles: Number(coverage.radius) }) }).catch(() => setError("The capability was saved, but its coverage could not be saved. Your radius is retained below; retry Save service coverage."));
      setSelected(result.id); setDraft({ ...draft, name: result.name });
      await qc.invalidateQueries({ queryKey: ["vendor-capabilities", vendorId] });
      setNotice("Service capability saved");
    } catch (caught) { setError(textOf(caught, "Your changes could not be saved. Your draft is still here.")); }
    finally { setBusy(false); }
  };
  return <Card title="Service marketplace" icon="briefcase" primary={primary}>
    <Text style={muted}>Describe your services in your own words, configure coverage, and offer your rates to matching partners.</Text>
    {capabilities.isLoading ? <Text style={muted}>Loading marketplace…</Text> : capabilities.error ? <Text style={alert}>Marketplace records could not be loaded. Please try again.</Text> : <>
      <ProfileMiniCardButton borderColor={primary} disabled={busy} onPress={() => edit("new")}>Add capability</ProfileMiniCardButton>
      {(capabilities.data?.items.length ?? 0) === 0 ? <Text style={body}>Add your first service capability to discover matching partner demand.</Text> : capabilities.data?.items.map((item) => <View key={item.id} style={serviceRow}><Text style={body}>{item.name}</Text><ProfileMiniCardButton borderColor={primary} disabled={busy} onPress={() => edit(item.id)}>{`Edit ${item.name}`}</ProfileMiniCardButton></View>)}
    </>}
    {selected === null ? <Coverage vendorId={vendorId} primary={primary} onStage={setCoverage} staged={coverage} /> : null}
    {selected !== null ? <View style={{ gap: 8 }}>
      <Text style={cardTitle}>Service capability</Text>
      <Field label="Service name" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name: name.slice(0, 200) })} />
      <Field label="Description" value={draft.description} multiline onChangeText={(description) => setDraft({ ...draft, description: description.slice(0, 2000) })} />
      <Field label="Available crews" value={draft.capacity} keyboardType="number-pad" onChangeText={(capacity) => setDraft({ ...draft, capacity })} />
      <Field label="Service qualifications" value={draft.qualifications} multiline onChangeText={(qualifications) => setDraft({ ...draft, qualifications: qualifications.slice(0, 2000) })} />
      <Text style={muted}>Describe your qualifications. Verified compliance and worker credentials are checked separately.</Text>
      <Field label="Default unit price (optional)" value={draft.price} keyboardType="decimal-pad" onChangeText={(price) => setDraft({ ...draft, price })} />
      <View style={actions}>{UNITS.map((unit) => <ProfileMiniCardButton key={unit} borderColor={draft.unit === unit ? primary : "#5b5b60"} onPress={() => setDraft({ ...draft, unit })}>{UNIT_LABEL[unit]}</ProfileMiniCardButton>)}</View>
      <Field label="Currency" value={draft.currency} onChangeText={(currency) => setDraft({ ...draft, currency: currency.toUpperCase().slice(0, 3) })} />
      {!saved ? <Text style={body}>Preview your service match and partner count, choose coverage, then save the capability when ready.</Text> : null}
      {selected === "new" ? <>
        <ProfileMiniCardButton borderColor={primary} disabled={!draft.name.trim() || busy} onPress={() => void apiFetch<{ status: string; canonicalServiceName?: string | null; explanation?: string | null; matchingPartnerCount: number | null }>(`/api/service-marketplace/vendors/${vendorId}/capabilities/preview`, { method: "POST", body: JSON.stringify({ name: draft.name.trim(), description: draft.description.trim() || null }) }).then((result) => setPreview({ key: previewKey, ...result })).catch((caught) => setError(textOf(caught, "The service preview could not be loaded. Your draft is still here.")))}>{busy ? "Loading marketplace…" : "Preview service match"}</ProfileMiniCardButton>
        {preview?.key === previewKey ? <View style={{ gap: 4 }}><Text style={muted}>Preview only. Nothing is created until you save; the saved service is classified again.</Text><Text style={body}>{preview.status === "matched" ? "Proposed service match" : preview.status === "rejected" ? "Match rejected" : "Pending review"}</Text>{preview.canonicalServiceName ? <Text style={body}>{preview.canonicalServiceName}</Text> : null}{preview.status !== "pending" && preview.explanation ? <Text style={body}>{preview.explanation}</Text> : null}<Text style={body}>{preview.matchingPartnerCount === null ? "Matching partner count is unavailable while classification is pending review." : `${preview.matchingPartnerCount} matching partner catalog entries`}</Text></View> : null}
      </> : null}
      {wordingDirty ? <Text style={body}>Service wording changed. Save and refresh the match before managing partner rates.</Text> : null}
      <ProfileMiniCardButton borderColor={primary} disabled={busy || (selected === "new" && preview?.key !== previewKey)} onPress={() => void save()}>{busy ? "Saving…" : "Save and match service"}</ProfileMiniCardButton>
      {saved && !wordingDirty ? <Text style={body}>{!saved.active ? "Capability inactive" : activeMatch ? "Active service match" : saved.mapping?.status === "rejected" ? "Match rejected" : "Pending review"}{saved.mapping?.canonicalServiceName ? ` · ${saved.mapping.canonicalServiceName}` : ""}</Text> : null}
      {saved?.mapping?.explanation && !wordingDirty ? <Text style={muted}>{saved.mapping.explanation}</Text> : null}
      <Coverage vendorId={vendorId} capabilityId={saved?.id} creating={selected === "new"} primary={primary} onStage={setCoverage} staged={coverage} />
      {activeMatch && demand.data ? <>
        <PartnerRates vendorId={vendorId} capability={saved!} items={demand.data.items.filter((item) => item.capabilityId === saved?.id)} primary={primary} />
        <View style={actions}><ProfileMiniCardButton borderColor={primary} disabled={offset === 0} onPress={() => setOffset((value) => Math.max(0, value - 50))}>Previous matches</ProfileMiniCardButton><ProfileMiniCardButton borderColor={primary} disabled={demand.data.items.length < 50} onPress={() => setOffset((value) => value + 50)}>More matches</ProfileMiniCardButton></View>
        <Text style={muted}>The match count reflects this page of saved matches. Use More matches to see additional catalog entries.</Text>
      </> : null}
    </View> : null}
    {error ? <Text style={alert}>{error}</Text> : null}
    {notice ? <Text style={body}>{notice}</Text> : null}
  </Card>;
}

function Coverage({ vendorId, capabilityId, creating, primary, onStage, staged }: { vendorId: number; capabilityId?: number; creating?: boolean; primary: string; onStage: (value: { radius: string; override: boolean } | null) => void; staged: { radius: string; override: boolean } | null }) {
  const qc = useQueryClient();
  const areas = useQuery({ queryKey: ["vendor-service-areas", vendorId], queryFn: () => apiFetch<{ items: Area[] }>(`/api/service-marketplace/vendors/${vendorId}/service-areas`) });
  const base = useQuery({ queryKey: ["hotlist-operating-area", vendorId], queryFn: () => apiFetch<{ physicalAddress?: string | null; geocodedAt?: string | null; latitude?: number | null; longitude?: number | null }>(`/api/hotlist/vendors/${vendorId}/operating-area`) });
  const company = areas.data?.items.find((area) => area.active && !area.effectiveUntil && area.vendorCapabilityId === null);
  const service = areas.data?.items.find((area) => area.active && !area.effectiveUntil && area.vendorCapabilityId === capabilityId);
  const [companyRadius, setCompanyRadius] = useState("");
  const [serviceRadius, setServiceRadius] = useState("");
  const [override, setOverride] = useState(false);
  const [error, setError] = useState("");
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || !areas.data) return;
    seeded.current = true;
    setCompanyRadius(company?.radiusMiles != null ? String(company.radiusMiles) : "");
    setServiceRadius(service?.radiusMiles != null ? String(service.radiusMiles) : company?.radiusMiles != null ? String(company.radiusMiles) : "");
    setOverride(!!service);
  }, [areas.data, company, service]);
  const verified = !!base.data?.physicalAddress?.trim() && !!base.data.geocodedAt && Date.parse(base.data.geocodedAt) <= Date.now() && typeof base.data.latitude === "number" && Math.abs(base.data.latitude) <= 90 && typeof base.data.longitude === "number" && Math.abs(base.data.longitude) <= 180 && !(base.data.latitude === 0 && base.data.longitude === 0);
  const save = async (id: number | null, value: string) => {
    if (!validRadius(value)) { setError("Enter a radius greater than 0 and no more than 20,000 miles, with up to three decimals."); return; }
    if (!verified) { setError("Verify your company address and coordinates in Operating Area before saving coverage."); return; }
    setError("");
    try { await apiFetch(`/api/service-marketplace/vendors/${vendorId}/service-areas`, { method: "PUT", body: JSON.stringify({ vendorCapabilityId: id, radiusMiles: Number(value) }) }); await qc.invalidateQueries({ queryKey: ["vendor-service-areas", vendorId] }); }
    catch (caught) { setError(textOf(caught, "Your changes could not be saved. Your draft is still here.")); }
  };
  return <View style={[tile, { borderColor: primary }]}>
    <Text style={cardTitle}>Service coverage</Text>
    {areas.isLoading || base.isLoading ? <Text style={muted}>Loading marketplace…</Text> : areas.error || base.error ? <Text style={alert}>Marketplace records could not be loaded. Please try again.</Text> : <>
      <Text style={body}>{`Saved company service base: ${base.data?.physicalAddress || "No address saved"}`}</Text>
      {!verified ? <Text style={alert}>Verify your company address and coordinates in Operating Area before saving coverage.</Text> : null}
      {company ? <Text style={muted}>{`Company default: ${company.radiusMiles} miles`}</Text> : null}
      <Field label="Company radius (miles)" value={companyRadius} keyboardType="decimal-pad" onChangeText={setCompanyRadius} />
      <ProfileMiniCardButton borderColor={primary} disabled={!verified} onPress={() => void save(null, companyRadius)}>Save company coverage</ProfileMiniCardButton>
      {capabilityId || creating ? <>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: override }} disabled={!!service} onPress={() => { const next = !override; setOverride(next); onStage(next ? { radius: serviceRadius, override: true } : null); }} style={checkRow}><Feather name={override ? "check-square" : "square"} size={18} color={primary} /><Text style={body}>Override company coverage</Text></Pressable>
        {!override ? <Text style={muted}>{company ? "Using company default coverage" : "Save company coverage to inherit it for this service."}</Text> : <>
          <Field label="Service radius (miles)" value={serviceRadius} keyboardType="decimal-pad" onChangeText={(value) => { setServiceRadius(value); onStage({ radius: value, override: true }); }} />
          {service ? <><Text style={muted}>This service has its own saved radius. Change it here; future company radius changes do not change this override.</Text><ProfileMiniCardButton borderColor={primary} onPress={() => void apiFetch(`/api/service-marketplace/vendors/${vendorId}/service-areas/capabilities/${capabilityId}`, { method: "DELETE" }).then(() => qc.invalidateQueries({ queryKey: ["vendor-service-areas", vendorId] })).catch((caught) => setError(textOf(caught, "Your changes could not be saved. Your draft is still here.")))}>Use company default coverage</ProfileMiniCardButton></> : null}
          {capabilityId ? <ProfileMiniCardButton borderColor={primary} disabled={!verified} onPress={() => void save(capabilityId, serviceRadius)}>Save service coverage</ProfileMiniCardButton> : <Text style={muted}>This service radius will be applied after you save the capability.</Text>}
        </>}
      </> : null}
    </>}
    {error ? <Text style={alert}>{error}</Text> : null}
  </View>;
}

function PartnerRates({ vendorId, capability, items, primary }: { vendorId: number; capability: Capability; items: Demand[]; primary: string }) {
  const rates = useQuery({ queryKey: ["vendor-partner-rates", vendorId], queryFn: () => apiFetch<{ items: Rate[] }>(`/api/service-marketplace/vendors/${vendorId}/partner-rates`) });
  return <View style={{ gap: 8 }}>
    <Text style={cardTitle}>Matching partner demand</Text>
    <Text style={muted}>These are public catalog matches. Saving your active rate makes it available to that partner; job eligibility is checked separately.</Text>
    {rates.isLoading ? <Text style={muted}>Loading marketplace…</Text> : rates.error ? <Text style={alert}>Marketplace records could not be loaded. Please try again.</Text> : items.map((item) => <PartnerRate key={`${item.capabilityId}:${item.workTypeId}`} vendorId={vendorId} capability={capability} item={item} primary={primary} offer={rates.data?.items.find((rate) => rate.active && !rate.effectiveUntil && rate.vendorCapabilityId === capability.id && rate.workTypeId === item.workTypeId)} />)}
  </View>;
}

function PartnerRate({ vendorId, capability, item, offer, primary }: { vendorId: number; capability: Capability; item: Demand; offer?: Rate; primary: string }) {
  const qc = useQueryClient();
  const initial = offer ?? item.ownOffer;
  const [price, setPrice] = useState(String(initial?.unitPrice ?? capability.defaultRateCard?.unitPrice ?? ""));
  const [unit, setUnit] = useState(initial?.unit ?? capability.defaultRateCard?.unit ?? capability.defaultUnit ?? "per_hour");
  const [currency, setCurrency] = useState(initial?.currency ?? capability.defaultRateCard?.currency ?? "USD");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [conditions, setConditions] = useState(initial?.commercialConditions ?? "");
  const [capacity, setCapacity] = useState(String(initial?.capacity ?? capability.capacity));
  const [available, setAvailable] = useState(initial?.availability?.available !== false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const unitPrice = Number(price); const crews = Number(capacity);
    if (!/^\d+(\.\d{1,2})?$/.test(price.trim()) || unitPrice > 9999999999.99 || !unit.trim() || !/^[A-Z]{3}$/.test(currency) || !Number.isInteger(crews) || crews < 1 || crews > 100000) { setError("Enter a nonnegative price with no more than two decimals, a rate unit, a three-letter currency, and 1–100,000 crews."); return; }
    setBusy(true); setError("");
    try {
      await apiFetch(`/api/service-marketplace/vendors/${vendorId}/partner-rates`, { method: "PUT", body: JSON.stringify({ vendorCapabilityId: capability.id, workTypeId: item.workTypeId, unitPrice, unit, currency, notes: notes.trim() || null, commercialConditions: conditions.trim() || null, capacity: crews, availability: { available }, active: true, ...(initial?.rateComponents ? { rateComponents: initial.rateComponents } : {}) }) });
      await qc.invalidateQueries({ queryKey: ["vendor-partner-rates", vendorId] });
    } catch (caught) { setError(textOf(caught, "Your changes could not be saved. Your draft is still here.")); }
    finally { setBusy(false); }
  };
  return <View style={[tile, { borderColor: primary }]}>
    <Text style={cardTitle}>{`${item.partnerName} — ${item.name}`}</Text>
    {item.description ? <Text style={body}>{item.description}</Text> : null}
    <Text style={muted}>{`Service requirements: ${item.requiredCertifications.length ? item.requiredCertifications.join(", ") : "None listed"}`}</Text>
    <Text style={muted}>{`Coverage states: ${item.locations.map((location) => location.state ?? "Location unavailable").join(", ") || "Location unavailable"}`}</Text>
    <Text style={muted}>{`Approximately ${item.approximateDemand} catalog-linked sites; rounded up. This is not committed work.`}</Text>
    {item.eligibility.eligible ? <Text style={body}>Currently eligible</Text> : item.eligibility.reasonCodes.map((reason) => <Text key={reason} style={muted}>{REASONS[reason] ?? reason}</Text>)}
    <Text style={cardTitle}>Your partner-specific rate</Text>
    <Field label="Unit price" value={price} keyboardType="decimal-pad" onChangeText={setPrice} />
    <View style={actions}>{Array.from(new Set([...UNITS, unit])).map((value) => <ProfileMiniCardButton key={value} borderColor={unit === value ? primary : "#5b5b60"} onPress={() => setUnit(value)}>{UNIT_LABEL[value] ?? value}</ProfileMiniCardButton>)}</View>
    <Field label="Currency" value={currency} onChangeText={(value) => setCurrency(value.toUpperCase().slice(0, 3))} />
    <Field label="Available crews" value={capacity} keyboardType="number-pad" onChangeText={setCapacity} />
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: available }} onPress={() => setAvailable((value) => !value)} style={checkRow}><Feather name={available ? "check-square" : "square"} size={18} color={primary} /><Text style={body}>Available for new work</Text></Pressable>
    <Field label="Your rate notes" value={notes} multiline onChangeText={(value) => setNotes(value.slice(0, 2000))} />
    <Field label="Commercial conditions" value={conditions} multiline onChangeText={(value) => setConditions(value.slice(0, 2000))} />
    <ProfileMiniCardButton borderColor={primary} disabled={busy} onPress={() => void save()}>{busy ? "Saving…" : "Save partner rate"}</ProfileMiniCardButton>
    {error ? <Text style={alert}>{error}</Text> : null}
  </View>;
}

function Card({ title: heading, icon, primary, children }: { title: string; icon: React.ComponentProps<typeof Feather>["name"]; primary: string; children: React.ReactNode }) {
  return <View style={[card, { borderColor: primary }]}><View style={cardHead}><Feather name={icon} size={20} color={primary} /><Text accessibilityRole="header" style={cardTitle}>{heading}</Text></View><View style={{ gap: 8, paddingHorizontal: 12, paddingBottom: 12 }}>{children}</View></View>;
}
function Field({ label, value, onChangeText, multiline, keyboardType }: { label: string; value: string; onChangeText: (value: string) => void; multiline?: boolean; keyboardType?: "decimal-pad" | "number-pad" }) {
  return <View style={{ gap: 4 }}><Text style={muted}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} multiline={multiline} keyboardType={keyboardType} placeholderTextColor="#b3b3b3" style={[input, multiline && { minHeight: 72 }]} /></View>;
}
function FormModal({ visible, title: heading, onClose, primary, children }: { visible: boolean; title: string; onClose: () => void; primary: string; children: React.ReactNode }) {
  return <DismissibleModal visible={visible} transparent animationType="fade" onRequestClose={onClose} dismissLabel="close"><View style={backdrop}><View style={[modal, { borderColor: primary }]}><Text accessibilityRole="header" style={cardTitle}>{heading}</Text><ScrollView style={{ maxHeight: 480 }} contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">{children}</ScrollView></View></View></DismissibleModal>;
}

const row = { flexDirection: "row" as const, alignItems: "center" as const, gap: 10 };
const rowStyle = row;
const actions = { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 8, alignItems: "center" as const };
const title = { flex: 1, color: "#ececec", fontSize: 24, lineHeight: 29, fontWeight: "700" as const };
const card = { backgroundColor: "#242426", borderWidth: 1, borderRadius: 14, padding: 0 };
const cardHead = { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, padding: 12 };
const cardTitle = { color: "#ececec", fontSize: 17, lineHeight: 22, fontWeight: "700" as const, flexShrink: 1 };
const body = { color: "#ececec", fontSize: 14, lineHeight: 20 };
const muted = { color: "#b3b3b3", fontSize: 12, lineHeight: 18 };
const alert = { color: "#fca5a5", fontSize: 13, lineHeight: 18 };
const tile = { backgroundColor: "#303034", borderWidth: 2, borderRadius: 12, padding: 12, gap: 8 };
const input = { minHeight: 40, borderWidth: 1, borderColor: "#5b5b60", borderRadius: 8, backgroundColor: "#303034", color: "#ececec", paddingHorizontal: 12, paddingVertical: 8 };
const checkRow = { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, minHeight: 36 };
const serviceRow = { flexDirection: "row" as const, justifyContent: "space-between" as const, gap: 8, alignItems: "center" as const };
const backdrop = { flex: 1, backgroundColor: "#00000088", justifyContent: "center" as const, padding: 16 };
const modal = { backgroundColor: "#242426", borderWidth: 1, borderRadius: 14, padding: 16, gap: 12, maxHeight: "86%" as const };
