import { CommsUnreadIcon } from "./comms-unread-icon";
import { ModalDismissButton } from "../modal-dismiss-button";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Flame, Forklift, Receipt, Route, Users, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useSearch } from "wouter";
import { BrandedSelect, WorkHubMiniCardButton } from "@/components/work-hub/chrome";
import { TicketNudgePanel } from "@/components/ticket-nudge-panel";
import { LinkedCredentialRenewal, SampleCredentialRenewal, type SampleRenewal } from "./credential-renewal-notification";
import { getGetTicketQueryKey, useGetTicket } from "@workspace/api-client-react";
import { isNudgeAllowedForStatus, nudgeDirectionsForRole, ticketIdFromNotificationLink } from "@workspace/ticket-nudge-ui";
import { useAuth } from "@/hooks/use-auth";
import {
  effectiveNotificationCategory,
  NOTIFICATION_CATEGORY_IDS,
} from "@/lib/notification-categories";
import { notificationsApi, type NotificationRow } from "@/lib/notifications-api";
import { formatCallTime } from "./calls";
import { HotlistNotificationDetails } from "./hotlist-notification";
import { sampleCommentTicket } from "./sample-ticket-comment";
import { VisitorNotificationDetail, demoVisitRecord } from "./visitor-notification-detail";
import SafetyNotificationDetail from "./safety-notification-detail";

const categoryIds = NOTIFICATION_CATEGORY_IDS.filter(category => category !== "all");
const completedTicketPreviewId = -1;
const approvedTicketPreviewId = -2;
const credentialRenewalPreviewId = -4;
const ticketCommentPreviewId = -7;
const visitorPreviewId = -8;
const completedTicketPreviewNumber = sampleCommentTicket.number;
const kickbackPreviewId = -5;
const kickbackPreviewNumber = "DEMO-H2S-015";
const kickbackPreviewTitle = `Ticket ${kickbackPreviewNumber} · H2S service ticket`;
const originalCrewSize = 2;
const originalHoursPerTechnician = 24;
const originalLaborHours = originalCrewSize * originalHoursPerTechnician;
const sampleAfe = sampleCommentTicket.afe;
const sampleTicketFacts = [
  ["Partner", "Mesa Field Energy"],
  ["Service company", "Basin Standby Services"],
  ["Site", "Mesa Field, Pad 12"],
  ["Work performed", "H2S monitoring and standby"],
  ["Service window", "Nov 30, 7 AM to Dec 1, 2026, 7 AM"],
];
const sampleCharges = [
  { id: "labor", label: "Technician labor", quantity: originalLaborHours, unit: "labor hours", rateCents: 9500 },
  { id: "monitor", label: "Monitoring equipment", quantity: 24, unit: "equipment hours", rateCents: 2500, pieces: 1, rentalHours: 24 },
  { id: "mileage", label: "Mileage", quantity: 72, unit: "miles", rateCents: 75 },
  { id: "per-diem", label: "Per diem", quantity: 2, unit: "technicians", rateCents: 6500 },
];
type SampleCharge = (typeof sampleCharges)[number] & { technicians?: number; hoursPerTechnician?: number };
type KickbackAmendments = { crewSize: number; afe: string; charges: SampleCharge[]; monitorRemoved: boolean };
type KickbackSubmission = KickbackAmendments & { submittedAt: string };
type KickbackPayment = KickbackAmendments & { paidAt: string };
type LaborDraft = { id: string; technicians: string; hours: string; rate: string };
type VariableChargeKind = "mileage" | "per-diem";
type ChargeDraft = { id: string; kind: VariableChargeKind; quantity: string; rate: string };
const variableChargeIndexes = { mileage: 2, "per-diem": 3 };
type EquipmentDraft = { id: string; label: string; pieces: string; hours: string; rate: string };
const rentalCategories = [
  "Aerial lifts and cherry pickers",
  "Cranes and rigging",
  "Forklifts and telehandlers",
  "Skid steers and earthmoving",
  "Flatbeds and trailers",
  "Gas detection and monitoring",
  "Pressure testing and instruments",
  "Pumps and fluid handling",
  "Tanks and containment",
  "Generators and light towers",
  "Air compressors",
  "Well control and flowback",
  "Safety and site support",
  "Other",
];
const sampleTotalCents = sampleCharges.reduce((total, charge) => total + charge.quantity * charge.rateCents, 0);
const sampleMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const sampleTotal = sampleMoney.format(sampleTotalCents / 100);
const sampleUnpaidStatus = "Partner approved · Ready for billing";
const samplePaidStatus = "Paid in preview";
const sampleCancelledStatus = "Cancelled unpaid";

function createPreviewNotifications(): NotificationRow[] {
  const examples = [
    {
      id: completedTicketPreviewId,
      category: "tickets",
      title: `Ticket ${completedTicketPreviewNumber} · H2S service ticket completed`,
      body: `${sampleUnpaidStatus} · ${sampleTotal}`,
      isRead: false,
    },
    { id: approvedTicketPreviewId, category: "tickets", title: "Service ticket approved", body: "The service ticket was approved this morning.", isRead: true },
    { id: -3, category: "hotlist", title: "New Hotlist opportunity", body: "A field service opportunity is open for bids.", isRead: false },
    { id: credentialRenewalPreviewId, category: "compliance", title: "Training renewal due", body: "PEC Basic Orientation is due for renewal next week.", isRead: false },
    { id: kickbackPreviewId, category: "kickbacks", title: `${kickbackPreviewTitle} kicked back`, body: "Correct the labor hours and resubmit", isRead: false },
    {
      id: -6,
      category: "crew",
      title: "Crew assignment updated",
      body: "Crew: Basin Standby Crew\nCrew members: Riley Morgan, Casey Reed\nShift: Morning\nSite: Mesa Field, Pad 12",
      isRead: false,
    },
    {
      id: ticketCommentPreviewId,
      category: "comments",
      title: "New ticket comment",
      body: `From: ${sampleCommentTicket.author}\nComment: ${sampleCommentTicket.comment}`,
      link: `/tickets/${sampleCommentTicket.slug}`,
      isRead: false,
    },
    {
      id: visitorPreviewId,
      category: "visitor",
      title: "Visitor checked in",
      body: "First name: Taylor\nLast name: Brooks\nCompany: Mesa Supply Demo\nPlate: DEMO-418\nPlate issuing state: Texas\nVisit purpose: Delivery\nGate: Mesa Field north gate",
      isRead: false,
    },
    { id: -9, category: "system", title: "Scheduled maintenance", body: "A maintenance window is scheduled for tonight.", isRead: false },
    { id: -10, category: "safety", title: "Safety incident reported", body: "The site supervisor logged a slip incident and secured the walkway at Pad 12.", isRead: false },
  ];
  const now = Date.now();
  return examples.map((example, index) => ({
    link: null,
    ...example,
    userId: 0,
    type: "preview",
    dedupeKey: null,
    createdAt: new Date(now - (index + 1) * 15 * 60_000).toISOString(),
  }));
}

function totalLaborHours(charges: SampleCharge[]) {
  return Number(charges.reduce((total, charge) => total + (charge.unit === "labor hours" ? charge.quantity : 0), 0).toFixed(2));
}

function CommentTicketReference({ ticketId, href }: { ticketId: number; href: string }) {
  const ticket = useGetTicket(ticketId, { query: { queryKey: getGetTicketQueryKey(ticketId), retry: false } });
  return (
    <div>
      <Link className="hub-comment-ticket-link" href={href}>Ticket #{String(ticketId).padStart(4, "0")}</Link>
      {ticket.data?.afe && <p>AFE {ticket.data.afe}</p>}
    </div>
  );
}

function TicketCommentReply({ ticketId, onCancel }: { ticketId: number | null; onCancel: () => void }) {
  const [reply, setReply] = useState("");
  const queryClient = useQueryClient();
  const replyId = useId();
  const send = useMutation({
    mutationFn: async (content: string) => {
      if (ticketId === null) return;
      const base = import.meta.env.BASE_URL.replace(/\/$/, "");
      const response = await fetch(`${base}/api/tickets/${ticketId}/comments`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (!response.ok) throw new Error("Could not send the reply.");
    },
    onSuccess: () => {
      setReply("");
      if (ticketId !== null) void queryClient.invalidateQueries({ queryKey: ["comments", "ticket", ticketId] });
    },
  });
  if (send.isSuccess) return <p role="status">{ticketId === null ? "Sample reply saved" : "Reply sent"}</p>;
  return (
    <form className="hub-ticket-comment-reply" onSubmit={(event) => {
      event.preventDefault();
      if (reply.trim() && !send.isPending) send.mutate(reply.trim());
    }}>
      <label htmlFor={replyId}>Reply to ticket comment</label>
      <textarea id={replyId} value={reply} onChange={(event) => setReply(event.target.value)} rows={3} />
      {send.error && <p role="alert">{send.error.message}</p>}
      <div className="hub-ticket-notification-actions">
        <WorkHubMiniCardButton type="submit" disabled={send.isPending || !reply.trim()}>Send reply</WorkHubMiniCardButton>
        <WorkHubMiniCardButton onClick={onCancel} disabled={send.isPending}>Cancel reply</WorkHubMiniCardButton>
      </div>
    </form>
  );
}

function readArchivedCommentIds(key: string | null): number[] {
  try {
    const value: unknown = key ? JSON.parse(localStorage.getItem(key) ?? "[]") : [];
    return Array.isArray(value) ? value.filter((id): id is number => Number.isSafeInteger(id) && id > 0) : [];
  } catch {
    return [];
  }
}

function SampleTicketFactSheet({ approvedAt, paidAt, cancelledAt, kickback = false, charges = sampleCharges, crewSize = originalCrewSize,
  resubmitted = false, afeValue = sampleAfe, renderCharge, chargePopup, monitorRemoved = false, removeCharge, addLabor, addEquipment, addMileage, addPerDiem,
}: {
  approvedAt?: string;
  paidAt?: string | null;
  cancelledAt?: string | null;
  kickback?: boolean;
  charges?: SampleCharge[];
  crewSize?: number;
  resubmitted?: boolean;
  afeValue?: ReactNode;
  renderCharge?: (index: number, value: string) => ReactNode;
  chargePopup?: { index: number; content: ReactNode };
  monitorRemoved?: boolean;
  removeCharge?: (charge: SampleCharge) => void;
  addLabor?: () => void;
  addEquipment?: () => void;
  addMileage?: () => void;
  addPerDiem?: () => void;
}) {
  const billedTotal = sampleMoney.format(charges.reduce((total, charge) => total + Math.round(charge.quantity * charge.rateCents), 0) / 100);
  const crewLabor = `${crewSize} ${crewSize === 1 ? "technician" : "technicians"} · ${totalLaborHours(charges)} labor hours`;
  const equipmentCount = charges.reduce((count, charge) => count + (charge.pieces ?? 0), 0);
  const monitor = charges.find((charge) => charge.id === "monitor");
  const equipment = equipmentCount === 1 && monitor?.pieces === 1
    ? `1 monitoring unit · ${monitor.rentalHours} hours`
    : `${equipmentCount} ${equipmentCount === 1 ? "piece" : "pieces"} of equipment`;
  const laborCount = charges.filter((charge) => charge.unit === "labor hours").length;
  return (
    <section className="hub-ticket-fact-sheet" aria-label="Sample field fact sheet">
      <h3>Sample field fact sheet</h3>
      <dl>
        <div><dt>Service ticket</dt><dd className="hub-ticket-fact-number">{kickback ? kickbackPreviewNumber : completedTicketPreviewNumber}</dd></div>
        <div><dt>AFE</dt><dd className="hub-ticket-fact-number">{afeValue}</dd></div>
        {sampleTicketFacts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        <div><dt>Crew labor</dt><dd className={kickback && !resubmitted ? "hub-kickback-title" : undefined}>{crewLabor}</dd></div>
        <div><dt>Equipment</dt><dd className={kickback && !resubmitted ? "hub-kickback-title" : undefined}>{equipment}</dd></div>
        <div><dt>Supporting records</dt><dd>Shift log and equipment check</dd></div>
        <div><dt>Field sign-off</dt><dd>Completed by site supervisor</dd></div>
        <div><dt>Partner approval</dt><dd>{!kickback ? "Approved for billing" : resubmitted ? "Awaiting partner review" : "Returned for correction"}</dd></div>
        {approvedAt && <div><dt>Approved at</dt><dd><time dateTime={approvedAt}>{formatCallTime(approvedAt)}</time></dd></div>}
      </dl>
      <p>The crew verified monitor readiness, recorded readings throughout the shift, and handed off the site at 7 AM.</p>
      <table className="hub-ticket-charges" aria-label="Sample billing breakdown">
        <thead>
          <tr>
            <th scope="col">Charge</th>
            <th scope="col">Quantity × rate</th>
            <th scope="col">Amount</th>
          </tr>
        </thead>
        <tbody>
          {addLabor && <tr><td colSpan={3}><WorkHubMiniCardButton onClick={addLabor}>Add labor</WorkHubMiniCardButton></td></tr>}
          {charges.map((charge, index) => {
            if (monitorRemoved && charge.id === "monitor") return null;
            const quantity = charge.technicians != null && laborCount > 1
              ? `${charge.technicians} ${charge.technicians === 1 ? "tech" : "techs"} × ${charge.hoursPerTechnician} hr`
              : charge.pieces == null ? `${charge.quantity} ${charge.unit}` : `${charge.pieces} × ${charge.rentalHours} hr`;
            const quantityAndRate = `${quantity} × ${sampleMoney.format(charge.rateCents / 100)}`;
            const quantityDisplay = renderCharge?.(index, quantityAndRate) ?? quantityAndRate;
            return (
              <tr key={charge.id}>
                <th scope="row">{charge.label}</th>
                <td>
                  {removeCharge ? (
                    <div className="hub-ticket-removable-charge">
                      {quantityDisplay}
                      <button type="button" className="hub-kickback-remove-charge" aria-label={`Remove ${charge.label}`}
                        onClick={() => removeCharge(charge)}><X aria-hidden="true" /></button>
                    </div>
                  ) : quantityDisplay}
                  {chargePopup?.index === index && chargePopup.content}
                </td>
                <td>{sampleMoney.format(Math.round(charge.quantity * charge.rateCents) / 100)}</td>
              </tr>
            );
          })}
          {addEquipment && <tr><td colSpan={3}><WorkHubMiniCardButton onClick={addEquipment}>Add equipment</WorkHubMiniCardButton></td></tr>}
          {addMileage && <tr><td colSpan={3}><WorkHubMiniCardButton onClick={addMileage}>Add mileage</WorkHubMiniCardButton></td></tr>}
          {addPerDiem && <tr><td colSpan={3}><WorkHubMiniCardButton onClick={addPerDiem}>Add per diem</WorkHubMiniCardButton></td></tr>}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total billed</th>
            <td aria-live="polite">
              {paidAt && <time className="hub-ticket-total" data-paid="true" dateTime={paidAt}>{formatCallTime(paidAt)}</time>}
              {cancelledAt && <time className="hub-ticket-total" data-cancelled="true" dateTime={cancelledAt}>{formatCallTime(cancelledAt)}</time>}
            </td>
            <td className="hub-ticket-total" data-paid={!!paidAt}>{billedTotal}</td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

function readSampleQuantity(value: string, cents = false) {
  const validFormat = /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value);
  const amount = Number(value);
  if (!validFormat || !Number.isSafeInteger(Math.round(amount * 100))) return null;
  return cents ? Math.round(amount * 100) : amount;
}

function ConfirmUnpaidCancellation({ onConfirm, onBack, discardDraft = false }: {
  onConfirm: () => void;
  onBack: () => void;
  discardDraft?: boolean;
}) {
  return (
    <div className="hub-ticket-fact-sheet" role="group" aria-label="Confirm unpaid cancellation">
      <p>End approval and payment tracking for this sample ticket? Its fact sheet and history will remain available.
        {discardDraft && " Unsubmitted edits will be discarded."}</p>
      <div className="hub-ticket-notification-actions">
        <WorkHubMiniCardButton onClick={onConfirm}>Confirm cancellation</WorkHubMiniCardButton>
        <WorkHubMiniCardButton onClick={onBack}>Keep ticket active</WorkHubMiniCardButton>
      </div>
    </div>
  );
}

function KickbackTicketPreview({ submission, onResubmit, payment, onMarkPaid, cancelledAt, onCancel, onArchive, markRead, close }: {
  submission: KickbackSubmission | null;
  onResubmit: (amendments: KickbackAmendments) => void;
  payment: KickbackPayment | null;
  onMarkPaid: (amendments: KickbackAmendments) => void;
  cancelledAt: string | null;
  onCancel: () => void;
  onArchive: () => void;
  markRead: ReactNode;
  close: ReactNode;
}) {
  const finalized = !!payment || !!cancelledAt;
  const amendable = !submission && !finalized;
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [laborDrafts, setLaborDrafts] = useState<LaborDraft[]>([{
    id: "labor", technicians: String(originalCrewSize), hours: String(originalHoursPerTechnician),
    rate: (sampleCharges[0].rateCents / 100).toFixed(2),
  }]);
  const [billing, setBilling] = useState(() => sampleCharges.map((charge) => ({
    quantity: String(charge.rentalHours ?? charge.quantity), rate: (charge.rateCents / 100).toFixed(2),
  })));
  const [afe, setAfe] = useState(submission?.afe ?? sampleAfe);
  const [editingAfe, setEditingAfe] = useState(false);
  const [editingLabor, setEditingLabor] = useState<string | null>(null);
  const nextLaborNumber = useRef(2);
  const [monitorPieces, setMonitorPieces] = useState("1");
  const [monitorRemoved, setMonitorRemoved] = useState(submission?.monitorRemoved ?? false);
  const [mileageRemoved, setMileageRemoved] = useState(false);
  const [perDiemRemoved, setPerDiemRemoved] = useState(false);
  const [editingEquipment, setEditingEquipment] = useState<string | null>(null);
  const [equipmentDrafts, setEquipmentDrafts] = useState<EquipmentDraft[]>([]);
  const nextEquipmentNumber = useRef(1);
  const [editingCharge, setEditingCharge] = useState<string | null>(null);
  const [extraChargeDrafts, setExtraChargeDrafts] = useState<ChargeDraft[]>([]);
  const nextChargeNumber = useRef({ mileage: 2, "per-diem": 2 });
  const laborEditorId = useId();
  const equipmentEditorId = useId();
  const chargeEditorId = useId();
  const laborEntries = laborDrafts.map((entry) => ({
    id: entry.id, technicians: readSampleQuantity(entry.technicians),
    hours: readSampleQuantity(entry.hours), rateCents: readSampleQuantity(entry.rate, true),
  }));
  const laborCharges = laborEntries.map((entry) => {
    const technicians = entry.technicians ?? 0;
    const hoursPerTechnician = entry.hours ?? 0;
    return {
      ...sampleCharges[0], id: entry.id, label: entry.id === "labor" ? sampleCharges[0].label : `Technician labor ${entry.id.slice("labor-".length)}`,
      quantity: Number((technicians * hoursPerTechnician).toFixed(2)), rateCents: entry.rateCents ?? 0,
      technicians, hoursPerTechnician,
    };
  });
  const crewSize = laborCharges.reduce((total, charge) => total + charge.technicians, 0);
  const updatedAfe = afe.trim();
  const parsedMonitorPieces = readSampleQuantity(monitorPieces);
  const monitorHours = readSampleQuantity(billing[1].quantity);
  const quantities = billing.map((entry, index) => index === 1
    ? monitorRemoved ? 0 : parsedMonitorPieces != null && monitorHours != null ? parsedMonitorPieces * monitorHours : null
    : readSampleQuantity(entry.quantity));
  const rates = billing.map((entry, index) => index === 1 && monitorRemoved ? 0 : readSampleQuantity(entry.rate, true));
  const monitorCharge = {
    ...sampleCharges[1], quantity: quantities[1] ?? sampleCharges[1].quantity, rateCents: rates[1] ?? sampleCharges[1].rateCents,
    pieces: monitorRemoved ? 0 : parsedMonitorPieces ?? 1, rentalHours: monitorHours ?? 24,
  };
  const rentalCharges = equipmentDrafts.map((entry) => ({
    id: entry.id, label: entry.label.trim(), unit: "equipment hours",
    pieces: readSampleQuantity(entry.pieces), rentalHours: readSampleQuantity(entry.hours), rateCents: readSampleQuantity(entry.rate, true),
  }));
  const extraCharges = extraChargeDrafts.map((entry) => {
    const original = sampleCharges[variableChargeIndexes[entry.kind]];
    return {
      kind: entry.kind, id: entry.id, label: `${original.label} ${entry.id.slice(entry.kind.length + 1)}`,
      unit: original.unit, quantity: readSampleQuantity(entry.quantity), rateCents: readSampleQuantity(entry.rate, true),
    };
  });
  const chargeRemoved = (index: number) => (index === 2 && mileageRemoved) || (index === 3 && perDiemRemoved);
  const charges: SampleCharge[] = [...laborCharges, monitorCharge, ...rentalCharges.map((charge, index) => ({
    ...charge, label: charge.label || `Equipment rental ${index + 2}`,
    pieces: charge.pieces ?? 0, rentalHours: charge.rentalHours ?? 0,
    quantity: (charge.pieces ?? 0) * (charge.rentalHours ?? 0), rateCents: charge.rateCents ?? 0,
  })), ...sampleCharges.slice(2).flatMap((charge, offset) => {
    const index = offset + 2;
    const added = extraCharges.filter((entry) => entry.kind === charge.id).map(({ id, label, unit, quantity, rateCents }) => ({
      id, label, unit, quantity: quantity ?? 0, rateCents: rateCents ?? 0,
    }));
    if (chargeRemoved(index)) return added;
    return [{ ...charge, quantity: quantities[index] ?? charge.quantity, rateCents: rates[index] ?? charge.rateCents }, ...added];
  })];
  const totalCents = charges.reduce((sum, charge) => sum + Math.round(charge.quantity * charge.rateCents), 0);
  const changed = updatedAfe !== sampleAfe || crewSize !== originalCrewSize || laborCharges.length !== 1 || mileageRemoved || perDiemRemoved ||
    charges.some((charge) => {
      const original = sampleCharges.find((entry) => entry.id === charge.id);
      return !original || charge.quantity !== original.quantity || charge.rateCents !== original.rateCents ||
        charge.pieces !== original.pieces || charge.rentalHours !== original.rentalHours;
    });
  const validDraft = !!updatedAfe &&
    laborEntries.every((entry) => entry.technicians != null && entry.technicians > 0 && Number.isInteger(entry.technicians) &&
      entry.hours != null && entry.rateCents != null) &&
    quantities.every((value, index) => value != null || chargeRemoved(index)) &&
    rates.every((value, index) => value != null || chargeRemoved(index)) &&
    (monitorRemoved || (parsedMonitorPieces != null && parsedMonitorPieces > 0 && Number.isInteger(parsedMonitorPieces))) &&
    rentalCharges.every((charge) => !!charge.label && charge.pieces != null && charge.pieces > 0 &&
      Number.isInteger(charge.pieces) && charge.rentalHours != null && charge.rateCents != null) &&
    extraCharges.every((charge) => charge.quantity != null && charge.rateCents != null) &&
    Number.isSafeInteger(totalCents);
  const amendments = { crewSize, afe: updatedAfe, charges, monitorRemoved };
  const savedFactSheet = payment ?? submission;
  const updateBilling = (index: number, field: "quantity" | "rate", value: string) => {
    setBilling((entries) => entries.map((entry, entryIndex) => entryIndex === index ? { ...entry, [field]: value } : entry));
  };
  const selectedLabor = laborDrafts.find((entry) => entry.id === editingLabor);
  const updateLabor = (id: string, field: "technicians" | "hours" | "rate", value: string) => {
    setLaborDrafts((entries) => entries.map((entry) => entry.id === id ? { ...entry, [field]: value } : entry));
  };
  const addLabor = () => {
    const id = `labor-${nextLaborNumber.current++}`;
    setLaborDrafts((entries) => [...entries, { id, technicians: "", hours: "", rate: "" }]);
    setEditingEquipment(null);
    setEditingCharge(null);
    setEditingLabor(id);
  };
  const addEquipment = (label = "") => {
    const id = `rental-${nextEquipmentNumber.current++}`;
    setEquipmentDrafts((entries) => [...entries, { id, label, pieces: "", hours: "", rate: "" }]);
    setEditingLabor(null);
    setEditingCharge(null);
    setEditingEquipment(id);
  };
  const updateEquipment = (id: string, field: "label" | "pieces" | "hours" | "rate", value: string) => {
    setEquipmentDrafts((entries) => entries.map((entry) => entry.id === id ? { ...entry, [field]: value } : entry));
  };
  const selectedRental = equipmentDrafts.find((entry) => entry.id === editingEquipment);
  const selectEquipment = (value: string) => {
    if (!value.startsWith("category:")) {
      setEditingEquipment(value);
      return;
    }
    const category = value.slice("category:".length);
    if (!rentalCategories.includes(category)) return;
    const label = category === "Other" ? "" : category;
    if (selectedRental && !selectedRental.label && !selectedRental.pieces && !selectedRental.hours && !selectedRental.rate) {
      updateEquipment(selectedRental.id, "label", label);
    } else {
      addEquipment(label);
    }
  };
  const editingMonitor = editingEquipment === "monitor";
  const openEquipment = (id: string) => {
    setEditingLabor(null);
    setEditingCharge(null);
    setEditingEquipment((current) => current === id ? null : id);
  };
  const removeCharge = (charge: SampleCharge) => {
    if (charge.unit === "miles" || charge.unit === "technicians") {
      if (charge.id === "mileage") setMileageRemoved(true);
      else if (charge.id === "per-diem") setPerDiemRemoved(true);
      else setExtraChargeDrafts((entries) => entries.filter((entry) => entry.id !== charge.id));
      setEditingCharge((current) => current === charge.id ? null : current);
      return;
    }
    if (charge.unit === "labor hours") {
      setLaborDrafts((entries) => entries.filter((entry) => entry.id !== charge.id));
      setEditingLabor((current) => current === charge.id ? null : current);
      return;
    }
    if (charge.id === "monitor") setMonitorRemoved(true);
    else setEquipmentDrafts((entries) => entries.filter((entry) => entry.id !== charge.id));
    setEditingEquipment((current) => current === charge.id ? null : current);
  };
  const extraCharge = extraChargeDrafts.find((entry) => entry.id === editingCharge);
  const chargeKind = extraCharge?.kind ?? (editingCharge === "mileage" ? "mileage" : "per-diem");
  const editingMileage = chargeKind === "mileage";
  const billingIndex = variableChargeIndexes[chargeKind];
  const activeCharge = extraCharge ?? billing[billingIndex];
  const chargeTitle = editingMileage ? "Mileage" : "Per diem";
  const addVariableCharge = (kind: VariableChargeKind) => {
    const id = `${kind}-${nextChargeNumber.current[kind]++}`;
    setExtraChargeDrafts((entries) => [...entries, { id, kind, quantity: "", rate: "" }]);
    setEditingLabor(null);
    setEditingEquipment(null);
    setEditingCharge(id);
  };
  const updateCharge = (field: "quantity" | "rate", value: string) => {
    if (extraCharge) {
      setExtraChargeDrafts((entries) => entries.map((entry) => entry.id === extraCharge.id ? { ...entry, [field]: value } : entry));
    } else {
      updateBilling(billingIndex, field, value);
    }
  };
  const chargeEditor = !submission && editingCharge ? {
    index: charges.findIndex((charge) => charge.id === editingCharge),
    content: (
      <div id={chargeEditorId} className="hub-kickback-charge-popup" role="group" aria-label={`${chargeTitle} editor`}>
        <header className="hub-kickback-popup-header">
          {editingMileage ? <Route aria-hidden="true" /> : <Receipt aria-hidden="true" />}
          <h3>{chargeTitle}</h3>
        </header>
        <fieldset className="hub-kickback-two-fields" aria-label={`${chargeTitle} charge`}>
          <label>{editingMileage ? "Billable miles" : "Per diem quantity"}
            <input autoFocus type="number" min="0" step="0.01" inputMode="decimal" value={activeCharge.quantity}
              onChange={(event) => updateCharge("quantity", event.target.value)} />
          </label>
          <label>{editingMileage ? "Rate (USD/mi)" : "Rate (USD/day)"}
            <input aria-label={`${chargeTitle} rate (USD)`} inputMode="decimal" value={activeCharge.rate}
              onChange={(event) => updateCharge("rate", event.target.value)} />
          </label>
        </fieldset>
        <div className="hub-kickback-popup-actions">
          <WorkHubMiniCardButton onClick={() => addVariableCharge(chargeKind)}>Add another</WorkHubMiniCardButton>
          <WorkHubMiniCardButton onClick={() => {
            setExtraChargeDrafts((entries) => entries.filter((entry) => entry.kind !== chargeKind || entry.quantity || entry.rate));
            setEditingCharge(null);
          }}>Done</WorkHubMiniCardButton>
        </div>
      </div>
    ),
  } : undefined;
  const laborEditor = !submission && selectedLabor ? {
    index: charges.findIndex((charge) => charge.id === selectedLabor.id),
    content: (
      <div id={laborEditorId} className="hub-kickback-charge-popup" role="group" aria-label="Crew labor editor">
        <header className="hub-kickback-popup-header">
          <Users aria-hidden="true" />
          <h3>Crew labor</h3>
        </header>
        <fieldset key={selectedLabor.id} aria-label="Crew labor charges">
          <label>Technicians<input autoFocus type="number" min="1" step="1" inputMode="numeric" value={selectedLabor.technicians}
            onChange={(event) => updateLabor(selectedLabor.id, "technicians", event.target.value)} /></label>
          <label>Hours<input aria-label="Hours per technician" type="number" min="0" step="0.01" inputMode="decimal" value={selectedLabor.hours}
            onChange={(event) => updateLabor(selectedLabor.id, "hours", event.target.value)} /></label>
          <label>Rate (USD/hr)<input aria-label="Labor hourly rate (USD)" inputMode="decimal" value={selectedLabor.rate}
            onChange={(event) => updateLabor(selectedLabor.id, "rate", event.target.value)} /></label>
        </fieldset>
        <div className="hub-kickback-popup-actions">
          <WorkHubMiniCardButton onClick={addLabor}>Add another</WorkHubMiniCardButton>
          <WorkHubMiniCardButton onClick={() => {
            setLaborDrafts((entries) => entries.filter((entry) => entry.id === "labor" || entry.technicians || entry.hours || entry.rate));
            setEditingLabor(null);
          }}>Done</WorkHubMiniCardButton>
        </div>
      </div>
    ),
  } : undefined;
  const equipmentEditor = !submission && editingEquipment ? {
    index: charges.findIndex((charge) => charge.id === editingEquipment),
    content: (
      <div id={equipmentEditorId} className="hub-kickback-charge-popup" role="group" aria-label="Equipment rentals editor">
        <header className="hub-kickback-popup-header">
          <Forklift aria-hidden="true" />
          <h3 id={`${equipmentEditorId}-title`}>Equipment rental</h3>
        </header>
        <BrandedSelect aria-labelledby={`${equipmentEditorId}-title`} className="hub-kickback-equipment-trigger"
          value={editingEquipment} onChange={(event) => selectEquipment(event.target.value)}>
          <optgroup label="On this ticket">
            {!monitorRemoved && <option value="monitor">Monitoring equipment</option>}
            {equipmentDrafts.map((entry, index) => (
              <option key={entry.id} value={entry.id}>{entry.label || `Rental ${index + 2}`}</option>
            ))}
          </optgroup>
          <optgroup label="Add rental by category">
            {rentalCategories.map((category) => <option key={category} value={`category:${category}`}>{category}</option>)}
          </optgroup>
        </BrandedSelect>
        {editingMonitor && (
          <fieldset><legend>Monitoring equipment</legend>
            <label>Pieces<input aria-label="Pieces of equipment" type="number" min="1" step="1" inputMode="numeric" value={monitorPieces}
              onChange={(event) => setMonitorPieces(event.target.value)} /></label>
            <label>Hours<input aria-label="Equipment hours" type="number" min="0" step="0.01" inputMode="decimal" value={billing[1].quantity}
              onChange={(event) => updateBilling(1, "quantity", event.target.value)} /></label>
            <label>Rate (USD/hr)<input aria-label="Equipment hourly rate (USD)" inputMode="decimal" value={billing[1].rate}
              onChange={(event) => updateBilling(1, "rate", event.target.value)} /></label>
          </fieldset>
        )}
        {selectedRental && (
          <fieldset key={selectedRental.id}>
            <legend>Rental {equipmentDrafts.indexOf(selectedRental) + 2}</legend>
            <label className="hub-kickback-equipment-name">Equipment name<input autoFocus value={selectedRental.label}
              onChange={(event) => updateEquipment(selectedRental.id, "label", event.target.value)} /></label>
            <label>Pieces<input aria-label="Pieces of equipment" type="number" min="1" step="1" inputMode="numeric" value={selectedRental.pieces}
              onChange={(event) => updateEquipment(selectedRental.id, "pieces", event.target.value)} /></label>
            <label>Hours<input aria-label="Rental hours" type="number" min="0" step="0.01" inputMode="decimal" value={selectedRental.hours}
              onChange={(event) => updateEquipment(selectedRental.id, "hours", event.target.value)} /></label>
            <label>Rate (USD/hr)<input aria-label="Hourly rate (USD)" inputMode="decimal" value={selectedRental.rate}
              onChange={(event) => updateEquipment(selectedRental.id, "rate", event.target.value)} /></label>
          </fieldset>
        )}
        <div className="hub-kickback-popup-actions">
          <WorkHubMiniCardButton onClick={() => addEquipment()}>Add another</WorkHubMiniCardButton>
          <WorkHubMiniCardButton onClick={() => setEditingEquipment(null)}>Done</WorkHubMiniCardButton>
        </div>
      </div>
    ),
  } : undefined;
  const afeValue = !amendable ? savedFactSheet?.afe ?? sampleAfe : editingAfe ? (
    <input className="hub-kickback-afe-input" aria-label="AFE number" required autoFocus value={afe}
      onChange={(event) => setAfe(event.target.value)} />
  ) : (
    <button className="hub-kickback-field-edit" type="button" aria-label={`Edit AFE number ${afe}`} onClick={() => setEditingAfe(true)}>{afe}</button>
  );

  return (
    <form className="hub-ticket-fact-sheet" onSubmit={(event) => {
      event.preventDefault();
      if (amendable && validDraft && changed) {
        onResubmit(amendments);
      }
    }}>
      {cancelledAt && (
        <section className="hub-ticket-fact-sheet" aria-label="Ticket history">
          <h3>Ticket history</h3>
          <p>{sampleCancelledStatus} · <time dateTime={cancelledAt}>{formatCallTime(cancelledAt)}</time></p>
        </section>
      )}
      <div className="hub-kickback-reason">
        <h3>Kickback reason</h3>
        <p>The field log shows 30 labor hours. The ticket billed 48.{amendable && " Correct the labor hours before resubmitting."}</p>
      </div>
      {submission && (
        <div>
          <h3>Amendment history</h3>
          {totalLaborHours(submission.charges) !== originalLaborHours && (
            <p>Sample ticket preparer changed {originalLaborHours} to {totalLaborHours(submission.charges)} labor hours.</p>
          )}
          {submission.afe !== sampleAfe && <p>Changed AFE from {sampleAfe} to {submission.afe}.</p>}
          {!submission.charges.some((charge) => charge.id === "labor") && <p>Removed Technician labor.</p>}
          {!submission.charges.some((charge) => charge.id === "mileage") && <p>Removed Mileage.</p>}
          {!submission.charges.some((charge) => charge.id === "per-diem") && <p>Removed Per diem.</p>}
          {submission.charges.map((charge) => {
            const original = sampleCharges.find((entry) => entry.id === charge.id);
            if (charge.id === "monitor" && submission.monitorRemoved) return <p key={charge.id}>Removed {charge.label}.</p>;
            if (!original) return <p key={charge.id}>Added {charge.label} · {charge.quantity} {charge.unit === "labor hours" || charge.unit === "equipment hours" ? "hours" : charge.unit} × {sampleMoney.format(charge.rateCents / 100)}.</p>;
            if ((charge.id === "labor" || charge.quantity === original.quantity) && charge.rateCents === original.rateCents &&
              charge.pieces === original.pieces && charge.rentalHours === original.rentalHours) return null;
            if (charge.id === "monitor") return <p key={charge.id}>{charge.label} changed from {original.pieces} × {original.rentalHours} hr × {sampleMoney.format(original.rateCents / 100)} to {charge.pieces} × {charge.rentalHours} hr × {sampleMoney.format(charge.rateCents / 100)}.</p>;
            return <p key={charge.id}>{charge.label} changed from {original.quantity} × {sampleMoney.format(original.rateCents / 100)} to {charge.quantity} × {sampleMoney.format(charge.rateCents / 100)}.</p>;
          })}
          <time dateTime={submission.submittedAt}>{formatCallTime(submission.submittedAt)}</time>
        </div>
      )}
      <SampleTicketFactSheet
        kickback cancelledAt={cancelledAt} paidAt={payment?.paidAt}
        charges={savedFactSheet?.charges ?? (cancelledAt ? sampleCharges : charges)}
        crewSize={savedFactSheet?.crewSize ?? (cancelledAt ? originalCrewSize : crewSize)}
        resubmitted={!!submission} afeValue={afeValue}
        monitorRemoved={savedFactSheet?.monitorRemoved ?? (amendable && monitorRemoved)}
        removeCharge={amendable ? removeCharge : undefined}
        chargePopup={amendable ? laborEditor ?? equipmentEditor ?? chargeEditor : undefined}
        addLabor={amendable && laborDrafts.length === 0 ? addLabor : undefined}
        addEquipment={amendable && monitorRemoved && equipmentDrafts.length === 0 ? () => addEquipment() : undefined}
        addMileage={amendable && mileageRemoved && !extraCharges.some((charge) => charge.kind === "mileage") ? () => addVariableCharge("mileage") : undefined}
        addPerDiem={amendable && perDiemRemoved && !extraCharges.some((charge) => charge.kind === "per-diem") ? () => addVariableCharge("per-diem") : undefined}
        renderCharge={amendable ? (index, value) => {
          const charge = charges[index];
          if (charge.unit === "labor hours") return (
            <button type="button" className="hub-kickback-field-edit" aria-label={`Edit crew labor: ${value}`}
              aria-expanded={editingLabor === charge.id} aria-controls={editingLabor === charge.id ? laborEditorId : undefined}
              onClick={() => {
                setEditingEquipment(null);
                setEditingCharge(null);
                setEditingLabor((open) => open === charge.id ? null : charge.id);
              }}>{value}</button>
          );
          if (charge.pieces != null) return (
            <button type="button" className="hub-kickback-field-edit" aria-label={`Edit ${charge.label}: ${value}`}
              aria-expanded={editingEquipment === charge.id}
              aria-controls={editingEquipment === charge.id ? equipmentEditorId : undefined}
              onClick={() => openEquipment(charge.id)}>{value}</button>
          );
          return (
            <button type="button" className="hub-kickback-field-edit" aria-label={`Edit ${charge.label}: ${value}`}
              aria-expanded={editingCharge === charge.id} aria-controls={editingCharge === charge.id ? chargeEditorId : undefined}
              onClick={() => {
                setEditingLabor(null);
                setEditingEquipment(null);
                setEditingCharge((open) => open === charge.id ? null : charge.id);
              }}>{value}</button>
          );
        } : undefined}
      />
      <div className="hub-ticket-notification-actions" role="group" aria-label="Ticket actions">
        {markRead}
        {amendable && <WorkHubMiniCardButton type="submit" data-tone="blue" disabled={!validDraft || !changed}>Resubmit sample</WorkHubMiniCardButton>}
        {!finalized && (
          <WorkHubMiniCardButton disabled={!submission && !validDraft} onClick={() => onMarkPaid(submission ?? amendments)}>
            Mark as paid
          </WorkHubMiniCardButton>
        )}
        {!finalized && (
          <WorkHubMiniCardButton aria-expanded={confirmCancel} onClick={() => setConfirmCancel((open) => !open)}>
            Cancel unpaid
          </WorkHubMiniCardButton>
        )}
        {finalized && <WorkHubMiniCardButton onClick={onArchive}>Archive</WorkHubMiniCardButton>}
        {close}
      </div>
      {!finalized && confirmCancel && (
        <ConfirmUnpaidCancellation discardDraft={amendable && changed} onBack={() => setConfirmCancel(false)}
          onConfirm={() => {
            setConfirmCancel(false);
            onCancel();
          }} />
      )}
    </form>
  );
}

function TicketNotificationActions({ notification, preview, userRole, markRead, markPaid, cancelUnpaid, cancelled, archive, close }: {
  notification: NotificationRow;
  preview: boolean;
  userRole?: string;
  markRead: ReactNode;
  markPaid?: ReactNode;
  cancelUnpaid?: () => void;
  cancelled?: boolean;
  archive?: ReactNode;
  close: ReactNode;
}) {
  const [nudgeOpen, setNudgeOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const panelId = useId();
  const directions = nudgeDirectionsForRole(userRole);
  const ticketId = preview ? null : ticketIdFromNotificationLink(notification.link);
  const canNudge = directions.up || directions.down;
  const ticket = useGetTicket(ticketId ?? 0, { query: { queryKey: getGetTicketQueryKey(ticketId ?? 0), enabled: canNudge && ticketId != null, retry: false } });
  const status = preview && notification.id === completedTicketPreviewId ? "approved" : ticket.data?.status;
  const showNudge = !cancelled && canNudge && !!status && isNudgeAllowedForStatus(status);
  return (
    <>
      <div className="hub-ticket-notification-actions" role="group" aria-label="Ticket actions">
        {markRead}
        {showNudge && (
          <WorkHubMiniCardButton aria-expanded={nudgeOpen} aria-controls={panelId} onClick={() => setNudgeOpen((open) => !open)}>
            Nudge
          </WorkHubMiniCardButton>
        )}
        {markPaid}
        {cancelUnpaid && (
          <WorkHubMiniCardButton aria-expanded={confirmCancel} onClick={() => setConfirmCancel((open) => !open)}>
            Cancel unpaid
          </WorkHubMiniCardButton>
        )}
        {archive}
        {close}
      </div>
      {cancelUnpaid && confirmCancel && (
        <ConfirmUnpaidCancellation onBack={() => setConfirmCancel(false)} onConfirm={() => {
          setConfirmCancel(false);
          cancelUnpaid();
        }} />
      )}
      {showNudge && nudgeOpen && (
        <div id={panelId} className="hub-ticket-fact-sheet">
          <TicketNudgePanel ticketId={ticketId ?? 0} ticketStatus={status} userRole={userRole} preview={preview} />
        </div>
      )}
    </>
  );
}

export function NotificationTree({ standalone = false, initialSelectedId }: { standalone?: boolean; initialSelectedId?: number }) {
  const Container = standalone ? "section" : "details";
  const Heading = standalone ? "h2" : "summary";
  const { t } = useTranslation();
  const timestampIdPrefix = useId();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const search = useSearch();
  const localPreview = import.meta.env.DEV && initialSelectedId == null && !!user &&
    ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  const previewParameter = new URLSearchParams(search).get("notificationPreview");
  const samplesOnly = localPreview && previewParameter === "1";
  const showSamples = samplesOnly || (localPreview && import.meta.env.MODE !== "test" && previewParameter == null);
  const previewRows = useMemo(createPreviewNotifications, []);
  const [readPreviewIds, setReadPreviewIds] = useState<ReadonlySet<number>>(() => new Set());
  const [sampleTicketArchived, setSampleTicketArchived] = useState(false);
  const [samplePaidAt, setSamplePaidAt] = useState<string | null>(null);
  const [sampleRenewal, setSampleRenewal] = useState<SampleRenewal | null>(null);
  const [sampleCancelledAt, setSampleCancelledAt] = useState<string | null>(null);
  const [kickbackSubmission, setKickbackSubmission] = useState<KickbackSubmission | null>(null);
  const [kickbackCancelledAt, setKickbackCancelledAt] = useState<string | null>(null);
  const [kickbackPayment, setKickbackPayment] = useState<KickbackPayment | null>(null);
  const [kickbackArchived, setKickbackArchived] = useState(false);
  const [selected, setSelected] = useState<NotificationRow | null>(null);
  const [replyToNotificationId, setReplyToNotificationId] = useState<number | null>(null);
  const [archivedCommentKeys, setArchivedCommentKeys] = useState<ReadonlySet<string>>(() => new Set());
  const archiveStorageKey = user?.userId ? `vndrly:comms:archived-comments:${user.userId}` : null;
  const storedArchiveIds = useMemo(() => readArchivedCommentIds(archiveStorageKey), [archiveStorageKey]);
  const archiveComment = (notification: NotificationRow) => {
    setArchivedCommentKeys(keys => new Set(keys).add(`${archiveStorageKey}:${notification.id}`));
    if (notification.id > 0 && archiveStorageKey) {
      try {
        const next = new Set(readArchivedCommentIds(archiveStorageKey)).add(notification.id);
        localStorage.setItem(archiveStorageKey, JSON.stringify([...next]));
      } catch {
        // Archive remains applied in the current view if browser storage is unavailable.
      }
    }
    setSelected(null);
    setReplyToNotificationId(null);
  };
  const list = useQuery({
    queryKey: ["notifications", "list", user?.userId],
    queryFn: () => notificationsApi.list(),
    enabled: !!user && !samplesOnly,
    retry: false,
  });
  const rows = useMemo(() => {
    const available = list.data?.filter(row =>
      !storedArchiveIds.includes(row.id) && !archivedCommentKeys.has(`${archiveStorageKey}:${row.id}`));
    if (!showSamples) return available;
    const visibleRows = previewRows.filter((row) =>
      !archivedCommentKeys.has(`${archiveStorageKey}:${row.id}`) &&
      !(sampleTicketArchived && (row.id === approvedTicketPreviewId || row.id === completedTicketPreviewId)) &&
      !(kickbackArchived && row.id === kickbackPreviewId));
    const samples = visibleRows.map((example) => {
      const row = readPreviewIds.has(example.id) ? { ...example, isRead: true } : example;
      if (row.id === completedTicketPreviewId || row.id === approvedTicketPreviewId) {
        if (sampleCancelledAt) return { ...row, body: `${sampleCancelledStatus} · ${sampleTotal}`, isRead: true };
        if (samplePaidAt) return { ...row, body: `${samplePaidStatus} · ${sampleTotal}` };
      }
      if (row.id === kickbackPreviewId && kickbackCancelledAt) return {
        ...row, category: "tickets", title: kickbackPreviewTitle, body: sampleCancelledStatus,
        createdAt: kickbackCancelledAt, isRead: true,
      };
      if (row.id === kickbackPreviewId && kickbackPayment) return {
        ...row, category: "tickets", title: kickbackPreviewTitle, body: samplePaidStatus,
        createdAt: kickbackPayment.paidAt, isRead: true,
      };
      if (row.id === kickbackPreviewId && kickbackSubmission) return {
        ...row,
        title: `${kickbackPreviewTitle} resubmitted`,
        body: "Awaiting partner review",
        createdAt: kickbackSubmission.submittedAt,
      };
      return row;
    });
    return samplesOnly ? samples : [...(available ?? []), ...samples];
  }, [list.data, showSamples, samplesOnly, previewRows, readPreviewIds, archivedCommentKeys, archiveStorageKey, storedArchiveIds, sampleTicketArchived, kickbackArchived, samplePaidAt, sampleCancelledAt, kickbackSubmission, kickbackCancelledAt, kickbackPayment]);
  const activeNotification = selected?.type === "preview"
    ? showSamples ? rows?.find((row) => row.id === selected.id) ?? null : null
    : samplesOnly ? null : rows?.find((row) => row.id === selected?.id) ?? null;
  const preview = activeNotification?.type === "preview";
  const notificationCategory = activeNotification ? effectiveNotificationCategory(activeNotification) : null;
  const sampleVisit = preview && activeNotification?.id === visitorPreviewId;
  const sampleSafety = preview && activeNotification?.id === -10;
  const safetyEventMatch = notificationCategory === "safety" ? activeNotification?.link?.match(/^\/safety\/([1-9]\d*)$/) : null;
  const safetyEventId = safetyEventMatch ? Number(safetyEventMatch[1]) : null;
  const safetyDetail = sampleSafety || (safetyEventId !== null && Number.isSafeInteger(safetyEventId));
  const visitLink = notificationCategory === "visitor" && activeNotification?.link;
  const visitId = visitLink ? Number(/^\/visits\/([1-9]\d*)$/.exec(visitLink)?.[1]) : NaN;
  const commentTicketLink = notificationCategory === "comments" && activeNotification?.link?.trim();
  const commentTicket = commentTicketLink ? /^\/tickets\/([1-9]\d*)(?:#comment-[1-9]\d*)?$/.exec(commentTicketLink) : null;
  const sampleTicketComment = preview && activeNotification?.id === ticketCommentPreviewId;
  const ticketCommentDetail = sampleTicketComment || !!commentTicket;
  const kickbackDetail = preview && activeNotification?.id === kickbackPreviewId;
  const ticketDetail = notificationCategory === "tickets" || kickbackDetail;
  const kickbackOutcome = kickbackCancelledAt ? sampleCancelledStatus : kickbackPayment ? samplePaidStatus : null;
  const detailTitle = kickbackDetail && kickbackOutcome ? `${kickbackPreviewTitle} · ${kickbackOutcome}`
    : kickbackDetail && kickbackSubmission ? `${kickbackPreviewTitle} resubmitted` : activeNotification?.title;
  const sampleTicketDetail = preview && activeNotification?.id === completedTicketPreviewId;
  const sampleApprovalDetail = preview && activeNotification?.id === approvedTicketPreviewId;
  const hotlistVendorId = activeNotification && user?.role === "vendor" &&
    notificationCategory === "hotlist" ? user.vendorId : null;
  const complianceDetail = notificationCategory === "compliance";
  const sampleRenewalDetail = preview && activeNotification?.id === credentialRenewalPreviewId;
  const credentialLink = user?.role === "field_employee" && activeNotification &&
    (activeNotification.type === "cert_expiring" || activeNotification.type === "cert_expired")
    ? activeNotification.link?.match(/^\/profile\?section=compliance&credentialId=([1-9]\d*)$/) : null;
  const credentialId = credentialLink ? Number(credentialLink[1]) : 0;
  const linkedRenewalDetail = credentialId > 0 && Number.isSafeInteger(credentialId);
  const fullPanelDetail = !!hotlistVendorId || ticketDetail || complianceDetail || ticketCommentDetail || safetyDetail ||
    notificationCategory === "crew" || notificationCategory === "visitor";
  const openedFromAttention = useRef<number | undefined>(undefined);
  useEffect(()=>{const row=list.data?.find(row=>row.id===initialSelectedId);if(row && openedFromAttention.current!==initialSelectedId){openedFromAttention.current=initialSelectedId;setSelected(row);}},[initialSelectedId,list.data]);
  const grouped = useMemo(() => {
    const groups = new Map<string, NotificationRow[]>();
    for (const notification of rows ?? []) {
      const effectiveCategory = effectiveNotificationCategory(notification);
      const category = (showSamples && effectiveCategory === "kickbacks") || categoryIds.some(id => id === effectiveCategory) ? effectiveCategory : "system";
      groups.set(category, [...(groups.get(category) ?? []), notification]);
    }
    return groups;
  }, [showSamples, rows]);
  const categories = (showSamples ? [...categoryIds, "kickbacks"] : categoryIds).map((category) => ({
      id: category,
      label: category === "kickbacks" ? "Kickbacks" : t(`notifications.categories.${category}`),
      items: grouped.get(category) ?? [],
    }));
  const unreadTotal = (rows ?? []).filter((notification) => !notification.isRead).length;
  const markRead = useMutation({
    mutationFn: (id: number) => notificationsApi.markRead(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["notifications", "list", user?.userId] }),
        queryClient.invalidateQueries({ queryKey: ["notifications", "count", user?.userId] }),
      ]);
      setSelected(null);
    },
  });
  const markPreviewRead = (id: number) => {
    setReadPreviewIds(ids => new Set(ids).add(id));
    setSelected(null);
  };
  const markReadButton = activeNotification && (
    <WorkHubMiniCardButton
      data-tone="blue"
      disabled={!preview && markRead.isPending}
      onClick={() => {
        if (activeNotification.isRead) setSelected(null);
        else if (preview) markPreviewRead(activeNotification.id);
        else markRead.mutate(activeNotification.id);
      }}
    >
      {safetyDetail ? "Mark as read" : t("notifications.markRead")}
    </WorkHubMiniCardButton>
  );
  const closeDetailButton = <ModalDismissButton label={t("common.close")} onClick={() => {
    setSelected(null);
    setReplyToNotificationId(null);
  }} />;
  const archiveSampleTicketButton = (samplePaidAt || sampleCancelledAt) && (
    <WorkHubMiniCardButton onClick={() => {
      setSampleTicketArchived(true);
      setSelected(null);
    }}>Archive</WorkHubMiniCardButton>
  );
  const markReadError = !preview && markRead.error ? <p role="alert">{String(markRead.error)}</p> : null;
  return (
    <Container role="group" aria-label="Notifications" open={!standalone && showSamples || undefined} className={standalone ? "space-y-4" : "hub-conversation-category"}>
      <Heading className={standalone ? "hub-comms-section-title" : undefined}>
        <CommsUnreadIcon count={unreadTotal} label="notifications"><BellRing className="h-4 w-4 text-[color:var(--brand-primary)]" aria-hidden="true" /></CommsUnreadIcon>
        {samplesOnly ? "Notifications (preview)" : t("notifications.heading")}
        <span aria-label="Total notifications">{standalone ? `(${rows?.length ?? 0})` : rows?.length ?? 0}</span>
      </Heading>
      <div className="hub-notification-tree">
        {!showSamples && list.isPending && <p className="py-2 text-xs text-muted-foreground">{t("notifications.loading")}</p>}
        {!showSamples && list.isError && <p role="alert" className="py-2 text-xs text-red-400">{t("notifications.loadFailed")}</p>}
        {categories.map((category) => {
          const unread = category.items.filter((notification) => !notification.isRead).length;
          const total = category.items.length;
          const counterLabel = `${total} ${category.label} notification${total === 1 ? "" : "s"}, ${unread} unread`;
          const latest = category.items.reduce<string | undefined>((mostRecent, item) => {
            const time = Date.parse(item.createdAt);
            return Number.isFinite(time) && (!mostRecent || time > Date.parse(mostRecent))
              ? item.createdAt : mostRecent;
          }, undefined);
          return (
            <details
              key={category.id}
              open={category.items.length > 0 || undefined}
              aria-label={`${category.label} notifications`}
              className="hub-notification-category"
            >
              <summary>
                <span className="font-medium">{category.label}</span>
                {latest
                  ? <time className="hub-notification-category-time" dateTime={latest}>{formatCallTime(latest)}</time>
                  : <span className="hub-notification-category-time" aria-hidden="true" />}
                <span data-unread={unread > 0} aria-label={counterLabel}>{total}</span>
              </summary>
              <div className="space-y-1 pb-2">
                {(showSamples || list.isSuccess) && category.items.length === 0 && (
                  <p className="hub-notification-category-empty">{t("notifications.noNotifications")}</p>
                )}
                {category.items.map((notification) => {
                  const sample = notification.type === "preview";
                  const sampleLabel = sample && !samplesOnly ? "Sample · " : "";
                  const description = notification.body?.trim() || t("notifications.noNotifications");
                  const createdAt = Number.isFinite(Date.parse(notification.createdAt)) ? notification.createdAt : undefined;
                  const timestampId = `${timestampIdPrefix}-${notification.id}`;
                  const showHotlistAction = user?.role === "vendor" && !!user.vendorId && category.id === "hotlist";
                  return (
                    <div key={notification.id} className="hub-notification-entry">
                      <button
                        type="button"
                        className="hub-notification-row block w-full rounded-lg px-3 py-2 text-left"
                        aria-label={`${notification.title}: ${sampleLabel}${description}`}
                        aria-describedby={createdAt ? timestampId : undefined}
                        data-read={notification.isRead}
                        onClick={() => {
                          setReplyToNotificationId(null);
                          setSelected(notification);
                        }}
                      >
                        <span className={sample && notification.id === kickbackPreviewId && !kickbackSubmission && !kickbackOutcome
                          ? "hub-kickback-title block truncate text-sm font-semibold" : "block truncate text-sm font-semibold"}>{notification.title}</span>
                        {createdAt && <time id={timestampId} className="hub-notification-category-time" dateTime={createdAt}>{formatCallTime(createdAt)}</time>}
                        <span className="hub-notification-row-description block truncate text-xs text-muted-foreground">
                          {sampleLabel}
                          {sample && notification.id === completedTicketPreviewId ? (
                            <>{sampleCancelledAt ? sampleCancelledStatus : samplePaidAt ? samplePaidStatus : sampleUnpaidStatus} · <span className="hub-ticket-total" data-paid={!!samplePaidAt}>{sampleTotal}</span></>
                          ) : description}
                        </span>
                      </button>
                      {showHotlistAction && (
                        <Link href="/#hotlist" className="hub-notification-hotlist-action" title="Open Hotlist" aria-label="Open Hotlist">
                          <Flame aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  );
                })}
              </div>
            </details>
          );
        })}
      </div>

      {activeNotification && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label={detailTitle}
          className={fullPanelDetail ? "hub-notification-detail-layer hub-notification-detail-full-panel" : "hub-notification-detail-layer"}
        >
          <header className="hub-notification-detail-header">
            <BellRing aria-hidden="true" />
            <h2 className={kickbackDetail && !kickbackSubmission && !kickbackOutcome ? "hub-kickback-title" : undefined}>{detailTitle}</h2>
            {(sampleVisit || Number.isSafeInteger(visitId)) && (
              <Link className="hub-visitor-record-number" href={`/visits/${sampleVisit ? demoVisitRecord.slug : visitId}`}>
                {sampleVisit ? demoVisitRecord.number : `#${visitId}`}
              </Link>
            )}
            {hotlistVendorId && Number.isFinite(Date.parse(activeNotification.createdAt)) ? (
              <time dateTime={activeNotification.createdAt}>{formatCallTime(activeNotification.createdAt)}</time>
            ) : null}
          </header>
          {hotlistVendorId ? (
            <HotlistNotificationDetails notification={activeNotification} vendorId={hotlistVendorId} preview={preview}
              actions={{ markRead: markReadButton, close: closeDetailButton }} error={markReadError} />
          ) : (
            <>
              <div className="hub-notification-detail-body">
                {safetyDetail ? (
                  <SafetyNotificationDetail key={activeNotification.id} eventId={safetyEventId} sample={sampleSafety} reportedAt={activeNotification.createdAt} actions={{ markRead: markReadButton, close: closeDetailButton }} />
                ) : sampleTicketDetail ? (
                  <>
                    <SampleTicketFactSheet paidAt={samplePaidAt} cancelledAt={sampleCancelledAt} />
                    {sampleCancelledAt && (
                      <section className="hub-ticket-fact-sheet" aria-label="Ticket history">
                        <h3>Ticket history</h3>
                        <p>Partner approved · Ready for billing</p>
                        <p>{sampleCancelledStatus} · <time dateTime={sampleCancelledAt}>{formatCallTime(sampleCancelledAt)}</time></p>
                      </section>
                    )}
                  </>
                ) : sampleApprovalDetail ? (
                  <SampleTicketFactSheet approvedAt={activeNotification.createdAt} paidAt={samplePaidAt} cancelledAt={sampleCancelledAt} />
                ) : kickbackDetail ? (
                  <KickbackTicketPreview submission={kickbackSubmission} markRead={markReadButton} close={closeDetailButton}
                    onArchive={() => {
                      setKickbackArchived(true);
                      setSelected(null);
                    }}
                    payment={kickbackPayment} onMarkPaid={(amendments) => setKickbackPayment({ ...amendments, paidAt: new Date().toISOString() })}
                    cancelledAt={kickbackCancelledAt} onCancel={() => setKickbackCancelledAt(new Date().toISOString())}
                    onResubmit={(amendments) => setKickbackSubmission({ ...amendments, submittedAt: new Date().toISOString() })} />
                ) : sampleRenewalDetail ? (
                  <SampleCredentialRenewal renewal={sampleRenewal} onRenew={setSampleRenewal} actions={{ markRead: markReadButton, close: closeDetailButton }} />
                ) : linkedRenewalDetail ? (
                  <LinkedCredentialRenewal key={credentialId} credentialId={credentialId} actions={{ markRead: markReadButton, close: closeDetailButton }} />
                ) : sampleVisit || Number.isSafeInteger(visitId) ? (
                  <VisitorNotificationDetail key={activeNotification.id} visitId={sampleVisit ? null : visitId} sample={sampleVisit}
                    fallback={activeNotification.body?.trim() || activeNotification.title}
                    date={<time dateTime={activeNotification.createdAt}>{formatCallTime(activeNotification.createdAt)}</time>} />
                ) : (
                  <>
                    {sampleTicketComment && commentTicketLink ? (
                      <div>
                        <Link className="hub-comment-ticket-link" href={commentTicketLink}>Ticket {sampleCommentTicket.number}</Link>
                        <p>AFE {sampleCommentTicket.afe}</p>
                      </div>
                    ) : commentTicket && commentTicketLink && (
                      <CommentTicketReference ticketId={Number(commentTicket[1])} href={commentTicketLink} />
                    )}
                    <p>{activeNotification.body?.trim() || activeNotification.title}</p>
                    <time dateTime={activeNotification.createdAt}>{new Date(activeNotification.createdAt).toLocaleString()}</time>
                  </>
                )}
                {markReadError}
                {ticketCommentDetail && replyToNotificationId === activeNotification.id && (
                  <TicketCommentReply key={activeNotification.id} ticketId={commentTicket ? Number(commentTicket[1]) : null}
                    onCancel={() => setReplyToNotificationId(null)} />
                )}
                {sampleApprovalDetail ? (
                  <div className="hub-ticket-notification-actions" role="group" aria-label="Ticket actions">
                    <WorkHubMiniCardButton data-tone="blue" onClick={() => {
                      setReadPreviewIds(ids => new Set(ids).add(approvedTicketPreviewId));
                      setSelected((item) => item?.id === approvedTicketPreviewId ? { ...item, isRead: true } : item);
                    }}>Mark as read</WorkHubMiniCardButton>
                    {archiveSampleTicketButton}
                    {closeDetailButton}
                  </div>
                ) : ticketDetail && !kickbackDetail ? (
                  <TicketNotificationActions key={activeNotification.id} notification={activeNotification} preview={preview}
                    userRole={user?.role} markRead={markReadButton}
                    markPaid={sampleTicketDetail && !samplePaidAt && !sampleCancelledAt && (
                      <WorkHubMiniCardButton onClick={() => setSamplePaidAt(new Date().toISOString())}>Mark as paid</WorkHubMiniCardButton>
                    )}
                    cancelUnpaid={sampleTicketDetail && !samplePaidAt && !sampleCancelledAt
                      ? () => setSampleCancelledAt(new Date().toISOString()) : undefined}
                    cancelled={sampleTicketDetail && !!sampleCancelledAt}
                    archive={sampleTicketDetail ? archiveSampleTicketButton : undefined}
                    close={closeDetailButton} />
                ) : sampleRenewalDetail || linkedRenewalDetail || kickbackDetail || safetyDetail ? null : (
                  <div className="hub-ticket-notification-actions" role="group" aria-label="Notification actions">
                    {markReadButton}
                    {ticketCommentDetail && <>
                      <WorkHubMiniCardButton onClick={() => setReplyToNotificationId(activeNotification.id)}>Reply</WorkHubMiniCardButton>
                      <WorkHubMiniCardButton onClick={() => archiveComment(activeNotification)}>Archive</WorkHubMiniCardButton>
                    </>}
                    {closeDetailButton}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}
    </Container>
  );
}
