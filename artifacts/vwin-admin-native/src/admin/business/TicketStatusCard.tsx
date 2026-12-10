import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAdmin } from "../../shared/context";
import { useRemote } from "../../shared/data";
import { Card, Empty, Icon, Notice } from "../../shared/ui";
import { VwinPill } from "./vwinControls";
import { list, type RecordData } from "./model";
import {
  journeyCategories,
  journeyCategory,
  partitionTicketJourneys,
  staleActiveJourneys,
  type JourneyTicket,
} from "./journeyModel";

const categories: Record<string, string> = {
  offered: "Offered · Awaiting acceptance",
  working: "Accepted / Working",
  landman: "Awaiting landman verification",
  finance: "Awaiting financial approval",
  kickedBack: "Kicked back · Needs correction",
  payment: "Approved · Awaiting payment",
  other: "Other open tickets",
  staleActive: "Stale Active Work",
  history: "History · Last 30 days",
};

const statusLabel: Record<string, string> = {
  draft: "Draft",
  initiated: "Initiated",
  in_progress: "In Progress",
  pending_review: "Pending Review",
  completed: "Completed",
  submitted: "Submitted",
  kicked_back: "Kicked Back",
  approved: "Approved",
  awaiting_payment: "Approval 2",
  funds_dispersed: "Approval 3",
  awaiting_acceptance: "Awaiting Acceptance",
  denied: "Denied",
  cancelled: "Cancelled",
};

export default function TicketStatusCard() {
  const { api, identity, contextKey, navigate, brand } = useAdmin();
  const vendor = !!identity.vendorId;
  const journey = useRemote<{ tickets: JourneyTicket[] }>(
    `journeys:${contextKey}`,
    () => api.get("/api/dashboard/ticket-journeys"),
  );
  const locations = useRemote<RecordData>(`panels:${contextKey}`, () =>
    api.get("/api/dashboard/ticket-panels"),
  );
  const [open, setOpen] = useState<string | null>(null);
  const { open: tickets, history } = partitionTicketJourneys(
    journey.data?.tickets ?? [],
  );
  const stale = staleActiveJourneys(tickets);
  const gateCount = locations.data?.gateLocationCount;
  const locationCount =
    gateCount ??
    new Set(list(locations.data, "tickets").map((row) => row.siteId)).size;
  const locationLabel =
    gateCount != null ? "Gate Locations" : "Site Locations";
  const rowsFor = (category: string) =>
    category === "history"
      ? history
      : category === "staleActive"
        ? stale
        : tickets.filter((ticket) => journeyCategory(ticket) === category);

  return (
    <Card
      title="Ticket Status"
      icon="route"
      testID="dashboard-ticket-journeys"
      actions={
        <Text style={styles.locations}>
          {locationLabel}{" "}
          <Text style={styles.count}>
            {locations.data && !locations.error ? locationCount : "—"}
          </Text>
        </Text>
      }
    >
      {journey.errorStatus === 401 || journey.errorStatus === 403 ? (
        <Notice kind="error">
          Your session or access has changed. Sign in again to view ticket
          status.
        </Notice>
      ) : null}
      {journey.error && journey.errorStatus !== 401 && journey.errorStatus !== 403 ? (
        <Notice kind="error">
          {journey.data
            ? "Showing the last loaded ticket status."
            : "Ticket status is temporarily unavailable."}{" "}
          <VwinPill onPress={() => void journey.reload()}>Retry</VwinPill>{" "}
          <VwinPill onPress={() => navigate("/tickets")}>Tickets</VwinPill>
        </Notice>
      ) : null}
      <View>
          <View style={styles.openHeading}>
            <Text style={styles.openTitle}>Open tickets</Text>
            <Text style={styles.count}>
              {journey.data ? tickets.length : "—"}
            </Text>
          </View>
          {[
            ...journeyCategories,
            ...(vendor ? ["staleActive"] : []),
            "history",
          ].map((category) => {
            const rows = rowsFor(category);
            if (category === "other" && !rows.length) return null;
            const expanded = open === category;
            return (
              <View
                key={category}
                style={[
                  styles.category,
                  category === "history" && {
                    borderTopColor: brand.primary,
                    borderTopWidth: 2,
                  },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${categories[category]}, ${journey.data ? rows.length : "—"}`}
                  accessibilityState={{ expanded }}
                  onPress={() => setOpen(expanded ? null : category)}
                  style={styles.summary}
                >
                  <View style={expanded ? styles.chevronOpen : undefined}>
                    <Icon name="chevron-right" size={16} color="#ececec" />
                  </View>
                  <Text style={styles.summaryLabel}>
                    {categories[category]}
                  </Text>
                  {category === "history" && (
                    <Pressable
                      accessibilityRole="link"
                      onPress={() => navigate("/tickets")}
                    >
                      <Text style={[styles.more, { color: brand.primary }]}>
                        MORE
                      </Text>
                    </Pressable>
                  )}
                  <Text style={styles.count}>
                    {journey.data ? rows.length : "—"}
                  </Text>
                </Pressable>
                {expanded &&
                  (rows.length ? (
                    rows.map((ticket) => (
                      <JourneyTicketRow key={ticket.id} ticket={ticket} />
                    ))
                  ) : journey.data ? (
                    <Empty>
                      {category === "history"
                        ? "No paid or cancelled tickets in the last 30 days."
                        : "No open tickets in this category."}
                    </Empty>
                  ) : null)}
              </View>
            );
          })}
        </View>
    </Card>
  );
}

function JourneyTicketRow({ ticket }: { ticket: JourneyTicket }) {
  const { api, contextKey, navigate, brand } = useAdmin();
  const [selected, setSelected] = useState(false);
  const detail = useRemote<RecordData>(
    `journey-detail:${contextKey}:${ticket.id}:${selected}`,
    () =>
      selected
        ? api.get(`/api/dashboard/ticket-journeys/${ticket.id}`)
        : Promise.resolve({}),
  );
  const label =
    statusLabel[ticket.paid ? "funds_dispersed" : ticket.status] ??
    ticket.status.replaceAll("_", " ");
  return (
    <View style={[styles.ticket, { borderColor: brand.primary }]}>
      <View style={styles.ticketHeader}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: selected }}
          onPress={() => setSelected((value) => !value)}
          style={styles.ticketToggle}
        >
          <View style={selected ? styles.chevronOpen : undefined}>
            <Icon name="chevron-right" size={16} color="#ececec" />
          </View>
          <View style={styles.ticketCopy}>
            <Text style={styles.ticketTitle}>
              #{ticket.id} · {ticket.siteName}
            </Text>
            <Text style={styles.partner}>
              {ticket.partnerName}{" "}
              <Text style={[styles.status, { color: brand.primary }]}>
                {label}
              </Text>
            </Text>
          </View>
        </Pressable>
        <View style={styles.openTicket}>
          <VwinPill onPress={() => navigate(`/tickets/${ticket.id}`)}>Open Ticket</VwinPill>
        </View>
      </View>
      {selected && (
        <JourneyDetail ticket={ticket} detail={detail} />
      )}
    </View>
  );
}

function JourneyDetail({
  ticket,
  detail,
}: {
  ticket: JourneyTicket;
  detail: ReturnType<typeof useRemote<RecordData>>;
}) {
  const { navigate, brand } = useAdmin();
  const history = list(detail.data, "history");
  const event = (statuses: string[]) =>
    [...history].reverse().find((row) => statuses.includes(row.status));
  const current =
    ticket.status === "awaiting_acceptance"
      ? "offered"
      : ["initiated", "draft"].includes(ticket.status)
        ? "accepted"
        : ticket.status === "in_progress"
          ? "working"
          : ["completed", "pending_review"].includes(ticket.status)
            ? "vendorReview"
            : "submitted";
  const steps = [
    ["offered", "Offered", event(["awaiting_acceptance"])],
    ["accepted", "Accepted", event(["initiated"])],
    ["working", "In Progress", event(["in_progress"])],
    [
      "vendorReview",
      "Completed, in Vendor Review",
      event(["completed", "pending_review"]),
    ],
    ["submitted", "Submitted to Partner", event(["submitted"])],
  ] as const;
  const when = (at: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(at)
      ? new Date(`${at}T12:00:00`).toLocaleDateString()
      : new Date(at).toLocaleString();
  const approvals = list(detail.data, "approvals");
  const money = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Number(ticket.paidAmount || 0));
  return (
    <View style={styles.detail}>
      {detail.error && (
        <Notice kind="error">
          Unable to load ticket journey.{" "}
          <VwinPill onPress={() => void detail.reload()}>Retry</VwinPill>
        </Notice>
      )}
      {steps.map(([key, title, row]) => (
        <View key={key} style={styles.step}>
          <Icon
            name={row ? "check" : "circle"}
            size={18}
            color={
              row || (!ticket.paid && !ticket.approvedAt && key === current)
                ? brand.primary
                : "#b9b9b9"
            }
          />
          <View style={styles.ticketCopy}>
            <Text style={styles.stepTitle}>{title}</Text>
            <Text style={styles.muted}>
              {row
                ? `${when(row.at)} · ${row.actor || "System"}`
                : detail.data && !detail.loading
                  ? "No recorded event"
                  : "Awaiting completion"}
            </Text>
          </View>
        </View>
      ))}
      {approvals.length ? (
        approvals.map((row) => (
          <View key={row.order} style={styles.step}>
            <Icon
              name={row.decision === "approved" ? "check" : "clock"}
              size={18}
              color={row.decision === "approved" ? brand.primary : "#b9b9b9"}
            />
            <View style={styles.ticketCopy}>
              <Text style={styles.stepTitle}>Partner Verification</Text>
              <Text style={styles.muted}>{row.approver}</Text>
              <Text style={styles.muted}>
                {row.decision || "Awaiting completion"}
                {row.at ? ` · ${when(row.at)}` : ""}
              </Text>
              {!!row.comment && <Text style={styles.muted}>{row.comment}</Text>}
            </View>
          </View>
        ))
      ) : (
        <View style={styles.step}>
          <Icon name="circle" size={18} color="#b9b9b9" />
          <View style={styles.ticketCopy}>
            <Text style={styles.stepTitle}>Partner Verification</Text>
            <Text style={styles.muted}>
              {detail.data && !detail.loading
                ? "No separate partner verification recorded"
                : "Awaiting completion"}
            </Text>
          </View>
        </View>
      )}
      <View style={styles.step}>
        <Icon
          name={ticket.approvedAt ? "check" : "clock"}
          size={18}
          color={ticket.approvedAt ? brand.primary : "#b9b9b9"}
        />
        <View style={styles.ticketCopy}>
          <Text style={styles.stepTitle}>Partner Approval</Text>
          <Text style={styles.muted}>
            {ticket.approvedAt ? when(ticket.approvedAt) : "Awaiting completion"}
          </Text>
        </View>
      </View>
      <View style={styles.step}>
        <Icon
          name={ticket.paid ? "check" : "circle"}
          size={18}
          color={ticket.paid ? brand.primary : "#b9b9b9"}
        />
        <View style={styles.ticketCopy}>
          <Text style={styles.stepTitle}>Paid</Text>
          <Text style={styles.muted}>
            {ticket.paid || Number(ticket.paidAmount) > 0
              ? `${money} · ${ticket.paid ? "Paid" : "Partially paid · balance still open"}`
              : "Awaiting completion"}
          </Text>
        </View>
      </View>
      {!!ticket.kickbackReason && (
        <Text style={styles.kickback}>Kicked back: {ticket.kickbackReason}</Text>
      )}
      <Text style={styles.body}>
        Assigned to:{" "}
        {detail.data ? detail.data.assignedTo || "Unassigned" : "—"}
      </Text>
      {list(detail.data, "invoices").map((invoice) => (
        <View key={invoice.id} style={styles.invoice}>
          <VwinPill onPress={() => navigate(`/invoices/${invoice.id}`)}>
            {`Invoice ${invoice.number}`}
          </VwinPill>
          <Text style={styles.muted}>
            Received {moneyOf(invoice.paidAmount)} · Balance due{" "}
            {moneyOf(invoice.balanceDue)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function moneyOf(value: unknown) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Number(value) || 0);
}

const styles = StyleSheet.create({
  locations: {
    marginLeft: "auto",
    color: "#ececec",
    fontSize: 14,
    lineHeight: 20,
    textAlign: "right",
  },
  count: {
    color: "#ececec",
    fontSize: 14,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  openHeading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  openTitle: {
    color: "#ececec",
    fontSize: 17,
    fontWeight: "600",
    lineHeight: 22,
  },
  category: { borderTopWidth: 1, borderTopColor: "#555" },
  summary: {
    height: 32,
    minHeight: 32,
    paddingVertical: 0,
    paddingHorizontal: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  summaryLabel: {
    flex: 1,
    minWidth: 0,
    color: "#ececec",
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
  },
  more: { fontSize: 12, fontWeight: "600" },
  chevronOpen: { transform: [{ rotate: "90deg" }] },
  ticket: {
    borderWidth: 2,
    borderRadius: 10,
    marginBottom: 8,
    minWidth: 0,
  },
  ticketHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingRight: 12,
  },
  openTicket: { flexShrink: 0, marginTop: 12 },
  ticketToggle: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 12,
  },
  ticketCopy: { flex: 1, minWidth: 0 },
  ticketTitle: { color: "#ececec", fontSize: 14, fontWeight: "700" },
  partner: { marginTop: 6, color: "#c5c5c5", fontSize: 12, lineHeight: 18 },
  status: { fontWeight: "600" },
  detail: { paddingHorizontal: 12, paddingBottom: 12, gap: 8 },
  step: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  stepTitle: { color: "#ececec", fontSize: 14, fontWeight: "600" },
  muted: { color: "#c5c5c5", fontSize: 12, lineHeight: 18 },
  body: { color: "#ececec", fontSize: 14, lineHeight: 20 },
  kickback: {
    color: "#fca5a5",
    borderLeftWidth: 3,
    borderLeftColor: "#ef4444",
    padding: 8,
  },
  invoice: { borderTopWidth: 1, borderTopColor: "#555", paddingTop: 8, gap: 4 },
});
