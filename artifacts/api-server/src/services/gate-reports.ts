import { parseGateReportFilters, GateReportsError, type GateReportFilters, type GateReportRange, type GateReportRecordType, type GateReportKind, type GateReportFormat } from "./gate-report-filters";
export { parseGateReportFilters, GateReportsError, type GateReportFilters, type GateReportRange, type GateReportRecordType, type GateReportKind, type GateReportFormat } from "./gate-report-filters";
import { linkedGateScope,gateTrafficScope } from "./gate-links";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import PDFDocument from "pdfkit";
import { pool } from "@workspace/db";
import { sendGateReportAttachmentEmail, sendNotificationAlertEmail } from "../lib/sendgrid";
import type { SessionPayload } from "../lib/session";
import { createGateArrivalsService, GateArrivalsError } from "./gate-arrivals";
import { OfflineGateError } from "./gate-offline-observation";
import { gateEventTime } from "./gate-report-filters";

export type GateReportScope = ({ kind: "full_site" } | { kind: "company"; company: string }) & { linkedSiteIds?: number[] };
export type GateReportRow = Record<string, unknown> & {
  id: string;
  name?: string;
  company?: string | null;
  checkInTime?: string;
};
export type GateReportDelivery = {
  id: string;
  createdByUserId: number;
  recipientUserId: number;
  reportKind: GateReportKind;
  format: GateReportFormat;
  filters: GateReportFilters;
  recipientScope: GateReportScope;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
};
type GateReportRecipientCandidate = {
  userId: number;
  name: string;
  role: string;
  relationship?: "self" | "company" | "platform" | "unrelated";
  accountKind?: "standard" | "test" | "canonical_platform_admin" | "platform_admin";
  senderIsCompanyAdmin?: boolean;
};

export interface GateReportDependencies {
  resolveAccess(userId: number, filters: GateReportFilters, reportKind: GateReportKind): Promise<GateReportScope | null>;
  createDelivery(input: GateReportDelivery & { deliveryKey: string }): Promise<GateReportDelivery>;
  findDelivery(tokenHash: string): Promise<GateReportDelivery | null>;
  markSent(id: string, at: Date): Promise<void>;
  markOpened(id: string, at: Date): Promise<void>;
  queryRows(filters: GateReportFilters, scope: GateReportScope, reportKind: GateReportKind, session?: SessionPayload): Promise<GateReportRow[]>;
  resolveContext(filters: GateReportFilters): Promise<{ siteName: string; stationName: string }>;
  sendLink(input: { recipientUserId: number; url: string; token: string; reportKind: GateReportKind; format: GateReportFormat }): Promise<void>;
  sendAttachment(input: { recipientUserId: number; subject: string; filename: string; contentType: string; body: Buffer }): Promise<void>;
  listRecipientCandidates(
    filters: GateReportFilters,
    senderUserId: number,
    reportKind: GateReportKind,
  ): Promise<GateReportRecipientCandidate[]>;
  now(): Date;
}

const fail = (status: number, code: string): never => { throw new GateReportsError(status, code); };
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
function recipientCandidateIsSelectable(candidate: GateReportRecipientCandidate) {
  if (candidate.accountKind === "test" || candidate.relationship === "unrelated") return false;
  if (candidate.relationship === "platform") {
    return candidate.accountKind === "canonical_platform_admin" && candidate.senderIsCompanyAdmin === true;
  }
  return true;
}

const MULTI_SITE_REPORT = Symbol("multi-site-shift-notes");
/** All-site Shift Notes reuse the single-site permissions, renderer and delivery flow. */
function multiSiteDependencies(filters: GateReportFilters, kind: GateReportKind, base: GateReportDependencies): GateReportDependencies {
  const siteIds = filters.siteIds;
  if (!siteIds || (base as GateReportDependencies & { [MULTI_SITE_REPORT]?: boolean })[MULTI_SITE_REPORT]) return base;
  if (kind !== "shift_notes" || filters.range !== "30d" || filters.recordType !== "all" || filters.stationId || filters.search || filters.recordId)
    return fail(400, "gate_report.invalid_all_sites_scope");
  const single = (siteId: number): GateReportFilters => { const { siteIds: _allSites, ...rest } = filters; return { ...rest, siteId }; };
  const scoped: GateReportDependencies & { [MULTI_SITE_REPORT]: boolean } = {
    ...base, [MULTI_SITE_REPORT]: true,
    async resolveAccess(userId, _filters, reportKind) {
      const scopes = await Promise.all(siteIds.map(id => base.resolveAccess(userId, single(id), reportKind)));
      return scopes.every(scope => scope?.kind === "full_site") ? { kind: "full_site" } : null;
    },
    async queryRows(_filters, scope, reportKind, session) {
      const groups = await Promise.all(siteIds.map(async id => {
        const filter = single(id), context = await base.resolveContext(filter);
        return (await base.queryRows(filter, scope, reportKind, session)).map(row => ({ ...row, siteName: context.siteName }));
      }));
      const rows = groups.flat();
      if (rows.length > 25000) return fail(413, "gate_report.too_large");
      return rows;
    },
    async resolveContext() {
      const contexts = await Promise.all(siteIds.map(id => base.resolveContext(single(id))));
      return { siteName: contexts.map(context => context.siteName).join("; "), stationName: "All gates" };
    },
    async listRecipientCandidates(_filters, senderId, reportKind) {
      const lists = await Promise.all(siteIds.map(id => base.listRecipientCandidates(single(id), senderId, reportKind)));
      return (lists[0] ?? []).filter(candidate => lists.every(list => list.some(other => other.userId === candidate.userId && recipientCandidateIsSelectable(other))));
    },
  };
  return scoped;
}

function scopeCanView(viewer: GateReportScope, report: GateReportScope) {
  if (viewer.kind === "full_site") return true;
  return report.kind === "company" && report.company.toLowerCase() === viewer.company.toLowerCase();
}

export async function deliverGateReports(input: {
  senderUserId: number;
  recipientUserIds: number[];
  reportKind: GateReportKind;
  format: GateReportFormat;
  filters: GateReportFilters;
}, deps: GateReportDependencies = databaseGateReportDependencies) {
  const filters = parseGateReportFilters(input.filters);
  deps = multiSiteDependencies(filters, input.reportKind, deps);
  if (!input.recipientUserIds.length || input.recipientUserIds.some((id) => !Number.isSafeInteger(id) || id <= 0))
    fail(400, "gate_report.invalid_recipients");
  const recipients = [...new Set(input.recipientUserIds)];
  const senderScope = await deps.resolveAccess(input.senderUserId, filters, input.reportKind);
  if (!senderScope) throw new GateReportsError(403, "gate_report.forbidden");
  if (input.reportKind === "shift_notes" && senderScope.kind !== "full_site")
    fail(403, "gate_report.shift_notes_scope_required");
  const selectableRecipients = new Set(
    (await deps.listRecipientCandidates(filters, input.senderUserId, input.reportKind))
      .filter(recipientCandidateIsSelectable)
      .map((candidate) => candidate.userId),
  );
  if (recipients.some((recipientUserId) => !selectableRecipients.has(recipientUserId)))
    fail(403, "gate_report.recipient_forbidden");
  const resolvedRecipients = await Promise.all(recipients.map(async (recipientUserId) => ({
    recipientUserId,
    scope: await deps.resolveAccess(recipientUserId, filters, input.reportKind),
  })));
  const eligible: Array<{ recipientUserId: number; scope: GateReportScope }> = [];
  for (const recipient of resolvedRecipients) {
    if (!recipient.scope) throw new GateReportsError(403, "gate_report.recipient_forbidden");
    const recipientScope = recipient.scope;
    if (input.reportKind === "shift_notes" && recipientScope.kind !== "full_site")
      throw new GateReportsError(403, "gate_report.shift_notes_scope_required");
    if (
      senderScope.kind === "company" &&
      recipientScope.kind === "company" &&
      senderScope.company.toLowerCase() !== recipientScope.company.toLowerCase()
    ) fail(403, "gate_report.recipient_forbidden");
    eligible.push({ recipientUserId: recipient.recipientUserId, scope: recipientScope });
  }
  const results: Array<{ id: string; recipientUserId: number; expiresAt: string }> = [];
  for (const { recipientUserId, scope: recipientAccess } of eligible) {
    if (!recipientAccess) fail(403, "gate_report.recipient_forbidden");
    const reportScope = senderScope.kind === "company" ? senderScope : recipientAccess;
    const token = randomBytes(32).toString("base64url");
    const createdAt = deps.now();
    const delivery = await deps.createDelivery({
      id: randomUUID(),
      createdByUserId: input.senderUserId,
      recipientUserId,
      reportKind: input.reportKind,
      format: input.format,
      filters,
      recipientScope: reportScope,
      tokenHash: tokenHash(token),
      deliveryKey: `${input.senderUserId}:${recipientUserId}:${input.reportKind}:${input.format}:${tokenHash(token).slice(0, 16)}`,
      expiresAt: new Date(createdAt.getTime() + 24 * 60 * 60_000),
      revokedAt: null,
    });
    const base = process.env.APP_URL?.replace(/\/$/, "") || "https://vndrly.ai";
    const url = `${base}/gate/history?reportToken=${encodeURIComponent(token)}`;
    await deps.sendLink({ recipientUserId, url, token, reportKind: input.reportKind, format: input.format });
    await deps.markSent(delivery.id, deps.now());
    results.push({ id: delivery.id, recipientUserId, expiresAt: delivery.expiresAt.toISOString() });
  }
  return results;
}

const rangeLabels: Record<GateReportRange, string> = {
  custom: "Requested Time Window",
  current_shift: "Current Shift",
  previous_shift: "Previous Shift",
  "24h": "Last 24 Hours",
  "7d": "Last 7 Days",
  "14d": "Last 14 Days",
  "30d": "Last 30 Days",
  "90d": "Last 90 Days",
  "1y": "Last 365 Days",
};

export async function emailGateReportAttachments(input: {
  session?: SessionPayload;
  senderUserId: number;
  recipientUserIds: number[];
  reportKind: GateReportKind;
  format: GateReportFormat;
  filters: GateReportFilters;
}, deps: GateReportDependencies = databaseGateReportDependencies) {
  const filters = parseGateReportFilters(input.filters);
  deps = multiSiteDependencies(filters, input.reportKind, deps);
  const recipients = [...new Set(input.recipientUserIds)];
  if (!recipients.length || recipients.some((id) => !Number.isSafeInteger(id) || id <= 0))
    fail(400, "gate_report.invalid_recipients");
  const allowed = new Set((await listGateReportRecipients({
    senderUserId: input.senderUserId,
    reportKind: input.reportKind,
    filters,
  }, deps)).map((recipient) => recipient.userId));
  if (recipients.some((id) => !allowed.has(id))) fail(403, "gate_report.recipient_forbidden");
  const senderScope = await deps.resolveAccess(input.senderUserId, filters, input.reportKind);
  if (!senderScope) throw new GateReportsError(403, "gate_report.forbidden");
  const subjectPrefix = input.reportKind === "history" ? "Search History" : "Shift Notes";
  const subject = `${subjectPrefix} — ${rangeLabels[filters.range]}`;
  for (const recipientUserId of recipients) {
    const recipientScope = await deps.resolveAccess(recipientUserId, filters, input.reportKind);
    if (!recipientScope) throw new GateReportsError(403, "gate_report.recipient_forbidden");
    const reportScope: GateReportScope = senderScope.kind === "company" ? {...senderScope} : {...recipientScope};
    if(input.session && filters.stationId && deps === databaseGateReportDependencies) {
      const linked=await linkedGateScope(pool,input.session,filters.siteId);
      reportScope.linkedSiteIds=[];
      for(const siteId of linked.siteIds) {
        const siteFilter={...filters,siteId,stationId:undefined};
        const sender=await deps.resolveAccess(input.senderUserId,siteFilter,input.reportKind);
        const recipient=await deps.resolveAccess(recipientUserId,siteFilter,input.reportKind);
        if(sender&&recipient&&scopeCanView(sender,reportScope)&&scopeCanView(recipient,reportScope)) reportScope.linkedSiteIds.push(siteId);
      }
    }
    const rendered = await renderGateReport(
      input.reportKind,
      input.format,
      await deps.queryRows(filters, reportScope, input.reportKind, input.session),
      await deps.resolveContext(filters),
    );
    await deps.sendAttachment({ recipientUserId, subject, ...rendered });
  }
  return { sent: recipients.length };
}

export async function openGateReport(
  input: { token: string; userId: number; session?: SessionPayload },
  deps: GateReportDependencies = databaseGateReportDependencies,
) {
  if (!input.token.trim()) fail(404, "gate_report.link_not_found");
  const delivery = await deps.findDelivery(tokenHash(input.token.trim()));
  const now = deps.now();
  if (!delivery || delivery.revokedAt || delivery.expiresAt <= now)
    throw new GateReportsError(410, "gate_report.link_expired");
  if (delivery.recipientUserId !== input.userId) fail(403, "gate_report.wrong_recipient");
  deps = multiSiteDependencies(parseGateReportFilters(delivery.filters), delivery.reportKind, deps);
  const currentScope = await deps.resolveAccess(input.userId, delivery.filters, delivery.reportKind);
  if (!currentScope || !scopeCanView(currentScope, delivery.recipientScope))
    throw new GateReportsError(403, "gate_report.access_changed");
  if (delivery.reportKind === "shift_notes" && currentScope.kind !== "full_site") fail(403, "gate_report.access_changed");
  const rows = await deps.queryRows(delivery.filters, delivery.recipientScope, delivery.reportKind, input.session);
  const rendered = await renderGateReport(delivery.reportKind, delivery.format, rows, await deps.resolveContext(delivery.filters));
  await deps.markOpened(delivery.id, now);
  return rendered;
}

export async function generateGateReport(input: {
  session?: SessionPayload;
  userId: number;
  reportKind: GateReportKind;
  format: GateReportFormat;
  filters: GateReportFilters;
}, deps: GateReportDependencies = databaseGateReportDependencies) {
  const filters = parseGateReportFilters(input.filters);
  deps = multiSiteDependencies(filters, input.reportKind, deps);
  const scope = await deps.resolveAccess(input.userId, filters, input.reportKind);
  if (!scope) throw new GateReportsError(403, "gate_report.forbidden");
  if (input.reportKind === "shift_notes" && scope.kind !== "full_site")
    fail(403, "gate_report.shift_notes_scope_required");
  return renderGateReport(input.reportKind, input.format, await deps.queryRows(filters, scope, input.reportKind, input.session), await deps.resolveContext(filters));
}

export async function queryGateReport(input: {
  session?: SessionPayload;
  userId: number;
  reportKind: GateReportKind;
  filters: GateReportFilters;
}, deps: GateReportDependencies = databaseGateReportDependencies) {
  const filters = parseGateReportFilters(input.filters);
  deps = multiSiteDependencies(filters, input.reportKind, deps);
  const scope = await deps.resolveAccess(input.userId, filters, input.reportKind);
  if (!scope) throw new GateReportsError(403, "gate_report.forbidden");
  if (input.reportKind === "shift_notes" && scope.kind !== "full_site")
    fail(403, "gate_report.shift_notes_scope_required");
  return deps.queryRows(filters, scope, input.reportKind, input.session);
}

export async function listGateReportRecipients(
  input: { senderUserId: number; reportKind: GateReportKind; filters: GateReportFilters },
  deps: GateReportDependencies = databaseGateReportDependencies,
) {
  const filters = parseGateReportFilters(input.filters);
  deps = multiSiteDependencies(filters, input.reportKind, deps);
  const senderScope = await deps.resolveAccess(input.senderUserId, filters, input.reportKind);
  if (!senderScope) throw new GateReportsError(403, "gate_report.forbidden");
  if (input.reportKind === "shift_notes" && senderScope.kind !== "full_site")
    fail(403, "gate_report.shift_notes_scope_required");
  const candidates = await deps.listRecipientCandidates(
    filters,
    input.senderUserId,
    input.reportKind,
  );
  const recipients = [];
  const seenUserIds = new Set<number>();
  for (const candidate of candidates) {
    if (!recipientCandidateIsSelectable(candidate)) continue;
    if (seenUserIds.has(candidate.userId)) continue;
    const scope = await deps.resolveAccess(candidate.userId, filters, input.reportKind);
    if (!scope) continue;
    if (input.reportKind === "shift_notes" && scope.kind !== "full_site") continue;
    if (senderScope.kind === "company" && scope.kind === "company" && senderScope.company.toLowerCase() !== scope.company.toLowerCase()) continue;
    seenUserIds.add(candidate.userId);
    recipients.push({ ...candidate, scope: scope.kind });
  }
  return recipients;
}

function escapeXml(value: unknown) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function renderGateReport(kind: GateReportKind, format: GateReportFormat, rows: GateReportRow[], context: { siteName: string; stationName: string }) {
  rows = rows.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value && typeof value === "object" ? JSON.stringify(value) : value])) as GateReportRow);
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const title = kind === "history" ? "VNDRLY Gate Log" : "VNDRLY Shift Notes";
  if (format === "excel") {
    const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const body = [
      ["Site", context.siteName],
      ["Gate", context.stationName],
      [],
      columns,
      ...rows.map((row) => columns.map((key) => row[key])),
    ].map((values) => values.map(csvCell).join(",")).join("\r\n");
    return { body: Buffer.from(`\uFEFF${body}`), contentType: "text/csv; charset=utf-8", filename: "vndrly-gate-report.csv" };
  }
  if (format === "word") {
    const body = `<!doctype html><html><body><h1>${title}</h1><p><strong>Site:</strong> ${escapeXml(context.siteName)}</p><p><strong>Gate:</strong> ${escapeXml(context.stationName)}</p><table><thead><tr>${columns.map((key) => `<th>${escapeXml(key)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${columns.map((key) => `<td>${escapeXml(row[key])}</td>`).join("")}</tr>`).join("")}</tbody></table></body></html>`;
    return { body: Buffer.from(body), contentType: "application/msword", filename: "vndrly-gate-report.doc" };
  }
  const document = new PDFDocument({ margin: 36, size: "LETTER", layout: "landscape" });
  const chunks: Buffer[] = [];
  document.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
  const complete = new Promise<Buffer>((resolve, reject) => {
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  document.fontSize(18).text(title).moveDown();
  document.fontSize(11).text(`Site: ${context.siteName}`).text(`Gate: ${context.stationName}`).moveDown();
  document.fontSize(8);
  for (const row of rows) document.text(columns.map((key) => `${key}: ${String(row[key] ?? "")}`).join("  |  ")).moveDown(0.4);
  document.end();
  return { body: await complete, contentType: "application/pdf", filename: "vndrly-gate-report.pdf" };
}

async function resolveRange(filters: GateReportFilters, now: Date) {
  if (filters.range === "custom") return { from: new Date(filters.from!), to: new Date(filters.to!) };
  const duration: Record<Exclude<GateReportRange, "current_shift" | "previous_shift" | "custom">, number> = {
    "24h": 1, "7d": 7, "14d": 14, "30d": 30, "90d": 90, "1y": 366,
  };
  if (filters.range !== "current_shift" && filters.range !== "previous_shift")
    return { from: new Date(now.getTime() - duration[filters.range] * 86_400_000), to: now };
  const params: unknown[] = [filters.siteId];
  let station = "";
  if (filters.stationId) { params.push(filters.stationId); station = `AND station_id=$${params.length}`; }
  const order = filters.range === "current_shift" ? "ended_at IS NULL DESC, started_at DESC" : "ended_at DESC NULLS LAST";
  const row = (await pool.query(
    `SELECT started_at,coalesce(ended_at,$${params.length + 1}::timestamptz) AS ended_at
     FROM gate_shifts WHERE station_id IN (SELECT id FROM gate_stations WHERE site_id=$1) ${station}
     ${filters.range === "previous_shift" ? "AND ended_at IS NOT NULL" : ""}
     ORDER BY ${order} LIMIT 1`,
    [...params, now],
  )).rows[0];
  return row ? { from: new Date(row.started_at), to: new Date(row.ended_at) } : { from: new Date(now.getTime() - 12 * 60 * 60_000), to: now };
}

async function resolveDatabaseAccess(userId: number, filters: GateReportFilters, reportKind: GateReportKind): Promise<GateReportScope | null> {
  const site = (await pool.query("SELECT partner_id FROM site_locations WHERE id=$1", [filters.siteId])).rows[0];
  if (!site) return null;
  const user = (await pool.query("SELECT role,suspended_at FROM users WHERE id=$1", [userId])).rows[0];
  if (!user || user.suspended_at) return null;
  if (user.role === "admin") return { kind: "full_site" };
  const partner = await pool.query(
    "SELECT 1 FROM user_org_memberships WHERE user_id=$1 AND org_type='partner' AND partner_id=$2 AND role IN ('admin','member','ap') LIMIT 1",
    [userId, site.partner_id],
  );
  if (partner.rowCount) return { kind: "full_site" };
  const managed = (await pool.query(
    `SELECT o.name, bool_or(g.role='gate_supervisor' AND g.site_id=$2 AND g.status='active') AS site_wide
     FROM managed_subcontractor_worker_sponsorships w
     JOIN managed_subcontractor_organizations o ON o.id=w.managed_organization_id
     LEFT JOIN managed_subcontractor_role_grants g ON g.sponsorship_id=w.id
     WHERE w.worker_user_id=$1 AND w.status='active' GROUP BY o.name LIMIT 1`,
    [userId, filters.siteId],
  )).rows[0];
  if (managed) {
    if (reportKind === "shift_notes" && managed.site_wide) return { kind: "full_site" };
    return reportKind === "history" ? { kind: "company", company: managed.name } : null;
  }
  const vendor = (await pool.query(
    `SELECT v.name,m.role FROM user_org_memberships m JOIN vendors v ON v.id=m.vendor_id
     WHERE m.user_id=$1 AND m.org_type='vendor' AND m.role IN ('admin','member','ap')
       AND EXISTS (SELECT 1 FROM site_work_assignments a WHERE a.vendor_id=m.vendor_id AND a.site_location_id=$2)
     LIMIT 1`,
    [userId, filters.siteId],
  )).rows[0];
  return vendor ? { kind: "full_site" } : null;
}

/** A row the Gate Log shows with a Location Flag: missing/outside-fence GPS evidence or an overdue stay. */
export function gateRowFlagged(row: GateReportRow, now = Date.now()): boolean {
  const evidence = [row.checkInGpsEvidence, row.checkOutGpsEvidence] as ({ status?: string } | null | undefined)[];
  if (evidence.some(item => ["unavailable", "mismatch", "gate_unconfigured"].includes(item?.status ?? ""))) return true;
  const expected = Number(row.expectedMinutes), start = gateEventTime(row.checkInTime);
  const end = row.checkOutTime != null ? gateEventTime(row.checkOutTime) : row.reconciliationState === "confirmed_off_site" ? NaN : now;
  return row.admissionStatus !== "pending" && expected > 0 && Number.isFinite(start) && Number.isFinite(end) && end - start > expected * 60000;
}

async function queryDatabaseRows(filters: GateReportFilters, scope: GateReportScope, reportKind: GateReportKind, session?: SessionPayload) {
  if (filters.stationId) {
    const station = await pool.query("SELECT id FROM gate_stations WHERE site_id=$1 AND id::text=$2", [filters.siteId, filters.stationId]);
    if (!station.rows.length) fail(400, "gate_report.invalid_station");
  }
  const link = session && filters.stationId ? await gateTrafficScope(pool, session, filters.siteId,filters.stationId) : {siteIds:[filters.siteId],groupId:null,stationIds:null};
  if(scope.linkedSiteIds) link.siteIds=link.siteIds.filter(id=>scope.linkedSiteIds!.includes(id));
  const trafficStationId = session ? null : filters.stationId??null;
  const trafficStationIds=link.stationIds??(filters.stationId?[filters.stationId]:null);
  if (reportKind === "history" && filters.recordType === "arrivals") {
    if (!session?.userId) fail(403, "gate_report.current_session_required");
    // Use the existing live-arrivals authorization; report access never replaces it.
    const service = createGateArrivalsService();
    const results = await Promise.all(link.siteIds.map(id => service.list(session!, id).catch(error => {
      if (error instanceof GateArrivalsError || error instanceof OfflineGateError) throw new GateReportsError(error.status, error.code);
      throw error;
    })));
    const arrivals = [...new Map(results.flatMap(result=>result.arrivals).map(row=>[row.id,row])).values()];
    return arrivals.filter(row => scope.kind === "full_site" || row.companyName?.toLowerCase() === scope.company.toLowerCase())
      .map(row => ({ id: row.id, name: row.driverName ?? row.title, company: row.companyName, vehiclePlate: row.vehicleLabel,
        ticketNumber: row.ticketNumber, destination: row.destinationName, etaMinutes: row.etaMinutes, observedAt: row.observedAt, status: "Incoming" }))
      .filter(row => !filters.search || Object.values(row).some(value => String(value ?? "").toLowerCase().includes(filters.search!.toLowerCase())));
  }
  const now = new Date();
  let { from, to } = filters.recordId ? { from: new Date(0), to: now } : await resolveRange(filters, now);
  if(link.groupId && filters.range === "current_shift" && !filters.recordId) {
    const start=(await pool.query("SELECT min(w.started_at) AS started_at FROM gate_shifts w JOIN gate_stations g ON g.id=w.station_id WHERE g.site_id=ANY($1::int[]) AND w.ended_at IS NULL",[link.siteIds])).rows[0]?.started_at;
    from=start ? new Date(start) : new Date(now.getTime()-86400000);
  }
  if (reportKind === "shift_notes") {
    const result = await pool.query(
      `SELECT 'handoff:'||h.id AS id,h.outgoing_name AS "outgoingName",h.incoming_name AS "incomingName",
        h.acknowledged_at AS "acknowledgedAt",p.notes,g.name AS "gateName"
       FROM gate_handovers h JOIN gate_preparations p ON p.id=h.preparation_id
       JOIN gate_shifts s ON s.id=p.shift_id JOIN gate_stations g ON g.id=s.station_id
       WHERE g.site_id=ANY($1::int[]) AND ($2::uuid[] IS NULL OR g.id=ANY($2)) AND h.acknowledged_at >= $3 AND h.acknowledged_at <= $4
       ORDER BY h.acknowledged_at DESC LIMIT 25000`,
      [link.siteIds, trafficStationIds, from, to],
    );
    return result.rows as GateReportRow[];
  }
  const result = await pool.query(
    `SELECT 'visit:'||v.id AS id,v.id AS "visitId",trim(v.first_name||' '||v.last_name) AS name,v.company,
      v.vehicle_plate AS "vehiclePlate",v.plate_state AS "plateState",v.check_in_time AS "checkInTime",
      v.check_out_time AS "checkOutTime",v.admission_status AS "admissionStatus",
      v.reconciliation_state AS "reconciliationState",'visitor' AS kind,
      v.reconciliation_facts->'entryClearanceAt'->>'value' AS "entryClearanceAt",
      g.id AS "gateStationId",g.name AS "gateName",v.site_location_id AS "siteLocationId",
      v.check_out_gps_evidence->>'gateName' AS "exitGateName",
      CASE WHEN g.id IS NULL THEN NULL WHEN v.gate_association_provenance IS NOT NULL THEN v.gate_association_provenance->>'source' ELSE 'check_in_gps_evidence' END AS "gateAssociationSource",
      CASE WHEN g.id IS NOT NULL AND v.gate_station_id IS NOT NULL THEN v.gate_association_provenance ELSE NULL END AS "gateAssociationProvenance",
      v.check_in_gps_evidence AS "checkInGpsEvidence",v.check_out_gps_evidence AS "checkOutGpsEvidence",
      concat_ws(E'\n',v.notes,v.check_out_notes,v.conflict_reason) AS notes,v.purpose,v.expected_duration_minutes AS "expectedMinutes"
     FROM site_visits v
     LEFT JOIN gate_stations g ON (g.site_id=v.site_location_id OR g.site_id=ANY($1::int[]))
       AND g.id::text=coalesce(v.gate_station_id::text,v.check_in_gps_evidence->>'gateStationId')
     WHERE v.site_location_id=ANY($1::int[])
       AND ($5::text[] IS NULL OR g.id::text=ANY($5) OR v.check_out_gps_evidence->>'gateStationId'=ANY($5) OR EXISTS(SELECT 1 FROM jsonb_array_elements(v.gate_movements) m WHERE m->>'gateId'=ANY($5)) OR ($6::boolean AND v.gate_station_id IS NULL AND v.check_in_gps_evidence->>'gateStationId' IS NULL AND v.gate_movements='[]'::jsonb))
       AND ($4::text IS NULL OR 'visit:'||v.id=$4)
       AND ($4::text IS NOT NULL OR (v.check_in_time <= $3 AND (v.check_out_time IS NULL OR v.check_out_time >= $2)))
     UNION ALL
     SELECT 'employee:'||c.id,NULL,trim(p.first_name||' '||p.last_name),ven.name,NULL,NULL,c.check_in_at,c.check_out_at,NULL,NULL,'employee',NULL::text,
       g.id,g.name,t.site_location_id,NULL::text,CASE WHEN g.id IS NOT NULL THEN c.gate_association_provenance->>'source' ELSE NULL END,
       CASE WHEN g.id IS NOT NULL THEN c.gate_association_provenance ELSE NULL END,
       NULL::jsonb,NULL::jsonb,NULL::text,NULL::text,NULL::int
     FROM ticket_check_ins c JOIN tickets t ON t.id=c.ticket_id JOIN vendor_people p ON p.id=c.employee_id
       JOIN vendors ven ON ven.id=t.vendor_id
       LEFT JOIN gate_stations g ON g.site_id=t.site_location_id AND g.id=c.gate_station_id
       WHERE t.site_location_id=ANY($1::int[])
       AND ($5::text[] IS NULL OR g.id::text=ANY($5) OR ($6::boolean AND c.gate_station_id IS NULL))
       AND ($4::text IS NULL OR 'employee:'||c.id=$4)
       AND ($4::text IS NOT NULL OR (c.check_in_at <= $3 AND (c.check_out_at IS NULL OR c.check_out_at >= $2)))
     ORDER BY "checkInTime" DESC LIMIT 25000`,
    [link.siteIds, from, to, filters.recordId ?? null, trafficStationIds,"includeUnassigned" in link?link.includeUnassigned:false],
  );
  const search = filters.search?.toLowerCase();
  return (result.rows as GateReportRow[]).filter((row) => {
    if(trafficStationId&&row.gateStationId!==trafficStationId&&(row.checkOutGpsEvidence as {gateStationId?:string}|null)?.gateStationId!==trafficStationId)return false;
    if (scope.kind === "company" && String(row.company ?? "").toLowerCase() !== scope.company.toLowerCase()) return false;
    if (filters.recordId) return row.id === filters.recordId;
    if (search && !Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(search))) return false;
    const checkOut = row.checkOutTime != null || row.reconciliationState === "confirmed_off_site";
    const entered = gateEventTime(row.checkInTime), left = gateEventTime(row.checkOutTime);
    if (filters.range === "custom") {
      const enteredHere = (!trafficStationId || row.gateStationId === trafficStationId) && entered >= from.getTime() && entered < to.getTime();
      const leftHere = (!trafficStationId || ((row.checkOutGpsEvidence as { gateStationId?: string } | null)?.gateStationId ?? row.gateStationId) === trafficStationId) && left >= from.getTime() && left < to.getTime();
      if (filters.recordType === "check_ins") return enteredHere;
      if (filters.recordType === "check_outs") return leftHere;
      if (filters.recordType === "all") return enteredHere || leftHere;
      if (entered >= to.getTime() || Number.isFinite(left) && left < from.getTime()) return false;
    }
    const onSite = !checkOut && row.admissionStatus !== "pending";
    switch (filters.recordType) {
      case "check_ins": return true;
      case "check_outs": return checkOut;
      case "on_site": return onSite;
      case "visitors_on_site": return row.kind === "visitor" && onSite;
      case "employees_on_site": return row.kind === "employee" && onSite;
      case "vehicles_on_site": return Boolean(row.vehiclePlate) && onSite;
      case "pending": return !checkOut && row.admissionStatus === "pending";
      // A crossing uploaded from a device that had no connection waits for review too.
      case "needs_review": return row.reconciliationState === "needs_review" || row.reconciliationState === "needs_supervisor_review";
      case "flagged": return gateRowFlagged(row);
      default: return true;
    }
  });
}

export const databaseGateReportDependencies: GateReportDependencies = {
  resolveAccess: resolveDatabaseAccess,
  async createDelivery(input) {
    const row = (await pool.query(
      `INSERT INTO gate_report_deliveries(id,created_by_user_id,recipient_user_id,report_kind,format,filters,recipient_scope,token_hash,delivery_key,expires_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [input.id, input.createdByUserId, input.recipientUserId, input.reportKind, input.format, input.filters, input.recipientScope, input.tokenHash, input.deliveryKey, input.expiresAt],
    )).rows[0];
    return deliveryRow(row);
  },
  async findDelivery(hash) {
    const row = (await pool.query("SELECT * FROM gate_report_deliveries WHERE token_hash=$1", [hash])).rows[0];
    return row ? deliveryRow(row) : null;
  },
  async markSent(id, at) { await pool.query("UPDATE gate_report_deliveries SET sent_at=coalesce(sent_at,$2) WHERE id=$1", [id, at]); },
  async markOpened(id, at) { await pool.query("UPDATE gate_report_deliveries SET opened_at=coalesce(opened_at,$2) WHERE id=$1", [id, at]); },
  queryRows: queryDatabaseRows,
  async resolveContext(filters) {
    const row = (await pool.query(
      `SELECT s.name AS site_name, coalesce(g.name,'All gates') AS station_name
       FROM site_locations s
       LEFT JOIN gate_stations g ON g.site_id=s.id AND g.id=$2
       WHERE s.id=$1`,
      [filters.siteId, filters.stationId ?? null],
    )).rows[0];
    if (!row) fail(404, "gate_report.site_not_found");
    return { siteName: String(row.site_name), stationName: String(row.station_name) };
  },
  async sendLink(input) {
    const contact = (await pool.query("SELECT coalesce(email,username) AS email,display_name FROM users WHERE id=$1", [input.recipientUserId])).rows[0];
    if (!contact?.email) fail(400, "gate_report.recipient_email_missing");
    await sendNotificationAlertEmail({
      to: contact.email,
      recipientName: contact.display_name,
      category: "system",
      type: "gate_report_ready",
      title: input.reportKind === "history" ? "Gate History report ready" : "Shift Notes report ready",
      body: `Your ${input.format.toUpperCase()} report is ready. Sign in to VNDRLY to open it; access is checked again when you do.`,
      link: input.url,
      highPriority: false,
    });
  },
  async sendAttachment(input) {
    const contact = (await pool.query("SELECT coalesce(email,username) AS email,display_name FROM users WHERE id=$1", [input.recipientUserId])).rows[0];
    if (!contact?.email) fail(400, "gate_report.recipient_email_missing");
    await sendGateReportAttachmentEmail({
      to: contact.email,
      recipientName: contact.display_name,
      subject: input.subject,
      filename: input.filename,
      contentType: input.contentType,
      body: input.body,
    });
  },
  async listRecipientCandidates(filters, senderUserId) {
    const rows = (await pool.query(
      `WITH sender_vendor_orgs AS (
         SELECT vendor_id FROM user_org_memberships WHERE user_id=$2 AND org_type='vendor' AND vendor_id IS NOT NULL
         UNION SELECT vendor_id FROM vendor_people WHERE user_id=$2 AND deleted_at IS NULL AND is_active=true
         UNION SELECT sponsor_vendor_id FROM managed_subcontractor_worker_sponsorships WHERE worker_user_id=$2 AND status='active'
       ), sender_partner_orgs AS (
         SELECT partner_id FROM user_org_memberships WHERE user_id=$2 AND org_type='partner' AND partner_id IS NOT NULL
       ), sender_managed_orgs AS (
         SELECT managed_organization_id FROM managed_subcontractor_worker_sponsorships WHERE worker_user_id=$2 AND status='active'
       ), sender_company_admin AS (
         SELECT EXISTS (
           SELECT 1 FROM user_org_memberships WHERE user_id=$2 AND role='admin'
           UNION ALL
           SELECT 1 FROM managed_subcontractor_worker_sponsorships w
           JOIN managed_subcontractor_role_grants g ON g.sponsorship_id=w.id
           WHERE w.worker_user_id=$2 AND w.status='active' AND g.status='active' AND g.role='managed_company_manager'
         ) AS allowed
       )
       SELECT DISTINCT u.id AS user_id,coalesce(u.display_name,u.username) AS name,
        coalesce(vp.vendor_role,m.role,g.role,u.role) AS role,
        CASE
          WHEN u.id=$2 THEN 'self'
          WHEN lower(coalesce(u.email,u.username))='v@vndrly.ai' THEN 'platform'
          WHEN (
            (m.vendor_id IN (SELECT vendor_id FROM sender_vendor_orgs) AND (m.role='admin' OR vp.vendor_role IN ('office','both','gate_supervisor','gatekeeper')))
            OR (m.partner_id IN (SELECT partner_id FROM sender_partner_orgs) AND m.role='admin')
            OR (w.managed_organization_id IN (SELECT managed_organization_id FROM sender_managed_orgs) AND g.role IN ('managed_company_manager','gate_supervisor'))
            OR (w.sponsor_vendor_id IN (SELECT vendor_id FROM sender_vendor_orgs) AND g.site_id=$1 AND g.role IN ('managed_company_manager','gate_supervisor'))
          ) THEN 'company'
          ELSE 'unrelated'
        END AS relationship,
        CASE
          WHEN lower(coalesce(u.email,u.username))='v@vndrly.ai' THEN 'canonical_platform_admin'
          WHEN lower(coalesce(u.email,u.username)) ~ '(^|[.@_-])(e2e|test)([.@_-]|$)'
            OR lower(coalesce(u.display_name,'')) ~ '(^|[^a-z])(e2e|test)([^a-z]|$)' THEN 'test'
          WHEN u.role='admin' THEN 'platform_admin'
          ELSE 'standard'
        END AS account_kind,
        (SELECT allowed FROM sender_company_admin) AS sender_is_company_admin
       FROM users u
       LEFT JOIN user_org_memberships m ON m.user_id=u.id
       LEFT JOIN vendor_people vp ON vp.user_id=u.id AND vp.deleted_at IS NULL AND vp.is_active=true
       LEFT JOIN managed_subcontractor_worker_sponsorships w ON w.worker_user_id=u.id AND w.status='active'
       LEFT JOIN managed_subcontractor_role_grants g ON g.sponsorship_id=w.id AND g.status='active' AND (g.site_id=$1 OR g.site_id IS NULL)
       WHERE u.suspended_at IS NULL AND coalesce(u.email,u.username) LIKE '%@%'
         AND (
           u.id=$2
           OR lower(coalesce(u.email,u.username))='v@vndrly.ai'
           OR (m.vendor_id IN (SELECT vendor_id FROM sender_vendor_orgs) AND (m.role='admin' OR vp.vendor_role IN ('office','both','gate_supervisor','gatekeeper')))
           OR (m.partner_id IN (SELECT partner_id FROM sender_partner_orgs) AND m.role='admin')
           OR (w.managed_organization_id IN (SELECT managed_organization_id FROM sender_managed_orgs) AND g.role IN ('managed_company_manager','gate_supervisor'))
           OR (w.sponsor_vendor_id IN (SELECT vendor_id FROM sender_vendor_orgs) AND g.site_id=$1 AND g.role IN ('managed_company_manager','gate_supervisor'))
         )
       ORDER BY name LIMIT 5000`,
      [filters.siteId, senderUserId],
    )).rows;
    return rows.map((row) => ({
      userId: Number(row.user_id),
      name: String(row.name),
      role: String(row.role ?? "member"),
      relationship: String(row.relationship) as GateReportRecipientCandidate["relationship"],
      accountKind: String(row.account_kind) as GateReportRecipientCandidate["accountKind"],
      senderIsCompanyAdmin: Boolean(row.sender_is_company_admin),
    }));
  },
  now: () => new Date(),
};

function deliveryRow(row: Record<string, unknown>): GateReportDelivery {
  return {
    id: String(row.id),
    createdByUserId: Number(row.created_by_user_id),
    recipientUserId: Number(row.recipient_user_id),
    reportKind: row.report_kind as GateReportKind,
    format: row.format as GateReportFormat,
    filters: row.filters as GateReportFilters,
    recipientScope: row.recipient_scope as GateReportScope,
    tokenHash: String(row.token_hash),
    expiresAt: new Date(row.expires_at as Date | string),
    revokedAt: row.revoked_at ? new Date(row.revoked_at as Date | string) : null,
  };
}

export function createMemoryGateReportDependencies(input: {
  access: Map<number, GateReportScope | null>;
  rows?: GateReportRow[];
  recipients?: Array<{ userId: number; name: string; role: string }>;
  candidates?: GateReportRecipientCandidate[];
  context?: { siteName: string; stationName: string };
}): GateReportDependencies & {
  sent(): Array<{ recipientUserId: number; url: string; token: string }>;
  attachments(): Array<{ recipientUserId: number; subject: string; filename: string; contentType: string; body: Buffer }>;
} {
  const deliveries = new Map<string, GateReportDelivery>();
  const sent: Array<{ recipientUserId: number; url: string; token: string }> = [];
  const attachments: Array<{ recipientUserId: number; subject: string; filename: string; contentType: string; body: Buffer }> = [];
  return {
    sent: () => [...sent],
    attachments: () => [...attachments],
    resolveAccess: async (userId) => input.access.get(userId) ?? null,
    async createDelivery(delivery) { deliveries.set(delivery.tokenHash, delivery); return delivery; },
    findDelivery: async (hash) => deliveries.get(hash) ?? null,
    markSent: async () => undefined,
    markOpened: async () => undefined,
    async queryRows(_filters, scope) {
      const rows = input.rows ?? [];
      return scope.kind === "company" ? rows.filter((row) => String(row.company ?? "").toLowerCase() === scope.company.toLowerCase()) : rows;
    },
    async resolveContext() { return input.context ?? { siteName: "Big Cs Deep", stationName: "Main gate" }; },
    async sendLink(message) { sent.push({ recipientUserId: message.recipientUserId, url: message.url, token: message.token }); },
    async sendAttachment(message) { attachments.push(message); },
    async listRecipientCandidates() {
      return input.candidates
        ?? input.recipients
        ?? [...input.access.keys()].map((userId) => ({
          userId,
          name: `User ${userId}`,
          role: "member",
        }));
    },
    now: () => new Date("2026-09-22T12:00:00.000Z"),
  };
}
