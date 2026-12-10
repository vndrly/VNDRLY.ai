import React, { useState } from "react";
import { Image, Pressable, ScrollView, Text, View, StyleSheet } from "react-native";
import { useAdmin } from "../../shared/context";
import { useRemote } from "../../shared/data";
import { requireHost } from "../../shared/native";
import {
  Card,
  Subcard,
  Grid,
  Row,
  TextLine,
  Field,
  Button,
  Modal,
  Notice,
} from "../../shared/ui";
import { list, RecordData, friendlyError } from "./model";
import TicketStatusCard from "./TicketStatusCard";
import SafetyProgramCard from "./SafetyProgramCard";
import HotlistCard from "./HotlistCard";
import RecentActivityCard from "./RecentActivityCard";
export default function VendorDashboard({ headerRight }: { headerRight?: React.ReactNode }) {
  const { contextKey } = useAdmin();
  return <Dashboard key={contextKey} headerRight={headerRight} />;
}
function Dashboard({ headerRight }: { headerRight?: React.ReactNode }) {
  const { api, appearance, identity, contextKey, navigate } = useAdmin();
  const vendor = !!identity.vendorId;
  const setup = useRemote<RecordData>(`setup:${contextKey}`, () =>
    api.get("/api/onboarding/me"),
  );
  const offers = useRemote<RecordData[]>(`direct:${contextKey}`, () =>
    vendor
      ? api.get("/api/direct-assignments?status=pending")
      : Promise.resolve([]),
  );
  const [pass, setPass] = useState<RecordData | null>(null),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function direct(row: RecordData, action: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api.post(
        `/api/direct-assignments/${row.id}/${action}`,
        action === "pass" ? { reason: reason.trim() || null } : undefined,
      );
      setPass(null);
      await offers.reload();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  const steps = [
    ["company-basics", "Company Basics", `/vendors/${identity.vendorId}`],
    ["platform-eula", "Platform Agreement", `/vendors/${identity.vendorId}`],
    ["legal-consent", "Privacy & Messaging", `/vendors/${identity.vendorId}`],
    ["branding", "Branding", `/vendors/${identity.vendorId}`],
    ["tax-ids", "Tax IDs", `/vendors/${identity.vendorId}`],
    ["work-types", "Service & Work Types", "/vendor-catalog"],
    ["first-employee", "Admin Profile", "/field-employees"],
  ];
  return (
    <ScrollView style={styles.page} contentContainerStyle={[styles.pageContent, appearance === "web" && styles.webPage]} testID="dashboard-page">
      <View style={styles.heading}>
        <DashboardBackButton />
        <View style={styles.headingText}>
          <Text accessibilityRole="header" style={styles.title}>Vendor Dashboard</Text>
          <Text style={styles.subtitle}>{`${identity.orgName || "Company"} Operations`}</Text>
        </View>
        {headerRight}
      </View>
      {!!error && <Notice kind="error">{error}</Notice>}
      {vendor && setup.data && !setup.data.progress?.completedAt && (
        <Card title="Vendor Onboarding" icon="list-checks">
          <Row>
            {steps.map(([id, label, path], index) => (
              <View key={id} style={styles.step}>
                <Text
                  style={[
                    styles.stepNumber,
                    setup.data?.progress?.completedSteps?.includes(id) &&
                      styles.done,
                  ]}
                >
                  {setup.data?.progress?.completedSteps?.includes(id)
                    ? "✓"
                    : index + 1}
                </Text>
                <Button onPress={() => navigate(path)}>{label}</Button>
              </View>
            ))}
          </Row>
          {setup.error && <Notice>Setup progress is unavailable.</Notice>}
        </Card>
      )}
      {!!list(offers.data).length && (
        <Card
          title={`Direct Work Offers (${list(offers.data).length})`}
          icon="send"
        >
          {list(offers.data).map((row) => (
            <Subcard key={row.id} title={row.partnerName}>
              <TextLine label="Site" value={row.siteName} />
              <TextLine
                label="Dates"
                value={`${row.startDate} → ${row.endDate}`}
              />
              {!!row.scopeOfWork && (
                <Text style={styles.body}>{row.scopeOfWork}</Text>
              )}
              <Row>
                <Button
                  disabled={busy}
                  onPress={() => void direct(row, "commit")}
                >
                  Commit
                </Button>
                <Button
                  tone="danger"
                  disabled={busy}
                  onPress={() => {
                    setReason("");
                    setPass(row);
                  }}
                >
                  Pass
                </Button>
              </Row>
            </Subcard>
          ))}
        </Card>
      )}
      <Grid columns={2} style={styles.cardRow}>
        <TicketStatusCard />
        <SafetyProgramCard />
      </Grid>
      <HotlistCard />
      <TrainingBanner />
      <RecentActivityCard />
      <Modal
        visible={!!pass}
        title="Pass on direct work offer?"
        busy={busy}
        onClose={() => !busy && setPass(null)}
        actions={
          <>
            <Button disabled={busy} onPress={() => setPass(null)}>
              Cancel
            </Button>
            <Button
              tone="danger"
              busy={busy}
              onPress={() => pass && void direct(pass, "pass")}
            >
              Confirm Pass
            </Button>
          </>
        }
      >
        <Field
          label="Reason (optional)"
          value={reason}
          editable={!busy}
          onChangeText={setReason}
          multiline
        />
      </Modal>
    </ScrollView>
  );
}
function DashboardBackButton() {
  const { brand } = useAdmin();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Back" testID="button-back" onPress={() => { void requireHost().navigate("/vwin/back"); }} style={styles.back}>
      <Image source={require("../../assets/sphere-back.png")} tintColor={brand.primary} style={styles.sphere} />
      <Image source={require("../../assets/sphere-back-arrow.png")} style={styles.arrow} />
    </Pressable>
  );
}
function TrainingBanner() {
  const { api, contextKey, navigate } = useAdmin();
  const status = useRemote<{ data?: { incompleteModules?: unknown[] } }>(
    `training:${contextKey}`,
    () => api.get("/api/safety/training/status"),
  );
  const incomplete = status.data?.data?.incompleteModules ?? [];
  if (!incomplete.length) return null;
  return (
    <Pressable accessibilityRole="link" onPress={() => navigate("/safety-training")} style={styles.banner}>
      <Text style={styles.bannerTitle}>Complete required safety video</Text>
      <Text style={styles.bannerBody}>Tap to watch and mark complete</Text>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "transparent" },
  pageContent: { padding: 12, paddingBottom: 24 },
  webPage: { paddingHorizontal: 2 },
  heading: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  headingText: { flex: 1, minWidth: 0 },
  back: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  sphere: { position: "absolute", width: 40, height: 40 },
  arrow: { width: 40, height: 40 },
  cardRow: { alignItems: "flex-start" },
  title: { color: "#ececec", fontSize: 24, lineHeight: 29, fontWeight: "700" },
  subtitle: { color: "#bdc7d2", fontSize: 13, lineHeight: 18, marginTop: 4 },
  banner: { marginTop: 12, borderWidth: 1, borderColor: "#fbbf24", borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, gap: 2, backgroundColor: "rgba(251,191,36,0.12)" },
  bannerTitle: { color: "#fde68a", fontSize: 14, lineHeight: 20, fontWeight: "600" },
  bannerBody: { color: "#fcd34d", fontSize: 12, lineHeight: 18 },
  body: { fontSize: 14, color: "#ececec", lineHeight: 21, flexShrink: 1 },
  muted: { fontSize: 12, color: "#b7b7bb", lineHeight: 18 },
  step: { alignItems: "center", gap: 4 },
  stepNumber: {
    borderWidth: 1,
    borderColor: "#777",
    borderRadius: 18,
    width: 30,
    height: 30,
    textAlign: "center",
    paddingTop: 4,
    color: "#ececec",
  },
  done: { backgroundColor: "#16704a" },
});
