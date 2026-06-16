// Per-ticket read helpers for AskV data tools: summary + audit trail.
// Mirrors the ticket-detail read shape and GET /tickets/:id/transitions
// enrichment without pulling in the Express router.

import { aliasedTable, and, asc, desc, eq, sql } from "drizzle-orm";
import {
  db,
  ticketsTable,
  ticketStatusHistoryTable,
  ticketLineItemsTable,
  ticketNoteLogsTable,
  siteLocationsTable,
  siteWorkAssignmentsTable,
  vendorsTable,
  workTypesTable,
  fieldEmployeesTable,
  partnersTable,
  usersTable,
  vendorRatingsTable,
  invoiceTicketLinksTable,
  invoicesTable,
} from "@workspace/db";
import {
  applyAuditTrailFilters,
  transitionKindOf,
  type TransitionKind,
} from "../lib/audit-trail";
import type { SessionPayload } from "../lib/session";

const MAX_AUDIT_ROWS = 30;
const MAX_LINE_ITEMS = 50;
const MAX_COMMENTS = 20;
const COMMENT_PREVIEW_CHARS = 280;
const REINVITE_PATTERN = /^reassigned from vendor #(\d+) to vendor #(\d+)$/i;

function ticketScopeFilters(session: SessionPayload): unknown[] | null {
  if (session.role === "admin") return [];
  if (session.role === "partner" && session.partnerId) {
    return [
      sql`${ticketsTable.siteLocationId} IN (SELECT id FROM site_locations WHERE partner_id = ${session.partnerId})`,
    ];
  }
  if (session.role === "vendor" && session.vendorId) {
    return [eq(ticketsTable.vendorId, session.vendorId)];
  }
  if (session.role === "field_employee" && session.vendorPeopleId) {
    return [
      sql`${ticketsTable.fieldEmployeeId} IN (SELECT id FROM field_employees WHERE vendor_people_id = ${session.vendorPeopleId})`,
    ];
  }
  return null;
}

function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

const DEFAULT_SITE_RADIUS_METERS = 1609;

const createdByUsersAlias = aliasedTable(usersTable, "created_by_users");
const closedByUsersAlias = aliasedTable(usersTable, "closed_by_users");
const paymentDispersedByUsersAlias = aliasedTable(
  usersTable,
  "payment_dispersed_by_users",
);

export async function assertTicketVisible(
  session: SessionPayload,
  ticketId: number,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const scope = ticketScopeFilters(session);
  if (scope === null) {
    return { ok: false, message: "No org scope on this session." };
  }
  const [tk] = await db
    .select({ id: ticketsTable.id })
    .from(ticketsTable)
    .where(and(eq(ticketsTable.id, ticketId), ...(scope as Parameters<typeof and>)))
    .limit(1);
  if (!tk) {
    return {
      ok: false,
      message: `Ticket ${ticketId} not visible to your account.`,
    };
  }
  return { ok: true };
}

function enrichAuditRow<
  T extends {
    reason: string | null;
    fromStatus: string | null;
    toStatus: string;
  },
>(row: T, vendorNamesById: Map<number, string>) {
  let displayReason: string | null = row.reason;
  let fromVendorName: string | null = null;
  let toVendorName: string | null = null;
  if (row.reason) {
    const m = row.reason.match(REINVITE_PATTERN);
    if (m) {
      const fromId = Number(m[1]);
      const toId = Number(m[2]);
      fromVendorName = vendorNamesById.get(fromId) ?? `vendor #${fromId}`;
      toVendorName = vendorNamesById.get(toId) ?? `vendor #${toId}`;
      displayReason = `reassigned from ${fromVendorName} to ${toVendorName}`;
    }
  }
  return {
    ...row,
    kind: transitionKindOf(row.fromStatus, row.toStatus),
    displayReason,
    fromVendorName,
    toVendorName,
  };
}

export function parseAuditKindFilter(raw: unknown): TransitionKind[] | null {
  if (raw == null) return null;
  const list =
    typeof raw === "string"
      ? raw.split(",").map((s) => s.trim()).filter(Boolean)
      : Array.isArray(raw)
        ? raw.filter((v): v is string => typeof v === "string")
        : null;
  if (!list || list.length === 0) return null;
  const allowed = new Set([
    "created",
    "invite_sent",
    "accepted",
    "denied",
    "reinvited",
    "cancelled",
    "reactivated",
    "reopened",
    "other",
  ]);
  const out = list.filter((k): k is TransitionKind =>
    allowed.has(k as TransitionKind),
  );
  return out.length > 0 ? out : null;
}

export interface QueryTicketSummaryInput {
  ticketId?: number;
}

export async function queryTicketSummary(
  input: QueryTicketSummaryInput,
  session: SessionPayload,
): Promise<string> {
  if (typeof input.ticketId !== "number") {
    return JSON.stringify({ error: "Missing 'ticketId'." });
  }
  const gate = await assertTicketVisible(session, input.ticketId);
  if (!gate.ok) return JSON.stringify({ error: gate.message });

  const ticketId = input.ticketId;

  const [row] = await db
    .select({
      id: ticketsTable.id,
      status: ticketsTable.status,
      lifecycleState: ticketsTable.lifecycleState,
      intakeChannel: ticketsTable.intakeChannel,
      description: ticketsTable.description,
      notes: ticketsTable.notes,
      kickbackReason: ticketsTable.kickbackReason,
      siteLocationId: ticketsTable.siteLocationId,
      siteName: siteLocationsTable.name,
      siteCode: siteLocationsTable.siteCode,
      siteLatitude: siteLocationsTable.latitude,
      siteLongitude: siteLocationsTable.longitude,
      siteRadiusMeters: siteLocationsTable.siteRadiusMeters,
      siteAfe: siteLocationsTable.afe,
      partnerName: partnersTable.name,
      vendorId: ticketsTable.vendorId,
      vendorName: vendorsTable.name,
      workTypeName: workTypesTable.name,
      fieldEmployeeName: sql<string | null>`CASE WHEN ${fieldEmployeesTable.firstName} IS NOT NULL THEN ${fieldEmployeesTable.firstName} || ' ' || ${fieldEmployeesTable.lastName} ELSE NULL END`,
      afe: siteWorkAssignmentsTable.afe,
      scheduledStartAt: ticketsTable.scheduledStartAt,
      scheduledDurationMinutes: ticketsTable.scheduledDurationMinutes,
      foremanUserId: ticketsTable.foremanUserId,
      enRouteAt: ticketsTable.enRouteAt,
      arrivedAt: ticketsTable.arrivedAt,
      checkInTime: ticketsTable.checkInTime,
      checkOutTime: ticketsTable.checkOutTime,
      checkInLatitude: ticketsTable.checkInLatitude,
      checkInLongitude: ticketsTable.checkInLongitude,
      checkOutLatitude: ticketsTable.checkOutLatitude,
      checkOutLongitude: ticketsTable.checkOutLongitude,
      startingMileage: ticketsTable.startingMileage,
      endingMileage: ticketsTable.endingMileage,
      unlockCount: ticketsTable.unlockCount,
      unlockedAt: ticketsTable.unlockedAt,
      closedAt: ticketsTable.closedAt,
      closedByName: closedByUsersAlias.displayName,
      createdAt: ticketsTable.createdAt,
      createdByName: createdByUsersAlias.displayName,
      approvedAt: ticketsTable.approvedAt,
      paymentMethod: ticketsTable.paymentMethod,
      paymentReference: ticketsTable.paymentReference,
      paymentDispersedAt: ticketsTable.paymentDispersedAt,
      paymentDispersedByName: paymentDispersedByUsersAlias.displayName,
    })
    .from(ticketsTable)
    .leftJoin(
      siteLocationsTable,
      eq(ticketsTable.siteLocationId, siteLocationsTable.id),
    )
    .leftJoin(vendorsTable, eq(ticketsTable.vendorId, vendorsTable.id))
    .leftJoin(workTypesTable, eq(ticketsTable.workTypeId, workTypesTable.id))
    .leftJoin(
      fieldEmployeesTable,
      eq(ticketsTable.fieldEmployeeId, fieldEmployeesTable.id),
    )
    .leftJoin(partnersTable, eq(siteLocationsTable.partnerId, partnersTable.id))
    .leftJoin(
      createdByUsersAlias,
      eq(ticketsTable.createdById, createdByUsersAlias.id),
    )
    .leftJoin(closedByUsersAlias, eq(ticketsTable.closedById, closedByUsersAlias.id))
    .leftJoin(
      paymentDispersedByUsersAlias,
      eq(ticketsTable.paymentDispersedById, paymentDispersedByUsersAlias.id),
    )
    .leftJoin(
      siteWorkAssignmentsTable,
      and(
        eq(siteWorkAssignmentsTable.siteLocationId, ticketsTable.siteLocationId),
        eq(siteWorkAssignmentsTable.workTypeId, ticketsTable.workTypeId),
        eq(siteWorkAssignmentsTable.vendorId, ticketsTable.vendorId),
      ),
    )
    .where(eq(ticketsTable.id, ticketId))
    .limit(1);

  if (!row) {
    return JSON.stringify({ error: `Ticket ${ticketId} not found.` });
  }

  const [counts] = await db
    .select({
      lineItemCount: sql<number>`(select count(*)::int from ticket_line_items where ticket_id = ${ticketId})`,
      commentCount: sql<number>`(select count(*)::int from ticket_note_logs where ticket_id = ${ticketId} and deleted_at is null)`,
      gpsPointCount: sql<number>`(select count(*)::int from gps_logs where ticket_id = ${ticketId})`,
    })
    .from(ticketsTable)
    .where(eq(ticketsTable.id, ticketId))
    .limit(1);

  const [rating] = await db
    .select({
      rating: vendorRatingsTable.rating,
      review: vendorRatingsTable.review,
    })
    .from(vendorRatingsTable)
    .where(eq(vendorRatingsTable.ticketId, ticketId))
    .limit(1);

  const [invoiceLink] = await db
    .select({
      invoiceId: invoiceTicketLinksTable.invoiceId,
      status: invoicesTable.status,
      total: invoicesTable.total,
      paidAmount: invoicesTable.paidAmount,
    })
    .from(invoiceTicketLinksTable)
    .innerJoin(
      invoicesTable,
      eq(invoiceTicketLinksTable.invoiceId, invoicesTable.id),
    )
    .where(eq(invoiceTicketLinksTable.ticketId, ticketId))
    .limit(1);

  let milesDriven: number | null = null;
  const startMi =
    row.startingMileage != null ? Number(row.startingMileage) : null;
  const endMi = row.endingMileage != null ? Number(row.endingMileage) : null;
  if (
    startMi != null &&
    endMi != null &&
    Number.isFinite(startMi) &&
    Number.isFinite(endMi) &&
    endMi >= startMi
  ) {
    milesDriven = endMi - startMi;
  }

  let onSiteMinutes: number | null = null;
  if (row.checkInTime && row.checkOutTime) {
    onSiteMinutes =
      (new Date(row.checkOutTime).getTime() -
        new Date(row.checkInTime).getTime()) /
      60000;
  }

  let checkInWithinSiteRadius: boolean | null = null;
  if (
    row.checkInLatitude != null &&
    row.checkInLongitude != null &&
    row.siteLatitude != null &&
    row.siteLongitude != null
  ) {
    const radius = row.siteRadiusMeters ?? DEFAULT_SITE_RADIUS_METERS;
    const dist = distanceMeters(
      row.checkInLatitude,
      row.checkInLongitude,
      row.siteLatitude,
      row.siteLongitude,
    );
    checkInWithinSiteRadius = dist <= radius;
  }

  return JSON.stringify({
    ticketId,
    status: row.status,
    lifecycleState: row.lifecycleState,
    intakeChannel: row.intakeChannel,
    site: {
      id: row.siteLocationId,
      name: row.siteName,
      code: row.siteCode,
      partnerName: row.partnerName,
    },
    vendor: { id: row.vendorId, name: row.vendorName },
    workType: row.workTypeName,
    afe: row.afe ?? row.siteAfe ?? null,
    fieldEmployeeName: row.fieldEmployeeName,
    foremanUserId: row.foremanUserId,
    description: row.description,
    notes: row.notes,
    kickbackReason: row.kickbackReason,
    schedule: {
      scheduledStartAt: row.scheduledStartAt,
      scheduledDurationMinutes: row.scheduledDurationMinutes,
    },
    timeline: {
      createdAt: row.createdAt,
      createdByName: row.createdByName,
      enRouteAt: row.enRouteAt,
      arrivedAt: row.arrivedAt,
      checkInTime: row.checkInTime,
      checkOutTime: row.checkOutTime,
      onSiteMinutes,
      closedAt: row.closedAt,
      closedByName: row.closedByName,
      approvedAt: row.approvedAt,
    },
    mileage: {
      startingMileage: row.startingMileage,
      endingMileage: row.endingMileage,
      milesDriven,
    },
    geofence: {
      checkInWithinSiteRadius,
      siteRadiusMeters: row.siteRadiusMeters ?? DEFAULT_SITE_RADIUS_METERS,
    },
    payment: {
      method: row.paymentMethod,
      reference: row.paymentReference,
      dispersedAt: row.paymentDispersedAt,
      dispersedByName: row.paymentDispersedByName,
    },
    unlockCount: row.unlockCount,
    unlockedAt: row.unlockedAt,
    partnerRating: rating
      ? { rating: rating.rating, review: rating.review }
      : null,
    billing: invoiceLink
      ? {
          invoiceId: invoiceLink.invoiceId,
          status: invoiceLink.status,
          total: invoiceLink.total,
          paidAmount: invoiceLink.paidAmount,
        }
      : null,
    related: {
      lineItemCount: Number(counts?.lineItemCount ?? 0),
      commentCount: Number(counts?.commentCount ?? 0),
      hasGpsTrail: Number(counts?.gpsPointCount ?? 0) > 0,
      gpsPointCount: Number(counts?.gpsPointCount ?? 0),
    },
  });
}

export interface QueryTicketAuditTrailInput {
  ticketId?: number;
  limit?: number;
  kinds?: string | string[];
}

export async function queryTicketAuditTrail(
  input: QueryTicketAuditTrailInput,
  session: SessionPayload,
): Promise<string> {
  if (typeof input.ticketId !== "number") {
    return JSON.stringify({ error: "Missing 'ticketId'." });
  }
  const gate = await assertTicketVisible(session, input.ticketId);
  if (!gate.ok) return JSON.stringify({ error: gate.message });

  const ticketId = input.ticketId;
  const limitRaw = Number(input.limit);
  const limit =
    Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.min(MAX_AUDIT_ROWS, Math.floor(limitRaw))
      : MAX_AUDIT_ROWS;

  const rows = await db
    .select({
      id: ticketStatusHistoryTable.id,
      ticketId: ticketStatusHistoryTable.ticketId,
      fromStatus: ticketStatusHistoryTable.fromStatus,
      toStatus: ticketStatusHistoryTable.toStatus,
      actorUserId: ticketStatusHistoryTable.actorUserId,
      actorName: usersTable.displayName,
      actorRole: ticketStatusHistoryTable.actorRole,
      reason: ticketStatusHistoryTable.reason,
      createdAt: ticketStatusHistoryTable.createdAt,
    })
    .from(ticketStatusHistoryTable)
    .leftJoin(
      usersTable,
      eq(ticketStatusHistoryTable.actorUserId, usersTable.id),
    )
    .where(eq(ticketStatusHistoryTable.ticketId, ticketId))
    .orderBy(
      asc(ticketStatusHistoryTable.createdAt),
      asc(ticketStatusHistoryTable.id),
    );

  const vendorIdSet = new Set<number>();
  for (const r of rows) {
    if (!r.reason) continue;
    const m = r.reason.match(REINVITE_PATTERN);
    if (m) {
      vendorIdSet.add(Number(m[1]));
      vendorIdSet.add(Number(m[2]));
    }
  }
  const vendorNamesById = new Map<number, string>();
  if (vendorIdSet.size > 0) {
    const vendorRows = await db
      .select({ id: vendorsTable.id, name: vendorsTable.name })
      .from(vendorsTable)
      .where(
        sql`${vendorsTable.id} IN (${sql.join(
          Array.from(vendorIdSet).map((v) => sql`${v}`),
          sql`, `,
        )})`,
      );
    for (const v of vendorRows) {
      vendorNamesById.set(v.id, v.name);
    }
  }

  const enriched = rows.map((r) => enrichAuditRow(r, vendorNamesById));
  const kinds = parseAuditKindFilter(input.kinds);
  const filtered = applyAuditTrailFilters(enriched, {
    kinds,
    actorRoles: null,
    from: null,
    to: null,
  });
  const events = filtered.slice(-limit);

  return JSON.stringify({
    ticketId,
    totalEvents: filtered.length,
    returned: events.length,
    events,
  });
}

function previewComment(content: string): string {
  const trimmed = content.trim();
  if (trimmed.length <= COMMENT_PREVIEW_CHARS) return trimmed;
  return `${trimmed.slice(0, COMMENT_PREVIEW_CHARS)}…`;
}

export interface QueryTicketLineItemsInput {
  ticketId?: number;
  limit?: number;
}

export async function queryTicketLineItems(
  input: QueryTicketLineItemsInput,
  session: SessionPayload,
): Promise<string> {
  if (typeof input.ticketId !== "number") {
    return JSON.stringify({ error: "Missing 'ticketId'." });
  }
  const gate = await assertTicketVisible(session, input.ticketId);
  if (!gate.ok) return JSON.stringify({ error: gate.message });

  const ticketId = input.ticketId;
  const limitRaw = Number(input.limit);
  const limit =
    Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.min(MAX_LINE_ITEMS, Math.floor(limitRaw))
      : MAX_LINE_ITEMS;

  const rows = await db
    .select({
      id: ticketLineItemsTable.id,
      type: ticketLineItemsTable.type,
      description: ticketLineItemsTable.description,
      quantity: ticketLineItemsTable.quantity,
      unitPrice: ticketLineItemsTable.unitPrice,
      taxRate: ticketLineItemsTable.taxRate,
      createdAt: ticketLineItemsTable.createdAt,
    })
    .from(ticketLineItemsTable)
    .where(eq(ticketLineItemsTable.ticketId, ticketId))
    .orderBy(desc(ticketLineItemsTable.createdAt))
    .limit(limit);

  let subtotal = 0;
  let taxTotal = 0;
  const lineItems = rows.map((row) => {
    const qty = Number(row.quantity);
    const unit = Number(row.unitPrice);
    const rate = row.taxRate != null ? Number(row.taxRate) : 0;
    const lineSub = Number.isFinite(qty) && Number.isFinite(unit) ? qty * unit : 0;
    const lineTax =
      Number.isFinite(rate) && rate > 0 ? lineSub * rate : 0;
    subtotal += lineSub;
    taxTotal += lineTax;
    return {
      id: row.id,
      type: row.type,
      description: row.description,
      quantity: row.quantity,
      unitPrice: row.unitPrice,
      taxRate: row.taxRate,
      lineSubtotal: lineSub,
      lineTax,
      createdAt: row.createdAt,
    };
  });

  return JSON.stringify({
    ticketId,
    count: lineItems.length,
    subtotal,
    taxTotal,
    total: subtotal + taxTotal,
    lineItems,
  });
}

export interface QueryTicketCommentsInput {
  ticketId?: number;
  limit?: number;
}

export async function queryTicketComments(
  input: QueryTicketCommentsInput,
  session: SessionPayload,
): Promise<string> {
  if (typeof input.ticketId !== "number") {
    return JSON.stringify({ error: "Missing 'ticketId'." });
  }
  const gate = await assertTicketVisible(session, input.ticketId);
  if (!gate.ok) return JSON.stringify({ error: gate.message });

  const ticketId = input.ticketId;
  const limitRaw = Number(input.limit);
  const limit =
    Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.min(MAX_COMMENTS, Math.floor(limitRaw))
      : MAX_COMMENTS;
  const isAdmin = session.role === "admin";

  const [totalRow] = await db
    .select({
      total: sql<number>`count(*)::int`,
      active: sql<number>`count(*) filter (where ${ticketNoteLogsTable.deletedAt} is null)::int`,
    })
    .from(ticketNoteLogsTable)
    .where(eq(ticketNoteLogsTable.ticketId, ticketId));

  const rows = await db
    .select({
      id: ticketNoteLogsTable.id,
      content: ticketNoteLogsTable.content,
      deletedAt: ticketNoteLogsTable.deletedAt,
      createdAt: ticketNoteLogsTable.createdAt,
      createdByName: usersTable.displayName,
      createdByRole: usersTable.role,
    })
    .from(ticketNoteLogsTable)
    .leftJoin(usersTable, eq(ticketNoteLogsTable.createdById, usersTable.id))
    .where(eq(ticketNoteLogsTable.ticketId, ticketId))
    .orderBy(desc(ticketNoteLogsTable.createdAt))
    .limit(limit);

  const comments = rows.map((row) => {
    const isDeleted = row.deletedAt != null;
    const redact = isDeleted && !isAdmin;
    return {
      id: row.id,
      createdAt: row.createdAt,
      authorName: row.createdByName,
      authorRole: row.createdByRole,
      isDeleted,
      preview: redact ? "[removed]" : previewComment(row.content),
    };
  });

  return JSON.stringify({
    ticketId,
    totalComments: Number(totalRow?.total ?? 0),
    activeComments: Number(totalRow?.active ?? 0),
    returned: comments.length,
    comments,
  });
}
