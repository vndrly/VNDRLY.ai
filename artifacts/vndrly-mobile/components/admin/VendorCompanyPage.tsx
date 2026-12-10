import React, { useEffect, useState } from "react";
import { Image, Linking, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useQueryClient } from "@tanstack/react-query";
import { useAdminQuery as useQuery } from "@/lib/admin-query";
import { Feather } from "@expo/vector-icons";
import AskVPttButton from "@/components/AskVPttButton";
import DismissibleModal from "@/components/DismissibleModal";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import SphereBackButton from "@/components/SphereBackButton";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { pageBack } from "@/lib/page-back";
import { pageSideInset } from "@/lib/screen-insets";
import {
  COMPANY_TRANSCRIPTION_COPY as copy,
  canAdministerCompanyPolicy,
  useCompanyTranscriptionPolicy,
} from "@workspace/api-client-react/company-transcription-policy";
import {
  PLATFORM_EULA_LAST_UPDATED,
  PLATFORM_EULA_PRIVACY_URL,
  PLATFORM_EULA_TEXT,
  PLATFORM_EULA_VERSION,
} from "../../../../lib/platform-eula/src/index";

type Vendor = {
  id: number;
  name: string;
  createdAt: string;
  logoUrl?: string | null;
  logoSquareUrl?: string | null;
  physicalAddress?: string | null;
  billingAddress?: string | null;
  businessPhone?: string | null;
  hoursOfOperation?: string | null;
  stateTaxId?: string | null;
  federalTaxId?: string | null;
  blurb?: string | null;
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  brandPrimaryColor?: string | null;
  brandAccentColor?: string | null;
};
type EditForm = {
  name: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  physicalAddress: string;
  billingAddress: string;
  stateTaxId: string;
  federalTaxId: string;
  businessPhone: string;
  hoursOfOperation: string;
  blurb: string;
  brandPrimaryColor: string;
  brandAccentColor: string;
};
type ServiceItem = {
  id: number;
  partnerId: number;
  partnerName: string;
  name: string;
  selected: boolean;
  unitPrice: string | null;
  unit: "per_hour" | "per_day" | "per_job" | "lump_sum" | null;
  currency: string | null;
  notes: string | null;
};
type RatingPayload = {
  average: number | null;
  count: number;
  myRating: { rating: number; review: string | null } | null;
  items: { id: number; rating: number; review: string | null; partnerName: string; userDisplayName: string; updatedAt: string }[];
};
type Relationship = {
  partnerId: number;
  partnerName: string;
  status: string;
  notes?: string | null;
  ratedAt?: string | null;
  approvedByUsername?: string | null;
  approvedAt?: string | null;
};
const units = [
  ["", "—"],
  ["per_hour", "per hour"],
  ["per_day", "per day"],
  ["per_job", "per job"],
  ["lump_sum", "lump sum"],
] as const;

function blank(vendor: Vendor): EditForm {
  return {
    name: vendor.name,
    contactName: vendor.contactName ?? "",
    contactEmail: vendor.contactEmail ?? "",
    contactPhone: vendor.contactPhone ?? "",
    physicalAddress: vendor.physicalAddress ?? "",
    billingAddress: vendor.billingAddress ?? "",
    stateTaxId: vendor.stateTaxId ?? "",
    federalTaxId: vendor.federalTaxId ?? "",
    businessPhone: vendor.businessPhone ?? "",
    hoursOfOperation: vendor.hoursOfOperation ?? "",
    blurb: vendor.blurb ?? "",
    brandPrimaryColor: vendor.brandPrimaryColor ?? "",
    brandAccentColor: vendor.brandAccentColor ?? "",
  };
}

export default function VendorCompanyPage() {
  const { user } = useAuth();
  const { primary } = useColors();
  const vendorId = user?.vendorId ?? 0;
  const query = useQuery({
    queryKey: ["vendor-company", vendorId],
    enabled: vendorId > 0,
    queryFn: () => apiFetch<Vendor>(`/api/vendors/${vendorId}`),
  });
  const vendor = query.data;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#3a3d42" }} contentContainerStyle={{ paddingHorizontal: pageSideInset(16), paddingTop: 12, paddingBottom: 28, gap: 12 }} keyboardShouldPersistTaps="handled">
      <View style={row}>
        <SphereBackButton size={40} onPress={() => pageBack()} />
        <Text accessibilityRole="header" numberOfLines={1} style={title}>{vendor?.name ?? "Company"}</Text>
        <AskVPttButton logo testID="vendor-company-askv" />
      </View>
      {!vendorId ? <Text style={muted}>Choose a vendor company to open this page.</Text> : <CompanyBody vendorId={vendorId} vendor={vendor} primary={primary} isAdmin={user?.role === "admin"} />}
      {query.isError && !vendor ? <Text style={muted}>Could not load this company.</Text> : null}
    </ScrollView>
  );
}

function CompanyBody({ vendorId, vendor, primary, isAdmin }: { vendorId: number; vendor?: Vendor; primary: string; isAdmin: boolean }) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const canEdit = isAdmin || user?.vendorId === vendorId;
  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState<EditForm>(() => blank(vendor ?? { id: vendorId, name: "", createdAt: new Date(0).toISOString() }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [matches, setMatches] = useState<{ id: number; name: string }[]>([]);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState("");
  const [confirmRename, setConfirmRename] = useState(false);
  const [eula, setEula] = useState(false);
  const [radiusOpen, setRadiusOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [connect, setConnect] = useState<"teams" | "slack" | null>(null);
  useEffect(() => {
    if (!editOpen || !isAdmin) return;
    const name = form.name.trim();
    setConfirmRename(false);
    if (name.length < 3) {
      setMatches([]);
      setChecking(false);
      setChecked(name);
      return;
    }
    setChecking(true);
    setChecked("");
    const timer = setTimeout(() => {
      void apiFetch<{ matches: { id: number; name: string }[] }>(`/api/vendors/match?name=${encodeURIComponent(name)}`)
        .then((result) => {
          setMatches(result.matches.filter((match) => match.id !== vendorId));
          setChecked(name);
        })
        .catch(() => setMatches([]))
        .finally(() => setChecking(false));
    }, 300);
    return () => clearTimeout(timer);
  }, [editOpen, form.name, isAdmin, vendorId]);
  const save = async () => {
    const name = form.name.trim();
    if (isAdmin && name.length >= 3 && (checking || checked !== name)) return;
    if (isAdmin && matches.length > 0 && !confirmRename) {
      setError("Confirm this is a different vendor before saving.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await apiFetch(`/api/vendors/${vendorId}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...form,
          name,
          contactPhone: form.contactPhone || null,
          physicalAddress: form.physicalAddress || null,
          billingAddress: form.billingAddress || null,
          stateTaxId: form.stateTaxId || null,
          federalTaxId: form.federalTaxId || null,
          businessPhone: form.businessPhone || null,
          hoursOfOperation: form.hoursOfOperation || null,
          blurb: form.blurb || null,
          brandPrimaryColor: form.brandPrimaryColor || null,
          brandAccentColor: form.brandAccentColor || null,
        }),
      });
      await cache.invalidateQueries({ queryKey: ["vendor-company", vendorId] });
      setEditOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <Card title="Vendor Information" icon="users" primary={primary}>
        {(vendor?.logoUrl || vendor?.logoSquareUrl) ? <Image source={{ uri: vendor.logoUrl || vendor.logoSquareUrl || "" }} style={{ width: 72, height: 72 }} resizeMode="contain" /> : null}
        <Text style={muted}>Vendor since {vendor ? new Date(vendor.createdAt).toLocaleDateString() : "—"}</Text>
        <Fact label="Physical Address" value={vendor?.physicalAddress} />
        <Fact label="Billing Address" value={vendor?.billingAddress} />
        <Fact label="Business Phone" value={vendor?.businessPhone} />
        <Fact label="Hours of Operation" value={vendor?.hoursOfOperation} />
        <Fact label="State Tax ID" value={vendor?.stateTaxId} />
        <Fact label="Federal Tax ID" value={vendor?.federalTaxId} />
        <Text style={muted}>About Us</Text>
        <Text style={body}>{vendor?.blurb || "—"}</Text>
        <OperatingArea vendorId={vendorId} canEdit={canEdit} open={radiusOpen} onOpen={setRadiusOpen} primary={primary} />
        <View style={actions}>
          <ProfileMiniCardButton borderColor={primary} onPress={() => setEula(true)} testID="button-view-platform-eula">Platform agreement</ProfileMiniCardButton>
          {canEdit && vendor ? <ProfileMiniCardButton borderColor={primary} onPress={() => { setForm(blank(vendor)); setError(""); setEditOpen(true); }} testID="button-edit-vendor">Edit</ProfileMiniCardButton> : null}
        </View>
        {canEdit ? (
          <View style={actions}>
            <ProfileMiniCardButton borderColor={primary} onPress={() => setConnect("teams")}>Connect Teams</ProfileMiniCardButton>
            <ProfileMiniCardButton borderColor={primary} onPress={() => setConnect("slack")}>Connect Slack</ProfileMiniCardButton>
          </View>
        ) : null}
      </Card>
      <Ratings vendorId={vendorId} primary={primary} />
      <Transcription vendorId={vendorId} primary={primary} />
      {canEdit ? <Relationships vendorId={vendorId} primary={primary} /> : null}
      <Services vendorId={vendorId} primary={primary} canEdit={canEdit} />
      {isAdmin && vendor ? <ProfileMiniCardButton borderColor="#ef4444" onPress={() => setRemoveOpen(true)} testID="button-remove-vendor">Remove Vendor</ProfileMiniCardButton> : null}
      <FormModal visible={editOpen} title="Edit vendor" onClose={() => setEditOpen(false)} primary={primary} testID="modal-edit-vendor">
        <Operations vendorId={vendorId} primary={primary} />
        <Field label="Company name" value={form.name} onChangeText={(name) => setForm({ ...form, name })} testID="input-vendor-name" />
        {isAdmin && checking ? <Text style={muted}>Checking for similar vendors…</Text> : null}
        {isAdmin && matches.length > 0 ? (
          <View>
            <Text style={body}>This name looks similar to existing vendors.</Text>
            {matches.map((match) => <Text key={match.id} style={muted}>Did you mean {match.name}?</Text>)}
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: confirmRename }} onPress={() => setConfirmRename((value) => !value)} style={checkRow}>
              <Feather name={confirmRename ? "check-square" : "square"} size={18} color={primary} />
              <Text style={body}>I'm sure this is a different vendor — rename it anyway.</Text>
            </Pressable>
          </View>
        ) : null}
        <Field label="Physical address" value={form.physicalAddress} onChangeText={(physicalAddress) => setForm({ ...form, physicalAddress })} testID="input-physical-address" />
        <Field label="Billing address" value={form.billingAddress} onChangeText={(billingAddress) => setForm({ ...form, billingAddress })} testID="input-billing-address" />
        <Field label="Business phone" value={form.businessPhone} onChangeText={(businessPhone) => setForm({ ...form, businessPhone })} testID="input-business-phone" />
        <Field label="State tax ID" value={form.stateTaxId} onChangeText={(stateTaxId) => setForm({ ...form, stateTaxId })} testID="input-state-tax-id" />
        <Field label="Federal tax ID" value={form.federalTaxId} onChangeText={(federalTaxId) => setForm({ ...form, federalTaxId })} testID="input-federal-tax-id" />
        <Field label="Hours of operation" value={form.hoursOfOperation} onChangeText={(hoursOfOperation) => setForm({ ...form, hoursOfOperation })} testID="input-hours-of-operation" />
        <Field label="About us" value={form.blurb} onChangeText={(blurb) => setForm({ ...form, blurb })} multiline testID="input-blurb" />
        {vendor ? <LogoTools vendor={vendor} primary={primary} /> : null}
        <Field label="Primary color" value={form.brandPrimaryColor} onChangeText={(brandPrimaryColor) => setForm({ ...form, brandPrimaryColor })} testID="input-brand-primary-color" />
        <Field label="Accent color" value={form.brandAccentColor} onChangeText={(brandAccentColor) => setForm({ ...form, brandAccentColor })} testID="input-brand-accent-color" />
        {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
        <ProfileMiniCardButton borderColor={primary} disabled={saving} onPress={() => void save()} testID="button-submit-edit">{saving ? "Saving" : "Save changes"}</ProfileMiniCardButton>
      </FormModal>
      <FormModal visible={eula} title="End User License Agreement" onClose={() => setEula(false)} primary={primary} testID="modal-platform-eula">
        <Text style={muted}>Version {PLATFORM_EULA_VERSION} · Last updated {PLATFORM_EULA_LAST_UPDATED}</Text>
        <Text style={body}>{PLATFORM_EULA_TEXT}</Text>
        <Text style={{ color: primary }}>{PLATFORM_EULA_PRIVACY_URL}</Text>
      </FormModal>
      <ConnectModal provider={connect} onClose={() => setConnect(null)} primary={primary} />
      <ConfirmModal visible={removeOpen} title="Remove vendor" body={`Remove "${vendor?.name ?? "this company"}"? This cannot be undone.`} confirm="Remove" onClose={() => setRemoveOpen(false)} onConfirm={async () => { await apiFetch(`/api/vendors/${vendorId}`, { method: "DELETE" }); setRemoveOpen(false); pageBack(); }} primary={primary} />
    </>
  );
}

function Operations({ vendorId, primary }: { vendorId: number; primary: string }) {
  const [categories, setCategories] = useState<string[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    void apiFetch<{ categories: string[]; canManage: boolean }>(`/api/company-operations?vendorId=${vendorId}`)
      .then((value) => { setCategories(value.categories); setCanManage(value.canManage); })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Unable to load company operations."));
  }, [vendorId]);
  const toggle = async (value: string) => {
    const next = categories.includes(value) ? categories.filter((item) => item !== value) : [...categories, value];
    setError("");
    try {
      const result = await apiFetch<{ categories: string[] }>("/api/company-operations", { method: "PATCH", body: JSON.stringify({ categories: next, vendorId }) });
      setCategories(result.categories);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save.");
    }
  };
  return (
    <View>
      <Text style={cardTitle}>Company operations</Text>
      <Text style={muted}>Choose the categories for your company’s daily workspace. Selections save automatically.</Text>
      {canManage ? (["field", "fleet", "gate"] as const).map((value) => (
        <Pressable key={value} accessibilityRole="checkbox" accessibilityState={{ checked: categories.includes(value) }} onPress={() => void toggle(value)} style={checkRow}>
          <Feather name={categories.includes(value) ? "check-square" : "square"} size={18} color={primary} />
          <Text style={body}>{value === "field" ? "Field Ops" : value === "fleet" ? "Fleet Ops" : "Gate Ops"}</Text>
        </Pressable>
      )) : null}
      {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
    </View>
  );
}

function OperatingArea({ vendorId, canEdit, open, onOpen, primary }: { vendorId: number; canEdit: boolean; open: boolean; onOpen: (open: boolean) => void; primary: string }) {
  const cache = useQueryClient();
  const area = useQuery({ queryKey: ["operating-area", vendorId], queryFn: () => apiFetch<{ operatingRadiusMiles: number | null }>(`/api/hotlist/vendors/${vendorId}/operating-area`) });
  const [radius, setRadius] = useState("");
  const [here, setHere] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const summary = area.data?.operatingRadiusMiles != null ? `${area.data.operatingRadiusMiles} miles` : "Not set";
  const save = async () => {
    const miles = radius.trim() === "" ? null : Number(radius);
    if (miles !== null && (!Number.isFinite(miles) || miles < 0 || miles > 5000)) {
      setError("Enter a radius between 0 and 5,000 miles.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      let currentLocation: { latitude: number; longitude: number } | undefined;
      if (here && typeof navigator !== "undefined" && navigator.geolocation) {
        const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error("Could not get your location."))));
        currentLocation = { latitude: position.coords.latitude, longitude: position.coords.longitude };
      }
      await apiFetch(`/api/hotlist/vendors/${vendorId}/operating-area`, { method: "PATCH", body: JSON.stringify({ operatingRadiusMiles: miles, ...(currentLocation ? { currentLocation } : {}) }) });
      await cache.invalidateQueries({ queryKey: ["operating-area", vendorId] });
      onOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save operating area.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <View>
      <Text style={muted}>Operating Radius</Text>
      {canEdit ? <ProfileMiniCardButton borderColor={primary} onPress={() => { setRadius(area.data?.operatingRadiusMiles == null ? "" : String(area.data.operatingRadiusMiles)); setHere(false); setError(""); onOpen(true); }} testID="button-edit-operating-area">{summary}</ProfileMiniCardButton> : <Text style={body}>{summary}</Text>}
      <FormModal visible={open} title="Operating Radius" onClose={() => onOpen(false)} primary={primary} testID="modal-operating-radius">
        <Field label="Radius (miles)" value={radius} onChangeText={setRadius} testID="input-operating-radius" />
        <Text style={muted}>Sets the distance used to find nearby Hotlist jobs. Uses your saved operating center unless you select your current location.</Text>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: here }} onPress={() => setHere((value) => !value)} style={checkRow}>
          <Feather name={here ? "check-square" : "square"} size={18} color={primary} />
          <Text style={body}>Use my current location</Text>
        </Pressable>
        {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
        <View style={actions}>
          <ProfileMiniCardButton borderColor={primary} disabled={saving} onPress={() => void save()} testID="button-save-operating-area">{saving ? "Saving…" : "Save"}</ProfileMiniCardButton>
          <ProfileMiniCardButton borderColor={primary} onPress={() => onOpen(false)} testID="button-cancel-operating-area">Cancel</ProfileMiniCardButton>
        </View>
      </FormModal>
    </View>
  );
}

function Ratings({ vendorId, primary }: { vendorId: number; primary: string }) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const ratings = useQuery({ queryKey: ["vendor-ratings", vendorId], queryFn: () => apiFetch<RatingPayload>(`/api/vendors/${vendorId}/ratings`) });
  const partner = user?.role === "partner" && !!user.partnerId;
  const [editing, setEditing] = useState(false);
  const [stars, setStars] = useState(0);
  const [review, setReview] = useState("");
  const [removeOpen, setRemoveOpen] = useState(false);
  const mine = ratings.data?.myRating;
  const save = async () => {
    if (stars < 1) return;
    await apiFetch(`/api/vendors/${vendorId}/ratings`, { method: "POST", body: JSON.stringify({ rating: stars, review: review.trim() || null }) });
    await cache.invalidateQueries({ queryKey: ["vendor-ratings", vendorId] });
    setEditing(false);
  };
  return (
    <Card title="Ratings & Reviews" icon="star" primary={primary}>
      <Text style={body}>{ratings.data?.average != null ? `${ratings.data.average.toFixed(1)} / 5` : "No ratings yet"} · {ratings.data?.count ?? 0} reviews</Text>
      {partner ? (
          <View style={[tile, { borderColor: primary }]}>
          <Text style={body}>Your rating</Text>
          {!editing ? (
            mine ? <ProfileMiniCardButton borderColor={primary} onPress={() => { setStars(mine.rating); setReview(mine.review ?? ""); setEditing(true); }}>Edit</ProfileMiniCardButton>
              : <ProfileMiniCardButton borderColor={primary} onPress={() => setEditing(true)}>Add Rating</ProfileMiniCardButton>
          ) : (
            <View style={{ gap: 8 }}>
              <View style={actions}>
                {[1, 2, 3, 4, 5].map((value) => <Pressable key={value} accessibilityRole="button" accessibilityLabel={`${value} stars`} onPress={() => setStars(value)}><Feather name="star" size={22} color={value <= stars ? primary : "#b3b3b3"} /></Pressable>)}
              </View>
              <Field label="Review" value={review} onChangeText={setReview} multiline testID="input-rating-review" />
              <View style={actions}>
                <ProfileMiniCardButton borderColor={primary} onPress={() => void save()} testID="button-save-rating">Save</ProfileMiniCardButton>
                <ProfileMiniCardButton borderColor={primary} onPress={() => setEditing(false)}>Cancel</ProfileMiniCardButton>
                {mine ? <ProfileMiniCardButton borderColor="#ef4444" onPress={() => setRemoveOpen(true)}>Remove</ProfileMiniCardButton> : null}
              </View>
            </View>
          )}
        </View>
      ) : null}
      <Text style={cardTitle}>Reviews {ratings.data?.count ?? 0}</Text>
      {(ratings.data?.items ?? []).map((item) => (
        <View key={item.id}>
          <Text style={body}>{item.partnerName} · {item.userDisplayName} · {item.rating} / 5</Text>
          {item.review ? <Text style={muted}>{item.review}</Text> : null}
        </View>
      ))}
      <ConfirmModal visible={removeOpen} title="Remove rating" body="Remove your rating for this vendor?" confirm="Remove" primary={primary} onClose={() => setRemoveOpen(false)} onConfirm={async () => { await apiFetch(`/api/vendors/${vendorId}/ratings`, { method: "DELETE" }); await cache.invalidateQueries({ queryKey: ["vendor-ratings", vendorId] }); setRemoveOpen(false); setEditing(false); }} />
    </Card>
  );
}

function Transcription({ vendorId, primary }: { vendorId: number; primary: string }) {
  const { user } = useAuth();
  const allowed = canAdministerCompanyPolicy(user, vendorId);
  const policy = useCompanyTranscriptionPolicy(`${user?.id}:${user?.activeMembershipId}:${vendorId}`, allowed, (body) => apiFetch("/api/work-hub/calls/transcription-policy", body ? { method: "PUT", body: JSON.stringify(body) } : undefined), () => globalThis.crypto.randomUUID());
  if (!allowed) return null;
  return (
    <Card title={copy.title} icon="mic" primary={primary}>
      <Text style={muted}>{copy.scope}</Text>
      <Text style={muted}>{copy.disclosure}</Text>
      <Text style={body}>{policy.busy ? copy.saving : policy.state ? `Company transcription ${policy.state.policy?.enabled ? "enabled" : "disabled"}` : policy.notice || copy.loading}</Text>
      {policy.review === null ? <ProfileMiniCardButton borderColor={primary} disabled={!policy.state || policy.busy} onPress={() => policy.setReview(!policy.state?.policy?.enabled)}>{policy.state?.policy?.enabled ? copy.disable : copy.enable}</ProfileMiniCardButton> : (
        <View style={{ gap: 8 }}>
          <Text style={body}>{policy.review ? copy.enable : copy.disable}</Text>
          <ProfileMiniCardButton borderColor={primary} disabled={policy.busy} onPress={() => void policy.confirm()}>{copy.confirm}</ProfileMiniCardButton>
          <ProfileMiniCardButton borderColor={primary} disabled={policy.busy} onPress={() => policy.setReview(null)}>{copy.cancel}</ProfileMiniCardButton>
        </View>
      )}
      <ProfileMiniCardButton borderColor={primary} disabled={policy.busy} onPress={() => void policy.refresh()}>{copy.refresh}</ProfileMiniCardButton>
    </Card>
  );
}

function Relationships({ vendorId, primary }: { vendorId: number; primary: string }) {
  const [search, setSearch] = useState("");
  const query = useQuery({ queryKey: ["vendor-partners", vendorId], queryFn: () => apiFetch<{ items: Relationship[] }>(`/api/vendors/${vendorId}/partner-relationships`) });
  const needle = search.trim().toLowerCase();
  const items = (query.data?.items ?? []).filter((row) => !needle || row.partnerName.toLowerCase().includes(needle));
  const groups = [
    ["Current partners", items.filter((row) => row.status !== "revoked")],
    ["Former partners", items.filter((row) => row.status === "revoked")],
  ] as const;
  return (
    <Card title={`Partner approvals (${query.data?.items.length ?? 0})`} icon="users" primary={primary}>
      <Field label="Search partners" value={search} onChangeText={setSearch} testID="input-search-partner" />
      {groups.map(([label, rows]) => (
        <View key={label} style={{ gap: 6 }}>
          <Text style={cardTitle}>{label} {rows.length}</Text>
          {rows.length === 0 ? <Text style={muted}>None</Text> : rows.map((row) => (
            <View key={row.partnerId} style={[tile, { borderColor: primary }]}>
              <Text style={body}>{row.partnerName}</Text>
              <Text style={muted}>{row.status}{row.notes ? ` · ${row.notes}` : ""}</Text>
            </View>
          ))}
        </View>
      ))}
    </Card>
  );
}

function Services({ vendorId, primary, canEdit }: { vendorId: number; primary: string; canEdit: boolean }) {
  const cache = useQueryClient();
  const query = useQuery({ queryKey: ["vendor-services", vendorId], queryFn: () => apiFetch<{ items: ServiceItem[] }>(`/api/vendors/${vendorId}/work-types`) });
  const selected = (query.data?.items ?? []).filter((item) => item.selected);
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [price, setPrice] = useState("");
  const [unit, setUnit] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [notes, setNotes] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const open = (item: ServiceItem) => {
    setEditing(item);
    setPrice(item.unitPrice ?? "");
    setUnit(item.unit ?? "");
    setCurrency(item.currency ?? "USD");
    setNotes(item.notes ?? "");
    setReason("");
    setError("");
  };
  const save = async () => {
    if (!editing || !Number.isFinite(Number(price))) return;
    setSaving(true);
    setError("");
    try {
      await apiFetch(`/api/vendors/${vendorId}/work-types/${editing.id}/price`, {
        method: "PUT",
        body: JSON.stringify({ partnerId: editing.partnerId, unitPrice: price.trim(), unit: unit || null, currency: currency.trim().toUpperCase(), notes: notes.trim() || null, ...(reason.trim() ? { priceChangeReason: reason.trim() } : {}) }),
      });
      await cache.invalidateQueries({ queryKey: ["vendor-services", vendorId] });
      setEditing(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save price.");
    } finally {
      setSaving(false);
    }
  };
  const groups = new Map<string, ServiceItem[]>();
  for (const item of selected) {
    const key = item.name.trim();
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return (
    <Card title={`Services & Pricing (${groups.size})`} icon="shopping-bag" primary={primary}>
      {groups.size === 0 ? <Text style={muted}>No services have been selected for this partner.</Text> : [...groups.entries()].map(([name, items]) => (
        <View key={name} style={{ gap: 6 }}>
          <Text style={cardTitle}>{name}</Text>
          {items.map((item) => (
            <View key={item.id} style={serviceRow}>
              <Text style={body}>{item.partnerName}</Text>
              {item.unitPrice ? <Text style={body}>{item.unitPrice} {item.currency ?? ""} {item.unit?.replaceAll("_", " ") ?? ""}</Text> : canEdit ? <ProfileMiniCardButton borderColor={primary} onPress={() => open(item)} testID={`button-set-price-${item.id}`}>No price</ProfileMiniCardButton> : <Text style={{ color: primary }}>No price</Text>}
            </View>
          ))}
        </View>
      ))}
      <FormModal visible={!!editing} title={`Change Pricing — ${editing?.name ?? ""}`} onClose={() => setEditing(null)} primary={primary} testID="modal-edit-price">
        <Field label="Price" value={price} onChangeText={setPrice} testID="input-edit-price" />
        <Text style={muted}>Unit</Text>
        <View style={actions}>
          {units.map(([value, label]) => <ProfileMiniCardButton key={value || "none"} borderColor={unit === value ? primary : "#5b5b60"} onPress={() => setUnit(value)}>{label}</ProfileMiniCardButton>)}
        </View>
        <Field label="Currency" value={currency} onChangeText={(value) => setCurrency(value.toUpperCase().slice(0, 3))} />
        <Field label="Notes (optional)" value={notes} onChangeText={setNotes} />
        <Field label="Reason for change (optional)" value={reason} onChangeText={setReason} />
        {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
        <View style={actions}>
          <ProfileMiniCardButton borderColor="#ef4444" onPress={() => setEditing(null)}>Cancel</ProfileMiniCardButton>
          <ProfileMiniCardButton borderColor={primary} disabled={saving || !Number.isFinite(Number(price))} onPress={() => void save()}>{saving ? "Saving…" : "Save price"}</ProfileMiniCardButton>
        </View>
      </FormModal>
    </Card>
  );
}

function LogoTools({ vendor, primary }: { vendor: Vendor; primary: string }) {
  const cache = useQueryClient();
  const [busy, setBusy] = useState("");
  const [remove, setRemove] = useState<"logoUrl" | "logoSquareUrl" | null>(null);
  const upload = async (field: "logoUrl" | "logoSquareUrl") => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: field === "logoSquareUrl", aspect: [1, 1], quality: 1 });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setBusy(field);
    try {
      const response = await fetch(asset.uri);
      const blob = await response.blob();
      const ticket = await apiFetch<{ uploadURL: string; objectPath: string }>("/api/storage/uploads/request-url", { method: "POST", body: JSON.stringify({ name: asset.fileName ?? "logo", size: blob.size, contentType: asset.mimeType ?? "image/jpeg" }) });
      const put = await fetch(ticket.uploadURL, { method: "PUT", headers: { "Content-Type": asset.mimeType ?? "image/jpeg" }, body: blob });
      if (!put.ok) throw new Error("Upload failed");
      await apiFetch("/api/storage/uploads/finalize", { method: "POST", body: JSON.stringify({ objectURL: ticket.uploadURL, visibility: "public" }) });
      const stored = ticket.objectPath.startsWith("/api/storage") ? ticket.objectPath : `/api/storage${ticket.objectPath.startsWith("/") ? ticket.objectPath : `/${ticket.objectPath}`}`;
      await apiFetch(`/api/vendors/${vendor.id}`, { method: "PATCH", body: JSON.stringify({ [field]: stored }) });
      await cache.invalidateQueries({ queryKey: ["vendor-company", vendor.id] });
    } finally {
      setBusy("");
    }
  };
  return (
    <View style={{ gap: 8 }}>
      <Text style={body}>Company Logo</Text>
      <Text style={muted}>PNG, JPG, SVG, or animated GIF. Used in your portal sidebar and on tickets.</Text>
      <View style={actions}>
        <ProfileMiniCardButton borderColor={primary} disabled={busy === "logoUrl"} onPress={() => void upload("logoUrl")}>{vendor.logoUrl ? "Replace Logo" : "Upload Logo"}</ProfileMiniCardButton>
        {vendor.logoUrl ? <ProfileMiniCardButton borderColor={primary} onPress={() => setRemove("logoUrl")}>Remove</ProfileMiniCardButton> : null}
      </View>
      <Text style={body}>Square Logo (1:1)</Text>
      <Text style={muted}>PNG, JPG, SVG, or GIF, max 512×512. The picker crops to a square before upload.</Text>
      <View style={actions}>
        <ProfileMiniCardButton borderColor={primary} disabled={busy === "logoSquareUrl"} onPress={() => void upload("logoSquareUrl")}>{vendor.logoSquareUrl ? "Replace Square Logo" : "Upload Square Logo"}</ProfileMiniCardButton>
        {vendor.logoSquareUrl ? <ProfileMiniCardButton borderColor={primary} onPress={() => setRemove("logoSquareUrl")}>Remove</ProfileMiniCardButton> : null}
      </View>
      <ConfirmModal visible={remove !== null} title="Remove logo" body={remove === "logoSquareUrl" ? "Remove the square logo?" : "Remove the company logo?"} confirm="Remove" primary={primary} onClose={() => setRemove(null)} onConfirm={async () => { if (!remove) return; await apiFetch(`/api/vendors/${vendor.id}`, { method: "PATCH", body: JSON.stringify({ [remove]: null }) }); await cache.invalidateQueries({ queryKey: ["vendor-company", vendor.id] }); setRemove(null); }} />
    </View>
  );
}

function ConnectModal({ provider, onClose, primary }: { provider: "teams" | "slack" | null; onClose: () => void; primary: string }) {
  const cache = useQueryClient();
  const accounts = useQuery({ queryKey: ["comms-accounts", provider], enabled: !!provider, queryFn: () => apiFetch<{ accounts: { id: string; provider: string; label: string; status: string }[] }>("/api/work-hub/connectors/accounts") });
  const [authorization, setAuthorization] = useState<{ id: string; url: string } | null>(null);
  const [attempt, setAttempt] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const name = provider === "teams" ? "Teams" : "Slack";
  useEffect(() => {
    if (!attempt) return;
    let active = true;
    const check = async () => {
      try {
        const result = await apiFetch<{ status: string; error?: string }>(`/api/work-hub/connectors/attempts/${attempt}`);
        if (!active || !["connected", "failed"].includes(result.status)) return;
        setAttempt(null);
        setBusy(false);
        if (result.error) setError(result.error.replaceAll("_", " "));
        await cache.invalidateQueries({ queryKey: ["comms-accounts", provider] });
      } catch (cause) {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Could not check the connection.");
        setAttempt(null);
        setBusy(false);
      }
    };
    const timer = setInterval(() => void check(), 2000);
    const timeout = setTimeout(() => {
      if (!active) return;
      setAttempt(null);
      setBusy(false);
      setError("Sign-in timed out. Try connecting again.");
    }, 600000);
    return () => { active = false; clearInterval(timer); clearTimeout(timeout); };
  }, [attempt, cache, provider]);
  const connect = async () => {
    if (!provider) return;
    setBusy(true);
    setError("");
    try {
      const result = await apiFetch<{ id: string; authorizationUrl: string }>(`/api/work-hub/connectors/${provider}/connect`, { method: "POST", body: "{}" });
      const target = new URL(result.authorizationUrl);
      const allowed = target.protocol === "https:" && ["login.microsoftonline.com", "accounts.google.com", "slack.com"].includes(target.hostname);
      if (!allowed) throw new Error("Invalid authorization address.");
      setAuthorization({ id: result.id, url: target.href });
      setBusy(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start the connection.");
      setBusy(false);
    }
  };
  const close = () => { setAuthorization(null); setAttempt(null); setError(""); setBusy(false); onClose(); };
  return (
    <FormModal visible={!!provider} title={`Connect ${name}`} onClose={close} primary={primary} testID="modal-connect-provider">
      <Text style={muted}>Manage your connected accounts.</Text>
      {(accounts.data?.accounts ?? []).filter((account) => account.provider === provider).map((account) => (
        <View key={account.id} style={serviceRow}>
          <Text style={body}>{account.label}{account.status !== "connected" ? " · Reconnect required" : ""}</Text>
          <ProfileMiniCardButton borderColor={primary} disabled={busy} onPress={() => { setBusy(true); void apiFetch(`/api/work-hub/connectors/accounts/${account.id}/disconnect`, { method: "POST", body: "{}" }).then(() => cache.invalidateQueries({ queryKey: ["comms-accounts", provider] })).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not disconnect.")).finally(() => setBusy(false)); }}>Disconnect</ProfileMiniCardButton>
        </View>
      ))}
      {authorization ? <ProfileMiniCardButton borderColor={primary} onPress={() => { setAttempt(authorization.id); setBusy(true); void Linking.openURL(authorization.url); }}>{`Continue to ${name}`}</ProfileMiniCardButton> : <ProfileMiniCardButton borderColor={primary} disabled={busy} onPress={() => void connect()}>{busy ? "Waiting for sign-in…" : `Add ${name} account`}</ProfileMiniCardButton>}
      {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
    </FormModal>
  );
}

function Card({ title, icon, primary, children }: { title: string; icon: React.ComponentProps<typeof Feather>["name"]; primary: string; children: React.ReactNode }) {
  return (
    <View style={[card, { borderColor: primary }]}>
      <View style={cardHead}>
        <Feather name={icon} size={20} color={primary} />
        <Text accessibilityRole="header" style={cardTitle}>{title}</Text>
      </View>
      <View style={{ gap: 8, paddingHorizontal: 12, paddingBottom: 12 }}>{children}</View>
    </View>
  );
}
function Fact({ label, value }: { label: string; value?: string | null }) {
  return <Text style={body}><Text style={muted}>{label}: </Text>{value || "—"}</Text>;
}
function Field({ label, value, onChangeText, multiline, testID }: { label: string; value: string; onChangeText: (value: string) => void; multiline?: boolean; testID?: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={muted}>{label}</Text>
      <TextInput accessibilityLabel={label} testID={testID} value={value} onChangeText={onChangeText} multiline={multiline} placeholderTextColor="#b3b3b3" style={[input, multiline && { minHeight: 96, borderRadius: 8 }]} />
    </View>
  );
}
function FormModal({ visible, title, onClose, primary, children, testID }: { visible: boolean; title: string; onClose: () => void; primary: string; children: React.ReactNode; testID?: string }) {
  return (
    <DismissibleModal visible={visible} transparent animationType="fade" onRequestClose={onClose} dismissLabel="close">
      <View style={backdrop}>
        <View testID={testID} style={[modal, { borderColor: primary }]}>
          <Text accessibilityRole="header" style={cardTitle}>{title}</Text>
          <ScrollView style={{ maxHeight: 480 }} contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </View>
      </View>
    </DismissibleModal>
  );
}
function ConfirmModal({ visible, title, body: message, confirm, onClose, onConfirm, primary }: { visible: boolean; title: string; body: string; confirm: string; onClose: () => void; onConfirm: () => Promise<void>; primary: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <FormModal visible={visible} title={title} onClose={onClose} primary={primary}>
      <Text style={body}>{message}</Text>
      <View style={actions}>
        <ProfileMiniCardButton borderColor={primary} onPress={onClose}>Cancel</ProfileMiniCardButton>
        <ProfileMiniCardButton borderColor="#ef4444" disabled={busy} onPress={() => { setBusy(true); void onConfirm().finally(() => setBusy(false)); }}>{busy ? "Working…" : confirm}</ProfileMiniCardButton>
      </View>
    </FormModal>
  );
}

const row = { flexDirection: "row" as const, alignItems: "center" as const, gap: 10 };
const actions = { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 8, alignItems: "center" as const };
const title = { flex: 1, color: "#ececec", fontSize: 24, lineHeight: 29, fontWeight: "700" as const };
const card = { backgroundColor: "#242426", borderWidth: 1, borderRadius: 14, padding: 0 };
const cardHead = { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, padding: 12 };
const cardTitle = { color: "#ececec", fontSize: 17, lineHeight: 22, fontWeight: "700" as const, flexShrink: 1 };
const body = { color: "#ececec", fontSize: 14, lineHeight: 20 };
const muted = { color: "#b3b3b3", fontSize: 12, lineHeight: 18 };
const alert = { color: "#fca5a5", fontSize: 13, lineHeight: 18 };
const tile = { backgroundColor: "#303034", borderWidth: 2, borderRadius: 12, padding: 12, gap: 8 };
const input = { minHeight: 40, borderWidth: 1, borderColor: "#5b5b60", borderRadius: 999, backgroundColor: "#303034", color: "#ececec", paddingHorizontal: 12, paddingVertical: 8 };
const checkRow = { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, minHeight: 36 };
const serviceRow = { flexDirection: "row" as const, justifyContent: "space-between" as const, gap: 8, alignItems: "center" as const };
const backdrop = { flex: 1, backgroundColor: "#00000088", justifyContent: "center" as const, padding: 16 };
const modal = { backgroundColor: "#242426", borderWidth: 1, borderRadius: 14, padding: 16, gap: 12, maxHeight: "86%" as const };
