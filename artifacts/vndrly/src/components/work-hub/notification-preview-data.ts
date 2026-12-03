// Pure shared example data: no web aliases/runtime dependencies in the native bundle.
type NotificationRow={id:number;userId:number;type:string;category:string;dedupeKey:string|null;title:string;body:string|null;link:string|null;isRead:boolean;createdAt:string};
import { sampleCommentTicket } from "./sample-ticket-data";
export const completedTicketPreviewId = -1;
export const approvedTicketPreviewId = -2;
export const credentialRenewalPreviewId = -4;
export const ticketCommentPreviewId = -7;
export const visitorPreviewId = -8;
export const completedTicketPreviewNumber = sampleCommentTicket.number;
export const kickbackPreviewId = -5;
export const kickbackPreviewNumber = "DEMO-H2S-015";
export const kickbackPreviewTitle = `Ticket ${kickbackPreviewNumber} · H2S service ticket`;
export const originalCrewSize = 2;
export const originalHoursPerTechnician = 24;
export const originalLaborHours = originalCrewSize * originalHoursPerTechnician;
export const sampleAfe = sampleCommentTicket.afe;
export const sampleTicketFacts = [
  ["Partner", "Mesa Field Energy"],
  ["Service company", "Basin Standby Services"],
  ["Site", "Mesa Field, Pad 12"],
  ["Work performed", "H2S monitoring and standby"],
  ["Service window", "Nov 30, 7 AM to Dec 1, 2026, 7 AM"],
];
export const sampleCharges = [
  { id: "labor", label: "Technician labor", quantity: originalLaborHours, unit: "labor hours", rateCents: 9500 },
  { id: "monitor", label: "Monitoring equipment", quantity: 24, unit: "equipment hours", rateCents: 2500, pieces: 1, rentalHours: 24 },
  { id: "mileage", label: "Mileage", quantity: 72, unit: "miles", rateCents: 75 },
  { id: "per-diem", label: "Per diem", quantity: 2, unit: "technicians", rateCents: 6500 },
];
export type SampleCharge = (typeof sampleCharges)[number] & { technicians?: number; hoursPerTechnician?: number };
export type KickbackAmendments = { crewSize: number; afe: string; charges: SampleCharge[]; monitorRemoved: boolean };
export type KickbackSubmission = KickbackAmendments & { submittedAt: string };
export type KickbackPayment = KickbackAmendments & { paidAt: string };
export type LaborDraft = { id: string; technicians: string; hours: string; rate: string };
export type VariableChargeKind = "mileage" | "per-diem";
export type ChargeDraft = { id: string; kind: VariableChargeKind; quantity: string; rate: string };
export const variableChargeIndexes = { mileage: 2, "per-diem": 3 };
export type EquipmentDraft = { id: string; label: string; pieces: string; hours: string; rate: string };
export const rentalCategories = [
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
export const sampleTotalCents = sampleCharges.reduce((total, charge) => total + charge.quantity * charge.rateCents, 0);
export const sampleMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const sampleTotal = sampleMoney.format(sampleTotalCents / 100);
export const sampleUnpaidStatus = "Partner approved · Ready for billing";
export const samplePaidStatus = "Paid in preview";
export const sampleCancelledStatus = "Cancelled unpaid";

export function createPreviewNotifications(): NotificationRow[] {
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

