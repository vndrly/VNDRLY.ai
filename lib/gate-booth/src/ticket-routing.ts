/** Shared by SiteCom web, V/Win, native and assistant workflows. Customer
 * references and accounting codes are strings: leading zeroes are evidence. */
export const TICKET_ROUTING_STAGES = [
  "preparation",
  "field_review",
  "coding_review",
  "ready",
  "sent",
  "received",
  "under_review",
  "disputed",
  "ticket_approved",
  "invoice_submitted",
  "invoice_approved",
  "payment_issued",
  "reconciled",
] as const;
export type TicketRoutingStage = (typeof TICKET_ROUTING_STAGES)[number];
export type TicketRoutingField =
  | "partnerTrackingNumber"
  | "operatingEntity"
  | "billToEntity"
  | "department"
  | "requester"
  | "fieldApprover"
  | "officeApprover"
  | "afe"
  | "costCenter"
  | "glCode"
  | "serviceCode"
  | "pricebook";
export const TICKET_ROUTING_FIELDS: {
  key: TicketRoutingField;
  label: string;
}[] = [
  { key: "partnerTrackingNumber", label: "Partner Tracking Number" },
  { key: "operatingEntity", label: "Operating entity" },
  { key: "billToEntity", label: "Bill-to entity" },
  { key: "department", label: "Department / approval office" },
  { key: "requester", label: "Requested by" },
  { key: "fieldApprover", label: "Field representative" },
  { key: "officeApprover", label: "Office approver" },
  { key: "afe", label: "AFE" },
  { key: "costCenter", label: "Cost center" },
  { key: "glCode", label: "GL / cost code" },
  { key: "serviceCode", label: "Partner service code" },
  { key: "pricebook", label: "Pricebook / contract reference" },
];
export type TicketRoutingAllocation = {
  lineItemId: number | null;
  well: string;
  afe: string;
  costCenter: string;
  glCode: string;
  serviceCode: string;
  amountCents: number;
};
export type TicketApprovalRouteDefinition = {
  mode: "ordered" | "parallel";
  stages: { key: string; label: string; approverUserId: number; stampText?: string }[];
};
export type TicketApprovalRoutes = Partial<Record<"vendor" | "partner", TicketApprovalRouteDefinition>>;
export type TicketRoutingProfile = {
  version: number;
  route: "ticket_first" | "invoice_with_backup" | "self_billing";
  channel: "print" | "email" | "portal" | "integration";
  destination: string;
  requiredFields: TicketRoutingField[];
  signatureRequired: boolean;
  approvalRoutes?: TicketApprovalRoutes;
  taxJurisdictionRequired?: boolean;
  paymentTermsDays: number | null;
  paymentClock: "invoice_date" | "received" | "approved";
};
export type TicketRoutingEvent = {
  operationId: string;
  stage: TicketRoutingStage;
  at: string;
  actorId: number;
  reference: string;
  note: string;
  amountCents: number | null;
  submissionRevision: number;
};
export type TicketRoutingDocument = {
  serviceBinding?: {
    partnerWorkTypeId: number;
    canonicalServiceId: number | null;
    mappingVersion: number | null;
    catalogSourceHash: string | null;
    code: string;
  } | null;
  taxJurisdictionSnapshot?: { label: string | null; resolvedAt: string | null };
  version: number;
  fields: Record<TicketRoutingField, string>;
  profile: TicketRoutingProfile;
  allocations: TicketRoutingAllocation[];
  stage: TicketRoutingStage;
  submissionRevision: number;
  events: TicketRoutingEvent[];
};
export function emptyTicketRouting(): TicketRoutingDocument {
  return {
    version: 0,
    fields: Object.fromEntries(
      TICKET_ROUTING_FIELDS.map((f) => [f.key, ""]),
    ) as Record<TicketRoutingField, string>,
    profile: {
      version: 1,
      route: "invoice_with_backup",
      channel: "print",
      destination: "",
      requiredFields: [],
      signatureRequired: false,
      paymentTermsDays: null,
      paymentClock: "received",
    },
    allocations: [],
    stage: "preparation",
    submissionRevision: 0,
    events: [],
  };
}
export function ticketRoutingProblems(
  doc: TicketRoutingDocument,
  totalCents: number,
  lineIds: readonly number[],
  hasSignature: boolean,
  taxJurisdiction?: string | null,
): string[] {
  const errors = doc.profile.requiredFields
    .filter((key) => !doc.fields[key]?.trim())
    .map(
      (key) =>
        `${TICKET_ROUTING_FIELDS.find((f) => f.key === key)?.label ?? key} is required`,
    );
  for (const route of Object.values(doc.profile.approvalRoutes ?? {})) {
    if (!route) continue;
    if (!route.stages.length || route.stages.some(stage => !stage.key.trim() || !stage.label.trim() || !Number.isSafeInteger(stage.approverUserId) || stage.approverUserId < 1)
      || new Set(route.stages.map(stage => stage.key)).size !== route.stages.length)
      errors.push("Every approval role needs a unique key, label and company approver");
  }
  if (!doc.serviceBinding || !doc.fields.serviceCode.trim() || doc.serviceBinding.code !== doc.fields.serviceCode) errors.push("Partner catalog service match needs review");
  if (doc.profile.taxJurisdictionRequired && !taxJurisdiction?.trim()) errors.push("Tax jurisdiction must be resolved");
  if (doc.profile.signatureRequired && !hasSignature)
    errors.push("Partner field verification is required");
  if (doc.profile.channel !== "print" && !doc.profile.destination.trim())
    errors.push("Confirm the partner submission destination");
  if (doc.allocations.length) {
    if (
      doc.allocations.some(
        (a) => !Number.isSafeInteger(a.amountCents) || a.amountCents < 0,
      )
    )
      errors.push("Allocation amounts must be nonnegative whole cents");
    if (
      doc.allocations.some(
        (a) => a.lineItemId !== null && !lineIds.includes(a.lineItemId),
      )
    )
      errors.push("An allocation refers to a line outside this ticket");
    if (doc.allocations.some((a) => !a.afe.trim() && !a.costCenter.trim()))
      errors.push("Each allocation needs an AFE or cost center");
    if (
      doc.allocations.reduce((sum, a) => sum + a.amountCents, 0) !== totalCents
    )
      errors.push("Allocation amounts must equal the ticket total");
  }
  return errors;
}
const allowed: Record<TicketRoutingStage, readonly TicketRoutingStage[]> = {
  preparation: ["field_review", "coding_review"],
  field_review: ["coding_review", "disputed"],
  coding_review: ["field_review", "ready", "disputed"],
  ready: ["sent", "coding_review"],
  sent: ["received", "disputed"],
  received: ["under_review", "disputed", "ticket_approved", "invoice_approved"],
  under_review: ["disputed", "ticket_approved", "invoice_approved"],
  disputed: ["coding_review"],
  ticket_approved: ["invoice_submitted", "payment_issued", "disputed"],
  invoice_submitted: [
    "received",
    "under_review",
    "invoice_approved",
    "disputed",
  ],
  invoice_approved: ["payment_issued", "disputed"],
  payment_issued: ["payment_issued", "reconciled", "disputed"],
  reconciled: [],
};
export function canTransitionTicketRouting(
  doc: TicketRoutingDocument,
  next: TicketRoutingStage,
): boolean {
  if (!allowed[doc.stage].includes(next)) return false;
  if (
    next === "ticket_approved" &&
    doc.profile.route !== "ticket_first" &&
    doc.profile.route !== "self_billing"
  )
    return false;
  if (
    next === "invoice_approved" &&
    doc.profile.route === "ticket_first" &&
    !doc.events.some((e) => e.stage === "ticket_approved")
  )
    return false;
  if (next === "invoice_submitted" && doc.profile.route !== "ticket_first")
    return false;
  if (
    next === "payment_issued" &&
    doc.stage === "ticket_approved" &&
    doc.profile.route !== "self_billing"
  )
    return false;
  return true;
}
export function ticketRoutingLabel(stage: TicketRoutingStage): string {
  return {
    preparation: "Preparation",
    field_review: "Field verification",
    coding_review: "Coding review",
    ready: "Ready to submit",
    sent: "Sent — awaiting receipt",
    received: "Received by partner",
    under_review: "Partner review",
    disputed: "Correction required",
    ticket_approved: "Field ticket approved",
    invoice_submitted: "Invoice submitted",
    invoice_approved: "Invoice approved",
    payment_issued: "Payment issued",
    reconciled: "Payment reconciled",
  }[stage];
}
