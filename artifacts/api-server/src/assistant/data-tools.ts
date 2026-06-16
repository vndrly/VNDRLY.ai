// Read-only data tools the assistant can call to answer real
// operational questions ("how many tickets are open at site X?",
// "what's our vendor's average rating this month?", "show me the GPS
// trail for ticket 1234").
//
// All five tools share the same shape: they take a JSON input object,
// re-check the caller's role + org scope, run a single bounded SELECT
// against the prod Neon DB, and return a JSON-stringified summary the
// model can quote. No tool here ever writes a row.
//
// Scoping rules (defense-in-depth — the model is *also* told these in
// the system prompt, but we enforce them here regardless):
//   admin           → unrestricted reads
//   partner         → only their own partnerId's tickets/sites/visits/
//                     ratings; cross-vendor reads are filtered to
//                     vendors that have worked at this partner's sites
//   vendor          → only their own vendorId's tickets/ratings/crew
//   field_employee  → only their own assigned tickets; visit counts
//                     limited to sites they have worked
//
// Every result is capped (LIMIT 50 max) and date ranges are clamped
// to [1, 365] days so a runaway model call can't OOM the DB pool.

import { and, eq, gte, lte, ne, desc, sql, count, avg, max, min, sum } from "drizzle-orm";
import {
  db,
  ticketsTable,
  ticketStatusHistoryTable,
  gpsLogsTable,
  vendorRatingsTable,
  siteVisitsTable,
  siteLocationsTable,
  invoicesTable,
} from "@workspace/db";
import type { SessionPayload } from "../lib/session";
import { resolveDataToolSession } from "./session-scope";
import {
  queryTicketSummary,
  queryTicketAuditTrail,
  queryTicketLineItems,
  queryTicketComments,
} from "./ticket-intel";

// ─────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────

const MAX_LIMIT = 50;
const DEFAULT_LIMIT = 10;
const MAX_SINCE_DAYS = 365;
const DEFAULT_SINCE_DAYS = 30;

function clampLimit(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(n)));
}

function clampSinceDays(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_SINCE_DAYS;
  return Math.min(MAX_SINCE_DAYS, Math.max(1, Math.floor(n)));
}

function sinceDate(days: number): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d;
}

function err(message: string): string {
  return JSON.stringify({ error: message });
}

// Block field employees from org-wide invoice totals only — billing
// is outside the field portal. Ticket-level and scoped KPI tools
// still run with ticketScopeFilters limited to their assignments.
function blockFieldEmployeeInvoices(session: SessionPayload): string | null {
  if (session.role === "field_employee") {
    return err("Field employees don't see invoice totals.");
  }
  return null;
}

// Build visit scoping filters. Field employees see check-ins at sites
// where they have (or had) assigned tickets — never partner-wide totals.
function visitScopeFilters(session: SessionPayload): unknown[] | null {
  if (session.role === "admin") return [];
  if (session.role === "partner" && session.partnerId) {
    return [
      sql`${siteVisitsTable.siteLocationId} IN (SELECT id FROM site_locations WHERE partner_id = ${session.partnerId})`,
    ];
  }
  if (session.role === "vendor" && session.vendorId) {
    return [eq(siteVisitsTable.hostVendorId, session.vendorId)];
  }
  if (session.role === "field_employee" && session.vendorPeopleId) {
    return [
      sql`${siteVisitsTable.siteLocationId} IN (
        SELECT DISTINCT site_location_id FROM tickets
        WHERE field_employee_id IN (
          SELECT id FROM field_employees WHERE vendor_people_id = ${session.vendorPeopleId}
        )
      )`,
    ];
  }
  return null;
}

// Build the org-scoping ticket filter for the caller. Returns an array
// of drizzle conditions that the caller `and(...)`s into their WHERE.
// Returns null if the caller has no resolvable org scope (refused
// upstream by the calling tool).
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

// ─────────────────────────────────────────────────────────────────
// Tool: query_tickets
// ─────────────────────────────────────────────────────────────────

interface QueryTicketsInput {
  status?: string;
  vendorId?: number;
  partnerId?: number;
  siteId?: number;
  sinceDays?: number;
  limit?: number;
  countOnly?: boolean;
}

async function queryTickets(input: QueryTicketsInput, session: SessionPayload): Promise<string> {
  const scope = ticketScopeFilters(session);
  if (scope === null) return err("No org scope on this session.");

  const filters: unknown[] = [...scope];
  const days = clampSinceDays(input.sinceDays ?? DEFAULT_SINCE_DAYS);
  filters.push(gte(ticketsTable.createdAt, sinceDate(days)));

  if (typeof input.status === "string" && input.status.length > 0) {
    filters.push(eq(ticketsTable.status, input.status));
  }
  if (typeof input.vendorId === "number") {
    // Partner can ask about any vendor that has worked their sites; the
    // existing partner scope already restricts the row set, so no extra
    // gate needed beyond what we already added.
    if (session.role === "vendor" && session.vendorId && input.vendorId !== session.vendorId) {
      return err("Vendors can only query their own tickets.");
    }
    filters.push(eq(ticketsTable.vendorId, input.vendorId));
  }
  if (typeof input.siteId === "number") {
    filters.push(eq(ticketsTable.siteLocationId, input.siteId));
  }

  if (input.countOnly) {
    const [row] = await db
      .select({ n: count() })
      .from(ticketsTable)
      .where(and(...(filters as Parameters<typeof and>)));
    return JSON.stringify({ count: row?.n ?? 0, sinceDays: days });
  }

  const limit = clampLimit(input.limit ?? DEFAULT_LIMIT);
  const rows = await db
    .select({
      id: ticketsTable.id,
      status: ticketsTable.status,
      siteLocationId: ticketsTable.siteLocationId,
      vendorId: ticketsTable.vendorId,
      workTypeId: ticketsTable.workTypeId,
      createdAt: ticketsTable.createdAt,
      checkInTime: ticketsTable.checkInTime,
      checkOutTime: ticketsTable.checkOutTime,
      startingMileage: ticketsTable.startingMileage,
      endingMileage: ticketsTable.endingMileage,
      unlockCount: ticketsTable.unlockCount,
    })
    .from(ticketsTable)
    .where(and(...(filters as Parameters<typeof and>)))
    .orderBy(desc(ticketsTable.createdAt))
    .limit(limit);
  return JSON.stringify({ tickets: rows, sinceDays: days, limit });
}

// ─────────────────────────────────────────────────────────────────
// Tool: query_gps_trail
// ─────────────────────────────────────────────────────────────────

interface QueryGpsTrailInput {
  ticketId?: number;
}

async function queryGpsTrail(input: QueryGpsTrailInput, session: SessionPayload): Promise<string> {
  if (typeof input.ticketId !== "number") return err("Missing 'ticketId'.");

  // Verify the caller can see this ticket using the same scope filter
  // queryTickets uses. One row check, then aggregate the trail.
  const scope = ticketScopeFilters(session);
  if (scope === null) return err("No org scope on this session.");
  const [tk] = await db
    .select({ id: ticketsTable.id })
    .from(ticketsTable)
    .where(and(eq(ticketsTable.id, input.ticketId), ...(scope as Parameters<typeof and>)))
    .limit(1);
  if (!tk) return err(`Ticket ${input.ticketId} not visible to your account.`);

  const [agg] = await db
    .select({
      points: count(),
      firstAt: min(gpsLogsTable.recordedAt),
      lastAt: max(gpsLogsTable.recordedAt),
      maxSpeedMps: max(gpsLogsTable.speedMps),
      minBattery: min(gpsLogsTable.batteryLevel),
    })
    .from(gpsLogsTable)
    .where(eq(gpsLogsTable.ticketId, input.ticketId));

  // Last known position (single row) — useful for "where are they now?"
  const [last] = await db
    .select({
      latitude: gpsLogsTable.latitude,
      longitude: gpsLogsTable.longitude,
      eventType: gpsLogsTable.eventType,
      recordedAt: gpsLogsTable.recordedAt,
    })
    .from(gpsLogsTable)
    .where(eq(gpsLogsTable.ticketId, input.ticketId))
    .orderBy(desc(gpsLogsTable.recordedAt))
    .limit(1);

  return JSON.stringify({
    ticketId: input.ticketId,
    points: agg?.points ?? 0,
    firstAt: agg?.firstAt ?? null,
    lastAt: agg?.lastAt ?? null,
    maxSpeedMps: agg?.maxSpeedMps ?? null,
    minBatteryLevel: agg?.minBattery ?? null,
    last: last ?? null,
  });
}

// ─────────────────────────────────────────────────────────────────
// Tool: query_vendor_performance
// ─────────────────────────────────────────────────────────────────

interface QueryVendorPerformanceInput {
  vendorId?: number;
  sinceDays?: number;
}

async function queryVendorPerformance(
  input: QueryVendorPerformanceInput,
  session: SessionPayload,
): Promise<string> {
  const days = clampSinceDays(input.sinceDays ?? DEFAULT_SINCE_DAYS);
  const since = sinceDate(days);

  // Decide which vendor(s) the caller may see.
  const ratingFilters: unknown[] = [gte(vendorRatingsTable.createdAt, since)];
  if (session.role === "vendor" && session.vendorId) {
    if (typeof input.vendorId === "number" && input.vendorId !== session.vendorId) {
      return err("Vendors can only query their own performance numbers.");
    }
    ratingFilters.push(eq(vendorRatingsTable.vendorId, session.vendorId));
  } else if (session.role === "partner" && session.partnerId) {
    ratingFilters.push(eq(vendorRatingsTable.partnerId, session.partnerId));
    if (typeof input.vendorId === "number") {
      ratingFilters.push(eq(vendorRatingsTable.vendorId, input.vendorId));
    }
  } else if (session.role === "admin") {
    if (typeof input.vendorId === "number") {
      ratingFilters.push(eq(vendorRatingsTable.vendorId, input.vendorId));
    }
  } else {
    return err("No org scope on this session.");
  }

  const [ratings] = await db
    .select({
      n: count(),
      avgRating: avg(vendorRatingsTable.rating),
      maxRating: max(vendorRatingsTable.rating),
      minRating: min(vendorRatingsTable.rating),
    })
    .from(vendorRatingsTable)
    .where(and(...(ratingFilters as Parameters<typeof and>)));

  // Kickback rate over the same window. We count distinct tickets with
  // any kicked_back transition vs total tickets in scope.
  const ticketScope = ticketScopeFilters(session) ?? [];
  const ticketFilters: unknown[] = [
    ...ticketScope,
    gte(ticketsTable.createdAt, since),
  ];
  if (typeof input.vendorId === "number") {
    ticketFilters.push(eq(ticketsTable.vendorId, input.vendorId));
  }
  const [tickets] = await db
    .select({ total: count() })
    .from(ticketsTable)
    .where(and(...(ticketFilters as Parameters<typeof and>)));

  // Distinct ticket IDs that hit kicked_back at least once within the
  // window. Joined with the ticket scope so partners only see their
  // sites and vendors only see their own jobs.
  const [kickbacks] = await db
    .select({ n: sql<number>`count(distinct ${ticketStatusHistoryTable.ticketId})` })
    .from(ticketStatusHistoryTable)
    .innerJoin(ticketsTable, eq(ticketsTable.id, ticketStatusHistoryTable.ticketId))
    .where(
      and(
        eq(ticketStatusHistoryTable.toStatus, "kicked_back"),
        gte(ticketStatusHistoryTable.createdAt, since),
        ...(ticketFilters as Parameters<typeof and>),
      ),
    );

  const totalN = Number(tickets?.total ?? 0);
  const kickN = Number(kickbacks?.n ?? 0);
  const kickbackRate = totalN > 0 ? kickN / totalN : null;

  return JSON.stringify({
    sinceDays: days,
    vendorId: input.vendorId ?? null,
    ratings: {
      n: ratings?.n ?? 0,
      avg: ratings?.avgRating ?? null,
      min: ratings?.minRating ?? null,
      max: ratings?.maxRating ?? null,
    },
    tickets: {
      total: totalN,
      kicked_back: kickN,
      kickback_rate: kickbackRate,
    },
  });
}

// ─────────────────────────────────────────────────────────────────
// Tool: query_visits (visitor / guest check-ins per site)
// ─────────────────────────────────────────────────────────────────

interface QueryVisitsInput {
  siteId?: number;
  sinceDays?: number;
  activeOnly?: boolean;
}

async function queryVisits(input: QueryVisitsInput, session: SessionPayload): Promise<string> {
  const scope = visitScopeFilters(session);
  if (scope === null) return err("No org scope on this session.");

  const days = clampSinceDays(input.sinceDays ?? 7);
  const since = sinceDate(days);

  const filters: unknown[] = [...scope, gte(siteVisitsTable.checkInTime, since)];

  if (typeof input.siteId === "number") {
    filters.push(eq(siteVisitsTable.siteLocationId, input.siteId));
  }
  if (input.activeOnly) {
    filters.push(sql`${siteVisitsTable.checkOutTime} IS NULL`);
  }

  const [agg] = await db
    .select({
      total: count(),
      withSafetyAck: sql<number>`count(*) filter (where ${siteVisitsTable.safetyAcknowledgedAt} is not null)`,
    })
    .from(siteVisitsTable)
    .where(and(...(filters as Parameters<typeof and>)));

  return JSON.stringify({
    sinceDays: days,
    siteId: input.siteId ?? null,
    activeOnly: !!input.activeOnly,
    total: Number(agg?.total ?? 0),
    withSafetyAck: Number(agg?.withSafetyAck ?? 0),
  });
}

// ─────────────────────────────────────────────────────────────────
// Tool: query_field_metrics — aggregate KPIs
// ─────────────────────────────────────────────────────────────────

interface QueryFieldMetricsInput {
  sinceDays?: number;
  vendorId?: number;
  partnerId?: number;
  siteId?: number;
}

async function queryFieldMetrics(
  input: QueryFieldMetricsInput,
  session: SessionPayload,
): Promise<string> {
  const scope = ticketScopeFilters(session);
  if (scope === null) return err("No org scope on this session.");

  const days = clampSinceDays(input.sinceDays ?? DEFAULT_SINCE_DAYS);
  const since = sinceDate(days);
  const filters: unknown[] = [...scope, gte(ticketsTable.createdAt, since)];

  if (typeof input.vendorId === "number") {
    if (session.role === "vendor" && session.vendorId && input.vendorId !== session.vendorId) {
      return err("Vendors can only query their own metrics.");
    }
    filters.push(eq(ticketsTable.vendorId, input.vendorId));
  }
  if (typeof input.siteId === "number") {
    filters.push(eq(ticketsTable.siteLocationId, input.siteId));
  }

  // Aggregate row: counts by lifecycle bucket + duration + mileage.
  const [agg] = await db
    .select({
      total: count(),
      completed: sql<number>`count(*) filter (where ${ticketsTable.status} in ('completed','closed','approved','funds_dispersed'))`,
      open: sql<number>`count(*) filter (where ${ticketsTable.status} in ('initiated','in_progress','pending_review','submitted','awaiting_acceptance'))`,
      kickedBack: sql<number>`count(*) filter (where ${ticketsTable.status} = 'kicked_back')`,
      cancelled: sql<number>`count(*) filter (where ${ticketsTable.status} = 'cancelled')`,
      avgOnSiteMinutes: sql<number | null>`avg(extract(epoch from (${ticketsTable.checkOutTime} - ${ticketsTable.checkInTime})) / 60.0) filter (where ${ticketsTable.checkInTime} is not null and ${ticketsTable.checkOutTime} is not null)`,
      totalMiles: sql<number | null>`sum((${ticketsTable.endingMileage} - ${ticketsTable.startingMileage})) filter (where ${ticketsTable.endingMileage} is not null and ${ticketsTable.startingMileage} is not null)`,
      withMobileGps: sql<number>`count(distinct ${ticketsTable.id}) filter (where exists (select 1 from gps_logs g where g.ticket_id = ${ticketsTable.id}))`,
      withOdometer: sql<number>`count(*) filter (where ${ticketsTable.startingMileage} is not null or ${ticketsTable.endingMileage} is not null)`,
    })
    .from(ticketsTable)
    .where(and(...(filters as Parameters<typeof and>)));

  const totalN = Number(agg?.total ?? 0);
  const compN = Number(agg?.completed ?? 0);
  const kickN = Number(agg?.kickedBack ?? 0);

  return JSON.stringify({
    sinceDays: days,
    scope: {
      role: session.role,
      vendorId: input.vendorId ?? session.vendorId ?? null,
      partnerId: session.partnerId ?? null,
      siteId: input.siteId ?? null,
    },
    tickets: {
      total: totalN,
      completed: compN,
      open: Number(agg?.open ?? 0),
      kicked_back: kickN,
      cancelled: Number(agg?.cancelled ?? 0),
      completion_rate: totalN > 0 ? compN / totalN : null,
      kickback_rate: totalN > 0 ? kickN / totalN : null,
    },
    avg_on_site_minutes: agg?.avgOnSiteMinutes ?? null,
    total_miles_logged: agg?.totalMiles ?? null,
    mobile_capture: {
      tickets_with_gps_trail: Number(agg?.withMobileGps ?? 0),
      tickets_with_odometer: Number(agg?.withOdometer ?? 0),
    },
  });
}

// ─────────────────────────────────────────────────────────────────
// Tool: query_invoice_summary — aggregated $ totals (vendor/partner/admin)
// ─────────────────────────────────────────────────────────────────

interface QueryInvoiceSummaryInput {
  sinceDays?: number;
  status?: string;
}

async function queryInvoiceSummary(
  input: QueryInvoiceSummaryInput,
  session: SessionPayload,
): Promise<string> {
  const refusal = blockFieldEmployeeInvoices(session);
  if (refusal) return refusal;
  const days = clampSinceDays(input.sinceDays ?? DEFAULT_SINCE_DAYS);
  const since = sinceDate(days);
  const filters: unknown[] = [gte(invoicesTable.createdAt, since)];
  if (typeof input.status === "string" && input.status.length > 0) {
    filters.push(eq(invoicesTable.status, input.status));
  }
  if (session.role === "vendor" && session.vendorId) {
    filters.push(eq(invoicesTable.vendorId, session.vendorId));
  } else if (session.role === "partner" && session.partnerId) {
    filters.push(eq(invoicesTable.partnerId, session.partnerId));
  } else if (session.role !== "admin") {
    return err("No org scope on this session.");
  }
  const [agg] = await db
    .select({
      n: count(),
      totalBilled: sum(invoicesTable.total),
      totalPaid: sum(invoicesTable.paidAmount),
      open: sql<number>`count(*) filter (where ${invoicesTable.status} != 'paid')`,
      pastDue: sql<number>`count(*) filter (where ${invoicesTable.status} != 'paid' and ${invoicesTable.dueDate} < now())`,
    })
    .from(invoicesTable)
    .where(and(...(filters as Parameters<typeof and>)));
  return JSON.stringify({
    sinceDays: days,
    invoices: {
      n: Number(agg?.n ?? 0),
      total_billed: agg?.totalBilled ?? null,
      total_paid: agg?.totalPaid ?? null,
      open: Number(agg?.open ?? 0),
      past_due: Number(agg?.pastDue ?? 0),
    },
  });
}

// ─────────────────────────────────────────────────────────────────
// Public dispatcher
// ─────────────────────────────────────────────────────────────────

export const DATA_TOOL_NAMES = [
  "query_tickets",
  "query_ticket_summary",
  "query_ticket_audit_trail",
  "query_ticket_line_items",
  "query_ticket_comments",
  "query_gps_trail",
  "query_vendor_performance",
  "query_visits",
  "query_field_metrics",
  "query_invoice_summary",
] as const;

export type DataToolName = (typeof DATA_TOOL_NAMES)[number];

export function isDataTool(name: string): name is DataToolName {
  return (DATA_TOOL_NAMES as readonly string[]).includes(name);
}

export async function runDataTool(
  name: DataToolName,
  input: unknown,
  session: SessionPayload,
): Promise<string> {
  const scoped = await resolveDataToolSession(session);
  const args = (input ?? {}) as Record<string, unknown>;
  switch (name) {
    case "query_tickets":
      return queryTickets(args as QueryTicketsInput, scoped);
    case "query_ticket_summary":
      return queryTicketSummary(args, scoped);
    case "query_ticket_audit_trail":
      return queryTicketAuditTrail(args, scoped);
    case "query_ticket_line_items":
      return queryTicketLineItems(args, scoped);
    case "query_ticket_comments":
      return queryTicketComments(args, scoped);
    case "query_gps_trail":
      return queryGpsTrail(args as QueryGpsTrailInput, scoped);
    case "query_vendor_performance":
      return queryVendorPerformance(args as QueryVendorPerformanceInput, scoped);
    case "query_visits":
      return queryVisits(args as QueryVisitsInput, scoped);
    case "query_field_metrics":
      return queryFieldMetrics(args as QueryFieldMetricsInput, scoped);
    case "query_invoice_summary":
      return queryInvoiceSummary(args as QueryInvoiceSummaryInput, scoped);
  }
}
