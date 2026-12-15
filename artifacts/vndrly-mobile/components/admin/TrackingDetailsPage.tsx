import React, { useEffect, useMemo, useState } from "react";
import { Feather } from "@expo/vector-icons";
import { Image, Linking, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { formatTicketTrackingNumber } from "@workspace/db/format";
import { computeTicketTaxPreview } from "@workspace/db/ticket-tax-preview";
import AskVPttButton from "@/components/AskVPttButton";
import GateWebPage from "@/components/GateWebPage";
import SphereBackButton from "@/components/SphereBackButton";
import TicketStatusStepper from "@/components/TicketStatusStepper";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import { apiFetch, getApiBase } from "@/lib/api";
import { buildTicketProofPacket } from "@/lib/proof-packet";
import { pageBack } from "@/lib/page-back";
import { pageSideInset } from "@/lib/screen-insets";
import { buildGpsTimelineCsv } from "../../../vndrly/src/lib/gps-timeline-csv";

type Ticket = {
  id: number;
  status: string;
  lifecycleState?: string | null;
  siteName?: string | null;
  siteLocationId?: number | null;
  partnerName?: string | null;
  partnerLogoUrl?: string | null;
  vendorName?: string | null;
  vendorId?: number | null;
  vendorLogoUrl?: string | null;
  workTypeName?: string | null;
  workTypeCategory?: string | null;
  effectiveTaxTreatment?: string | null;
  afe?: string | null;
  createdByName?: string | null;
  closedByName?: string | null;
  fieldEmployeeName?: string | null;
  fieldEmployeeId?: number | null;
  description?: string | null;
  kickbackReason?: string | null;
  scheduledStartAt?: string | null;
  updatedAt?: string;
  viewerCanFinalizeLabor?: boolean;
  viewerCanDisperseFunds?: boolean;
  paymentDispersedAt?: string | null;
  paymentMethod?: string | null;
  paymentReference?: string | null;
  paymentDispersedByName?: string | null;
  paymentNote?: string | null;
};
type Line = { id: number; type: string; description: string; quantity: string; unitPrice: string };
type Person = { id: number; firstName: string; lastName: string; userId?: number | null; isActive?: boolean; vendorId?: number };
type Visit = {
  finished?: boolean;
  roadDistance?: { miles?: number | null; originName?: string | null; reason?: string | null };
  totals?: { peopleCount?: number; onSiteCount?: number; totalOnSiteMinutes?: number };
  people?: { key: string; employeeId: number; employeeName: string; role: string }[];
  route?: { latitude: number; longitude: number; recordedAt: string }[];
};
type Comment = { id: number; content: string; authorName?: string | null; createdAt: string; attachments?: string[] | null };
type Transition = {
  id: number;
  fromStatus?: string | null;
  toStatus?: string | null;
  reason?: string | null;
  displayReason?: string | null;
  actorName?: string | null;
  actorRole?: string | null;
  createdAt?: string;
  fromVendorName?: string | null;
  toVendorName?: string | null;
};
type Site = { state?: string | null; taxJurisdictionLabel?: string | null; combinedTaxRate?: string | number | null; merchandiseTaxRate?: string | number | null };

const KINDS = ["created", "invite_sent", "accepted", "denied", "reinvited", "cancelled", "reactivated", "reopened", "other"] as const;
const ROLES = ["admin", "partner", "vendor", "field_employee", "system"] as const;
const LIFECYCLE: Record<string, string> = {
  pending_arrival: "pending arrival",
  en_route: "en route",
  on_location: "on location",
  on_site: "on site",
  off_site: "off site",
  completed: "completed",
};

function money(value: number) {
  return `$${value.toFixed(2)}`;
}
function siteLabel(ticket: Ticket) {
  return ticket.partnerName?.startsWith("Warwick") && ticket.siteName && !ticket.siteName.startsWith("Warwick")
    ? `Warwick ${ticket.siteName}`
    : ticket.siteName || "-";
}
function auditKind(entry: Transition): (typeof KINDS)[number] | "payment_reversed" {
  const reason = entry.displayReason ?? entry.reason ?? "";
  if (entry.fromStatus == null && entry.toStatus === "awaiting_acceptance") return "invite_sent";
  if (entry.fromStatus == null) return "created";
  if (entry.toStatus === "awaiting_acceptance") return "reinvited";
  if (entry.fromStatus === "awaiting_acceptance" && entry.toStatus === "initiated") return "accepted";
  if (entry.fromStatus === "awaiting_acceptance" && entry.toStatus === "denied") return "denied";
  if (entry.toStatus === "cancelled") return "cancelled";
  if (entry.fromStatus === "cancelled") return "reactivated";
  if (entry.fromStatus === "funds_dispersed" && entry.toStatus === "approved" && reason.startsWith("Reversed:")) return "payment_reversed";
  if (entry.fromStatus === "submitted" || entry.fromStatus === "approved" || entry.fromStatus === "funds_dispersed") return "reopened";
  return "other";
}

export default function TrackingDetailsPage({ ticketId }: { ticketId: number }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const es = i18n.language?.startsWith("es");
  const brand = useBrand();
  const { user } = useAuth();
  const role = user?.role ?? "";
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [missing, setMissing] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [notes, setNotes] = useState<{ content?: string | null; attachments?: string[] | null }[]>([]);
  const [visit, setVisit] = useState<Visit | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [transitions, setTransitions] = useState<Transition[]>([]);
  const [site, setSite] = useState<Site | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [editing, setEditing] = useState(true);
  const [employeeId, setEmployeeId] = useState("none");
  const [description, setDescription] = useState("");
  const [lineType, setLineType] = useState("labor");
  const [lineDesc, setLineDesc] = useState("");
  const [lineQty, setLineQty] = useState("");
  const [linePrice, setLinePrice] = useState("");
  const [note, setNote] = useState("");
  const [uploading, setUploading] = useState(false);
  const [logError, setLogError] = useState("");
  const [freezeReview, setFreezeReview] = useState(false);
  const [freezeMessage, setFreezeMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [popup, setPopup] = useState<null | "employee" | "schedule" | "cancel" | "deny" | "kick" | "unlock" | "disperse" | "kind" | "actor" | "lineType">(null);
  const [denyReason, setDenyReason] = useState("");
  const [kickReason, setKickReason] = useState("");
  const [unlockReason, setUnlockReason] = useState("");
  const [kinds, setKinds] = useState<string[]>([]);
  const [actors, setActors] = useState<string[]>([]);
  const [scheduleStart, setScheduleStart] = useState("");
  const [scheduleHours, setScheduleHours] = useState("");
  const [scheduleCrew, setScheduleCrew] = useState<number[]>([]);
  const [scheduleForeman, setScheduleForeman] = useState("");
  const [scheduleError, setScheduleError] = useState("");
  const [disperseMethod, setDisperseMethod] = useState("etf");
  const [disperseRef, setDisperseRef] = useState("");
  const [disperseNote, setDisperseNote] = useState("");

  async function load() {
    const ticketRequest = apiFetch<Ticket>(`/api/tickets/${ticketId}`);
    const lineRequest = apiFetch<Line[]>(`/api/tickets/${ticketId}/line-items`).catch(() => [] as Line[]);
    const noteRequest = apiFetch<{ content?: string | null; attachments?: string[] | null }[]>(`/api/tickets/${ticketId}/note-logs`).catch(() => []);
    const visitRequest = apiFetch<Visit>(`/api/tickets/${ticketId}/site-visit-summary`).catch(() => null);
    const commentRequest = apiFetch<Comment[]>(`/api/tickets/${ticketId}/comments`).catch(() => [] as Comment[]);
    const transitionRequest = apiFetch<Transition[]>(`/api/tickets/${ticketId}/transitions`).catch(() => [] as Transition[]);
    try {
      const next = await ticketRequest;
      setTicket(next);
      setMissing(false);
      setEmployeeId(next.fieldEmployeeId ? String(next.fieldEmployeeId) : "none");
      setDescription(next.description ?? "");
      if (next.siteLocationId) void apiFetch<Site>(`/api/site-locations/${next.siteLocationId}`).then(setSite).catch(() => setSite(null));
      if (next.vendorId) void apiFetch<Person[]>(`/api/field-employees?vendorId=${next.vendorId}`).then((roster) => setPeople((roster ?? []).filter((person) => person.isActive !== false && person.vendorId === next.vendorId))).catch(() => setPeople([]));
    } catch {
      setMissing(true);
    }
    const [lineRows, noteRows, visitRow, commentRows, transitionRows] = await Promise.all([lineRequest, noteRequest, visitRequest, commentRequest, transitionRequest]);
    setLines(lineRows ?? []);
    setNotes(noteRows ?? []);
    setVisit(visitRow);
    setComments(commentRows ?? []);
    setTransitions(transitionRows ?? []);
  }
  useEffect(() => { void load(); }, [ticketId]);

  const canEdit = !!ticket && ticket.status !== "approved" && ticket.status !== "cancelled";
  const canEditDetails = canEdit && role !== "partner" && role !== "admin";
  const canAddLines = canEdit && role !== "admin" && role !== "partner";
  const showEmployeeSelect = editing && canEdit && (role === "admin" || role === "vendor");
  const taxRate = site?.combinedTaxRate ? Number(site.combinedTaxRate) : site?.merchandiseTaxRate ? Number(site.merchandiseTaxRate) : 0;
  const tax = useMemo(() => computeTicketTaxPreview({
    lineItems: lines.map((line) => ({ type: line.type, quantity: line.quantity, unitPrice: line.unitPrice })),
    combinedTaxRate: Number.isFinite(taxRate) ? taxRate : 0,
    state: site?.state ?? null,
    jurisdictionLabel: site?.taxJurisdictionLabel ?? null,
    workTypeCategory: ticket?.workTypeCategory ?? null,
    effectiveTaxTreatment: (["exempt_labor", "taxable_repair_service", "taxable_all"] as const).find((item) => item === ticket?.effectiveTaxTreatment) ?? null,
  }), [lines, taxRate, site?.state, site?.taxJurisdictionLabel, ticket?.workTypeCategory, ticket?.effectiveTaxTreatment]);
  const proof = useMemo(() => ticket ? buildTicketProofPacket(ticket, lines, notes) : null, [ticket, lines, notes]);
  const shownTransitions = transitions.filter((entry) => {
    const kind = auditKind(entry);
    if (kinds.length && !kinds.includes(kind)) return false;
    if (actors.length && !actors.includes(entry.actorRole || "system")) return false;
    return true;
  });
  const gatekeeping = ["gatekeeping", "site security"].includes(ticket?.workTypeName?.trim().toLowerCase() ?? "");
  const employeeLabel = gatekeeping
    ? t("ticketDetail.gateEmployee", { defaultValue: "Gate Employee:" })
    : t("ticketDetail.fieldEmployee", { defaultValue: "Field Employee:" });

  async function attachLogFile() {
    setLogError("");
    setUploading(true);
    try {
      const file = await pickLogFile();
      if (!file) return;
      const granted = await apiFetch<{ uploadURL: string; objectPath: string }>("/api/storage/uploads/request-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: file.name, size: file.blob.size, contentType: file.type }),
      });
      const putUrl = /^https?:\/\//i.test(granted.uploadURL) ? granted.uploadURL : `${getApiBase().replace(/\/$/, "")}${granted.uploadURL.startsWith("/") ? "" : "/"}${granted.uploadURL}`;
      const uploaded = await fetch(putUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file.blob });
      if (!uploaded.ok) throw new Error("upload");
      await apiFetch("/api/storage/uploads/finalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objectURL: granted.uploadURL, visibility: "private" }),
      });
      if (!ticket) return;
      await post(`/api/tickets/${ticket.id}/comments`, { content: "", attachments: [`/api/storage${granted.objectPath}#file=${encodeURIComponent(file.name)}`] });
    } catch {
      setLogError(es ? "No se pudo adjuntar el archivo" : "Couldn't upload the file");
    } finally {
      setUploading(false);
    }
  }
  async function sendNote() {
    if (!ticket || !note.trim()) return;
    await post(`/api/tickets/${ticket.id}/comments`, { content: note.trim(), attachments: [] });
    setNote("");
  }

  async function post(path: string, body?: unknown) {
    setBusy(path);
    try {
      await apiFetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      setPopup(null);
      await load();
    } finally {
      setBusy("");
    }
  }

  if (!ticket) return (
    <View style={page}>
      <View style={header}>
        <SphereBackButton size={40} onPress={() => pageBack()} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" style={title}>Ticket# {formatTicketTrackingNumber(ticketId)}</Text>
          <Text style={muted}>{missing ? t("ticketDetail.trackingNotFound", { defaultValue: "Tracking number not found" }) : ""}</Text>
        </View>
        <AskVPttButton logo testID="ticket-detail-askv" />
      </View>
      {!missing ? <ScrollView contentContainerStyle={{ paddingHorizontal: pageSideInset(16), paddingBottom: 28, gap: 16 }}>
        <View style={[card, { borderColor: brand.primary }]}><View style={cardHead}><Heading icon="check-circle" color={brand.primary}>{es ? "Estado del ticket" : "Ticket status"}</Heading></View></View>
        <View style={[card, { borderColor: brand.primary }]}><View style={cardHead}><Heading icon="file-text" color={brand.primary}>{es ? "Detalles" : "Details"}</Heading></View></View>
        <View style={[card, { borderColor: brand.primary }]}><View style={cardHead}><Heading icon="message-square" color={brand.primary}>{t("comments.log", { defaultValue: "Log" })}</Heading></View></View>
        <View style={[card, { borderColor: brand.primary }]}><View style={cardHead}><Heading icon="clock" color={brand.primary}>{t("ticketDetail.auditTrail", { defaultValue: "Audit Trail" })}</Heading></View></View>
        <View style={[card, { borderColor: brand.primary }]}><View style={cardHead}><Heading icon="settings" color={brand.primary}>{t("ticketDetail.actions", { defaultValue: "Actions" })}</Heading></View></View>
      </ScrollView> : null}
    </View>
  );

  const headline = (entry: Transition) => {
    const kind = auditKind(entry);
    if (kind === "created") return t("ticketDetail.auditCreated", { defaultValue: "Ticket created" });
    if (kind === "invite_sent") return t("ticketDetail.auditInviteSent", { defaultValue: "Invite sent to vendor" });
    if (kind === "accepted") return t("ticketDetail.auditInviteAccepted", { defaultValue: "Vendor accepted invite" });
    if (kind === "denied") return t("ticketDetail.auditInviteDenied", { defaultValue: "Vendor denied invite" });
    if (kind === "reinvited" && entry.fromVendorName && entry.toVendorName) return t("ticketDetail.auditReinvitedFromTo", { defaultValue: `Reassigned from ${entry.fromVendorName} to ${entry.toVendorName}`, from: entry.fromVendorName, to: entry.toVendorName });
    if (kind === "reinvited") return t("ticketDetail.auditReinvited", { defaultValue: "Reassigned to a different vendor" });
    if (kind === "cancelled") return t("ticketDetail.auditCancelled", { defaultValue: "Ticket cancelled" });
    if (kind === "reactivated") return t("ticketDetail.auditReactivated", { defaultValue: "Ticket reactivated" });
    if (kind === "payment_reversed") return t("ticketDetail.auditPaymentReversed", { defaultValue: "Payment reversed" });
    if (kind === "reopened") return t("ticketDetail.auditReopened", { defaultValue: `Reopened from ${entry.fromStatus}`, status: entry.fromStatus });
    return t("ticketDetail.auditTransition", { defaultValue: `Status changed from ${entry.fromStatus ?? "—"} to ${entry.toStatus ?? "—"}`, from: entry.fromStatus ?? "—", to: entry.toStatus ?? "—" });
  };

  return (
    <View style={page}>
      <View style={header}>
        <SphereBackButton size={40} onPress={() => pageBack()} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={inline}>
            <Text accessibilityRole="header" style={title}>Ticket# {formatTicketTrackingNumber(ticket.id)}</Text>
            <Text style={live}>{t("liveConnection.live", { defaultValue: "Live" })}</Text>
          </View>
          <Text style={muted}>{siteLabel(ticket)} - {ticket.workTypeName}</Text>
        </View>
        <AskVPttButton logo testID="ticket-detail-askv" />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: pageSideInset(16), paddingBottom: 28, gap: 16 }}>
        <View style={[card, { borderColor: brand.primary }]}>
          <View style={cardHead}>
            <Heading icon="check-circle" color={brand.primary}>{es ? "Estado del ticket" : "Ticket status"}</Heading>
            {ticket.viewerCanFinalizeLabor ? (
              <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => freezeReview ? void post(`/api/tickets/${ticket.id}/close`, { operationId: crypto.randomUUID(), expectedUpdatedAt: ticket.updatedAt }) : setFreezeReview(true)}>
                <Text style={miniText}>{freezeReview ? (es ? "Confirmar congelación" : "Confirm freeze") : (es ? "Congelar ticket para revisión" : "Freeze ticket for review")}</Text>
              </Pressable>
            ) : null}
          </View>
          {!!freezeMessage && <Text style={muted}>{freezeMessage}</Text>}
          <TicketStatusStepper status={ticket.status} />
          {ticket.lifecycleState ? (
            <Text style={[muted, { textAlign: "center", marginTop: 12 }]}>
              {t("ticketDetail.fieldLifecycle", { defaultValue: "Field phase" })}: {LIFECYCLE[ticket.lifecycleState] ?? ticket.lifecycleState.replace(/_/g, " ")}
            </Text>
          ) : null}
        </View>

        <View style={[card, { borderColor: brand.primary }]}>
          <View style={cardHead}>
            <Heading icon="clipboard" color={brand.primary}>{t("ticketDetail.trackingDetails", { defaultValue: "Tracking Details" })}</Heading>
            {canEdit && (role === "admin" || role === "vendor" || role === "field_employee") && (
              <Pressable testID="button-schedule-ticket" style={[mini, { borderColor: brand.primary }]} onPress={() => { setScheduleError(""); setPopup("schedule"); void apiFetch<{ scheduledStartAt?: string | null; scheduledDurationMinutes?: number | null; crew?: { employeeId: number }[]; foremanUserId?: number | null }>(`/api/tickets/${ticket.id}/schedule`).then((row) => { setScheduleStart(row.scheduledStartAt ? row.scheduledStartAt.slice(0, 16) : ""); setScheduleHours(row.scheduledDurationMinutes ? String(row.scheduledDurationMinutes / 60) : ""); setScheduleCrew((row.crew ?? []).map((member) => member.employeeId)); setScheduleForeman(row.foremanUserId ? String(row.foremanUserId) : ""); }).catch(() => undefined); }}>
                <Text style={miniText}>{ticket.scheduledStartAt ? t("scheduleTicket.scheduled", { defaultValue: "Scheduled" }) : t("scheduleTicket.button", { defaultValue: "Schedule" })}</Text>
              </Pressable>
            )}
          </View>
          <View style={grid}>
            <Fact label={t("ticketDetail.site", { defaultValue: "Site:" })} value={siteLabel(ticket)} />
            <Fact label={t("ticketDetail.partner", { defaultValue: "Partner:" })} value={ticket.partnerLogoUrl ? undefined : ticket.partnerName || "-"} logo={ticket.partnerLogoUrl} />
            <Fact label={t("ticketDetail.vendor", { defaultValue: "Vendor:" })} value={ticket.vendorLogoUrl ? undefined : ticket.vendorName || "-"} logo={ticket.vendorLogoUrl} />
            <Fact label={t("ticketDetail.workType", { defaultValue: "Work Type:" })} value={ticket.workTypeName || "-"} extra={ticket.afe || undefined} />
            <Fact label={t("ticketDetail.initiatedBy", { defaultValue: "Initiated by:" })} value={ticket.createdByName || "-"} />
            <Fact label={t("ticketDetail.closedBy", { defaultValue: "Closed by:" })} value={ticket.closedByName || "-"} />
            <View style={{ width: "100%" }}>
              <Text style={muted}>{employeeLabel}</Text>
              {showEmployeeSelect ? (
                <Pressable style={field} onPress={() => setPopup("employee")}>
                  <Text style={body}>{people.find((person) => String(person.id) === employeeId) ? `${people.find((person) => String(person.id) === employeeId)?.firstName} ${people.find((person) => String(person.id) === employeeId)?.lastName}` : t("tickets.unassigned", { defaultValue: "Unassigned" })}</Text>
                </Pressable>
              ) : <Text style={value}>{ticket.fieldEmployeeName || "-"}</Text>}
            </View>
          </View>
          <Text style={[muted, { marginTop: 12 }]}>{t("ticketDetail.description", { defaultValue: "Description:" })}</Text>
          {editing && canEditDetails ? (
            <TextInput value={description} onChangeText={setDescription} placeholder={t("ticketDetail.enterDescription", { defaultValue: "Enter description..." })} placeholderTextColor="#b3b3b3" multiline style={[field, { minHeight: 60 }]} />
          ) : <Text style={[body, { marginTop: 4 }]}>{ticket.description || "-"}</Text>}
          {!!ticket.kickbackReason && (
            <View style={kickBox}>
              <Text style={kickTitle}>{t("ticketDetail.kickbackReason", { defaultValue: "Kickback Reason" })}</Text>
              <Text style={body}>{ticket.kickbackReason}</Text>
            </View>
          )}
        </View>

        <View style={[card, { borderColor: brand.primary }]}>
          <View style={cardHead}>
            <Heading icon="map-pin" color={brand.primary}>{t("ticketDetail.siteVisitSummary.title", { defaultValue: "Site visit summary" })}</Heading>
            <Pressable style={[mini, { borderColor: brand.primary }]} disabled={!visit?.route?.length} onPress={() => downloadCsv(`${formatTicketTrackingNumber(ticket.id)}-gps-timeline.csv`, buildGpsTimelineCsv((visit?.route ?? []).filter((point) => Number.isFinite(point.latitude) && Number.isFinite(point.longitude))))}>
              <Text style={miniText}>{t("ticketDetail.gpsTimelineExport", { defaultValue: "Export CSV" })}</Text>
            </Pressable>
          </View>
          <View style={stats}>
            <Fact label={visit?.finished ? (es ? "Personas en el ticket" : "People on ticket") : t("ticketDetail.siteVisitSummary.onSiteCount", { defaultValue: "On site" })} value={String(visit?.finished ? visit?.totals?.peopleCount ?? 0 : visit?.totals?.onSiteCount ?? 0)} />
            <Fact label={es ? "Tiempo combinado en sitio" : "Combined time on site"} value={fmtMinutes(visit?.totals?.totalOnSiteMinutes ?? null, es)} />
            <Fact label={es ? "Millas por carretera al sitio" : "Road miles to ticket site"} value={visit?.roadDistance?.miles != null ? `${visit.roadDistance.miles} mi` : undefined} extra={visit?.roadDistance?.originName || undefined} />
          </View>
          <View style={mapFrame}><GateWebPage path={`/tickets/${ticket.id}`} /></View>
          <Text style={[value, { marginTop: 12 }]}>{es ? "Personas en este ticket" : "People on this ticket"}</Text>
          {(visit?.people ?? []).length === 0 ? <Text style={muted}>{t("ticketDetail.siteVisitSummary.noPeople", { defaultValue: "No check-ins recorded for this ticket yet." })}</Text> : (visit?.people ?? []).map((person) => (
            <Text key={person.key} style={body}>{person.employeeName} · {person.role === "lead" ? t("ticketDetail.siteVisitSummary.lead", { defaultValue: "Lead" }) : t("ticketDetail.siteVisitSummary.crew", { defaultValue: "Crew" })}</Text>
          ))}
        </View>

        {proof && (
          <View testID="ticket-proof-packet-card" style={[card, { borderColor: brand.primary }]}>
            <Heading icon="shield" color={brand.primary}>{role === "field_employee" ? "Field Proof Packet" : t("ticketDetail.proofPacketTitle", { defaultValue: "Proof-to-Pay Packet" })}</Heading>
            <Text style={proofMuted}>{proof.status === "complete" ? t("ticketDetail.proofPacketComplete", { defaultValue: "Core evidence is captured for ticket review, invoice defense, and payment history." }) : t("ticketDetail.proofPacketNeedsAttention", { defaultValue: "Evidence is still missing before this ticket is fully defensible." })}</Text>
            <Text style={proof.status === "complete" ? proofDone : proofCount}>{proof.completedCount} of {proof.totalCount} complete</Text>
            <View style={{ gap: 16 }}>
              {proof.sections.map((section) => (
                <View key={section.id}>
                  <View style={proofTitleRow}>
                    <Feather name={section.complete ? "check-circle" : "circle"} size={16} color={section.complete ? "#48cf85" : "#aeb2b7"} />
                    <Text style={section.complete ? proofDone : proofTitlePending}>{section.label}</Text>
                  </View>
                  <Text style={section.complete ? proofDetailDone : proofDetailPending}>{section.detail}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {ticket.paymentDispersedAt ? (
          <View style={[card, { borderColor: brand.primary }]}>
            <Heading icon="dollar-sign" color={brand.primary}>{t("ticketDetail.paymentDetails", { defaultValue: "Payment Details" })}</Heading>
            <Text style={body}>{t("ticketDetail.disperseFundsMethod", { defaultValue: "Payment method" })}: {ticket.paymentMethod === "etf" ? t("ticketDetail.disperseFundsMethodEtf", { defaultValue: "ETF / Wire" }) : ticket.paymentMethod === "check" ? t("ticketDetail.disperseFundsMethodCheck", { defaultValue: "Check" }) : ticket.paymentMethod === "other" ? t("ticketDetail.disperseFundsMethodOther", { defaultValue: "Other" }) : "—"}</Text>
            {!!ticket.paymentReference && <Text style={body}>{t("ticketDetail.paymentReferenceLabel", { defaultValue: "Reference" })}: {ticket.paymentReference}</Text>}
            <Text style={body}>{t("ticketDetail.paymentDispersedOn", { defaultValue: "Dispersed on" })}: {new Date(ticket.paymentDispersedAt).toLocaleString()}</Text>
            {!!ticket.paymentDispersedByName && <Text style={body}>{t("ticketDetail.paymentDispersedBy", { defaultValue: "Dispersed by" })}: {ticket.paymentDispersedByName}</Text>}
            {!!ticket.paymentNote && <Text style={body}>{t("ticketDetail.paymentNoteLabel", { defaultValue: "Note" })}: {ticket.paymentNote}</Text>}
          </View>
        ) : null}

        <View style={[card, { borderColor: brand.primary }]}>
          <Heading icon="message-square" color={brand.primary}><Text style={cardTitle}>{t("comments.log", { defaultValue: "Log" })} <Text style={muted}>{comments.length === 1 ? "1 note" : `${comments.length} notes`}</Text></Text></Heading>
          <View>
            <TextInput value={note} onChangeText={setNote} placeholder={t("comments.addNote", { defaultValue: "Add a note…" })} placeholderTextColor="#b3b3b3" multiline style={[logInput, { borderColor: brand.primary }]} />
            <Pressable accessibilityLabel={es ? "Adjuntar foto o documento" : "Attach photo or document"} style={logSideLeft} disabled={uploading} onPress={() => void attachLogFile()}>
              <Feather name="plus" size={20} color={uploading ? "#8d969f" : "#fff"} />
            </Pressable>
            <Pressable accessibilityLabel={t("comments.post", { defaultValue: "Post" })} style={logSideRight} disabled={uploading || !note.trim()} onPress={() => void sendNote()}>
              <Feather name="arrow-up" size={20} color={!note.trim() ? "#8d969f" : "#fff"} />
            </Pressable>
          </View>
          {!!logError && <Text style={warn}>{logError}</Text>}
          {comments.length === 0 ? <Text style={muted}>{t("comments.empty", { defaultValue: "No comments yet. Start the conversation." })}</Text> : comments.map((comment) => (
            <View key={comment.id}>
              <Text style={value}>{comment.authorName || t("comments.unknown", { defaultValue: "Unknown" })}</Text>
              {!!comment.content && <Text style={body}>{comment.content}</Text>}
              {comment.attachments?.map((url) => <Pressable key={url} onPress={() => openAttachment(url)}><Text style={[fileLink, { color: brand.primary }]}>{fileName(url)}</Text></Pressable>)}
            </View>
          ))}
        </View>

        {transitions.length > 0 && (
          <View style={[card, { borderColor: brand.primary }]}>
            <View style={cardHead}>
              <Heading icon="clock" color={brand.primary}><Text style={cardTitle}>{t("ticketDetail.auditTrail", { defaultValue: "Audit Trail" })} <Text style={muted}>({shownTransitions.length === 1 ? "1 entry" : `${shownTransitions.length} entries`})</Text></Text></Heading>
            </View>
            <View style={inline}>
              <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => setPopup("kind")}><Text style={miniText}>{t("ticketDetail.auditFilterKindLabel", { defaultValue: "Kind:" })} {kinds.length ? `(${kinds.length})` : ""} ▾</Text></Pressable>
              <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => setPopup("actor")}><Text style={miniText}>{t("ticketDetail.auditFilterRoleLabel", { defaultValue: "Actor:" })} {actors.length ? `(${actors.length})` : ""} ▾</Text></Pressable>
            </View>
            {shownTransitions.length === 0 ? <Text style={muted}>{t("ticketDetail.auditFilterEmpty", { defaultValue: "No audit trail entries match the current filters." })}</Text> : shownTransitions.map((entry) => (
              <View key={entry.id}><Text style={value}>{headline(entry)}</Text>{!!entry.createdAt && <Text style={muted}>{new Date(entry.createdAt).toLocaleString()}{entry.actorName ? ` · ${entry.actorName}` : ""}</Text>}</View>
            ))}
          </View>
        )}

        <View style={[card, { borderColor: brand.primary }]} testID="ticket-line-items">
          <Heading icon="dollar-sign" color={brand.primary}>{`${t("ticketDetail.partsLabor", { defaultValue: "Parts & Labor" })}${ticket.afe ? `  ${ticket.afe}` : ""}`}</Heading>
          {canAddLines && (
            <View style={{ gap: 8 }}>
              <Text style={muted}>{t("ticketDetail.type", { defaultValue: "Type" })}</Text>
              <Pressable style={field} onPress={() => setPopup("lineType")}><Text style={body}>{lineType === "labor" ? t("ticketDetail.typeLabor", { defaultValue: "Labor" }) : lineType === "part" ? t("ticketDetail.typePart", { defaultValue: "Part" }) : lineType === "equipment" ? t("ticketDetail.typeEquipment", { defaultValue: "Equipment" }) : t("ticketDetail.typeOther", { defaultValue: "Other" })}</Text></Pressable>
              <Text style={muted}>{t("ticketDetail.descriptionShort", { defaultValue: "Description" })}</Text>
              <TextInput value={lineDesc} onChangeText={setLineDesc} placeholder={t("ticketDetail.descriptionPlaceholder", { defaultValue: "Description" })} placeholderTextColor="#b3b3b3" style={field} />
              <Text style={muted}>{t("ticketDetail.qty", { defaultValue: "Qty" })}</Text>
              <TextInput value={lineQty} onChangeText={setLineQty} placeholder="0" placeholderTextColor="#b3b3b3" keyboardType="decimal-pad" style={field} />
              <Text style={muted}>{t("ticketDetail.unitPrice", { defaultValue: "Unit Price" })}</Text>
              <TextInput value={linePrice} onChangeText={setLinePrice} placeholder="0.00" placeholderTextColor="#b3b3b3" keyboardType="decimal-pad" style={field} />
              <Pressable style={[mini, { borderColor: brand.primary, alignSelf: "flex-end" }]} disabled={!lineDesc.trim() || !lineQty || !linePrice} onPress={() => void post(`/api/tickets/${ticket.id}/line-items`, { type: lineType, description: lineDesc.trim(), quantity: lineQty, unitPrice: linePrice }).then(() => { setLineDesc(""); setLineQty(""); setLinePrice(""); })}>
                <Text style={miniText}>{t("ticketDetail.add", { defaultValue: "Add" })}</Text>
              </Pressable>
            </View>
          )}
          {lines.length === 0 ? <Text style={muted}>{t("ticketDetail.noLineItems", { defaultValue: "No line items added yet." })}</Text> : (
            <View>
              <View style={tableHead}><Text style={th}>{t("ticketDetail.type", { defaultValue: "Type" })}</Text><Text style={[th, { flex: 2 }]}>{t("ticketDetail.descriptionShort", { defaultValue: "Description" })}</Text><Text style={th}>{t("ticketDetail.qty", { defaultValue: "Qty" })}</Text><Text style={th}>{t("ticketDetail.unitPrice", { defaultValue: "Unit Price" })}</Text><Text style={th}>{t("ticketDetail.totalCol", { defaultValue: "Total" })}</Text></View>
              {lines.map((line) => (
                <View key={line.id} style={tableHead}>
                  <Text style={[td, { textTransform: "capitalize" }]}>{line.type}</Text>
                  <Text style={[td, { flex: 2 }]}>{line.description}</Text>
                  <Text style={td}>{Number(line.quantity).toFixed(2)}</Text>
                  <Text style={td}>${Number(line.unitPrice).toFixed(2)}</Text>
                  <Text style={td}>{money(Number(line.quantity) * Number(line.unitPrice))}</Text>
                </View>
              ))}
            </View>
          )}
          <Text style={body}>{t("ticketDetail.subtotal", { defaultValue: "Subtotal" })}  {money(tax.subtotal)}</Text>
          <Text style={body}>{t("ticketDetail.taxLabelMerchandise", { defaultValue: `Tax — goods (${site?.taxJurisdictionLabel || site?.state || "—"} — ${(taxRate * 100).toFixed(2)}%)`, label: site?.taxJurisdictionLabel || site?.state || "—", pct: (taxRate * 100).toFixed(2) })}  {money(tax.merchandiseTax)}</Text>
          {tax.laborTax > 0 ? <Text style={body}>{t("ticketDetail.taxLabelLabor", { defaultValue: `Tax — labor (${site?.taxJurisdictionLabel || site?.state || "—"} — ${(taxRate * 100).toFixed(2)}%)`, label: site?.taxJurisdictionLabel || site?.state || "—", pct: (taxRate * 100).toFixed(2) })}  {money(tax.laborTax)}</Text> : tax.laborSubtotal > 0 ? <Text style={body}>{t("ticketDetail.taxLabelLaborExempt", { defaultValue: `Labor (exempt — ${site?.state || "N/A"} field services)`, state: site?.state || "N/A" })}  $0.00</Text> : null}
          <Text style={body}>{t("ticketDetail.taxTotal", { defaultValue: "Tax total" })}  {money(tax.taxAmount)}</Text>
          <Text style={value}>{t("ticketDetail.totalRow", { defaultValue: "Total" })}  {money(tax.grandTotal)}</Text>
        </View>

        <View style={[card, { borderColor: brand.primary }]}>
          <Text style={cardTitle}>{t("ticketDetail.actions", { defaultValue: "Actions" })}</Text>
          <View style={inline}>
            {ticket.status === "awaiting_acceptance" && role === "vendor" && user?.vendorId === ticket.vendorId && (
              <>
                <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => setPopup("deny")}><Text style={miniText}>{t("ticketDetail.denyInvite", { defaultValue: "Deny" })}</Text></Pressable>
                <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => void post(`/api/tickets/${ticket.id}/accept`)}><Text style={miniText}>{t("ticketDetail.acceptInvite", { defaultValue: "Accept" })}</Text></Pressable>
              </>
            )}
            {ticket.status === "submitted" && role === "admin" && (
              <>
                <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => void post(`/api/tickets/${ticket.id}/approve`)}><Text style={miniText}>{t("tickets.approved", { defaultValue: "Approval 1" })}</Text></Pressable>
                <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => setPopup("kick")}><Text style={miniText}>{t("ticketDetail.kickBack", { defaultValue: "Kick Back" })}</Text></Pressable>
              </>
            )}
            {role === "admin" && (ticket.status === "submitted" || ticket.status === "approved") && (
              <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => setPopup("unlock")}><Text style={miniText}>{t("ticketDetail.unlockForEditing", { defaultValue: "Unlock for editing" })}</Text></Pressable>
            )}
            {role === "admin" && ticket.status !== "approved" && ticket.status !== "cancelled" && (
              <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => setPopup("cancel")}><Text style={miniText}>{t("ticketDetail.cancel", { defaultValue: "Cancel" })}</Text></Pressable>
            )}
            {ticket.viewerCanDisperseFunds && (ticket.status === "approved" || ticket.status === "awaiting_payment") && (
              <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => setPopup("disperse")}><Text style={miniText}>{t("tickets.fundsDispersed", { defaultValue: "Approval 3" })}</Text></Pressable>
            )}
            {ticket.siteLocationId ? (
              <Pressable testID="button-safety-report" style={[mini, { borderColor: brand.primary }]} onPress={() => router.push(`/safety-report?siteLocationId=${ticket.siteLocationId}&ticketId=${ticket.id}` as never)}>
                <Text style={miniText}>{t("ticketDetail.safetyReport", { defaultValue: "Safety report" })}</Text>
              </Pressable>
            ) : null}
            <Pressable testID="button-print-ticket" style={[mini, { borderColor: brand.primary, marginLeft: "auto" }]} onPress={() => openTicketPrint(ticket.id)}>
              <Text style={miniText}>{t("ticketDetail.print", { defaultValue: es ? "Imprimir" : "Print" })}</Text>
            </Pressable>
          </View>
        </View>

        <TicketNudgeCard ticketId={ticket.id} status={ticket.status} role={role} brand={brand.primary} />
        <TicketFlagCard ticketId={ticket.id} status={ticket.status} role={role} brand={brand.primary} />
      </ScrollView>

      <Popup title={employeeLabel} open={popup === "employee"} onClose={() => setPopup(null)}>
        <Pressable onPress={() => { setEmployeeId("none"); setPopup(null); }}><Text style={body}>{t("tickets.unassigned", { defaultValue: "Unassigned" })}</Text></Pressable>
        {people.length === 0 ? <Text style={muted}>{t(gatekeeping ? "ticketDetail.noEligibleGateEmployees" : "tickets.noForemenAvailable", { defaultValue: "No active field employees on your vendor." })}</Text> : people.map((person) => (
          <Pressable key={person.id} onPress={() => { setEmployeeId(String(person.id)); setPopup(null); }}><Text style={body}>{person.firstName} {person.lastName}</Text></Pressable>
        ))}
      </Popup>
      <Popup title={t("scheduleTicket.title", { defaultValue: "Schedule Job" })} open={popup === "schedule"} onClose={() => setPopup(null)}>
        <Text style={muted}>{t("scheduleTicket.whenLabel", { defaultValue: "Date & start time" })}</Text>
        <TextInput value={scheduleStart} onChangeText={setScheduleStart} placeholder="YYYY-MM-DDTHH:mm" placeholderTextColor="#b3b3b3" style={field} />
        <Text style={muted}>{t("scheduleTicket.durationLabel", { defaultValue: "Estimated duration (hours)" })}</Text>
        <TextInput value={scheduleHours} onChangeText={setScheduleHours} placeholder={t("scheduleTicket.durationPlaceholder", { defaultValue: "e.g. 4" })} placeholderTextColor="#b3b3b3" keyboardType="decimal-pad" style={field} />
        <Text style={muted}>{t("scheduleTicket.crewLabel", { defaultValue: "Assign crew" })}</Text>
        {people.map((person) => (
          <Pressable key={person.id} onPress={() => setScheduleCrew((current) => current.includes(person.id) ? current.filter((id) => id !== person.id) : [...current, person.id])}>
            <Text style={body}>{scheduleCrew.includes(person.id) ? "☑" : "☐"} {person.firstName} {person.lastName}</Text>
          </Pressable>
        ))}
        <Text style={muted}>{es ? "Capataz" : "Foreman"}</Text>
        <Pressable onPress={() => setScheduleForeman("")}><Text style={body}>{scheduleForeman ? people.find((person) => String(person.userId) === scheduleForeman)?.firstName : t("scheduleTicket.noForeman", { defaultValue: "(no foreman)" })}</Text></Pressable>
        {!!scheduleError && <Text style={warn}>{scheduleError}</Text>}
        <View style={inline}>
          <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => setPopup(null)}><Text style={miniText}>{t("scheduleTicket.cancel", { defaultValue: "Cancel" })}</Text></Pressable>
          <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => {
            if (!scheduleStart) { setScheduleError(t("scheduleTicket.startRequired", { defaultValue: "Pick a date and time first." })); return; }
            void post(`/api/tickets/${ticket.id}/schedule`, { scheduledStartAt: new Date(scheduleStart).toISOString(), scheduledDurationMinutes: Math.round(Number(scheduleHours || 0) * 60), foremanUserId: scheduleForeman ? Number(scheduleForeman) : null, crewEmployeeIds: scheduleCrew, warningKinds: ["1d", "12h"], force: false });
          }}><Text style={miniText}>{busy ? t("scheduleTicket.saving", { defaultValue: "Saving…" }) : t("scheduleTicket.save", { defaultValue: "Save schedule" })}</Text></Pressable>
        </View>
      </Popup>
      <Popup title={t("ticketDetail.cancelJob", { defaultValue: "Cancel Job" })} open={popup === "cancel"} onClose={() => setPopup(null)}>
        <Text style={body}>{t("ticketDetail.cancelJobConfirm", { defaultValue: "You are about to cancel this Job. The job will be soft-deleted and an admin can restore it. Do you wish to continue?" })}</Text>
        <View style={inline}>
          <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => setPopup(null)}><Text style={miniText}>{t("ticketDetail.noGoBack", { defaultValue: "No, Go Back" })}</Text></Pressable>
          <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => void post(`/api/tickets/${ticket.id}/cancel`)}><Text style={miniText}>{t("ticketDetail.yesCancelJob", { defaultValue: "Yes, Cancel Job" })}</Text></Pressable>
        </View>
      </Popup>
      <Popup title={t("ticketDetail.denyInviteTitle", { defaultValue: "Deny invitation" })} open={popup === "deny"} onClose={() => setPopup(null)}>
        <TextInput value={denyReason} onChangeText={setDenyReason} placeholder={t("ticketDetail.denyReasonPlaceholder", { defaultValue: "Reason" })} placeholderTextColor="#b3b3b3" style={field} />
        <Pressable style={[mini, { borderColor: brand.primary }]} disabled={!denyReason.trim()} onPress={() => void post(`/api/tickets/${ticket.id}/deny`, { reason: denyReason.trim() })}><Text style={miniText}>{t("ticketDetail.denyInvite", { defaultValue: "Deny" })}</Text></Pressable>
      </Popup>
      <Popup title={t("ticketDetail.kickBackTracking", { defaultValue: "Kick Back Tracking" })} open={popup === "kick"} onClose={() => setPopup(null)}>
        <TextInput value={kickReason} onChangeText={setKickReason} placeholder={t("ticketDetail.kickbackReasonPlaceholder", { defaultValue: "Reason" })} placeholderTextColor="#b3b3b3" style={field} />
        <Pressable style={[mini, { borderColor: brand.primary }]} disabled={!kickReason.trim()} onPress={() => void post(`/api/tickets/${ticket.id}/kickback`, { reason: kickReason.trim() })}><Text style={miniText}>{t("ticketDetail.kickBackTracking", { defaultValue: "Kick Back Tracking" })}</Text></Pressable>
      </Popup>
      <Popup title={t("ticketDetail.unlockTrackingForEditing", { defaultValue: "Unlock tracking for editing" })} open={popup === "unlock"} onClose={() => setPopup(null)}>
        <Text style={muted}>{t("ticketDetail.unlockReasonHelp", { defaultValue: "Tell the vendor why this ticket is being reopened." })}</Text>
        <TextInput value={unlockReason} onChangeText={(value) => setUnlockReason(value.slice(0, 500))} placeholder={t("ticketDetail.unlockReasonPlaceholder", { defaultValue: "Reason" })} placeholderTextColor="#b3b3b3" multiline style={[field, { minHeight: 70 }]} />
        <Text style={muted}>{unlockReason.length}/500</Text>
        <View style={inline}>
          <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => setPopup(null)}><Text style={miniText}>{t("ticketDetail.cancel", { defaultValue: "Cancel" })}</Text></Pressable>
          <Pressable style={[mini, { borderColor: brand.primary }]} disabled={!unlockReason.trim()} onPress={() => void post(`/api/tickets/${ticket.id}/unlock`, { reason: unlockReason.trim() })}><Text style={miniText}>{t("ticketDetail.unlock", { defaultValue: "Unlock" })}</Text></Pressable>
        </View>
      </Popup>
      <Popup title={t("ticketDetail.disperseFundsTitle", { defaultValue: "Disperse Funds" })} open={popup === "disperse"} onClose={() => setPopup(null)}>
        <Text style={muted}>{t("ticketDetail.disperseFundsHelp", { defaultValue: "Record the payment that closes this ticket. The vendor will be notified once funds are dispersed." })}</Text>
        <Text style={muted}>{t("ticketDetail.disperseFundsMethod", { defaultValue: "Payment method" })}</Text>
        {(["etf", "check", "other"] as const).map((method) => (
          <Pressable key={method} onPress={() => setDisperseMethod(method)}><Text style={body}>{disperseMethod === method ? "●" : "○"} {method === "etf" ? t("ticketDetail.disperseFundsMethodEtf", { defaultValue: "ETF / Wire" }) : method === "check" ? t("ticketDetail.disperseFundsMethodCheck", { defaultValue: "Check" }) : t("ticketDetail.disperseFundsMethodOther", { defaultValue: "Other" })}</Text></Pressable>
        ))}
        <Text style={muted}>{t("ticketDetail.disperseFundsReference", { defaultValue: "Reference / Check #" })}</Text>
        <TextInput value={disperseRef} onChangeText={setDisperseRef} style={field} />
        <Text style={muted}>{t("ticketDetail.disperseFundsNote", { defaultValue: "Note (optional)" })}</Text>
        <TextInput value={disperseNote} onChangeText={setDisperseNote} placeholder={t("ticketDetail.disperseFundsNotePlaceholder", { defaultValue: "Internal note for accounting (optional)." })} placeholderTextColor="#b3b3b3" multiline style={[field, { minHeight: 70 }]} />
        <View style={inline}>
          <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => setPopup(null)}><Text style={miniText}>{t("ticketDetail.cancel", { defaultValue: "Cancel" })}</Text></Pressable>
          <Pressable style={[mini, { borderColor: brand.primary }]} disabled={disperseMethod === "check" && !disperseRef.trim()} onPress={() => void post(`/api/tickets/${ticket.id}/disperse-funds`, { method: disperseMethod, reference: disperseRef.trim(), note: disperseNote.trim() || null })}><Text style={miniText}>{t("ticketDetail.disperseFundsConfirm", { defaultValue: "Disperse Funds" })}</Text></Pressable>
        </View>
      </Popup>
      <Popup title={t("ticketDetail.auditFilterKindLabel", { defaultValue: "Kind:" })} open={popup === "kind"} onClose={() => setPopup(null)}>
        {KINDS.map((kind) => <Pressable key={kind} onPress={() => setKinds((current) => current.includes(kind) ? current.filter((item) => item !== kind) : [...current, kind])}><Text style={body}>{kinds.includes(kind) ? "☑" : "☐"} {t(`ticketDetail.auditFilterKind_${kind}`, { defaultValue: kind.replace(/_/g, " ") })}</Text></Pressable>)}
        <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => setKinds([])}><Text style={miniText}>{t("ticketDetail.auditFilterClear", { defaultValue: "Clear filters" })}</Text></Pressable>
      </Popup>
      <Popup title={t("ticketDetail.auditFilterRoleLabel", { defaultValue: "Actor:" })} open={popup === "actor"} onClose={() => setPopup(null)}>
        {ROLES.map((actor) => <Pressable key={actor} onPress={() => setActors((current) => current.includes(actor) ? current.filter((item) => item !== actor) : [...current, actor])}><Text style={body}>{actors.includes(actor) ? "☑" : "☐"} {t(`ticketDetail.auditRole_${actor}`, { defaultValue: actor.replace(/_/g, " ") })}</Text></Pressable>)}
        <Pressable style={[mini, { borderColor: brand.primary }]} onPress={() => setActors([])}><Text style={miniText}>{t("ticketDetail.auditFilterClear", { defaultValue: "Clear filters" })}</Text></Pressable>
      </Popup>
      <Popup title={t("ticketDetail.type", { defaultValue: "Type" })} open={popup === "lineType"} onClose={() => setPopup(null)}>
        {(["labor", "part", "equipment", "other"] as const).map((type) => <Pressable key={type} onPress={() => { setLineType(type); setPopup(null); }}><Text style={body}>{t(`ticketDetail.type${type[0].toUpperCase()}${type.slice(1)}`, { defaultValue: type })}</Text></Pressable>)}
      </Popup>
    </View>
  );
}

function Fact({ label, value, extra, logo }: { label: string; value?: string; extra?: string; logo?: string | null }) {
  return (
    <View style={{ width: "48%", minWidth: 140 }}>
      <Text style={muted}>{label}</Text>
      {logo ? <Image source={{ uri: logo }} resizeMode="contain" style={{ width: 140, height: 32, marginTop: 4 }} /> : value ? <Text style={valueStyle}>{value}</Text> : null}
      {!!extra && <Text style={valueStyle}>{extra}</Text>}
    </View>
  );
}
function Popup({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={scrim} onPress={onClose}>
        <Pressable style={dialog} onPress={(event) => event.stopPropagation()}>
          <Text style={cardTitle}>{title}</Text>
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
function fmtMinutes(min: number | null, es: boolean) {
  if (min == null) return "—";
  if (min < 60) return es ? `${min} min` : `${min} min`;
  return `${Math.floor(min / 60)}h ${min % 60}m`;
}
const NUDGE_BLOCKED = new Set(["cancelled", "denied", "completed", "funds_dispersed"]);
function nudgeDirections(role: string) {
  if (role === "field_employee") return { up: true, down: false };
  if (role === "vendor" || role === "admin") return { up: true, down: true };
  if (role === "partner") return { up: false, down: true };
  return { up: false, down: false };
}
function TicketNudgeCard({ ticketId, status, role, brand }: { ticketId: number; status: string; role: string; brand: string }) {
  const { t } = useTranslation();
  const directions = nudgeDirections(role);
  const visible = !NUDGE_BLOCKED.has(status) && (directions.up || directions.down);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<"" | "up" | "down">("");
  const [history, setHistory] = useState<{ id: number; direction: string; message: string | null; ticketStatus: string }[]>([]);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!visible) return;
    let current = true;
    void apiFetch<{ id: number; direction: string; message: string | null; ticketStatus: string }[]>(`/api/tickets/${ticketId}/nudges`).then((rows) => { if (current) setHistory(Array.isArray(rows) ? rows : []); }).catch(() => { if (current) setHistory([]); });
    return () => { current = false; };
  }, [ticketId, visible]);
  if (!visible) return null;
  async function send(direction: "up" | "down") {
    setBusy(direction);
    setNotice("");
    try {
      const body = await apiFetch<{ notifiedCount?: number }>(`/api/tickets/${ticketId}/nudge`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ direction, message: message.trim() || undefined }) });
      setMessage("");
      setNotice((body?.notifiedCount ?? 0) > 0 ? t("ticketDetail.nudge.sentBody", { defaultValue: `Notified ${body?.notifiedCount} recipient(s).`, count: body?.notifiedCount ?? 0 }) : t("ticketDetail.nudge.sentBodyShort", { defaultValue: "Your reminder was sent." }));
      const rows = await apiFetch<{ id: number; direction: string; message: string | null; ticketStatus: string }[]>(`/api/tickets/${ticketId}/nudges`).catch(() => []);
      setHistory(Array.isArray(rows) ? rows : []);
    } catch {
      setNotice(t("ticketDetail.nudge.failedBody", { defaultValue: "Please try again." }));
    } finally {
      setBusy("");
    }
  }
  return (
    <View testID="ticket-nudge-panel" style={[card, { borderColor: brand }]}>
      <Heading icon="bell" color={brand}>{t("ticketDetail.nudge.title", { defaultValue: "Workflow nudge" })}</Heading>
      <Text style={muted}>{t("ticketDetail.nudge.subtitle", { defaultValue: "Send a reminder to the next party up or down the chain. Does not change ticket status." })}</Text>
      <TextInput value={message} onChangeText={(value) => setMessage(value.slice(0, 500))} placeholder={t("ticketDetail.nudge.messagePlaceholder", { defaultValue: "Optional note (e.g. waiting on approval)" })} placeholderTextColor="#b3b3b3" multiline style={[field, { minHeight: 60 }]} />
      <View style={inline}>
        {directions.up ? <Pressable style={[mini, { borderColor: brand }]} disabled={busy !== ""} onPress={() => void send("up")}><Text style={miniText}>{busy === "up" ? t("ticketDetail.nudge.sending", { defaultValue: "Sending…" }) : t("ticketDetail.nudge.up", { defaultValue: "Nudge up" })}</Text></Pressable> : null}
        {directions.down ? <Pressable style={[mini, { borderColor: brand }]} disabled={busy !== ""} onPress={() => void send("down")}><Text style={miniText}>{busy === "down" ? t("ticketDetail.nudge.sending", { defaultValue: "Sending…" }) : t("ticketDetail.nudge.down", { defaultValue: "Nudge down" })}</Text></Pressable> : null}
      </View>
      {!!notice && <Text style={muted}>{notice}</Text>}
      {history.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={muted}>{t("ticketDetail.nudge.recent", { defaultValue: "Recent nudges" })}</Text>
          {history.slice(0, 5).map((row) => (
            <Text key={row.id} style={body}>{row.direction === "up" ? t("ticketDetail.nudge.upShort", { defaultValue: "Up" }) : t("ticketDetail.nudge.downShort", { defaultValue: "Down" })}  {row.message || t("ticketDetail.nudge.noMessage", { defaultValue: `Status was ${row.ticketStatus.replace(/_/g, " ")}`, status: row.ticketStatus.replace(/_/g, " ") })}</Text>
          ))}
        </View>
      )}
    </View>
  );
}
const FLAG_TERMINAL = new Set(["cancelled", "denied", "completed", "funds_dispersed"]);
function TicketFlagCard({ ticketId, status, role, brand }: { ticketId: number; status: string; role: string; brand: string }) {
  const { t } = useTranslation();
  const visible = !!role && !FLAG_TERMINAL.has(status) && ["admin", "partner", "vendor", "field_employee"].includes(role);
  const [reason, setReason] = useState("");
  const [flagged, setFlagged] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!visible) return;
    let current = true;
    void apiFetch<{ flagged?: boolean; reason?: string | null }>(`/api/tickets/${ticketId}/flag`).then((body) => {
      if (!current) return;
      setFlagged(!!body?.flagged);
      if (body?.reason) setReason(body.reason);
    }).catch(() => { if (current) setFlagged(false); }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [ticketId, visible]);
  if (!visible) return null;
  async function flag() {
    setBusy(true);
    setNotice("");
    try {
      await apiFetch(`/api/tickets/${ticketId}/flag`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason: reason.trim() || undefined }) });
      setFlagged(true);
      setNotice(t("ticketDetail.flag.flaggedBody", { defaultValue: "The team has been notified." }));
    } catch {
      setNotice(t("common.error", { defaultValue: "Something went wrong." }));
    } finally {
      setBusy(false);
    }
  }
  async function clear() {
    setBusy(true);
    setNotice("");
    try {
      await apiFetch(`/api/tickets/${ticketId}/flag`, { method: "DELETE" });
      setFlagged(false);
      setReason("");
      setNotice(t("ticketDetail.flag.clearedTitle", { defaultValue: "Flag cleared" }));
    } catch {
      setNotice(t("common.error", { defaultValue: "Something went wrong." }));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View testID="ticket-flag-panel" style={[card, { borderColor: brand }]}>
      <Heading icon="flag" color={brand}>{t("ticketDetail.flag.title", { defaultValue: "Flag ticket" })}</Heading>
      <Text style={muted}>{t("ticketDetail.flag.help", { defaultValue: "Flag this job for attention. Everyone on the ticket gets notified." })}</Text>
      {loading ? <Text style={muted}>{t("common.loading", { defaultValue: "Loading…" })}</Text> : flagged ? (
        <>
          {!!reason && <Text style={body}>{t("ticketDetail.flag.reasonLabel", { defaultValue: "Reason" })}: {reason}</Text>}
          <Pressable style={[mini, { borderColor: brand, alignSelf: "flex-start" }]} disabled={busy} onPress={() => void clear()}><Text style={miniText}>{t("ticketDetail.flag.clear", { defaultValue: "Clear flag" })}</Text></Pressable>
        </>
      ) : (
        <>
          <TextInput value={reason} onChangeText={(value) => setReason(value.slice(0, 500))} placeholder={t("ticketDetail.flag.reasonPlaceholder", { defaultValue: "Why flag this job? (optional)" })} placeholderTextColor="#b3b3b3" multiline style={[field, { minHeight: 60 }]} />
          <Pressable style={[mini, { borderColor: brand, alignSelf: "flex-start" }]} disabled={busy} onPress={() => void flag()}><Text style={miniText}>{t("ticketDetail.flag.submit", { defaultValue: "Flag job" })}</Text></Pressable>
        </>
      )}
      {!!notice && <Text style={muted}>{notice}</Text>}
    </View>
  );
}
function openAttachment(url: string) {
  const absolute = /^https?:\/\//i.test(url) ? url : `${getApiBase().replace(/\/$/, "")}${url.startsWith("/") ? "" : "/"}${url}`;
  if (Platform.OS === "web" && typeof window !== "undefined") window.open(absolute, "_blank", "noopener,noreferrer");
  else void Linking.openURL(absolute);
}
function openTicketPrint(id: number) {
  const local = Platform.OS === "web" && typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
  const url = `${local ? "http://localhost:5173" : "https://vndrly.ai"}/print-ticket/${id}`;
  if (Platform.OS === "web" && typeof window !== "undefined") window.open(url, "_blank", "noopener,noreferrer");
  else void Linking.openURL(url);
}
function Heading({ icon, color, children }: { icon: React.ComponentProps<typeof Feather>["name"]; color: string; children: React.ReactNode }) {
  return (
    <View style={titleRow}>
      <Feather name={icon} size={20} color={color} />
      {typeof children === "string" ? <Text style={cardTitle}>{children}</Text> : children}
    </View>
  );
}
function fileName(url: string) {
  try {
    return decodeURIComponent(url.includes("#file=") ? url.split("#file=")[1] : url.split(/[?#]/)[0].split("/").pop() ?? "Attachment");
  } catch {
    return "Attachment";
  }
}
const LOG_FILE_TYPES = "image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf";
async function pickLogFile(): Promise<{ name: string; type: string; blob: Blob } | null> {
  if (Platform.OS === "web" && typeof document !== "undefined") {
    const file = await new Promise<File | null>((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = LOG_FILE_TYPES;
      input.onchange = () => resolve(input.files?.[0] ?? null);
      input.addEventListener("cancel", () => resolve(null));
      input.click();
    });
    return file ? { name: file.name, type: file.type || "application/octet-stream", blob: file } : null;
  }
  const { File } = await import("expo-file-system");
  const picked = await File.pickFileAsync(undefined, LOG_FILE_TYPES);
  const single = (Array.isArray(picked) ? picked[0] : picked) as { uri: string; name?: string; type?: string } | undefined;
  if (!single) return null;
  const blob = await fetch(single.uri).then((response) => response.blob());
  return { name: single.name || "attachment", type: single.type || blob.type || "application/octet-stream", blob };
}
function downloadCsv(name: string, csv: string) {
  if (Platform.OS === "web" && typeof document !== "undefined") {
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  }
}

const page = { flex: 1, backgroundColor: "#3a3d42" } as const;
const header = { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: pageSideInset(16), paddingTop: 12, paddingBottom: 8 } as const;
const title = { color: "#ececec", fontSize: 18, lineHeight: 24, fontWeight: "700" } as const;
const card = { backgroundColor: "#242426", borderWidth: 1, borderColor: "#0fb0c7", borderRadius: 14, padding: 16, gap: 10 } as const;
const cardHead = { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" } as const;
const titleRow = { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 } as const;
const cardTitle = { color: "#ececec", fontSize: 16, lineHeight: 22, fontWeight: "600" } as const;
const muted = { color: "#b3b3b3", fontSize: 13, lineHeight: 18 } as const;
const body = { color: "#ececec", fontSize: 14, lineHeight: 20 } as const;
const value = { color: "#ececec", fontSize: 14, lineHeight: 20, fontWeight: "600" } as const;
const valueStyle = value;
const grid = { flexDirection: "row", flexWrap: "wrap", gap: 12 } as const;
const inline = { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" } as const;
const field = { backgroundColor: "#303034", borderWidth: 1, borderColor: "#5b5b60", borderRadius: 8, color: "#ececec", paddingHorizontal: 10, paddingVertical: 8, minHeight: 36 } as const;
const mini = { backgroundColor: "transparent", borderWidth: 1, borderColor: "#0fb0c7", borderRadius: 8, minHeight: 32, paddingHorizontal: 10, alignItems: "center", justifyContent: "center" } as const;
const miniText = { color: "#ececec", fontSize: 12, lineHeight: 16 } as const;
const live = { color: "#ececec", fontSize: 11, borderWidth: 1, borderColor: "#0fb0c7", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 } as const;
const mapFrame = { height: 420, width: "100%", borderRadius: 12, overflow: "hidden", backgroundColor: "#242426" } as const;
const stats = { flexDirection: "row", flexWrap: "wrap", gap: 12 } as const;
const proofMuted = { color: "#bfc3c9", fontSize: 14, lineHeight: 20 } as const;
const proofCount = { color: "#fff", fontSize: 14, fontWeight: "600" } as const;
const proofDone = { color: "#48cf85", fontSize: 14, lineHeight: 20, fontWeight: "600" } as const;
const proofTitlePending = { color: "#aeb2b7", fontSize: 14, lineHeight: 20, fontWeight: "600" } as const;
const proofDetailPending = { color: "#aeb2b7", fontSize: 12, lineHeight: 18, marginLeft: 24, marginTop: 4 } as const;
const proofDetailDone = { color: "#fff", fontSize: 12, lineHeight: 18, marginLeft: 24, marginTop: 4 } as const;
const proofTitleRow = { flexDirection: "row", alignItems: "center", gap: 8 } as const;
const fileLink = { color: "#0fb0c7", fontSize: 13, lineHeight: 18, textDecorationLine: "underline" } as const;
const logInput = { minHeight: 70, borderWidth: 1, borderRadius: 8, backgroundColor: "#303034", color: "#ececec", paddingLeft: 48, paddingRight: 48, paddingVertical: 12, textAlignVertical: "top" } as const;
const logSideLeft = { position: "absolute", left: 4, top: 0, bottom: 0, width: 40, alignItems: "center", justifyContent: "center" } as const;
const logSideRight = { position: "absolute", right: 4, top: 0, bottom: 0, width: 40, alignItems: "center", justifyContent: "center" } as const;
const tableHead = { flexDirection: "row", gap: 6, paddingVertical: 6 } as const;
const th = { flex: 1, color: "#b3b3b3", fontSize: 12, fontWeight: "600" } as const;
const td = { flex: 1, color: "#ececec", fontSize: 13 } as const;
const kickBox = { marginTop: 12, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: "#6b7280", backgroundColor: "#4b5563", gap: 4 } as const;
const kickTitle = { color: "#fbbf24", fontSize: 14, fontWeight: "600" } as const;
const scrim = { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", padding: 16 } as const;
const dialog = { backgroundColor: "#242426", borderWidth: 1, borderColor: "#0fb0c7", borderRadius: 14, padding: 16, gap: 10, maxHeight: "80%" } as const;
const warn = { color: "#ffb0ad", fontSize: 13 } as const;
