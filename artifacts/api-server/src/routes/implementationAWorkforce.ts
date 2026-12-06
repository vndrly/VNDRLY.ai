import { createHmac, timingSafeEqual } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { and, eq, gt, gte, ilike, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { z } from "zod/v4";
import {
  AcknowledgeWorkforceAssignmentSchema,
  AssignWorkforceShiftSchema,
} from "@workspace/api-zod";
import {
  db,
  employeeCertificationsTable,
  managedSubcontractorRoleGrantsTable,
  managedSubcontractorWorkerSponsorshipsTable,
  usersTable,
  userOrgMembershipsTable,
  vendorPeopleTable,
  workforceCoverageRecordsTable,
  workforceStaffingRequirementsTable,
  workHubShiftAssignmentsTable,
  workHubShiftsTable,
} from "@workspace/db";
import { SESSION_SECRET, getSessionFromRequest } from "../lib/session";
import { expectedWorkforceContext } from "../lib/workforce-context";
import { authorizeCapability, type AuthorityRole } from "../lib/authority-matrix";
import {
  acknowledgeAssignment,
  assignShift,
  databaseWorkforceAssignmentRepository,
  workforceAssignmentRepositoryForSession,
  escalateCoverage,
  evaluateCoverage,
  WorkforceCoverageError,
} from "../services/workforce-coverage";
import { ChangeOverError } from "../services/gate-change-over";
import { setGateCoverageStatus } from "../services/gate-coverage-monitor";
import { assertCanManageVendorPeople } from "../lib/vendor-people-management";

const router = Router();
const id = z.string().uuid();

function sendError(res: Response, error: unknown) {
  if (error instanceof z.ZodError) return res.status(400).json({ code: "workforce.invalid_request" });
  if (error instanceof WorkforceCoverageError) return res.status(error.status).json({ code: error.code });
  if (error instanceof ChangeOverError) return res.status(error.status).json({ code: error.code });
  console.error("Workforce request failed", error);
  return res.status(500).json({ code: "workforce.internal_error" });
}

async function schedulingAuthority(req: Request, shiftId: string) {
  const session = getSessionFromRequest(req);
  if (!session?.userId || !session.vendorId) throw new WorkforceCoverageError("workforce.not_found", 404);
  const [shift] = await db.select({ id: workHubShiftsTable.id }).from(workHubShiftsTable).where(and(eq(workHubShiftsTable.id, shiftId), eq(workHubShiftsTable.ownerOrgType, "vendor"), eq(workHubShiftsTable.ownerOrgId, session.vendorId))).limit(1);
  if (!shift) throw new WorkforceCoverageError("workforce.not_found", 404);
  const [scope] = await db.select({ siteId: workforceStaffingRequirementsTable.siteId }).from(workforceCoverageRecordsTable).leftJoin(workforceStaffingRequirementsTable, eq(workforceStaffingRequirementsTable.id, workforceCoverageRecordsTable.requirementId)).where(eq(workforceCoverageRecordsTable.shiftId, shiftId)).limit(1);
  const grants = session.role === "admin" || session.membershipRole === "admin" ? [] : await db.select({ role: managedSubcontractorRoleGrantsTable.role, siteId: managedSubcontractorRoleGrantsTable.siteId, crewId: managedSubcontractorRoleGrantsTable.crewId }).from(managedSubcontractorRoleGrantsTable).innerJoin(managedSubcontractorWorkerSponsorshipsTable, eq(managedSubcontractorWorkerSponsorshipsTable.id, managedSubcontractorRoleGrantsTable.sponsorshipId)).where(and(eq(managedSubcontractorWorkerSponsorshipsTable.workerUserId, session.userId), eq(managedSubcontractorWorkerSponsorshipsTable.sponsorVendorId, session.vendorId), eq(managedSubcontractorWorkerSponsorshipsTable.status, "active"), eq(managedSubcontractorRoleGrantsTable.status, "active")));
  const isAdmin = session.role === "admin" || session.membershipRole === "admin";
  const decision = await authorizeCapability({ actor: {
    userId: session.userId,
    kind: isAdmin ? "organization_admin" : "managed_worker",
    activeOwner: { type: "vendor", id: session.vendorId },
    sponsorVendorId: isAdmin ? undefined : session.vendorId,
    roles: isAdmin ? ["admin"] : [...new Set(grants.map((grant) => grant.role as AuthorityRole))],
    siteIds: [...new Set(grants.flatMap((grant) => grant.siteId ? [grant.siteId] : []))],
    crewIds: [...new Set(grants.flatMap((grant) => grant.crewId ? [grant.crewId] : []))],
    explicitInvitations: [],
  }, resource: { type: "schedule", id: shiftId, owner: { type: "vendor", id: session.vendorId }, ...(scope?.siteId ? { siteId: scope.siteId } : {}) } }, "schedule.manage");
  if (!decision.allowed || (!isAdmin && !scope?.siteId)) throw new WorkforceCoverageError(decision.reasonCode, 403);
  return { session, decision };
}

async function eligibilityFor(workerUserId: number, shiftId: string, vendorId: number) {
  const [shift] = await db.select().from(workHubShiftsTable).where(eq(workHubShiftsTable.id, shiftId)).limit(1);
  const [user] = await db.select({ suspendedAt: usersTable.suspendedAt }).from(usersTable).where(eq(usersTable.id, workerUserId)).limit(1);
  if (!shift || !user) throw new WorkforceCoverageError("workforce.shift_or_worker_not_found", 404);
  const [person] = await db.select({ id: vendorPeopleTable.id, isActive: vendorPeopleTable.isActive }).from(vendorPeopleTable).where(and(eq(vendorPeopleTable.userId, workerUserId), eq(vendorPeopleTable.vendorId, vendorId))).limit(1);
  const [sponsorship] = await db.select({ status: managedSubcontractorWorkerSponsorshipsTable.status }).from(managedSubcontractorWorkerSponsorshipsTable).where(and(eq(managedSubcontractorWorkerSponsorshipsTable.workerUserId, workerUserId), eq(managedSubcontractorWorkerSponsorshipsTable.sponsorVendorId, vendorId))).limit(1);
  const [membership] = await db.select({ id: userOrgMembershipsTable.id }).from(userOrgMembershipsTable).where(and(eq(userOrgMembershipsTable.userId, workerUserId), eq(userOrgMembershipsTable.orgType, "vendor"), eq(userOrgMembershipsTable.vendorId, vendorId))).limit(1);
  if (!person && !sponsorship && !membership) throw new WorkforceCoverageError("workforce.shift_or_worker_not_found", 404);
  const accountState = sponsorship?.status === "terminated" || person?.isActive === false ? "terminated" as const : sponsorship?.status === "paused" || user.suspendedAt ? "paused" as const : "active" as const;
  const qualificationCodes = shift.qualificationCodes ?? [];
  const certifications = person && qualificationCodes.length ? await db.select({ name: employeeCertificationsTable.name, expirationDate: employeeCertificationsTable.expirationDate }).from(employeeCertificationsTable).where(and(eq(employeeCertificationsTable.employeeId, person.id), isNull(employeeCertificationsTable.deletedAt))) : [];
  const today = new Date().toISOString().slice(0, 10);
  const currentNames = new Set(certifications.filter((certification) => !certification.expirationDate || certification.expirationDate >= today).map((certification) => certification.name.toLowerCase()));
  const credentialsCurrent = qualificationCodes.every((code) => currentNames.has(code.toLowerCase()));
  const windowStart = new Date(shift.startsAt.getTime() - 7 * 24 * 60 * 60_000);
  const windowEnd = new Date(shift.endsAt.getTime() + 7 * 24 * 60 * 60_000);
  const assigned = await db.select({ id: workHubShiftsTable.id, startsAt: workHubShiftsTable.startsAt, endsAt: workHubShiftsTable.endsAt }).from(workHubShiftAssignmentsTable).innerJoin(workHubShiftsTable, eq(workHubShiftsTable.id, workHubShiftAssignmentsTable.shiftId)).where(and(eq(workHubShiftAssignmentsTable.userId, workerUserId), ne(workHubShiftsTable.id, shiftId), gte(workHubShiftsTable.endsAt, windowStart), lt(workHubShiftsTable.startsAt, windowEnd)));
  const overlaps = assigned.some((item) => item.startsAt < shift.endsAt && item.endsAt > shift.startsAt);
  const restWindow = assigned.some((item) => Math.abs(item.endsAt.getTime() - shift.startsAt.getTime()) < 8 * 60 * 60_000 || Math.abs(shift.endsAt.getTime() - item.startsAt.getTime()) < 8 * 60 * 60_000);
  const weekHours = assigned.reduce((sum, item) => sum + Math.max(0, item.endsAt.getTime() - item.startsAt.getTime()), shift.endsAt.getTime() - shift.startsAt.getTime()) / 3_600_000;
  return { shift, eligibility: { accountState, credentialsCurrent, overlaps, overtime: weekHours > 40, overtimeAdvisory: Boolean(shift.gateStationId), restWindow } };
}

router.get("/implementation-a/workforce/ticket-assignment-candidates", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const session = getSessionFromRequest(req);
    if (!session?.userId) return res.status(401).json({ code: "workforce.login_required" });
    const query = z.object({ vendorId: z.coerce.number().int().positive().optional(), name: z.string().trim().min(1).max(100).optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }).parse(req.query);
    const vendorId = session.role === "admin" ? query.vendorId : session.vendorId;
    if (!vendorId || (session.role !== "admin" && query.vendorId !== undefined && query.vendorId !== vendorId)) return res.status(403).json({ code: "workforce.vendor_scope_required" });
    const permission = await assertCanManageVendorPeople({ ...session, userId: session.userId, role: session.role ?? "", vendorId: session.vendorId ?? null }, vendorId);
    if (!permission.ok) return res.status(permission.status).json({ code: "workforce.roster_access_denied" });
    const candidates = await db.select({ crewEmployeeId: vendorPeopleTable.id, userId: vendorPeopleTable.userId, vendorId: vendorPeopleTable.vendorId, firstName: vendorPeopleTable.firstName, lastName: vendorPeopleTable.lastName, vendorRole: vendorPeopleTable.vendorRole })
      .from(vendorPeopleTable).leftJoin(usersTable, eq(usersTable.id, vendorPeopleTable.userId))
      .where(and(eq(vendorPeopleTable.vendorId, vendorId), eq(vendorPeopleTable.isActive, true), isNull(vendorPeopleTable.deletedAt), isNull(usersTable.suspendedAt), inArray(vendorPeopleTable.vendorRole, ["field", "both", "foreman"]), query.name ? ilike(sql`COALESCE(${vendorPeopleTable.firstName}, '') || ' ' || COALESCE(${vendorPeopleTable.lastName}, '')`, `%${query.name.replace(/[\\%_]/g, "\\$&")}%`) : undefined))
      .orderBy(vendorPeopleTable.firstName, vendorPeopleTable.lastName).limit(query.limit);
    return res.json({ vendorId, candidates, assignmentEligibilityVerified: false, note: "Active field roster only. Ticket-specific authorization, qualifications and availability are rechecked when assigning crew." });
  } catch (error) { return sendError(res, error); }
});

router.get("/implementation-a/workforce/coverage", expectedWorkforceContext, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const session = getSessionFromRequest(req);
    if (!session?.userId) throw new WorkforceCoverageError("workforce.not_found", 404);
    const owner = session.role === "partner" && session.partnerId ? { type: "partner", id: session.partnerId }
      : session.vendorId ? { type: "vendor", id: session.vendorId } : null;
    if (session.role !== "admin" && !owner) throw new WorkforceCoverageError("workforce.not_found", 404);
    const query = z.object({
      startsAt: z.iso.datetime({ offset: true }).optional(), endsAt: z.iso.datetime({ offset: true }).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(100), cursor: z.string().max(4096).optional(),
    }).refine(q => Boolean(q.startsAt) === Boolean(q.endsAt) && (!q.startsAt || new Date(q.startsAt) < new Date(q.endsAt!))).parse(req.query);
    // Bind continuation to the exact actor, active account, role and normalized window.
    const scope = JSON.stringify([session.userId, session.role, session.membershipRole, session.activeMembershipId, owner,
      query.startsAt ? new Date(query.startsAt).toISOString() : null, query.endsAt ? new Date(query.endsAt).toISOString() : null]);
    const sign = (value: string) => createHmac("sha256", SESSION_SECRET).update(value).digest("base64url");
    let after: string | undefined;
    if (query.cursor) {
      try {
        const [body, signature, extra] = query.cursor.split(".");
        const expected = sign(body);
        if (extra || !signature || signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new Error();
        const parsed = z.object({ scope: z.string(), id: z.string().uuid() }).parse(JSON.parse(Buffer.from(body, "base64url").toString()));
        if (parsed.scope !== scope) throw new Error();
        after = parsed.id;
      } catch { return res.status(400).json({ code: "workforce.invalid_cursor" }); }
    }
    const filters = session.role === "admin" ? [] : [eq(workHubShiftsTable.ownerOrgType, owner!.type), eq(workHubShiftsTable.ownerOrgId, owner!.id)];
    // Ordinary members see only coverage for their own assigned shifts.
    if (session.role !== "admin" && session.membershipRole !== "admin") {
      filters.push(inArray(workHubShiftsTable.id, db.select({ id: workHubShiftAssignmentsTable.shiftId }).from(workHubShiftAssignmentsTable).where(eq(workHubShiftAssignmentsTable.userId, session.userId))));
    }
    // Half-open overlap includes carry-in shifts and excludes shifts touching only a boundary.
    if (query.startsAt) filters.push(gt(workHubShiftsTable.endsAt, new Date(query.startsAt)));
    if (query.endsAt) filters.push(lt(workHubShiftsTable.startsAt, new Date(query.endsAt)));
    // Immutable UUID order avoids timestamp precision loss and ties between shifts.
    if (after) filters.push(gt(workforceCoverageRecordsTable.id, after));
    const rows = await db.select({ id: workforceCoverageRecordsTable.id, shiftId: workforceCoverageRecordsTable.shiftId,
      shiftTitle: workHubShiftsTable.title, startsAt: workHubShiftsTable.startsAt, endsAt: workHubShiftsTable.endsAt,
      requiredCount: workforceCoverageRecordsTable.requiredCount, assignedCount: workforceCoverageRecordsTable.assignedCount,
      actualCount: workforceCoverageRecordsTable.actualCount, state: workforceCoverageRecordsTable.state,
      escalationDueAt: workforceCoverageRecordsTable.escalationDueAt, version: workforceCoverageRecordsTable.version,
    }).from(workforceCoverageRecordsTable).innerJoin(workHubShiftsTable, eq(workHubShiftsTable.id, workforceCoverageRecordsTable.shiftId))
      .where(and(...filters)).orderBy(workforceCoverageRecordsTable.id).limit(query.limit + 1);
    const hasMore = rows.length > query.limit;
    const coverage = rows.slice(0, query.limit);
    const body = hasMore ? Buffer.from(JSON.stringify({ scope, id: coverage[coverage.length - 1].id })).toString("base64url") : null;
    return res.json({ coverage, page: { limit: query.limit, returnedCount: coverage.length, hasMore,
      nextCursor: body ? `${body}.${sign(body)}` : null, complete: !hasMore,
      window: { startsAt: query.startsAt ? new Date(query.startsAt).toISOString() : null, endsAt: query.endsAt ? new Date(query.endsAt).toISOString() : null, overlap: "[startsAt,endsAt)" },
      population: "authorized_saved_coverage_records", note: "Exhausting pages establishes saved records only; missing records do not establish covered shifts. Concurrent changes require a fresh traversal." } });
  } catch (error) { return sendError(res, error); }
});

router.post("/implementation-a/workforce/assignments", async (req, res) => {
  try {
    const input = AssignWorkforceShiftSchema.parse(req.body);
    const { session, decision } = await schedulingAuthority(req, input.shiftId);
    const context = await eligibilityFor(input.workerUserId, input.shiftId, session.vendorId!);
    const result = await assignShift({ ...input, assignedById: session.userId!, assignedAt: new Date(), shiftStartsAt: context.shift.startsAt, eligibility: context.eligibility, overrideAuthorized: decision.allowed }, workforceAssignmentRepositoryForSession(session));
    return res.status(result.allowed ? 201 : 409).json(result);
  } catch (error) { return sendError(res, error); }
});

router.patch("/implementation-a/workforce/assignments/:assignmentId/acknowledge", async (req, res) => {
  try {
    const session = getSessionFromRequest(req);
    if (!session?.userId) throw new WorkforceCoverageError("workforce.not_found", 404);
    return res.json(await acknowledgeAssignment({ assignmentId: id.parse(req.params.assignmentId), workerUserId: session.userId, ...AcknowledgeWorkforceAssignmentSchema.parse(req.body) }, databaseWorkforceAssignmentRepository));
  } catch (error) { return sendError(res, error); }
});

router.post("/implementation-a/workforce/coverage/:coverageId/evaluate", async (req, res) => {
  try {
    const input = z.object({ shiftId: z.string().uuid(), assignedCount: z.number().int().nonnegative(), requiredCount: z.number().int().positive(), expectedVersion: z.number().int().nonnegative() }).parse(req.body);
    const coverageId = id.parse(req.params.coverageId);
    const [record] = await db.select({ shiftId: workforceCoverageRecordsTable.shiftId }).from(workforceCoverageRecordsTable).where(eq(workforceCoverageRecordsTable.id, coverageId)).limit(1);
    if (!record || record.shiftId !== input.shiftId) throw new WorkforceCoverageError("workforce.not_found", 404);
    await schedulingAuthority(req, record.shiftId);
    return res.json(await evaluateCoverage({ coverageId: id.parse(req.params.coverageId), ...input }, databaseWorkforceAssignmentRepository));
  } catch (error) { return sendError(res, error); }
});

router.post("/implementation-a/workforce/coverage/:coverageId/escalate", async (req, res) => {
  try {
    const input = z.object({ shiftId: z.string().uuid(), expectedVersion: z.number().int().nonnegative() }).parse(req.body);
    const coverageId = id.parse(req.params.coverageId);
    const [record] = await db.select({ shiftId: workforceCoverageRecordsTable.shiftId }).from(workforceCoverageRecordsTable).where(eq(workforceCoverageRecordsTable.id, coverageId)).limit(1);
    if (!record || record.shiftId !== input.shiftId) throw new WorkforceCoverageError("workforce.not_found", 404);
    await schedulingAuthority(req, record.shiftId);
    return res.json(await escalateCoverage({ coverageId: id.parse(req.params.coverageId), expectedVersion: input.expectedVersion }, databaseWorkforceAssignmentRepository));
  } catch (error) { return sendError(res, error); }
});

router.patch("/implementation-a/workforce/gates/:stationId/coverage-status", async (req, res) => {
  try {
    const session = getSessionFromRequest(req);
    if (!session?.userId) throw new ChangeOverError(401, "change_over.sign_in_required", "Sign in required");
    const input = z.object({
      mode: z.enum(["active", "paused_until", "paused_indefinitely", "closed"]),
      pausedUntil: z.coerce.date().nullable().optional(),
      reason: z.string().trim().max(500).nullable().optional(),
    }).parse(req.body);
    return res.json(await setGateCoverageStatus(session, {
      stationId: id.parse(req.params.stationId),
      ...input,
    }));
  } catch (error) { return sendError(res, error); }
});

export default router;
