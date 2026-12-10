import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAdmin } from "../../shared/context";
import { useRemote } from "../../shared/data";
import { Card, Icon, Notice } from "../../shared/ui";
import { friendlyError } from "./model";
import { VwinField, VwinPill, VwinTextarea } from "./vwinControls";

type Bid = { amountUsd?: string | number; status?: string };
type Job = {
  id: number;
  title?: string;
  partnerName?: string | null;
  locationAddress?: string | null;
  deadline?: string | null;
  estimatedDurationDays?: number | null;
  description?: string | null;
  distanceMiles?: number | null;
  outOfRadius?: boolean;
  bidCount?: number;
  unreadCommentCount?: number;
  myBid?: Bid | null;
  myTier?: string;
};
type HotlistBody = {
  jobs?: Job[];
  reason?: string;
  vendor?: { operatingRadiusMiles?: number | null; vendorId?: number };
  catalog?: { size?: number; filteredCount?: number };
};

function money(value: string | number | undefined) {
  const amount = typeof value === "string" ? Number(value) : value;
  if (amount == null || !Number.isFinite(amount)) return "—";
  return amount.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export default function HotlistCard() {
  const { api, appearance, identity, contextKey, navigate, brand } = useAdmin();
  const [all, setAll] = useState(false);
  const [bid, setBid] = useState<Job | null>(null);
  const [amount, setAmount] = useState("");
  const [eta, setEta] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const query = useRemote<HotlistBody>(`hotlist-card:${contextKey}:${all}`, () => api.get(`/api/hotlist/jobs${all ? "?includeAll=1" : ""}`));
  const data = query.data;
  const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
  const catalog = data?.catalog && (data.catalog.size ?? 0) > 0 ? data.catalog : null;
  const miles = data?.vendor?.operatingRadiusMiles;
  const inRadius = jobs.filter((job) => !job.outOfRadius);
  const outside = jobs.filter((job) => job.outOfRadius);
  async function submit() {
    if (!bid || busy) return;
    if (!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0 || (eta !== "" && (!Number.isInteger(Number(eta)) || Number(eta) < 0))) {
      setError("Enter a positive bid amount and valid ETA.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.post(`/api/hotlist/jobs/${bid.id}/bids`, { amountUsd: Number(amount), etaDays: eta ? Number(eta) : null, notes: notes.trim() || null });
      setBid(null);
      await query.reload();
    } catch (reason) {
      setError(friendlyError(reason));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card
      title="Hotlist"
      icon="flame"
      subtitle={miles != null ? `Open jobs within ${miles} miles` : "Open jobs near you"}
      testID="hotlist-section"
      style={styles.card}
      actions={!data || catalog ? (
        <View style={styles.pills}>
          <VwinPill onPress={() => setAll(false)}>{all ? "Filter to my services" : "Filtered by your services"}</VwinPill>
          <VwinPill onPress={() => setAll(true)}>{all ? "Showing all jobs" : "Show all"}</VwinPill>
        </View>
      ) : undefined}
    >
      {query.error && !data ? <Notice>Unable to load the Hotlist.</Notice> : null}
      {data?.reason === "missing_operating_area" ? (
        <View style={styles.missing}>
          <Text style={styles.muted}>Set your operating area to see Hotlist jobs.</Text>
          <VwinPill onPress={() => navigate(`/vendors/${identity.vendorId}`)}>Set Operating Area</VwinPill>
        </View>
      ) : null}
      {data && data.reason !== "missing_operating_area" && jobs.length === 0 ? <Text style={styles.muted}>No open jobs right now.</Text> : null}
      {inRadius.length === 0 && outside.length > 0 ? <Text style={styles.muted}>No open jobs in your operating area right now.</Text> : null}
      <View style={styles.list}>
        {inRadius.map((job) => (
          <JobTile key={job.id} job={job} brand={brand.primary} selected={bid?.id === job.id} busy={busy} amount={amount} eta={eta} notes={notes} error={error} onAmount={setAmount} onEta={setEta} onNotes={setNotes} onBid={() => openBid(job)} onSubmit={() => void submit()} />
        ))}
      </View>
      {outside.length > 0 ? (
        <View style={[styles.outside, { borderColor: brand.primary }, appearance === "web" && styles.webTile]}>
          <Text style={styles.muted}>{`Show ${outside.length} job${outside.length === 1 ? "" : "s"} outside your radius`}</Text>
          {outside.map((job) => (
            <JobTile key={job.id} job={job} brand={brand.primary} radius={miles} selected={bid?.id === job.id} busy={busy} amount={amount} eta={eta} notes={notes} error={error} onAmount={setAmount} onEta={setEta} onNotes={setNotes} onBid={() => openBid(job)} onSubmit={() => void submit()} />
          ))}
        </View>
      ) : null}
    </Card>
  );
  function openBid(job: Job) {
    setAmount("");
    setEta("");
    setNotes("");
    setError("");
    setBid(job);
  }
}

function JobTile({
  job, brand, radius, selected, busy, amount, eta, notes, error, onAmount, onEta, onNotes, onBid, onSubmit,
}: {
  job: Job;
  brand: string;
  radius?: number | null;
  selected: boolean;
  busy: boolean;
  amount: string;
  eta: string;
  notes: string;
  error: string;
  onAmount: (value: string) => void;
  onEta: (value: string) => void;
  onNotes: (value: string) => void;
  onBid: () => void;
  onSubmit: () => void;
}) {
  const { appearance } = useAdmin();
  const blocked = job.myTier != null && job.myTier !== "approved";
  const label = job.outOfRadius ? "Out of radius" : blocked ? "Approval needed" : job.myBid ? "Update Bid" : "Bid";
  const comments = job.unreadCommentCount ?? 0;
  return (
    <View style={[styles.job, { borderColor: brand }, appearance === "web" && styles.webTile, job.outOfRadius && styles.dim]} testID={`hotlist-job-${job.id}`}>
      <View style={styles.jobRow}>
        <View style={styles.copy}>
          <Text style={styles.title}>{job.title || "Hotlist job"}</Text>
          <Text style={styles.meta}>
            {[job.partnerName, job.distanceMiles != null ? `${job.distanceMiles} mi` : "", `${job.bidCount ?? 0} bid${job.bidCount === 1 ? "" : "s"}`, comments > 0 ? `${comments} comment${comments === 1 ? "" : "s"}` : "Comments"].filter(Boolean).join(" · ")}
          </Text>
          <View style={styles.facts}>
            {job.locationAddress ? <Fact icon="map-pin" color={brand} text={job.locationAddress} /> : null}
            {job.deadline ? <Fact icon="calendar" color={brand} text={job.deadline} /> : null}
            {job.estimatedDurationDays != null ? <Fact icon="clock" color={brand} text={`${job.estimatedDurationDays}d`} /> : null}
          </View>
          {job.description ? <Text style={styles.muted}>{job.description}</Text> : null}
          {job.outOfRadius ? <Text style={styles.warn}>{`Outside your operating radius (${job.distanceMiles ?? "—"} mi away${radius != null ? `, limit ${radius} mi` : ""}). Increase your radius to bid.`}</Text> : null}
          {blocked && !job.outOfRadius ? <Text style={styles.warn}>{`Only approved vendors can bid on hotlist jobs. Reach out to ${job.partnerName || "the partner"} to request approval.`}</Text> : null}
          {job.myBid ? <Text style={styles.meta}>{`Your bid: ${money(job.myBid.amountUsd)}${job.myBid.status ? ` · ${job.myBid.status}` : ""}`}</Text> : null}
        </View>
        <VwinPill disabled={!!job.outOfRadius || blocked || busy} onPress={onBid}>{label}</VwinPill>
      </View>
      {selected && !job.outOfRadius && !blocked ? (
        <View style={styles.form}>
          {error ? <Notice>{error}</Notice> : null}
          <VwinField label="Bid amount (USD)" value={amount} onChangeText={onAmount} />
          <VwinField label="ETA (days)" value={eta} onChangeText={onEta} />
          <VwinTextarea label="Notes" value={notes} onChangeText={onNotes} />
          <VwinPill disabled={busy} onPress={onSubmit}>{busy ? "Saving" : "Submit Bid"}</VwinPill>
        </View>
      ) : null}
    </View>
  );
}

function Fact({ icon, color, text }: { icon: string; color: string; text: string }) {
  return (
    <View style={styles.fact}>
      <Icon name={icon} size={16} color={color} />
      <Text style={styles.muted}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 12 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginLeft: "auto" },
  missing: { alignItems: "center", gap: 8 },
  list: { gap: 12 },
  job: { borderWidth: 2, borderRadius: 12, backgroundColor: "rgba(39,70,95,0.5)", padding: 12, gap: 8 },
  webTile: { backgroundColor: "#303034" },
  dim: { opacity: 0.6 },
  jobRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  title: { color: "#ececec", fontSize: 14, lineHeight: 20, fontWeight: "600" },
  meta: { color: "#bdc7d2", fontSize: 12, lineHeight: 18 },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  fact: { flexDirection: "row", alignItems: "flex-start", gap: 4, maxWidth: "100%" },
  muted: { color: "#bdc7d2", fontSize: 12, lineHeight: 18 },
  warn: { color: "#fbbf24", fontSize: 12, lineHeight: 18 },
  form: { gap: 8, borderTopWidth: 1, borderTopColor: "#ffffff26", paddingTop: 8 },
  outside: { marginTop: 12, borderWidth: 2, borderRadius: 12, backgroundColor: "rgba(39,70,95,0.5)", padding: 12, gap: 8 },
});
