import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { pool } from "@workspace/db";
import type { PoolClient } from "pg";
import type { SessionPayload } from "../lib/session";
import {
  emptyTicketRouting,
  canTransitionTicketRouting,
  ticketRoutingProblems,
  TICKET_ROUTING_FIELDS,
  TICKET_ROUTING_STAGES,
  type TicketRoutingDocument,
} from "@workspace/gate-booth";
import { resolveEffectiveFinancialLine } from "../lib/effective-financial-line";
import { parseExactDecimal } from "@workspace/db/format";
import { ticketApprovalRoutesSchema } from "../lib/ticket-approval-profile";
import { assertTicketApprovalRouteComplete } from "../lib/ticket-approval-gate";
import { reviewedSubmission, TicketSubmissionError } from "../lib/ticket-submissions";
import { PgDialect } from "drizzle-orm/pg-core";

const text = z.string().trim().max(240);
const fieldNames = TICKET_ROUTING_FIELDS.map((f) => f.key) as [
  string,
  ...string[],
];
const fields = z
  .object(Object.fromEntries(fieldNames.map((key) => [key, text])))
  .strict();
export const routingProfileSchema = z
  .object({
    version: z.number().int().positive(),
    route: z.enum(["ticket_first", "invoice_with_backup", "self_billing"]),
    channel: z.enum(["print", "email", "portal", "integration"]),
    destination: z.string().trim().max(2000),
    requiredFields: z.array(z.enum(fieldNames)).max(12),
    signatureRequired: z.boolean(),
    approvalRoutes: ticketApprovalRoutesSchema.optional(),
    taxJurisdictionRequired: z.boolean().optional(),
    paymentTermsDays: z.number().int().min(0).max(365).nullable(),
    paymentClock: z.enum(["invoice_date", "received", "approved"]),
  })
  .strict();
export const routingEditSchema = z
  .object({
    operationId: z.string().uuid(),
    expectedVersion: z.number().int().nonnegative(),
    saveAsPartnerDefault: z.boolean().optional(),
    expectedPartnerProfileVersion: z
      .number()
      .int()
      .positive()
      .nullable()
      .optional(),
    fields,
    profile: routingProfileSchema,
    serviceBinding: z
      .object({
        partnerWorkTypeId: z.number().int().positive(),
        canonicalServiceId: z.number().int().positive().nullable(),
        mappingVersion: z.number().int().positive().nullable(),
        catalogSourceHash: z.string().nullable(),
        code: text,
      })
      .strict()
      .nullable()
      .optional(),
    allocations: z
      .array(
        z
          .object({
            lineItemId: z.number().int().positive().nullable(),
            well: text,
            afe: text,
            costCenter: text,
            glCode: text,
            serviceCode: text,
            amountCents: z.number().int().nonnegative().safe(),
          })
          .strict(),
      )
      .max(200),
  })
  .strict();
export const routingEventSchema = z
  .object({
    operationId: z.string().uuid(),
    expectedVersion: z.number().int().nonnegative(),
    stage: z.enum(TICKET_ROUTING_STAGES),
    reference: text,
    note: z.string().trim().max(2000),
    amountCents: z.number().int().positive().safe().nullable(),
  })
  .strict();
export class TicketRoutingError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
const fail = (status: number, code: string, message: string): never => {
  throw new TicketRoutingError(status, `ticket_routing.${code}`, message);
};
async function transaction<T>(fn: (c: PoolClient) => Promise<T>) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const value = await fn(c);
    await c.query("COMMIT");
    return value;
  } catch (error) {
    await c.query("ROLLBACK");
    throw error;
  } finally {
    c.release();
  }
}
async function load(
  c: PoolClient,
  s: SessionPayload,
  id: number,
  write: boolean,
) {
  if (!s.userId || s.managedSubcontractor)
    return fail(
      403,
      "forbidden",
      "Office access is required for ticket routing.",
    );
  const row = (
    await c.query(
      `SELECT t.id,t.vendor_id,t.site_location_id,t.partner_tracking_number,t.submission_routing,t.proof_submissions,t.submission_revision,t.status,t.work_type_id,t.canonical_service_id,t.vendor_capability_id,t.vendor_partner_service_offer_id,
 site.partner_id,site.name AS site_name,site.afe,site.tax_jurisdiction_label,site.tax_jurisdiction_resolved_at,p.name AS partner_name,
 billing.ticket_routing_profile, (($4='admin' AND u.role='admin') OR EXISTS(SELECT 1 FROM user_org_memberships admin_membership WHERE admin_membership.user_id=u.id AND admin_membership.id=$7 AND admin_membership.role='admin' AND ((admin_membership.org_type='vendor' AND admin_membership.vendor_id=t.vendor_id AND $4='vendor') OR (admin_membership.org_type='partner' AND admin_membership.partner_id=site.partner_id AND $4='partner')))) AS can_save_partner_defaults FROM tickets t JOIN site_locations site ON site.id=t.site_location_id
 JOIN partners p ON p.id=site.partner_id JOIN users u ON u.id=$2 AND u.session_version=$3 AND u.suspended_at IS NULL
 LEFT JOIN vendor_partner_billing_settings billing ON billing.vendor_id=t.vendor_id AND billing.partner_id=site.partner_id
 WHERE t.id=$1 AND (($4='admin' AND u.role='admin') OR
 ($4='vendor' AND t.vendor_id=$5 AND EXISTS(SELECT 1 FROM user_org_memberships m LEFT JOIN vendor_people person ON person.id=m.vendor_people_id AND person.is_active=true AND person.deleted_at IS NULL
 WHERE m.user_id=u.id AND m.vendor_id=t.vendor_id AND m.org_type='vendor' AND m.id=$7 AND (m.role='admin' OR person.vendor_role IN ('office','both')))) OR
 ($4='partner' AND site.partner_id=$6 AND EXISTS(SELECT 1 FROM user_org_memberships m WHERE m.user_id=u.id AND m.partner_id=site.partner_id AND m.org_type='partner' AND m.id=$7 AND m.role IN ('admin','member'))))${write ? " FOR UPDATE OF t" : ""}`,
      [
        id,
        s.userId,
        s.sv,
        s.role,
        s.vendorId ?? null,
        s.partnerId ?? null,
        s.activeMembershipId ?? null,
      ],
    )
  ).rows[0];
  if (!row)
    return fail(
      404,
      "not_found",
      "Ticket routing is unavailable in this company context.",
    );
  return row;
}
function document(row: any): TicketRoutingDocument {
  const saved = row.submission_routing as TicketRoutingDocument | null;
  if (saved)
    return {
      ...saved,
      fields: {
        ...emptyTicketRouting().fields,
        ...saved.fields,
        partnerTrackingNumber:
          row.partner_tracking_number ?? saved.fields.partnerTrackingNumber,
      },
    };
  const d = emptyTicketRouting();
  d.fields.afe = row.afe ?? "";
  d.fields.partnerTrackingNumber = row.partner_tracking_number ?? "";
  const profile = routingProfileSchema.safeParse(row.ticket_routing_profile);
  if (profile.success)
    d.profile = profile.data as TicketRoutingDocument["profile"];
  return d;
}
/** Match meaning through the existing reviewed canonical mapping, then read the
 * literal code from THIS partner's catalog. Names never become invented codes. */
async function catalogMatches(c: PoolClient, row: any) {
  return (
    await c.query(
      `SELECT w.id AS "partnerWorkTypeId",w.name,w.description,m.canonical_service_id AS "canonicalServiceId",m.mapping_version AS "mappingVersion",
 COALESCE(NULLIF(w.partner_catalog_code,''),source.item->>'code') AS code,source.source_hash AS "catalogSourceHash"
 FROM work_types w LEFT JOIN service_mappings m ON m.subject_type='partner_work_type' AND m.subject_id=w.id AND m.status='active' AND m.superseded_at IS NULL
 LEFT JOIN LATERAL(SELECT item,h.tool_output->>'sourceHash' AS source_hash FROM assistant_action_audit h CROSS JOIN LATERAL jsonb_array_elements(h.tool_output->'rows') item
 WHERE h.partner_id=$1 AND h.target_type='partner-catalog-import' AND h.result_status='completed' AND item->>'workTypeId'=w.id::text AND nullif(item->>'code','') IS NOT NULL ORDER BY h.id DESC LIMIT 1) source ON true
 WHERE w.partner_id=$1 AND (w.id=$2 OR
 EXISTS(SELECT 1 FROM vendor_partner_service_offers offer WHERE offer.id=$5 AND offer.partner_id=$1 AND offer.work_type_id=w.id) OR
 m.canonical_service_id=COALESCE($3::int,(SELECT canonical_service_id FROM service_mappings WHERE subject_type='vendor_capability' AND subject_id=$4 AND status='active' AND superseded_at IS NULL),
 (SELECT canonical_service_id FROM service_mappings WHERE subject_type='partner_work_type' AND subject_id=$2 AND status='active' AND superseded_at IS NULL))) ORDER BY w.name,w.id`,
      [
        row.partner_id,
        row.work_type_id,
        row.canonical_service_id,
        row.vendor_capability_id,
        row.vendor_partner_service_offer_id,
      ],
    )
  ).rows;
}
function bindCatalog(d: TicketRoutingDocument, matches: any[]) {
  if (
    ["preparation", "field_review", "coding_review", "disputed"].includes(
      d.stage,
    ) &&
    !d.fields.serviceCode &&
    matches.filter((m) => m.code).length === 1
  ) {
    const m = matches.find((m) => m.code);
    d.fields.serviceCode = m.code;
    d.serviceBinding = {
      partnerWorkTypeId: m.partnerWorkTypeId,
      canonicalServiceId: m.canonicalServiceId,
      mappingVersion: m.mappingVersion,
      catalogSourceHash: m.catalogSourceHash,
      code: m.code,
    };
  }
  return d;
}
async function financialContext(c: PoolClient, id: number) {
  // Preserve exact existing quantities/prices; routing never creates or edits charges.
  const rows = (
    await c.query(
      "SELECT id,description,quantity,unit_price,precise_quantity,precise_unit_price,fleet_billing_metadata FROM ticket_line_items WHERE ticket_id=$1 ORDER BY id",
      [id],
    )
  ).rows;
  const exactCents = rows.reduce((sum, r) => {
    const v = parseExactDecimal(
      resolveEffectiveFinancialLine({
        quantity: r.quantity,
        unitPrice: r.unit_price,
        preciseQuantity: r.precise_quantity,
        preciseUnitPrice: r.precise_unit_price,
        fleetBillingMetadata: r.fleet_billing_metadata,
      }).currencyAmount,
    );
    return sum + v.coefficient * 10n ** BigInt(2 - v.scale);
  }, 0n);
  const totalCents = Number(exactCents);
  if (!Number.isSafeInteger(totalCents))
    return fail(
      409,
      "amount_out_of_range",
      "The financial total cannot be represented safely.",
    );
  const invoices = (
    await c.query(
      "SELECT i.id,i.invoice_number,i.status,ROUND(SUM(l.amount+l.tax_amount)*100)::bigint AS ticket_amount_cents FROM invoice_lines l JOIN invoices i ON i.id=l.invoice_id WHERE l.ticket_id=$1 AND i.status NOT IN ('draft','cancelled') GROUP BY i.id ORDER BY i.id",
      [id],
    )
  ).rows;
  return {
    lineItems: rows,
    totalCents,
    invoices,
    invoiceTotalCents: invoices.length
      ? invoices.reduce((sum, r) => sum + Number(r.ticket_amount_cents), 0)
      : null,
  };
}
async function receipt(
  c: PoolClient,
  s: SessionPayload,
  id: number,
  operationId: string,
  body: unknown,
) {
  const prior = (
    await c.query(
      "SELECT tool_input,tool_output FROM assistant_action_audit WHERE user_id=$1 AND target_type='ticket-routing-operation' AND target_id=$2 ORDER BY id DESC LIMIT 1",
      [s.userId, operationId],
    )
  ).rows[0];
  if (prior) {
    if (
      prior.tool_input?.ticketId !== id ||
      prior.tool_input?.commandHash !==
        createHash("sha256").update(JSON.stringify(body)).digest("hex")
    )
      return fail(
        409,
        "operation_changed",
        "This operation belongs to another routing change.",
      );
    return prior.tool_output;
  }
  return null;
}
async function store(
  c: PoolClient,
  s: SessionPayload,
  row: any,
  operationId: string,
  body: unknown,
  doc: TicketRoutingDocument,
) {
  await c.query(
    "UPDATE tickets SET partner_tracking_number=$2,submission_routing=$3::jsonb,updated_at=now() WHERE id=$1",
    [row.id, doc.fields.partnerTrackingNumber || null, JSON.stringify(doc)],
  );
  await c.query(
    "INSERT INTO assistant_action_audit(user_id,actor_role,vendor_id,partner_id,client_surface,input_mode,provider,tool_name,action_type,target_type,target_id,tool_input,tool_output,result_status) VALUES($1,$2,$3,$4,'sitecom','typed','canonical','ticket_routing','mutation','ticket-routing-operation',$5,$6::jsonb,$7::jsonb,'completed')",
    [
      s.userId,
      s.role,
      row.vendor_id,
      row.partner_id,
      operationId,
      JSON.stringify({
        ticketId: row.id,
        commandHash: createHash("sha256")
          .update(JSON.stringify(body))
          .digest("hex"),
      }),
      JSON.stringify(doc),
    ],
  );
  return doc;
}
export async function readTicketRouting(s: SessionPayload, id: number) {
  return transaction(async (c) => {
    const row = await load(c, s, id, false);
    const catalog = await catalogMatches(c, row);
    const doc = bindCatalog(document(row), catalog);
    const finance = await financialContext(c, id);
    return {
      ticketId: id,
      vendorId: row.vendor_id,
      partnerId: row.partner_id,
      partnerName: row.partner_name,
      siteName: row.site_name,
      taxJurisdiction: doc.taxJurisdictionSnapshot ? doc.taxJurisdictionSnapshot.label : row.tax_jurisdiction_label ?? null,
      taxResolvedAt: row.tax_jurisdiction_resolved_at,
      document: doc,
      canSavePartnerDefaults: Boolean(row.can_save_partner_defaults),
      codingEditable: ![
        "approved",
        "awaiting_payment",
        "funds_dispersed",
      ].includes(row.status),
      partnerProfileVersion: row.ticket_routing_profile?.version ?? null,
      catalog,
      ...finance,
      problems: ticketRoutingProblems(
        doc,
        finance.totalCents,
        finance.lineItems.map((r) => r.id),
        doc.events.some(
          (e) => e.stage === "field_review" && Boolean(e.reference),
        ),
        doc.taxJurisdictionSnapshot ? doc.taxJurisdictionSnapshot.label : row.tax_jurisdiction_label,
      ),
    };
  });
}
export async function editTicketRouting(
  s: SessionPayload,
  id: number,
  raw: unknown,
) {
  const input = routingEditSchema.parse(raw);
  return transaction(async (c) => {
    const row = await load(c, s, id, true);
    const prior = await receipt(c, s, id, input.operationId, input);
    if (prior) return prior;
    const d = document(row);
    if (d.version !== input.expectedVersion)
      return fail(
        409,
        "version_changed",
        "Ticket routing changed. Reload before saving.",
      );
    const approvalRoutesChanged = !isDeepStrictEqual(input.profile.approvalRoutes ?? {}, d.profile.approvalRoutes ?? {});
    if (approvalRoutesChanged && !row.can_save_partner_defaults)
      return fail(403, "forbidden", "A company administrator must configure approval roles.");
    if (s.role !== "admin") {
      const other = s.role === "partner" ? "vendor" : "partner";
      if (!isDeepStrictEqual(input.profile.approvalRoutes?.[other] ?? null, d.profile.approvalRoutes?.[other] ?? null))
        return fail(403, "forbidden", "Each company controls its own approval roles.");
    }
    const referenceOnly =
      TICKET_ROUTING_FIELDS.every(
        (f) =>
          f.key === "partnerTrackingNumber" ||
          input.fields[f.key] === d.fields[f.key],
      ) &&
      isDeepStrictEqual(input.profile, d.profile) &&
      isDeepStrictEqual(input.allocations, d.allocations) &&
      (!input.serviceBinding ||
        isDeepStrictEqual(input.serviceBinding, d.serviceBinding));
    if (referenceOnly && !input.saveAsPartnerDefault) {
      return store(c, s, row, input.operationId, input, {
        ...d,
        fields: {
          ...d.fields,
          partnerTrackingNumber: input.fields.partnerTrackingNumber,
        },
        version: d.version + 1,
      });
    }
    if (
      ["approved", "awaiting_payment", "funds_dispersed"].includes(row.status)
    )
      return fail(
        409,
        "approved_claim",
        "Approved charges and coding require the existing correction/review workflow. The partner tracking reference may still be added separately.",
      );
    if (
      !["preparation", "field_review", "coding_review", "disputed"].includes(
        d.stage,
      )
    )
      return fail(
        409,
        "submitted_revision",
        "Return the submission to correction review before changing its coding.",
      );
    const catalog = await catalogMatches(c, row);
    const matches = catalog.filter(
      (item) =>
        item.code === input.fields.serviceCode &&
        (!input.serviceBinding ||
          item.partnerWorkTypeId === input.serviceBinding.partnerWorkTypeId),
    );
    if (input.fields.serviceCode && matches.length !== 1)
      return fail(
        409,
        "catalog_match_required",
        "Select the exact matched service from this partner catalog; missing or ambiguous codes need catalog review.",
      );
    if (
      input.allocations.some(
        (a) =>
          a.serviceCode && !catalog.some((item) => item.code === a.serviceCode),
      )
    )
      return fail(
        409,
        "catalog_match_required",
        "Allocation service codes must come from the matched partner catalog.",
      );
    const selected = matches[0];
    const serviceBinding = selected
      ? {
          partnerWorkTypeId: selected.partnerWorkTypeId,
          canonicalServiceId: selected.canonicalServiceId,
          mappingVersion: selected.mappingVersion,
          catalogSourceHash: selected.catalogSourceHash,
          code: selected.code,
        }
      : null;
    const next = {
      ...d,
      fields: input.fields,
      profile: input.profile,
      serviceBinding,
      allocations: input.allocations,
      version: d.version + 1,
    } as TicketRoutingDocument;
    if (input.saveAsPartnerDefault) {
      if (!row.can_save_partner_defaults)
        return fail(
          403,
          "admin_required",
          "Only a company administrator may change partner routing defaults.",
        );
      await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
        `ticket-routing-profile:${row.vendor_id}:${row.partner_id}`,
      ]);
      const savedProfile = (
        await c.query(
          "SELECT ticket_routing_profile FROM vendor_partner_billing_settings WHERE vendor_id=$1 AND partner_id=$2 FOR UPDATE",
          [row.vendor_id, row.partner_id],
        )
      ).rows[0]?.ticket_routing_profile;
      if (
        (savedProfile?.version ?? null) !==
        (input.expectedPartnerProfileVersion ?? null)
      )
        return fail(
          409,
          "profile_changed",
          "Partner routing defaults changed. Reload before replacing them.",
        );
      next.profile = {
        ...next.profile,
        version: (savedProfile?.version ?? 0) + 1,
      };
      // A ticket may have an older policy snapshot. Saving this company's
      // defaults must never replace the other company's newer sign-off rules.
      const defaultProfile = { ...next.profile };
      if (s.role !== "admin") {
        const other = s.role === "partner" ? "vendor" : "partner";
        defaultProfile.approvalRoutes = { ...next.profile.approvalRoutes, [other]: savedProfile?.approvalRoutes?.[other] };
      }
      await c.query(
        "INSERT INTO vendor_partner_billing_settings(vendor_id,partner_id,ticket_routing_profile) VALUES($1,$2,$3::jsonb) ON CONFLICT(vendor_id,partner_id) DO UPDATE SET ticket_routing_profile=excluded.ticket_routing_profile,updated_at=now()",
        [row.vendor_id, row.partner_id, JSON.stringify(defaultProfile)],
      );
    }
    return store(c, s, row, input.operationId, input, next);
  });
}
export async function transitionTicketRouting(
  s: SessionPayload,
  id: number,
  raw: unknown,
) {
  const input = routingEventSchema.parse(raw);
  return transaction(async (c) => {
    const row = await load(c, s, id, true);
    const prior = await receipt(c, s, id, input.operationId, input);
    if (prior) return prior;
    const d = document(row);
    if (d.version !== input.expectedVersion)
      return fail(
        409,
        "version_changed",
        "Ticket routing changed. Reload before recording this action.",
      );
    if (!canTransitionTicketRouting(d, input.stage))
      return fail(
        409,
        "invalid_transition",
        "This action is not available at the current stage.",
      );
    if (
      ["field_review", "ticket_approved", "invoice_approved"].includes(
        input.stage,
      ) &&
      s.role !== "partner" &&
      s.role !== "admin"
    )
      return fail(
        403,
        "partner_approval_required",
        "Only the partner reviewer may record partner verification or approval.",
      );
    if (
      [
        "sent",
        "received",
        "invoice_submitted",
        "payment_issued",
        "reconciled",
      ].includes(input.stage) &&
      !input.reference.trim()
    )
      return fail(
        400,
        "reference_required",
        "Enter the actual submission receipt, document, or remittance reference.",
      );
    if (input.stage === "disputed" && !input.note.trim())
      return fail(
        400,
        "reason_required",
        "Record the reason a correction is needed.",
      );
    if (["ticket_approved", "invoice_approved"].includes(input.stage)) {
      try {
        const proof = reviewedSubmission(row, row.submission_revision);
        await assertTicketApprovalRouteComplete({ execute: async query => {
          const compiled = new PgDialect().sqlToQuery(query);
          return c.query(compiled.sql, compiled.params);
        } }, row, proof?.digest, proof?.approvalRoutes);
      } catch (error) {
        if (error instanceof TicketSubmissionError) return fail(409, "incomplete", error.message);
        throw error;
      }
    }
    const finance = await financialContext(c, id);
    if (["ready", "sent", "invoice_submitted"].includes(input.stage)) {
      const errors = ticketRoutingProblems(
        d,
        finance.totalCents,
        finance.lineItems.map((r) => r.id),
        d.events.some(
          (e) => e.stage === "field_review" && Boolean(e.reference),
        ),
        d.stage === "ready" && d.taxJurisdictionSnapshot ? d.taxJurisdictionSnapshot.label : row.tax_jurisdiction_label,
      );
      if (errors.length) return fail(409, "incomplete", errors.join("; "));
    }
    if (input.stage === "field_review" && !input.reference.trim())
      return fail(
        400,
        "verification_required",
        "Record the signed field ticket or verification reference.",
      );
    if (["invoice_submitted","invoice_approved"].includes(input.stage) && !finance.invoices.length) return fail(409,"invoice_required","Issue the invoice before recording its submission or approval.");
    if (input.stage === "payment_issued" && !input.amountCents)
      return fail(400, "amount_required", "Record the remittance amount.");
    const paid =
      d.events
        .filter((e) => e.stage === "payment_issued")
        .reduce((sum, e) => sum + (e.amountCents ?? 0), 0) +
      (input.stage === "payment_issued" ? (input.amountCents ?? 0) : 0);
    if (
      ["payment_issued", "reconciled"].includes(input.stage) &&
      finance.invoiceTotalCents === null &&
      d.profile.route !== "self_billing"
    )
      return fail(
        409,
        "invoice_required",
        "Generate the invoice before recording or reconciling its payment.",
      );
    const payable = finance.invoiceTotalCents ?? finance.totalCents;
    if (paid > payable)
      return fail(
        409,
        "overpayment",
        "Remittances exceed this ticket's invoiced balance. Reconcile the discrepancy first.",
      );
    if (input.stage === "reconciled" && paid !== payable)
      return fail(
        409,
        "balance_remaining",
        "A remaining balance prevents full reconciliation.",
      );
    const submissionRevision =
      d.submissionRevision + (input.stage === "sent" ? 1 : 0);
    const next: TicketRoutingDocument = {
      ...d,
      version: d.version + 1,
      stage: input.stage,
      submissionRevision,
      ...(input.stage === "ready" ? {taxJurisdictionSnapshot:{label:row.tax_jurisdiction_label??null,resolvedAt:row.tax_jurisdiction_resolved_at instanceof Date ? row.tax_jurisdiction_resolved_at.toISOString() : row.tax_jurisdiction_resolved_at??null}} : {}),
      events: [
        ...d.events,
        {
          ...input,
          at: new Date().toISOString(),
          actorId: s.userId!,
          submissionRevision,
        },
      ],
    };
    if (input.stage === "sent")
      await c.query(
        "INSERT INTO assistant_action_audit(user_id,actor_role,vendor_id,partner_id,client_surface,input_mode,provider,tool_name,action_type,target_type,target_id,tool_output,result_status) VALUES($1,$2,$3,$4,'sitecom','typed','canonical','ticket_routing','snapshot','ticket-routing-submission',$5,$6::jsonb,'completed')",
        [
          s.userId,
          s.role,
          row.vendor_id,
          row.partner_id,
          String(id),
          JSON.stringify({
            revision: submissionRevision,
            document: next,
            finance,
            evidence: row.proof_submissions ?? [],
            recordedAt: new Date().toISOString(),
          }),
        ],
      );
    return store(c, s, row, input.operationId, input, next);
  });
}
