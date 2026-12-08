import React, { useState } from "react";
import { Text, View, Pressable, StyleSheet } from "react-native";
import { useAdmin } from "../../shared/context";
import { useRemote } from "../../shared/data";
import {
  Page,
  Card,
  Subcard,
  Grid,
  Row,
  Metric,
  TextLine,
  Field,
  Check,
  Button,
  Modal,
  Notice,
  Empty,
  Loading,
  Icon,
  formatDate,
  formatMoney,
} from "../../shared/ui";
import { list, RecordData, friendlyError } from "./model";
import {
  partitionTicketJourneys,
  journeyCategory,
  journeyCategories,
  staleActiveJourneys,
  type JourneyTicket,
} from "./journeyModel";
export default function VendorDashboard() {
  const { contextKey } = useAdmin();
  return <Dashboard key={contextKey} />;
}
function Dashboard() {
  const { api, identity, contextKey, navigate } = useAdmin();
  const vendor = !!identity.vendorId;
  const journey = useRemote<{ tickets: JourneyTicket[] }>(
    `journeys:${contextKey}`,
    () => api.get("/api/dashboard/ticket-journeys"),
  );
  const locations = useRemote<RecordData>(`panels:${contextKey}`, () =>
    api.get("/api/dashboard/ticket-panels"),
  );
  const activity = useRemote<RecordData[]>(`activity:${contextKey}`, () =>
    api.get("/api/dashboard/recent-activity"),
  );
  const safety = useRemote<RecordData>(`safety:${contextKey}`, () =>
    api.get("/api/safety/metrics"),
  );
  const setup = useRemote<RecordData>(`setup:${contextKey}`, () =>
    api.get("/api/onboarding/me"),
  );
  const offers = useRemote<RecordData[]>(`direct:${contextKey}`, () =>
    vendor
      ? api.get("/api/direct-assignments?status=pending")
      : Promise.resolve([]),
  );
  const [expanded, setExpanded] = useState<Record<string, boolean>>({}),
    [selected, setSelected] = useState<JourneyTicket | null>(null),
    [pass, setPass] = useState<RecordData | null>(null),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const { open, history } = partitionTicketJourneys(
      journey.data?.tickets ?? [],
    ),
    stale = staleActiveJourneys(open);
  const categoryNames: Record<string, string> = {
    offered: "Work Offered",
    working: "Active Work",
    landman: "Landman Review",
    finance: "Finance Review",
    kickedBack: "Kicked Back",
    payment: "Payment",
    other: "Other",
    staleActive: "Stale Active Work",
    history: "Recent History",
  };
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
    <Page
      title="Admin"
      subtitle={
        identity.orgName
          ? `${identity.orgName} operations`
          : "Company operations"
      }
      icon="layout-dashboard"
    >
      {!!error && <Notice kind="error">{error}</Notice>}
      {vendor && !setup.data?.progress?.completedAt && (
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
          {setup.loading && <Loading />}
          {setup.error && <Notice>Setup progress is unavailable.</Notice>}
        </Card>
      )}
      {vendor && <WorkdaySummary />}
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
      <Grid columns={2}>
        <Card
          title="Tracking Status"
          icon="route"
          testID="dashboard-ticket-journeys"
          actions={
            <Text style={styles.muted}>
              {locations.data?.gateLocationCount != null
                ? "Gate Locations"
                : "Site Locations"}{" "}
              {locations.data?.gateLocationCount ??
                new Set(
                  list(locations.data, "tickets").map((row) => row.siteId),
                ).size}
            </Text>
          }
        >
          {journey.loading ? (
            <Loading />
          ) : journey.error ? (
            <>
              <Notice kind="error">Unable to load ticket journeys.</Notice>
              <Button onPress={() => void journey.reload()}>Retry</Button>
            </>
          ) : (
            <>
              <Text style={styles.heading}>Open Tickets ({open.length})</Text>
              {[
                ...journeyCategories,
                ...(vendor ? ["staleActive"] : []),
                "history",
              ].map((category) => {
                const rows =
                  category === "history"
                    ? history
                    : category === "staleActive"
                      ? stale
                      : open.filter((row) => journeyCategory(row) === category);
                if (category === "other" && !rows.length) return null;
                return (
                  <View key={category} style={styles.statusSection}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${categoryNames[category]}: ${rows.length} ${rows.length===1?'ticket':'tickets'}`}
                      accessibilityState={{expanded:!!expanded[category]}}
                      style={styles.statusRow}
                      onPress={() =>
                        setExpanded({
                          ...expanded,
                          [category]: !expanded[category],
                        })
                      }
                    >
                      <Icon name={expanded[category] ? "chevron-down" : "chevron-right"} size={16}/>
                      <Text style={[styles.heading,{flex:1}]}>{categoryNames[category]}</Text>
                      <Text style={styles.heading}>{rows.length}</Text>
                    </Pressable>
                    {expanded[category] &&
                      (rows.length ? (
                        rows.map((ticket) => (
                          <Row key={ticket.id}>
                            <Button onPress={() => setSelected(ticket)}>
                              #{ticket.id} · {ticket.siteName}
                            </Button>
                            <Text style={styles.muted}>
                              {ticket.partnerName} ·{" "}
                              {ticket.status.replaceAll("_", " ")}
                            </Text>
                          </Row>
                        ))
                      ) : (
                        <Empty>No tickets in this category.</Empty>
                      ))}
                  </View>
                );
              })}
            </>
          )}
        </Card>
        {safety.data?.data && (
          <Card
            title="Safety"
            icon="shield-alert"
            actions={
              <Button onPress={() => navigate("/work-hub/library")}>
                Library
              </Button>
            }
          >
            <Grid columns={2}>
              <Metric
                label="Safety Score"
                value={String(safety.data.data.safetyScore ?? "—")}
                icon="shield"
              />
              <Metric
                label="Days without recordable"
                value={String(safety.data.data.daysWithoutRecordable ?? "—")}
              />
              <Metric
                label="Open events"
                value={String(safety.data.data.openEventCount ?? 0)}
              />
              <Metric
                label="Open HiPo"
                value={String(safety.data.data.openHipoCount ?? 0)}
              />
            </Grid>
            <Button
              onPress={() => navigate("/work-hub/library?tab=certifications")}
            >
              Review Certifications
            </Button>
          </Card>
        )}
      </Grid>
      <Hotlist />
      <Card
        title="Recent Activity"
        icon="clock"
        testID="dashboard-recent-activity"
      >
        {activity.loading ? (
          <Loading />
        ) : activity.error ? (
          <Notice kind="error">Unable to load recent activity.</Notice>
        ) : list(activity.data).length ? (
          list(activity.data)
            .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
            .slice(0, 25)
            .map((row) => (
              <Subcard
                key={row.id}
                variant="recent-activity"
                title={row.siteName || `Tracking #${row.ticketId}`}
              >
                <Row>
                  <Text style={styles.body}>
                    {row.workTypeName || row.description}
                  </Text>
                  <Text style={styles.muted}>
                    {String(row.action).replaceAll("_", " ")} ·{" "}
                    {formatDate(row.timestamp)}
                  </Text>
                  <Button onPress={() => navigate(`/tickets/${row.ticketId}`)}>
                    Open ticket
                  </Button>
                </Row>
                {row.needsAttention && (
                  <Notice kind="warning">Needs attention</Notice>
                )}
              </Subcard>
            ))
        ) : (
          <Empty>No recent activity.</Empty>
        )}
      </Card>
      <JourneyModal ticket={selected} onClose={() => setSelected(null)} />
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
    </Page>
  );
}
function JourneyModal({
  ticket,
  onClose,
}: {
  ticket: JourneyTicket | null;
  onClose: () => void;
}) {
  const { api, contextKey, navigate } = useAdmin();
  const query = useRemote<RecordData>(
    `journey-detail:${contextKey}:${ticket?.id}`,
    () =>
      ticket
        ? api.get(`/api/dashboard/ticket-journeys/${ticket.id}`)
        : Promise.resolve({}),
  );
  return (
    <Modal
      visible={!!ticket}
      title={`Tracking #${ticket?.id ?? ""} · ${ticket?.siteName ?? ""}`}
      onClose={onClose}
      actions={
        <Button
          onPress={() => {
            if (ticket) navigate(`/tickets/${ticket.id}`);
          }}
        >
          Open ticket
        </Button>
      }
    >
      {query.loading ? (
        <Loading />
      ) : query.error ? (
        <>
          <Notice kind="error">Unable to load ticket journey.</Notice>
          <Button onPress={() => void query.reload()}>Retry</Button>
        </>
      ) : (
        <>
          <TextLine label="Partner" value={ticket?.partnerName} />
          <TextLine
            label="Current status"
            value={ticket?.status.replaceAll("_", " ")}
          />
          {!!ticket?.kickbackReason && (
            <Notice kind="warning">{ticket.kickbackReason}</Notice>
          )}
          <Subcard title="Journey timeline">
            {list(query.data, "history").map((row) => (
              <TextLine
                key={row.id}
                label={row.status.replaceAll("_", " ")}
                value={`${formatDate(row.at)} · ${row.actor || "—"}${row.reason ? ` · ${row.reason}` : ""}`}
              />
            ))}
          </Subcard>
          <Subcard title="Approvals">
            {list(query.data, "approvals").map((row) => (
              <TextLine
                key={row.order}
                label={row.approver}
                value={`${row.decision || "Pending"}${row.comment ? ` · ${row.comment}` : ""}`}
              />
            ))}
          </Subcard>
          <Subcard title="Invoices & Payments">
            {list(query.data, "invoices").map((row) => (
              <Subcard key={row.id} title={row.number}>
                <TextLine label="Invoice status" value={row.status} />
                <TextLine
                  label="Total"
                  value={formatMoney(Number(row.total))}
                />
                <TextLine
                  label="Balance due"
                  value={formatMoney(Number(row.balanceDue))}
                />
                {list(row, "payments").map((payment) => (
                  <TextLine
                    key={payment.id}
                    label={formatDate(payment.date)}
                    value={`${formatMoney(Number(payment.amount))} · ${payment.method}${payment.reference ? ` · ${payment.reference}` : ""}`}
                  />
                ))}
                {query.data?.canRecordPayment && (
                  <Button
                    onPress={() =>
                      navigate(`/invoices/${row.id}`)
                    }
                  >
                    Record payment
                  </Button>
                )}
              </Subcard>
            ))}
          </Subcard>
        </>
      )}
    </Modal>
  );
}
function WorkdaySummary() {
  const { api, contextKey, navigate } = useAdmin();
  const query = useRemote<RecordData>(`workday:${contextKey}`, () =>
    api.get("/api/work-hub/workday"),
  );
  return (
    <Card title="Workday" icon="clock">
      <Row>
        <TextLine
          label="Shift"
          value={
            query.data?.workday?.endedAt
              ? "Off shift"
              : query.data?.workday
                ? "On shift"
                : "Off shift"
          }
        />
        <Button onPress={() => navigate("/work-hub")}>
          Open Work Hub shift controls
        </Button>
      </Row>
      {query.error && (
        <Notice>Shift status is unavailable. Open Work Hub to retry.</Notice>
      )}
    </Card>
  );
}
function Hotlist() {
  const { api, identity,contextKey, navigate } = useAdmin();
  const [all, setAll] = useState(false),
    [bid, setBid] = useState<RecordData | null>(null),
    [amount, setAmount] = useState(""),
    [eta, setEta] = useState(""),
    [notes, setNotes] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const query = useRemote<RecordData>(`hotlist:${contextKey}:${all}`, () =>
    api.get(`/api/hotlist/jobs${all ? "?includeAll=1" : ""}`),
  );
  const jobs = list(query.data, "jobs");
  return (
    <Card
      title="Hotlist"
      icon="flame"
      subtitle="Open jobs near you"
      actions={
        <Check label="Show all jobs" value={all} onChangeValue={setAll} />
      }
      testID="dashboard-hotlist"
    >
      {query.loading ? (
        <Loading />
      ) : query.error ? (
        <Notice kind="error">Unable to load the Hotlist.</Notice>
      ) : query.data?.reason === "missing_operating_area" ? (
        <>
          <Notice>Set your operating area to see jobs near you.</Notice>
          <Button onPress={() => navigate(`/vendors/${identity.vendorId}`)}>
            Set Operating Area
          </Button>
        </>
      ) : (
        <>
          {(Array.isArray(query.data) ? query.data : jobs).map((row) => (
            <Subcard key={row.id} title={row.title}>
              <TextLine label="Partner" value={row.partnerName} />
              <TextLine label="Location" value={row.locationAddress} />
              <TextLine label="Deadline" value={formatDate(row.deadline)} />
              <Text style={styles.body}>{row.description}</Text>
              {row.status === "open" && (
                <Button
                  onPress={() => {
                    setAmount("");
                    setEta("");
                    setNotes("");
                    setError("");
                    setBid(row);
                  }}
                >
                  Place Bid
                </Button>
              )}
              {row.convertedTicketId && (
                <Button
                  onPress={() => navigate(`/tickets/${row.convertedTicketId}`)}
                >
                  Open ticket
                </Button>
              )}
            </Subcard>
          ))}
          {!(Array.isArray(query.data) ? query.data : jobs).length && (
            <Empty>No open jobs match your services and operating area.</Empty>
          )}
        </>
      )}
      <Modal
        visible={!!bid}
        title={`Place Bid · ${bid?.title ?? ""}`}
        busy={busy}
        onClose={() => !busy && setBid(null)}
        actions={
          <Button
            busy={busy}
            onPress={() =>
              void (async () => {
                if (!bid || busy) return;
                if (
                  !/^\d+(\.\d{1,2})?$/.test(amount) ||
                  Number(amount) <= 0 ||
                  (eta && (!Number.isInteger(Number(eta)) || Number(eta) < 0))
                ) {
                  setError("Enter a positive bid amount and valid ETA.");
                  return;
                }
                setBusy(true);
                try {
                  await api.post(`/api/hotlist/jobs/${bid.id}/bids`, {
                    amountUsd: Number(amount),
                    etaDays: eta ? Number(eta) : null,
                    notes: notes.trim() || null,
                  });
                  setBid(null);
                  await query.reload();
                } catch (e) {
                  setError(friendlyError(e));
                } finally {
                  setBusy(false);
                }
              })()
            }
          >
            Submit Bid
          </Button>
        }
      >
        {!!error && <Notice kind="error">{error}</Notice>}
        <Field
          label="Bid amount (USD)"
          value={amount}
          editable={!busy}
          keyboardType="decimal-pad"
          onChangeText={setAmount}
        />
        <Field
          label="ETA (days)"
          value={eta}
          editable={!busy}
          keyboardType="numeric"
          onChangeText={setEta}
        />
        <Field
          label="Notes"
          value={notes}
          editable={!busy}
          multiline
          onChangeText={setNotes}
        />
      </Modal>
    </Card>
  );
}
const styles = StyleSheet.create({
  statusSection:{borderBottomWidth:1,borderBottomColor:'#ffffff26'},
  statusRow:{minHeight:40,flexDirection:'row',alignItems:'center',gap:8,paddingVertical:8},
  body: { fontSize: 14, color: "#ececec", lineHeight: 21, flexShrink: 1 },
  heading: { fontSize: 14, fontWeight: "600", color: "#ececec" },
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
