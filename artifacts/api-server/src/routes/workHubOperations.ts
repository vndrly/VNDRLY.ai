import { taskTicketPlanPayload, taskWorkContributionPayload } from "../work-hub/task-ticket-payload";
import { canViewPrivateStash } from "../work-hub/private-stash";
import { canManageChecklistTemplates } from "../work-hub/checklist-template-access";
import { ApprovalFlowError, approvalFlowStatus, approvalStepForActor } from "../work-hub/approval-flow";
import { lockTicketApprovalSubject } from "../work-hub/ticket-approval-subject";
import { readTicketApprovalRoute } from "../work-hub/ticket-approval-read";
import { meetingInvitationBody } from "../work-hub/meeting-invitation-body";
import { calendarResponseReceiptSchema, matchesCalendarResponseReceipt } from "../services/calendar-response";
import { calendarSnapshotFingerprint, calendarSnapshotSchema } from "../services/calendar-reschedule";
import { announcementPayload } from "../work-hub/assistant-payload-schemas";
import { shiftCreatePayload, meetingCreatePayload, taskCreatePayload } from "../work-hub/assistant-payload-schemas";
import { checklistPayload, templatePayload, templateAssignmentPayload, checklistResponsePayload, formResponsePayload, approvalRequestPayload, approvalDecisionPayload } from "../work-hub/assistant-payload-schemas";
import { readChecklistWorkTypes, requireChecklistWorkType } from "../work-hub/checklist-work-types";
import {indexChannelRepositoryFile} from "../work-hub/repository-file-reference";
import {submitAssignedLibrary} from "../work-hub/training-service";
import {calendarWorkerScope} from "../work-hub/calendar-worker-scope";
import { assertCalendarEventAccess } from "../work-hub/calendar-event-policy";
import { CampaignError, respondCampaign } from "../work-hub/form-campaign-service";
import { setWorkHubShiftOpening, readWorkHubShiftOpening } from "../services/work-hub-shift-opening";
import { requireRoomAdmission } from "../work-hub/live-meetings";
import { meetingCalendarProjection } from "../work-hub/meeting-lobby-projection";
import { managedWorkerSiteRole } from "../lib/managed-worker-access";
import { Router, type IRouter, type Request, type Response } from "express";
import { randomUUID, createHash } from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod/v4";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import {
  db,
  assetAliasesTable,
  assetConditionEvidenceTable,
  assetHoldsTable,
  assetsTable,
  managedSubcontractorWorkerSponsorshipsTable,
  workHubAcknowledgementsTable,
  workHubChannelsTable,
  workHubClientOperationsTable,
  workHubApprovalRequestsTable,
  workHubApprovalStepsTable,
  workHubAnnouncementRecipientsTable,
  workHubAnnouncementsTable,
  workHubExternalEventsTable,
  workHubFilesTable,
  workHubMeetingArtifactsTable,
  workHubMeetingAttendanceTable,
  workHubMeetingChatTable,
  workHubMeetingConsentsTable,
  workHubMeetingOccurrencesTable,
  workHubMeetingParticipantsTable,
  workHubMeetingsTable,
  workHubMessagesTable,
  workHubNotesTable,
  workHubImportBatchesTable,
  workHubImportItemsTable,
  workHubShiftAssignmentsTable,
  workHubShiftRequestsTable,
  workHubShiftsTable,
  workHubTaskEventsTable,
  workHubTasksTable,
  workHubChecklistTemplatesTable,
  workHubChecklistInstancesTable,
  workHubFormTemplatesTable,
  workHubFormInstancesTable,
  workHubFormSubmissionsTable,
  workHubTranscriptSegmentsTable,
  workHubAuditLogTable,
  siteWorkAssignmentsTable,
  siteLocationsTable,
  ticketsTable,
  gateStationsTable,
  usersTable,
  userOrgMembershipsTable,
  workTypesTable,
} from "@workspace/db";
import {
  workHubCommandEnvelopeSchema,
  type WorkHubOwner,
  type WorkHubContextRef,
} from "@workspace/api-zod";
import { getSessionFromRequest, type SessionPayload } from "../lib/session";
import { sendApiError } from "../lib/apiError";
import { ObjectStorageService } from "../lib/objectStorage";
import { absoluteUploadUrl } from "../lib/uploadUrl";
import { executeWorkHubCommand } from "../work-hub/commands";
import { resolveWorkHubCapabilities } from "../work-hub/capabilities";
import { withStaffPositionAccess } from "../lib/staff-position-access";
import {
  createWorkHubAccess,
  requireWorkHubCapability,
  WorkHubAccessError,
} from "../work-hub/context-access";
import { resolveChannelAccess } from "../work-hub/queries";
import { collaborationChannelScope } from "../work-hub/collaboration-access";
import { assetCursorCondition, channelSearchContexts, decodeAssetCursor, encodeAssetCursor, searchCappedSources } from "./workHubSearchPolicy";
import { isWorkHubEnabled } from "../work-hub/feature-access";
import {
  normalizeRecurrenceRule,
  validateMeetingConsent,
} from "../work-hub/domain-rules";
import { validateVoiceNoteMetadata } from "../work-hub/file-policy";
import { notifyUsers } from "./notifications";
import { currentNotificationRecipients } from "../work-hub/notification-recipients";
import { dashboardTaskTiming } from "../work-hub/dashboard-task-timing";
import { workdayService, WorkdayError } from "../services/workday";
import { sessionCanSeeOwner } from "../work-hub/owner-boundary";
import { appendWorkHubAudit } from "../work-hub/audit";
import { findAvailableMeetingTimes, getParticipantBusyIntervals, requestedMeetingAvailability } from "../work-hub/meeting-availability";
import { microsoftImportStatus } from "../work-hub/microsoft-import";
import {
  audioIceServers,
  captureAllowed,
  SignalMailbox,
} from "../work-hub/internal-audio";
import { getObjectStore } from "../lib/objectStore";
import workHubMeetingsRouter from "./workHubMeetings";
import gateShiftAssignmentsRouter from "./gateShiftAssignments";
import { lockShiftSchedulingRows, authorizeGateSchedulingSite, executeGateShiftClaim, gateAssignmentTransactionClient, guardGateShiftAssignments, GateShiftAssignmentError } from "../services/gate-shift-assignment";
import {coverageOwners} from "../work-hub/coverage-rules";
import workHubMeetingReplayRouter from "./workHubMeetingReplay";
import { assertOwnerMatchesChannel, assertOwnerUsers } from "../work-hub/owner-users";
import { canManageTaskAssignments, currentTaskAssignmentSession, taskAssignmentPeople } from "../work-hub/task-assignment";
import { recordTicketTransition } from "../lib/ticket-transitions";
import { readTaskTicketCatalog, attachTaskTicketPlan, recordTaskWorkContribution, assertCanLinkTask, assertTaskHasNoTicket, assertTicketAcceptsTaskLink, readTaskLinkTicket, recordTaskTicketAttribution, taskTicketAttributionPayload, taskTicketEventType, taskTicketNumber } from "../work-hub/task-ticket-attribution";
import { taskCreationAccess, isUnassignedTaskCompletion } from "../work-hub/task-hopper-policy";
import {
  recordTrackingException,
  resolveAttendanceException,
  setTravelEta,
  startPaidTravel,
} from "../services/gate-attendance";
import { ChangeOverError } from "../services/gate-change-over";
import { gateStationSchedulingFilter } from "../services/gate-location-policy";
import { SESSION_SECRET } from "../lib/session";
import { validateAssistantSession } from "../assistant/chatgpt-grant-store";
import { ASSISTANT_SCOPES } from "../assistant/chatgpt-oauth";
import { chatGptActionTools, chatGptReadableTools } from "../assistant/chatgpt-tool-access";
import { planOperationTools } from "../assistant/chatgpt-operation-tools";
import { resumedWorkPlan } from "../assistant/chatgpt-coordinated-plan";
import { verifiedPlanCompletionIds } from "../assistant/plan-completion-proof";

const router: IRouter = Router();
const storage = new ObjectStorageService();
const meetingSignals = new SignalMailbox();
function announcementMembership(userId: number, adminOnly = false) {
  return sql`exists (select 1 from ${userOrgMembershipsTable} membership
    where membership.user_id = ${userId}
    and membership.org_type = ${workHubAnnouncementsTable.ownerOrgType}
    and case when membership.org_type = 'vendor' then membership.vendor_id else membership.partner_id end = ${workHubAnnouncementsTable.ownerOrgId}
    ${adminOnly ? sql`and membership.role = 'admin'` : sql``})`;
}
function announcementReadable(userId: number) {
  return and(announcementMembership(userId), isNull(workHubAnnouncementsTable.withdrawnAt),
    or(announcementMembership(userId, true), sql`exists (select 1 from ${workHubAnnouncementRecipientsTable} recipient
      where recipient.announcement_id = ${workHubAnnouncementsTable.id} and recipient.user_id = ${userId})`));
}
type Actor = SessionPayload & { userId: number };
async function announcementChannelReadable(
  session: Actor,
  announcement: { channelId: string | null },
): Promise<boolean> {
  if (!announcement.channelId) return true;
  try {
    await resolveChannelAccess(session, announcement.channelId, "channel.read");
    return true;
  } catch (error) {
    if (error instanceof WorkHubAccessError) return false;
    throw error;
  }
}
function actor(req: Request): Actor | null {
  const value = getSessionFromRequest(req);
  if (value?.managedSubcontractor && !value.vendorId) return null;
  return value?.userId ? (value as Actor) : null;
}
async function currentChannelMemberships(userId: number) {
  return db.select({
    orgType: userOrgMembershipsTable.orgType,
    vendorId: userOrgMembershipsTable.vendorId,
    partnerId: userOrgMembershipsTable.partnerId,
    role: userOrgMembershipsTable.role,
  }).from(userOrgMembershipsTable).where(eq(userOrgMembershipsTable.userId, userId));
}
async function searchChannelAccess(
  session: Actor,
  channel: typeof workHubChannelsTable.$inferSelect,
  memberships: Awaited<ReturnType<typeof currentChannelMemberships>>,
  currentlySponsored: boolean,
) {
  const relatedOwners: Array<{ ownerOrgType: string; ownerOrgId: number }> = [];
  const contextId = Number(channel.contextId);
  if (Number.isSafeInteger(contextId) && contextId > 0 && channel.contextKind === "site") {
    const [site] = await db.select({ partnerId: siteLocationsTable.partnerId }).from(siteLocationsTable)
      .where(eq(siteLocationsTable.id, contextId)).limit(1);
    if (site) relatedOwners.push({ ownerOrgType: "partner", ownerOrgId: site.partnerId });
  } else if (Number.isSafeInteger(contextId) && contextId > 0 && channel.contextKind === "ticket") {
    const [ticket] = await db.select({ vendorId: ticketsTable.vendorId, partnerId: siteLocationsTable.partnerId })
      .from(ticketsTable).innerJoin(siteLocationsTable, eq(siteLocationsTable.id, ticketsTable.siteLocationId))
      .where(eq(ticketsTable.id, contextId)).limit(1);
    if (ticket) relatedOwners.push({ ownerOrgType: "vendor", ownerOrgId: ticket.vendorId },
      { ownerOrgType: "partner", ownerOrgId: ticket.partnerId });
  }
  const scope = await collaborationChannelScope(session.userId, channel.id);
  const contexts = channelSearchContexts(session, channel, memberships, currentlySponsored,
    scope?.kind === "shared" && scope.readable === true, relatedOwners);
  for (const context of contexts) {
    try { return await resolveChannelAccess(context, channel.id, "channel.read"); }
    catch (error) { if (!(error instanceof WorkHubAccessError)) throw error; }
  }
  throw new WorkHubAccessError("not_found");
}
async function currentChannelSponsorship(session: Actor, channel: typeof workHubChannelsTable.$inferSelect) {
  if (!session.managedSubcontractor || channel.ownerOrgType !== "vendor" || session.vendorId !== channel.ownerOrgId) return false;
  const rows = await db.select({ id: managedSubcontractorWorkerSponsorshipsTable.id })
    .from(managedSubcontractorWorkerSponsorshipsTable)
    .where(and(eq(managedSubcontractorWorkerSponsorshipsTable.workerUserId, session.userId),
      eq(managedSubcontractorWorkerSponsorshipsTable.sponsorVendorId, channel.ownerOrgId),
      eq(managedSubcontractorWorkerSponsorshipsTable.status, "active"))).limit(1);
  return rows.length > 0;
}
function clientSource(req: Request): "web" | "ios" {
  return req.header("x-vndrly-client") === "ios" ? "ios" : "web";
}
async function ownAccess(
  session: Actor,
  owner: WorkHubOwner,
  capability: Parameters<typeof requireWorkHubCapability>[1],
  context: WorkHubContextRef = { kind: "organization", id: owner.id },
) {
  if (
    session.vendorRole === "gate_supervisor" &&
    (capability === "task.assign" || capability === "shift.manage")
  ) {
    if (
      owner.type !== "vendor" ||
      (context.kind !== "gate" && context.kind !== "site")
    )
      throw new WorkHubAccessError("forbidden");
    const siteId = Number(context.id);
    if (session.managedSubcontractor && (owner.id !== session.vendorId || managedWorkerSiteRole(session, siteId) !== "gate_supervisor")) throw new WorkHubAccessError("forbidden");
    if (!Number.isInteger(siteId) || siteId <= 0)
      throw new WorkHubAccessError("not_found");
    const [assignment] = await db
      .select({ id: siteWorkAssignmentsTable.id })
      .from(siteWorkAssignmentsTable)
      .where(
        and(
          eq(siteWorkAssignmentsTable.vendorId, owner.id),
          eq(siteWorkAssignmentsTable.siteLocationId, siteId),
        ),
      )
      .limit(1);
    if (!assignment) throw new WorkHubAccessError("not_found");
  }
  const access = createWorkHubAccess({
    session: await withStaffPositionAccess(session),
    owner,
    context,
    participant: true,
  });
  requireWorkHubCapability(access, capability);
}
class MeetingAvailabilityConflictError extends Error {
  readonly status = 409;
  readonly code = "work_hub.scheduling_conflict";
  constructor(readonly details: Record<string, unknown>) {
    super("That time conflicts with an attendee's schedule. Choose one of the next available times.");
  }
}
function failure(res: Response, error: unknown): void {
  if (error instanceof ApprovalFlowError) { sendApiError(res, error.status, error.code, error.message); return; }
  if(error instanceof CampaignError){sendApiError(res,error.status,"work_hub.invalid_operation",error.message);return;}
  if (error instanceof GateShiftAssignmentError) { sendApiError(res, error.status, error.code, "Review current Gate assignment eligibility"); return; }
  if (error instanceof Error && /^(gate_assignment|gate_candidates)\./.test(error.message)) { sendApiError(res, 409, "work_hub.invalid_operation", error.message); return; }
  if (error instanceof MeetingAvailabilityConflictError) {
    sendApiError(res, error.status, error.code, error.message, error.details);
    return;
  }
  if (error instanceof WorkHubAccessError) {
    sendApiError(res, error.status, error.code, error.message);
    return;
  }
  if (error instanceof ChangeOverError) {
    sendApiError(res, error.status, error.code, error.message);
    return;
  }
  if (error instanceof z.ZodError) {
    sendApiError(
      res,
      400,
      "work_hub.invalid_operation",
      "Invalid Work Hub request",
      { issues: error.issues },
    );
    return;
  }
  if (error instanceof Error && error.message.includes("version_conflict")) {
    sendApiError(
      res,
      409,
      "work_hub.version_conflict",
      "The item changed on another device",
    );
    return;
  }
  throw error;
}

async function claimOpenShift(shiftId: string, userId: number, session: SessionPayload) {
  return db.transaction(async (tx) => {
    await lockShiftSchedulingRows(gateAssignmentTransactionClient(tx), userId, shiftId, [userId]);
    const [current] = await tx.select().from(workHubShiftsTable).where(eq(workHubShiftsTable.id, shiftId)).limit(1).for("update");
    if (current?.gateStationId) throw new GateShiftAssignmentError("work_hub.version_conflict");
    const [claimedShift] = await tx
      .update(workHubShiftsTable)
      .set({ open: false, ...(current?.gateStationId ? { version: current.version + 1 } : {}), updatedAt: new Date() })
      .where(
        and(
          eq(workHubShiftsTable.id, shiftId),
          eq(workHubShiftsTable.open, true),
        ),
      )
      .returning({ id: workHubShiftsTable.id });
    if (!claimedShift) return null;
    const [assignment] = await tx
      .insert(workHubShiftAssignmentsTable)
      .values({
        shiftId,
        userId,
        status: "claimed",
        assignedById: userId,
      })
      .returning();
    await tx.insert(workHubShiftRequestsTable).values({
      shiftId,
      requestType: "claim",
      requestedById: userId,
      status: "approved",
      decidedById: userId,
      decidedAt: new Date(),
    });
    return assignment;
  });
}
function ownerFilter(session: Actor) {
  if (session.role !== "admin" && !session.vendorId && !session.partnerId) return sql`false`;
  if (session.managedSubcontractor) return and(
    eq(workHubTasksTable.ownerOrgType, "vendor"), eq(workHubTasksTable.ownerOrgId, session.vendorId ?? -1),
    or(eq(workHubTasksTable.assigneeUserId, session.userId), eq(workHubTasksTable.createdById, session.userId), and(isNull(workHubTasksTable.assigneeUserId), isNull(workHubTasksTable.gateHopper), isNull(workHubTasksTable.channelId)), sql`${workHubTasksTable.gateHopper}->>'completedById'=${String(session.userId)}`),
  );
  return session.role === "admin"
    ? undefined
    : or(
        session.vendorId
          ? and(
              eq(workHubTasksTable.ownerOrgType, "vendor"),
              eq(workHubTasksTable.ownerOrgId, session.vendorId),
            )
          : undefined,
        session.partnerId
          ? and(
              eq(workHubTasksTable.ownerOrgType, "partner"),
              eq(workHubTasksTable.ownerOrgId, session.partnerId),
            )
          : undefined,
      );
}

function dashboardCompanyScope(session: Actor) {
  return !session.managedSubcontractor && (session.role === "admin" ||
    !["gatekeeper", "gate_supervisor"].includes(session.vendorRole ?? "") &&
    (session.membershipRole === "admin" || ["office", "both"].includes(session.vendorRole ?? "")));
}
function ownerFilterFor(
  session: Actor,
  table: { ownerOrgType: AnyPgColumn; ownerOrgId: AnyPgColumn },
) {
  if (session.role !== "admin" && !session.vendorId && !session.partnerId) return sql`false`;
  return session.role === "admin"
    ? undefined
    : or(
        session.vendorId
          ? and(
              eq(table.ownerOrgType, "vendor"),
              eq(table.ownerOrgId, session.vendorId),
            )
          : undefined,
        session.partnerId
          ? and(
              eq(table.ownerOrgType, "partner"),
              eq(table.ownerOrgId, session.partnerId),
            )
          : undefined,
      );
}

router.use("/work-hub", async (_req, res, next) => {
  if (!(await isWorkHubEnabled())) {
    sendApiError(res, 404, "work_hub.not_found", "Not found");
    return;
  }
  next();
});

router.use("/work-hub/meetings", workHubMeetingReplayRouter);
router.use("/work-hub/meetings", workHubMeetingsRouter);
router.use(gateShiftAssignmentsRouter);

router.get("/work-hub/stash", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const saved = actor(req);
  if (!saved) { res.status(401).json({ error: "Authentication required" }); return; }
  const session = await validateAssistantSession(saved, db);
  if (!session.userId) { res.status(401).json({error:"Authentication required"}); return; }
  const [identity] = await db.select({email:usersTable.email,username:usersTable.username}).from(usersTable).where(eq(usersTable.id,session.userId)).limit(1);
  if (!identity || !canViewPrivateStash(identity,session)) { res.status(404).json({error:"Not found"}); return; }
  res.json({allowed:true,features:[{id:"away-replies",title:"Away replies"},{id:"project-timeline",title:"Project timeline"}]});
});

router.get("/work-hub/audit", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const owner = session.vendorId
    ? { type: "vendor" as const, id: session.vendorId }
    : session.partnerId
      ? { type: "partner" as const, id: session.partnerId }
      : null;
  if (!owner) return sendApiError(res, 404, "work_hub.not_found", "Not found");
  try {
    await ownAccess(session, owner, "policy.manage");
    const rows = await db
      .select({
        id: workHubAuditLogTable.id,
        action: workHubAuditLogTable.action,
        subjectType: workHubAuditLogTable.subjectType,
        subjectId: workHubAuditLogTable.subjectId,
        source: workHubAuditLogTable.source,
        metadata: workHubAuditLogTable.metadata,
        createdAt: workHubAuditLogTable.createdAt,
        actorUserId: workHubAuditLogTable.actorUserId,
        actorName: usersTable.displayName,
      })
      .from(workHubAuditLogTable)
      .leftJoin(usersTable, eq(usersTable.id, workHubAuditLogTable.actorUserId))
      .where(
        and(
          eq(workHubAuditLogTable.ownerOrgType, owner.type),
          eq(workHubAuditLogTable.ownerOrgId, owner.id),
        ),
      )
      .orderBy(
        desc(workHubAuditLogTable.createdAt),
        desc(workHubAuditLogTable.id),
      )
      .limit(Math.min(200, Math.max(1, Number(req.query.limit) || 100)));
    return res.json(rows);
  } catch (error) {
    return failure(res, error);
  }
});

router.get("/work-hub/home", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const now = new Date();
  if (session.managedSubcontractor?.siteGrants.length === 0) {
    return res.json({
      generatedAt: now.toISOString(),
      capabilities: null,
      tasks: [],
      announcements: [],
      shifts: [],
      meetings: [],
    });
  }
  const [tasks, storedAnnouncements, shifts, meetings] = await Promise.all([
    db
      .select()
      .from(workHubTasksTable)
      .where(
        and(
          ownerFilter(session),
          req.query.workOrder === "assigned" ? eq(workHubTasksTable.assigneeUserId, session.userId) : or(
            eq(workHubTasksTable.assigneeUserId, session.userId),
            eq(workHubTasksTable.createdById, session.userId),
          ),
        ),
      )
      .orderBy(req.query.workOrder === "assigned" ? desc(workHubTasksTable.createdAt) : asc(workHubTasksTable.dueAt))
      .limit(50),
    db
      .select({
        announcement: workHubAnnouncementsTable,
        recipient: workHubAnnouncementRecipientsTable,
      })
      .from(workHubAnnouncementRecipientsTable)
      .innerJoin(
        workHubAnnouncementsTable,
        eq(
          workHubAnnouncementsTable.id,
          workHubAnnouncementRecipientsTable.announcementId,
        ),
      )
      .where(
        and(
          eq(workHubAnnouncementRecipientsTable.userId, session.userId),
          announcementMembership(session.userId),
          isNull(workHubAnnouncementsTable.withdrawnAt),
        ),
      )
      .orderBy(desc(workHubAnnouncementsTable.publishedAt))
      .limit(50),
    db
      .select({
        shift: workHubShiftsTable,
        assignment: workHubShiftAssignmentsTable,
      })
      .from(workHubShiftAssignmentsTable)
      .innerJoin(
        workHubShiftsTable,
        eq(workHubShiftsTable.id, workHubShiftAssignmentsTable.shiftId),
      )
      .where(
        and(
          eq(workHubShiftAssignmentsTable.userId, session.userId),
          gte(workHubShiftsTable.endsAt, now),
        ),
      )
      .orderBy(req.query.workOrder === "assigned" ? desc(workHubShiftAssignmentsTable.createdAt) : asc(workHubShiftsTable.startsAt))
      .limit(50),
    db
      .select({
        occurrence: workHubMeetingOccurrencesTable,
        meeting: workHubMeetingsTable,
        participant: workHubMeetingParticipantsTable,
      })
      .from(workHubMeetingParticipantsTable)
      .innerJoin(
        workHubMeetingOccurrencesTable,
        eq(
          workHubMeetingOccurrencesTable.id,
          workHubMeetingParticipantsTable.occurrenceId,
        ),
      )
      .innerJoin(
        workHubMeetingsTable,
        eq(workHubMeetingsTable.id, workHubMeetingOccurrencesTable.meetingId),
      )
      .where(
        and(
          eq(workHubMeetingParticipantsTable.userId, session.userId),
          gte(
            workHubMeetingOccurrencesTable.startsAt,
            new Date(now.getTime() - 86_400_000),
          ),
        ),
      )
      .orderBy(asc(workHubMeetingOccurrencesTable.startsAt))
      .limit(50),
  ]);
  const announcements = (await Promise.all(storedAnnouncements.map(async (row) =>
    await announcementChannelReadable(session, row.announcement) ? row : null
  ))).filter((row): row is NonNullable<typeof row> => row !== null);
  const ownerId = session.vendorId ?? session.partnerId;
  return res.json({
    generatedAt: now.toISOString(),
    capabilities: ownerId ? resolveWorkHubCapabilities(await withStaffPositionAccess(session), ownerId) : null,
    tasks,
    announcements,
    shifts,
    meetings: meetings.map(meetingCalendarProjection),
  });
});

router.get("/work-hub/tasks/:id/plan", async (req, res) => {
  try {
    const savedSession = actor(req);
    if (!savedSession) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
    const session = await validateAssistantSession(savedSession);
    const taskId = z.string().uuid().parse(req.params.id);
    const [task] = await db.select().from(workHubTasksTable).where(and(eq(workHubTasksTable.id, taskId), ownerFilter(session as Actor))).limit(1);
    if (!task || !session.userId) return sendApiError(res, 404, "work_hub.not_found", "Plan unavailable");
    const tools = [...chatGptReadableTools(session, [...ASSISTANT_SCOPES]), ...planOperationTools(chatGptActionTools(session, [...ASSISTANT_SCOPES]))];
    // Native/web session authority, not an OAuth scope grant or promise that ChatGPT exposes these tools.
    const projection = resumedWorkPlan([task], taskId, { userId: session.userId, organizationKey: `${task.ownerOrgType}:${task.ownerOrgId}` }, new Set(tools.map(tool => tool.name)), Date.now(), (id, plan) => verifiedPlanCompletionIds(SESSION_SECRET, id, plan));
    return res.json({ ...projection, title: task.title, permissionSource: "current_platform_session", backgroundExecutionAvailable: false });
  } catch {
    return sendApiError(res, 403, "work_hub.forbidden", "Plan unavailable or account access changed");
  }
});
router.get("/work-hub/tasks", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  if (req.query.calendar === "mine") {
    const rows = await db.select({ ...getTableColumns(workHubTasksTable), ticketNumber: ticketsTable.id, siteName: siteLocationsTable.name })
      .from(workHubTasksTable)
      .leftJoin(workHubTaskEventsTable, and(eq(workHubTaskEventsTable.taskId, workHubTasksTable.id), eq(workHubTaskEventsTable.eventType, taskTicketEventType)))
      .leftJoin(ticketsTable, sql`${workHubTaskEventsTable.detail}->>'ticketId' = ${ticketsTable.id}::text`)
      .leftJoin(siteLocationsTable, eq(siteLocationsTable.id, ticketsTable.siteLocationId))
      .where(and(ownerFilter(session), eq(workHubTasksTable.assigneeUserId, session.userId), sql`${workHubTasksTable.status} NOT IN ('completed', 'cancelled')`))
      .orderBy(asc(workHubTasksTable.dueAt), desc(workHubTasksTable.createdAt));
    return res.json(rows);
  }
  if (req.query.dashboard === "summary") {
    const company = dashboardCompanyScope(session);
    const boundary = ownerFilter(session) ?? sql`true`;
    const visibility = company ? sql`true` : or(
      eq(workHubTasksTable.assigneeUserId, session.userId),
      and(isNull(workHubTasksTable.assigneeUserId), isNull(workHubTasksTable.gateHopper), isNull(workHubTasksTable.channelId)),
      sql`${workHubTasksTable.gateHopper}->>'completedById'=${String(session.userId)}`,
    )!;
    const summary = (await db.execute(sql`
      WITH visible AS (
        SELECT work_hub_tasks.*,
          COALESCE((SELECT max(e.created_at) FROM work_hub_task_events e
            WHERE e.task_id=work_hub_tasks.id AND e.event_type='assigned'),work_hub_tasks.created_at) AS assigned_at,
          COALESCE(CASE WHEN work_hub_tasks.gate_hopper->>'completedById' ~ '^[0-9]+$'
            THEN (work_hub_tasks.gate_hopper->>'completedById')::int END,work_hub_tasks.assignee_user_id) AS effective_assignee
        FROM work_hub_tasks
        WHERE ${boundary} AND ${visibility} AND work_hub_tasks.gate_hopper->>'clearedAt' IS NULL
      )
      SELECT
        count(*) FILTER (WHERE status IN ('new','open','assigned','pending') AND assignee_user_id IS NOT NULL
          AND created_at>=now()-interval '30 days' AND assigned_at BETWEEN now()-interval '48 hours' AND now())::int AS "newTotal",
        count(*) FILTER (WHERE status IN ('new','open','assigned','pending') AND assignee_user_id IS NOT NULL
          AND created_at>=now()-interval '30 days' AND assigned_at BETWEEN now()-interval '48 hours' AND now()
          AND effective_assignee=${session.userId})::int AS "newMine",
        count(*) FILTER (WHERE status IN ('new','open','assigned','pending','in_progress','started','active')
          AND assignee_user_id IS NULL)::int AS "unassignedTotal",
        count(*) FILTER (WHERE status IN ('new','open','assigned','pending') AND assignee_user_id IS NOT NULL
          AND created_at>=now()-interval '30 days' AND NOT (assigned_at BETWEEN now()-interval '48 hours' AND now()))::int AS "unstartedTotal",
        count(*) FILTER (WHERE status IN ('new','open','assigned','pending') AND assignee_user_id IS NOT NULL
          AND created_at>=now()-interval '30 days' AND NOT (assigned_at BETWEEN now()-interval '48 hours' AND now())
          AND effective_assignee=${session.userId})::int AS "unstartedMine",
        count(*) FILTER (WHERE status IN ('in_progress','started','active') AND created_at>=now()-interval '30 days')::int AS "progressTotal",
        count(*) FILTER (WHERE status IN ('in_progress','started','active') AND created_at>=now()-interval '30 days'
          AND effective_assignee=${session.userId})::int AS "progressMine",
        count(*) FILTER (WHERE status IN ('new','open','assigned','pending','in_progress','started','active')
          AND created_at<now()-interval '30 days')::int AS "staleTotal",
        count(*) FILTER (WHERE status IN ('new','open','assigned','pending','in_progress','started','active')
          AND created_at<now()-interval '30 days' AND effective_assignee=${session.userId})::int AS "staleMine",
        count(*) FILTER (WHERE status IN ('new','open','assigned','pending','in_progress','started','active')
          AND created_at<now()-interval '30 days' AND assignee_user_id IS NULL)::int AS "staleUnassigned",
        count(*) FILTER (WHERE status='completed')::int AS "completedTotal",
        count(*) FILTER (WHERE status='completed' AND effective_assignee=${session.userId})::int AS "completedMine"
      FROM visible
    `)).rows[0] as Record<string, number | string | null>;
    const count = (key: string) => Number(summary?.[key] ?? 0);
    return res.json({ scope: company ? "company" : "self", groups: {
      new: { mine: count("newMine"), total: count("newTotal"), unassigned: 0 },
      unassigned: { mine: 0, total: count("unassignedTotal"), unassigned: 0 },
      unstarted: { mine: count("unstartedMine"), total: count("unstartedTotal"), unassigned: 0 },
      progress: { mine: count("progressMine"), total: count("progressTotal"), unassigned: 0 },
      stale: { mine: count("staleMine"), total: count("staleTotal"), unassigned: count("staleUnassigned") },
      completed: { mine: count("completedMine"), total: count("completedTotal"), unassigned: 0 },
    } });
  }
  if (req.query.dashboard === "1") {
    const cursor = z.string().uuid().optional().safeParse(req.query.cursor);
    if (!cursor.success) return sendApiError(res, 400, "work_hub.invalid_cursor", "Invalid task cursor");
    const company = dashboardCompanyScope(session);
    const rows = await db.select({ ...getTableColumns(workHubTasksTable), assigneeName: usersTable.displayName })
      .from(workHubTasksTable).leftJoin(usersTable, eq(usersTable.id, workHubTasksTable.assigneeUserId))
      .where(and(ownerFilter(session), company ? undefined : or(eq(workHubTasksTable.assigneeUserId, session.userId), and(isNull(workHubTasksTable.assigneeUserId), isNull(workHubTasksTable.gateHopper), isNull(workHubTasksTable.channelId)), sql`${workHubTasksTable.gateHopper}->>'completedById'=${String(session.userId)}`),
        cursor.data ? gt(workHubTasksTable.id, cursor.data) : undefined))
      .orderBy(asc(workHubTasksTable.id)).limit(101);
    const page = rows.slice(0, 100);
    const events = page.length ? await db.select().from(workHubTaskEventsTable)
      .where(and(inArray(workHubTaskEventsTable.taskId, page.map(task => task.id)),
        inArray(workHubTaskEventsTable.eventType, ["assigned", "status.completed", taskTicketEventType])))
      .orderBy(desc(workHubTaskEventsTable.createdAt)) : [];
    const linkedTasks = new Set(events.filter(event => event.eventType === taskTicketEventType).map(event => event.taskId));
    return res.json({ scope: company ? "company" : "self", tasks: page.map(task => ({
      ...task,
      ...dashboardTaskTiming(task, events),
      ticketLinked: linkedTasks.has(task.id),
    })), nextCursor: rows.length > 100 ? page.at(-1)!.id : null });
  }
  const exactTask = z.string().uuid().optional().safeParse(req.query.task);
  if (!exactTask.success) return sendApiError(res, 400, "work_hub.invalid_task", "Invalid task identity");
  if (req.query.paginated === "1") {
    const page = z.object({cursor:z.string().uuid().optional(),limit:z.coerce.number().int().min(1).max(100).default(50),
      ownerOrgType:z.enum(["vendor","partner"]).optional(),ownerOrgId:z.coerce.number().int().positive().optional(),
      assigneeUserId:z.coerce.number().int().positive().optional(),status:z.enum(["open","in_progress","completed","cancelled"]).optional()})
      .refine(value=>Boolean(value.ownerOrgType)===Boolean(value.ownerOrgId),'Company type and ID must be supplied together').safeParse(req.query);
    if (!page.success) return sendApiError(res,400,"work_hub.invalid_task","Invalid task page or filter");
    const {cursor,limit,assigneeUserId,status,ownerOrgType,ownerOrgId}=page.data;
    const found=await db.select().from(workHubTasksTable).where(and(ownerFilter(session),
      ownerOrgType ? eq(workHubTasksTable.ownerOrgType,ownerOrgType) : undefined,
      ownerOrgId ? eq(workHubTasksTable.ownerOrgId,ownerOrgId) : undefined,
      exactTask.data ? eq(workHubTasksTable.id,exactTask.data) : undefined,
      cursor ? gt(workHubTasksTable.id,cursor) : undefined,
      assigneeUserId ? eq(workHubTasksTable.assigneeUserId,assigneeUserId) : undefined,
      status ? eq(workHubTasksTable.status,status) : undefined,
    )).orderBy(asc(workHubTasksTable.id)).limit(limit+1);
    const rows=found.slice(0,limit),hasMore=found.length>limit;
    return res.json({rows,limit,hasMore,nextCursor:hasMore?rows.at(-1)!.id:null});
  }
  return res.json(
    await db
      .select()
      .from(workHubTasksTable)
      .where(
        and(
          ownerFilter(session),
          exactTask.data ? eq(workHubTasksTable.id, exactTask.data) : undefined,
          req.query.status
            ? eq(workHubTasksTable.status, String(req.query.status))
            : undefined,
        ),
      )
      .orderBy(asc(workHubTasksTable.dueAt), desc(workHubTasksTable.createdAt))
      .limit(100),
  );
});

router.get("/work-hub/files", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const candidates = await db
    .select()
    .from(workHubFilesTable)
    .where(eq(workHubFilesTable.state, "finalized"))
    .orderBy(desc(workHubFilesTable.finalizedAt))
    .limit(500);
  const visible = (
    await Promise.all(
      candidates.map(async (file) => {
        if (session.managedSubcontractor && !file.channelId) return null;
        if (!file.channelId)
          return sessionCanSeeOwner(session, file.ownerOrgType, file.ownerOrgId)
            ? file
            : null;
        try {
          await resolveChannelAccess(session, file.channelId, "channel.read");
          return file;
        } catch {
          return null;
        }
      }),
    )
  )
    .filter(Boolean)
    .slice(0, 100);
  return res.json(visible);
});

router.get("/work-hub/admin", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  if (session.role !== "admin" && session.membershipRole !== "admin")
    return sendApiError(
      res,
      403,
      "work_hub.forbidden",
      "Administrator access required",
    );
  const catalogOwner: WorkHubOwner | null = session.partnerId ? { type: "partner", id: session.partnerId } : session.vendorId ? { type: "vendor", id: session.vendorId } : null;
  const [checklists, forms, approvals, announcements, workTypes] = await Promise.all([
    db
      .select({ ...getTableColumns(workHubChecklistTemplatesTable), workTypeName: workTypesTable.name })
      .from(workHubChecklistTemplatesTable)
      .leftJoin(workTypesTable, eq(workTypesTable.id, workHubChecklistTemplatesTable.workTypeId))
      .where(ownerFilterFor(session, workHubChecklistTemplatesTable))
      .orderBy(desc(workHubChecklistTemplatesTable.createdAt))
      .limit(100),
    db
      .select()
      .from(workHubFormTemplatesTable)
      .where(and(ownerFilterFor(session, workHubFormTemplatesTable),isNull(workHubFormTemplatesTable.campaignConfig),isNull(workHubFormTemplatesTable.libraryMetadata)))
      .orderBy(desc(workHubFormTemplatesTable.createdAt))
      .limit(100),
    db
      .select()
      .from(workHubApprovalRequestsTable)
      .where(ownerFilterFor(session, workHubApprovalRequestsTable))
      .orderBy(desc(workHubApprovalRequestsTable.createdAt))
      .limit(100),
    db
      .select()
      .from(workHubAnnouncementsTable)
      .where(and(ownerFilterFor(session, workHubAnnouncementsTable), announcementMembership(session.userId, true)))
      .orderBy(desc(workHubAnnouncementsTable.publishedAt))
      .limit(100),
    catalogOwner ? readChecklistWorkTypes(catalogOwner) : Promise.resolve([]),
  ]);
  const [checklistInstances, formInstances] = await Promise.all([
    checklists.length
      ? db
          .select()
          .from(workHubChecklistInstancesTable)
          .where(
            inArray(
              workHubChecklistInstancesTable.templateId,
              checklists.map((item) => item.id),
            ),
          )
          .orderBy(desc(workHubChecklistInstancesTable.createdAt))
          .limit(100)
      : Promise.resolve([]),
    forms.length
      ? db
          .select()
          .from(workHubFormInstancesTable)
          .where(
            inArray(
              workHubFormInstancesTable.templateId,
              forms.map((item) => item.id),
            ),
          )
          .orderBy(desc(workHubFormInstancesTable.createdAt))
          .limit(100)
      : Promise.resolve([]),
  ]);
  return res.json({
    checklists,
    workTypes,
    checklistInstances,
    forms,
    formInstances,
    approvals,
    announcements,
  });
});

router.get("/work-hub/required-actions", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const [checklists, forms, approvals] = await Promise.all([
    db
      .select({
        instance: workHubChecklistInstancesTable,
        template: workHubChecklistTemplatesTable,
      })
      .from(workHubChecklistInstancesTable)
      .innerJoin(
        workHubChecklistTemplatesTable,
        eq(
          workHubChecklistTemplatesTable.id,
          workHubChecklistInstancesTable.templateId,
        ),
      )
      .where(
        and(
          eq(workHubChecklistInstancesTable.assigneeUserId, session.userId),
          ownerFilterFor(session, workHubChecklistTemplatesTable),
        ),
      )
      .orderBy(desc(workHubChecklistInstancesTable.createdAt)),
    db
      .select({
        instance: workHubFormInstancesTable,
        template: workHubFormTemplatesTable,
      })
      .from(workHubFormInstancesTable)
      .innerJoin(
        workHubFormTemplatesTable,
        eq(workHubFormTemplatesTable.id, workHubFormInstancesTable.templateId),
      )
      .where(
        and(
          eq(workHubFormInstancesTable.assigneeUserId, session.userId),
          ownerFilterFor(session, workHubFormTemplatesTable),
          isNull(workHubFormTemplatesTable.campaignConfig),isNull(workHubFormTemplatesTable.libraryMetadata),isNull(workHubFormInstancesTable.assignmentMetadata),
        ),
      )
      .orderBy(desc(workHubFormInstancesTable.createdAt)),
    db
      .select({
        request: workHubApprovalRequestsTable,
        step: workHubApprovalStepsTable,
        ready: sql<boolean>`${workHubApprovalRequestsTable.status}='pending' AND ${workHubApprovalStepsTable.decision} IS NULL AND (${workHubApprovalRequestsTable.mode}='parallel' OR NOT EXISTS (
          SELECT 1 FROM work_hub_approval_steps earlier WHERE earlier.request_id=${workHubApprovalRequestsTable.id} AND earlier.step_order<${workHubApprovalStepsTable.stepOrder} AND earlier.decision IS DISTINCT FROM 'approved'))`,
        definition: sql`(SELECT a.metadata FROM work_hub_audit_log a WHERE a.subject_type='approval' AND a.subject_id=${workHubApprovalRequestsTable.id}::text AND a.action='approval.requested'
          AND a.owner_org_type=${workHubApprovalRequestsTable.ownerOrgType} AND a.owner_org_id=${workHubApprovalRequestsTable.ownerOrgId} ORDER BY a.created_at,a.id LIMIT 1)`,
      })
      .from(workHubApprovalStepsTable)
      .innerJoin(
        workHubApprovalRequestsTable,
        eq(
          workHubApprovalRequestsTable.id,
          workHubApprovalStepsTable.requestId,
        ),
      )
      .where(
        and(
          eq(workHubApprovalStepsTable.approverUserId, session.userId),
          ownerFilterFor(session, workHubApprovalRequestsTable),
          sql`(${workHubApprovalRequestsTable.subjectType}<>'ticket' OR EXISTS (
            SELECT 1 FROM tickets current_ticket WHERE current_ticket.id::text=${workHubApprovalRequestsTable.subjectId}
              AND GREATEST(1,current_ticket.submission_revision)=${workHubApprovalRequestsTable.subjectVersion}
              AND (current_ticket.status='submitted' OR (current_ticket.submission_revision=0 AND current_ticket.status IN ('pending_review','completed')))
          ))`,
        ),
      )
      .orderBy(desc(workHubApprovalRequestsTable.createdAt)),
  ]);
  return res.json({ checklists, forms, approvals });
});



function requireChecklistManager(session: Actor, owner: WorkHubOwner) {
  if (!canManageChecklistTemplates(session, owner)) throw new WorkHubAccessError("forbidden");
}

router.get("/work-hub/admin/checklists", async (req, res) => {
  const session = actor(req);
  if (!session) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const owner: WorkHubOwner | null = session.partnerId ? { type: "partner", id: session.partnerId } : session.vendorId ? { type: "vendor", id: session.vendorId } : null;
    if (!owner) throw new WorkHubAccessError("forbidden");
    requireChecklistManager(session, owner);
    const [checklists, workTypes] = await Promise.all([
      db.select({ ...getTableColumns(workHubChecklistTemplatesTable), workTypeName: workTypesTable.name }).from(workHubChecklistTemplatesTable).leftJoin(workTypesTable, eq(workTypesTable.id, workHubChecklistTemplatesTable.workTypeId)).where(and(eq(workHubChecklistTemplatesTable.ownerOrgType, owner.type), eq(workHubChecklistTemplatesTable.ownerOrgId, owner.id))).orderBy(desc(workHubChecklistTemplatesTable.createdAt)).limit(100),
      readChecklistWorkTypes(owner),
    ]);
    return res.json({ checklists, workTypes });
  } catch (error) { return failure(res, error); }
});

async function createTemplate(
  req: Request,
  res: Response,
  kind: "checklist" | "form",
) {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    if (kind === "checklist") requireChecklistManager(session, envelope.owner);
    else await ownAccess(session, envelope.owner, "task.assign", envelope.context);
    const checklist = kind === "checklist" ? checklistPayload.parse(envelope.payload) : null;
    const payload = checklist ?? templatePayload.parse(envelope.payload);
    const workTypeId = checklist?.workTypeId ?? null;
    const result = await executeWorkHubCommand(
      { userId: session.userId, source: clientSource(req) },
      `${kind}.template.create`,
      envelope,
      async (tx) => {
        const workType = workTypeId === null ? null : await requireChecklistWorkType(tx, envelope.owner, workTypeId);
        const [record] =
          kind === "checklist"
            ? await tx
                .insert(workHubChecklistTemplatesTable)
                .values({
                  ownerOrgType: envelope.owner.type,
                  ownerOrgId: envelope.owner.id,
                  workTypeId: workType?.id ?? null,
                  workTypeIds: workType?.workTypeIds ?? null,
                  name: payload.name,
                  definition: payload.definition,
                  createdById: session.userId,
                })
                .returning()
            : await tx
                .insert(workHubFormTemplatesTable)
                .values({
                  ownerOrgType: envelope.owner.type,
                  ownerOrgId: envelope.owner.id,
                  name: payload.name,
                  definition: payload.definition,
                  createdById: session.userId,
                })
                .returning();
        await appendWorkHubAudit(
          {
            actorUserId: session.userId,
            owner: envelope.owner,
            action: `${kind}.template.created`,
            subjectType: `${kind}_template`,
            subjectId: record.id,
            newVersion: 1,
            source: clientSource(req),
            operationId: envelope.operationId,
          },
          tx,
        );
        return record;
      },
    );
    return res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) {
    return failure(res, error);
  }
}

router.post("/work-hub/admin/checklists", (req, res) =>
  createTemplate(req, res, "checklist"),
);
router.patch("/work-hub/admin/checklists/:id", async (req, res) => {
  const session = actor(req);
  if (!session) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const id = z.string().uuid().parse(req.params.id);
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    requireChecklistManager(session, envelope.owner);
    const payload = checklistPayload.parse(envelope.payload);
    const result = await executeWorkHubCommand({ userId: session.userId, source: clientSource(req) }, "checklist.template.update", envelope, async tx => {
      const scope = and(eq(workHubChecklistTemplatesTable.id, id), eq(workHubChecklistTemplatesTable.ownerOrgType, envelope.owner.type), eq(workHubChecklistTemplatesTable.ownerOrgId, envelope.owner.id));
      const [current] = await tx.select().from(workHubChecklistTemplatesTable).where(scope).for("update");
      if (!current) throw new WorkHubAccessError("not_found");
      if (envelope.expectedVersion !== current.currentVersion) throw new Error("work_hub.version_conflict");
      const workType = payload.workTypeId == null ? null : await requireChecklistWorkType(tx, envelope.owner, payload.workTypeId);
      const [updated] = await tx.update(workHubChecklistTemplatesTable).set({ name: payload.name, definition: payload.definition, workTypeId: workType?.id ?? null, workTypeIds: workType?.workTypeIds ?? null, currentVersion: current.currentVersion + 1 }).where(scope).returning();
      await appendWorkHubAudit({ actorUserId: session.userId, owner: envelope.owner, action: "checklist.template.updated", subjectType: "checklist_template", subjectId: id, newVersion: updated.currentVersion, source: clientSource(req), operationId: envelope.operationId }, tx);
      return updated;
    });
    return res.json(result);
  } catch (error) { return failure(res, error); }
});

router.delete("/work-hub/admin/checklists/:id", async (req, res) => {
  const session = actor(req);
  if (!session) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const id = z.string().uuid().parse(req.params.id);
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    requireChecklistManager(session, envelope.owner);
    const result = await executeWorkHubCommand({ userId: session.userId, source: clientSource(req) }, "checklist.template.delete", envelope, async tx => {
      const scope = and(eq(workHubChecklistTemplatesTable.id, id), eq(workHubChecklistTemplatesTable.ownerOrgType, envelope.owner.type), eq(workHubChecklistTemplatesTable.ownerOrgId, envelope.owner.id));
      const [template] = await tx.select().from(workHubChecklistTemplatesTable).where(scope).for("update");
      if (!template) throw new WorkHubAccessError("not_found");
      const [instance] = await tx.select({ id: workHubChecklistInstancesTable.id }).from(workHubChecklistInstancesTable).where(eq(workHubChecklistInstancesTable.templateId, id)).limit(1);
      if (instance) throw new ChangeOverError(409, "work_hub.checklist_in_use", "This checklist has assigned or completed records and cannot be deleted.");
      await tx.delete(workHubChecklistTemplatesTable).where(scope);
      await appendWorkHubAudit({ actorUserId: session.userId, owner: envelope.owner, action: "checklist.template.deleted", subjectType: "checklist_template", subjectId: id, source: clientSource(req), operationId: envelope.operationId }, tx);
      return { id, deleted: true };
    });
    return res.json(result);
  } catch (error) { return failure(res, error); }
});

router.post("/work-hub/admin/forms", (req, res) =>
  createTemplate(req, res, "form"),
);

async function assignTemplate(
  req: Request,
  res: Response,
  kind: "checklist" | "form",
) {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    await ownAccess(session, envelope.owner, "task.assign", envelope.context);
    const templateId = String(req.params.id);
    const payload = templateAssignmentPayload.parse(envelope.payload);
    await assertOwnerUsers(envelope.owner, [payload.assigneeUserId]);
    const template =
      kind === "checklist"
        ? (
            await db
              .select()
              .from(workHubChecklistTemplatesTable)
              .where(
                and(
                  eq(workHubChecklistTemplatesTable.id, templateId),
                  eq(
                    workHubChecklistTemplatesTable.ownerOrgType,
                    envelope.owner.type,
                  ),
                  eq(
                    workHubChecklistTemplatesTable.ownerOrgId,
                    envelope.owner.id,
                  ),
                ),
              )
              .limit(1)
          )[0]
        : (
            await db
              .select()
              .from(workHubFormTemplatesTable)
              .where(
                and(
                  eq(workHubFormTemplatesTable.id, templateId),
                  eq(
                    workHubFormTemplatesTable.ownerOrgType,
                    envelope.owner.type,
                  ),
                  eq(workHubFormTemplatesTable.ownerOrgId, envelope.owner.id),
                ),
              )
              .limit(1)
          )[0];
    if (!template) throw new WorkHubAccessError("not_found");
    if (kind === "form" && (("campaignConfig" in template && template.campaignConfig)||("libraryMetadata" in template && template.libraryMetadata))) throw new CampaignError("Publish campaigns through the campaign workflow");
    if (payload.channelId)
      await resolveChannelAccess(session, payload.channelId, "task.assign");
    const result = await executeWorkHubCommand(
      { userId: session.userId, source: clientSource(req) },
      `${kind}.assign`,
      envelope,
      async (tx) => {
        const [record] =
          kind === "checklist"
            ? await tx
                .insert(workHubChecklistInstancesTable)
                .values({
                  templateId: template.id,
                  templateVersion: template.currentVersion,
                  snapshot: template.definition,
                  assigneeUserId: payload.assigneeUserId,
                  channelId: payload.channelId ?? null,
                  dueAt: payload.dueAt ? new Date(payload.dueAt) : null,
                })
                .returning()
            : await tx
                .insert(workHubFormInstancesTable)
                .values({
                  templateId: template.id,
                  templateVersion: template.currentVersion,
                  definitionSnapshot: template.definition,
                  assigneeUserId: payload.assigneeUserId,
                  channelId: payload.channelId ?? null,
                  dueAt: payload.dueAt ? new Date(payload.dueAt) : null,
                })
                .returning();
        await appendWorkHubAudit(
          {
            actorUserId: session.userId,
            owner: envelope.owner,
            action: `${kind}.assigned`,
            subjectType: `${kind}_instance`,
            subjectId: record.id,
            newVersion: 1,
            source: clientSource(req),
            operationId: envelope.operationId,
          },
          tx,
        );
        return record;
      },
    );
    if (!result.replayed)
      await notifyUsers([payload.assigneeUserId], {
        type: `work_hub_${kind}_assigned`,
        category: "work_hub_tasks",
        title: `${kind === "form" ? "Form" : "Checklist"} assigned`,
        body: template.name,
        link: `/work-hub/tasks?${kind}=${result.resource.id}`,
        dedupeKey: `work-hub-${kind}:${result.resource.id}`,
      });
    return res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) {
    return failure(res, error);
  }
}

router.post("/work-hub/admin/checklists/:id/assign", (req, res) =>
  assignTemplate(req, res, "checklist"),
);
router.post("/work-hub/admin/forms/:id/assign", (req, res) =>
  assignTemplate(req, res, "form"),
);

router.post("/work-hub/checklists/:id/respond", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    const payload = checklistResponsePayload.parse(envelope.payload);
    const [record] = await db
      .select({
        instance: workHubChecklistInstancesTable,
        template: workHubChecklistTemplatesTable,
      })
      .from(workHubChecklistInstancesTable)
      .innerJoin(
        workHubChecklistTemplatesTable,
        eq(
          workHubChecklistTemplatesTable.id,
          workHubChecklistInstancesTable.templateId,
        ),
      )
      .where(
        and(
          eq(workHubChecklistInstancesTable.id, String(req.params.id)),
          eq(workHubChecklistInstancesTable.assigneeUserId, session.userId),
          eq(workHubChecklistTemplatesTable.ownerOrgType, envelope.owner.type),
          eq(workHubChecklistTemplatesTable.ownerOrgId, envelope.owner.id),
        ),
      )
      .limit(1);
    if (!record) throw new WorkHubAccessError("not_found");
    const result = await executeWorkHubCommand(
      { userId: session.userId, source: clientSource(req) },
      "checklist.respond",
      envelope,
      async (tx) => {
        const [updated] = await tx
          .update(workHubChecklistInstancesTable)
          .set({
            responses: payload.responses,
            status: payload.complete ? "completed" : "in_progress",
          })
          .where(eq(workHubChecklistInstancesTable.id, record.instance.id))
          .returning();
        await appendWorkHubAudit(
          {
            actorUserId: session.userId,
            owner: envelope.owner,
            action: payload.complete
              ? "checklist.completed"
              : "checklist.updated",
            subjectType: "checklist_instance",
            subjectId: updated.id,
            source: clientSource(req),
            operationId: envelope.operationId,
          },
          tx,
        );
        return updated;
      },
    );
    return res.json(result);
  } catch (error) {
    return failure(res, error);
  }
});

router.post("/work-hub/forms/:id/submit", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    const payload = formResponsePayload.parse(envelope.payload);
    const [record] = await db
      .select({
        instance: workHubFormInstancesTable,
        template: workHubFormTemplatesTable,
      })
      .from(workHubFormInstancesTable)
      .innerJoin(
        workHubFormTemplatesTable,
        eq(workHubFormTemplatesTable.id, workHubFormInstancesTable.templateId),
      )
      .where(
        and(
          eq(workHubFormInstancesTable.id, String(req.params.id)),
          eq(workHubFormInstancesTable.assigneeUserId, session.userId),
          eq(workHubFormTemplatesTable.ownerOrgType, envelope.owner.type),
          eq(workHubFormTemplatesTable.ownerOrgId, envelope.owner.id),
        ),
      )
      .limit(1);
    if (!record) throw new WorkHubAccessError("not_found");
    if(record.instance.assignmentMetadata){const config=record.template.libraryMetadata as {kind?:string};const libraryPayload=config?.kind==="policy"?{acknowledged:payload.values.acknowledged}:config?.kind==="poll"?{choices:payload.values.choices}:{values:payload.values};return res.json(await submitAssignedLibrary({...session,userId:session.userId!,source:clientSource(req)},record.instance.id,{...envelope,payload:libraryPayload},"complete"));}
    if(record.template.campaignConfig){
      const config=record.template.campaignConfig;
      const campaignPayload=config.kind==="acknowledgement"?{acknowledged:payload.values.acknowledged}:config.kind==="poll"?{choices:payload.values.choices}:{values:payload.values};
      return res.json(await respondCampaign({...session,userId:session.userId,source:clientSource(req)},record.instance.id,{...envelope,payload:campaignPayload}));
    }

    const result = await executeWorkHubCommand(
      { userId: session.userId, source: clientSource(req) },
      "form.submit",
      envelope,
      async (tx) => {
        const prior = await tx
          .select()
          .from(workHubFormSubmissionsTable)
          .where(eq(workHubFormSubmissionsTable.instanceId, record.instance.id))
          .orderBy(desc(workHubFormSubmissionsTable.version))
          .limit(1);
        const [submission] = await tx
          .insert(workHubFormSubmissionsTable)
          .values({
            instanceId: record.instance.id,
            priorSubmissionId: prior[0]?.id ?? null,
            version: (prior[0]?.version ?? 0) + 1,
            submittedById: session.userId,
            values: payload.values,
          })
          .returning();
        await appendWorkHubAudit(
          {
            actorUserId: session.userId,
            owner: envelope.owner,
            action: "form.submitted",
            subjectType: "form_submission",
            subjectId: submission.id,
            newVersion: submission.version,
            source: clientSource(req),
            operationId: envelope.operationId,
          },
          tx,
        );
        return submission;
      },
    );
    return res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) {
    return failure(res, error);
  }
});

router.get("/work-hub/tickets/:ticketId/approval-route", async (req, res) => {
  const saved = actor(req);
  if (!saved) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const session = await currentTaskAssignmentSession(saved);
    const owner = { type: z.enum(["vendor", "partner"]).parse(req.query.ownerType), id: z.coerce.number().int().positive().parse(req.query.ownerId) };
    if (!sessionCanSeeOwner(session as Actor, owner.type, owner.id)) throw new WorkHubAccessError("not_found");
    if (session.role !== "admin") await assertOwnerUsers(owner, [session.userId!]);
    const ticketId = z.coerce.number().int().positive().parse(req.params.ticketId);
    if (["field_employee", "foreman"].includes(session.role ?? "")) {
      const { loadFieldTicketAccessRow, fieldEmployeeCanAccessTicket } = await import("../lib/field-ticket-access");
      const ticket = await loadFieldTicketAccessRow(ticketId);
      const { vendorPeopleTable } = await import("@workspace/db");
      const [person] = await db.select({ id: vendorPeopleTable.id }).from(vendorPeopleTable).where(and(eq(vendorPeopleTable.userId, session.userId!), eq(vendorPeopleTable.vendorId, session.vendorId!))).limit(1);
      if (!ticket || !person || !session.vendorId || !(await fieldEmployeeCanAccessTicket(ticketId, { id: person.id, userId: session.userId!, vendorId: session.vendorId }, ticket))) throw new WorkHubAccessError("not_found");
    }
    const route = await readTicketApprovalRoute(db, owner, ticketId);
    const canConfigure = canManageTaskAssignments(session);
    res.setHeader("Cache-Control", "no-store");
    return res.json({ ...route, owner, canConfigure, people: canConfigure ? await taskAssignmentPeople(owner) : [] });
  } catch (error) { return failure(res, error); }
});

router.post("/work-hub/admin/approvals", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    const currentSession = await currentTaskAssignmentSession(session);
    if (!canManageTaskAssignments(currentSession)) throw new WorkHubAccessError("forbidden");
    await ownAccess(currentSession as Actor, envelope.owner, "task.assign", envelope.context);
    const payload = approvalRequestPayload.parse(envelope.payload);
    const stages = (payload.stages ?? [...new Set(payload.approverUserIds)].map((approverUserId, index) => ({ key: String(index + 1), label: `Approval ${index + 1}`, approverUserId })))
      .map((stage, index) => ({ ...stage, stepOrder: payload.mode === "parallel" && !payload.stages ? 1 : index + 1 }));
    const approvers = [...new Set(stages.map(stage => stage.approverUserId))];
    await assertOwnerUsers(envelope.owner, approvers);
    const result = await executeWorkHubCommand(
      { userId: session.userId, source: clientSource(req) },
      "approval.create",
      envelope,
      async (tx) => {
        await assertOwnerUsers(envelope.owner, approvers, tx);
        const proof = await lockTicketApprovalSubject(tx, envelope.owner, payload);
        if (payload.subjectType === "ticket") {
          const [existingRoute] = await tx.select({ id: workHubApprovalRequestsTable.id }).from(workHubApprovalRequestsTable).where(and(
            eq(workHubApprovalRequestsTable.ownerOrgType, envelope.owner.type), eq(workHubApprovalRequestsTable.ownerOrgId, envelope.owner.id),
            eq(workHubApprovalRequestsTable.subjectType, "ticket"), eq(workHubApprovalRequestsTable.subjectId, payload.subjectId), eq(workHubApprovalRequestsTable.subjectVersion, payload.subjectVersion),
          )).limit(1);
          if (existingRoute) throw new ApprovalFlowError("This company already has an approval route for this revision. Preserve its sign-offs and review the existing request.");
        }
        const [request] = await tx
          .insert(workHubApprovalRequestsTable)
          .values({
            ownerOrgType: envelope.owner.type,
            ownerOrgId: envelope.owner.id,
            subjectType: payload.subjectType,
            subjectId: payload.subjectId,
            subjectVersion: payload.subjectVersion,
            mode: payload.mode,
            requestedById: session.userId,
          })
          .returning();
        await tx.insert(workHubApprovalStepsTable).values(
          stages.map(({ approverUserId, stepOrder }) => ({ requestId: request.id, stepOrder, approverUserId })),
        );
        await appendWorkHubAudit(
          {
            actorUserId: session.userId,
            owner: envelope.owner,
            action: "approval.requested",
            subjectType: "approval",
            subjectId: request.id,
            newVersion: 1,
            source: clientSource(req),
            operationId: envelope.operationId,
            metadata: { routeVersion: 1, stages, mode: payload.mode, subjectType: payload.subjectType, subjectId: payload.subjectId, subjectVersion: payload.subjectVersion, proofDigest: proof?.digest ?? null },
          },
          tx,
        );
        return request;
      },
    );
    if (!result.replayed)
      await notifyUsers(approvers, {
        type: "work_hub_approval_requested",
        category: "work_hub_tasks",
        title: "Approval requested",
        body: `${payload.subjectType} requires review`,
        link: `/work-hub/tasks?approval=${result.resource.id}`,
        dedupeKey: `work-hub-approval:${result.resource.id}`,
      });
    return res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) {
    return failure(res, error);
  }
});

router.post("/work-hub/admin/approvals/:id/decide", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    const payload = approvalDecisionPayload.parse(envelope.payload);
    const currentSession = await currentTaskAssignmentSession(session);
    await ownAccess(currentSession as Actor, envelope.owner, "channel.read", envelope.context);
    const [request] = await db
      .select()
      .from(workHubApprovalRequestsTable)
      .where(
        and(
          eq(workHubApprovalRequestsTable.id, req.params.id),
          ownerFilterFor(session, workHubApprovalRequestsTable),
        ),
      )
      .limit(1);
    if (!request) throw new WorkHubAccessError("not_found");
    if (
      request.ownerOrgType !== envelope.owner.type ||
      request.ownerOrgId !== envelope.owner.id
    )
      throw new WorkHubAccessError("not_found");
    const result = await executeWorkHubCommand(
      { userId: session.userId, source: clientSource(req) },
      "approval.decide",
      envelope,
      async (tx) => {
        const proof = await lockTicketApprovalSubject(tx, envelope.owner, request);
        await assertOwnerUsers(envelope.owner, [session.userId], tx);
        const [current] = await tx.select().from(workHubApprovalRequestsTable)
          .where(eq(workHubApprovalRequestsTable.id, request.id)).for("update");
        if (!current || current.ownerOrgType !== envelope.owner.type || current.ownerOrgId !== envelope.owner.id)
          throw new WorkHubAccessError("not_found");
        const steps = await tx.select().from(workHubApprovalStepsTable)
          .where(eq(workHubApprovalStepsTable.requestId, request.id)).orderBy(asc(workHubApprovalStepsTable.stepOrder));
        const step = approvalStepForActor(current, steps, session.userId, payload.stepId);
        const [definition] = await tx.select({ metadata: workHubAuditLogTable.metadata }).from(workHubAuditLogTable).where(and(
          eq(workHubAuditLogTable.subjectType, "approval"), eq(workHubAuditLogTable.subjectId, current.id), eq(workHubAuditLogTable.action, "approval.requested"),
          eq(workHubAuditLogTable.ownerOrgType, envelope.owner.type), eq(workHubAuditLogTable.ownerOrgId, envelope.owner.id),
        )).orderBy(asc(workHubAuditLogTable.createdAt)).limit(1);
        if (proof && definition?.metadata?.routeVersion === 1 && definition.metadata.proofDigest !== proof.digest)
          throw new ApprovalFlowError("The proof packet no longer matches this approval route. Submit a corrected revision.");
        const [signer] = await tx.select({ name: usersTable.displayName }).from(usersTable).where(eq(usersTable.id, session.userId)).limit(1);
        if (payload.decision === "rejected" && !payload.comment?.trim())
          throw new ApprovalFlowError("Explain what needs correction before returning this request.");
        await tx
          .update(workHubApprovalStepsTable)
          .set({
            decision: payload.decision,
            comment: payload.comment,
            decidedAt: new Date(),
          })
          .where(eq(workHubApprovalStepsTable.id, step.id));
        const status = approvalFlowStatus(steps.map(row => row.id === step.id ? { ...row, decision: payload.decision } : row));
        const [updated] = await tx
          .update(workHubApprovalRequestsTable)
          .set({ status })
          .where(eq(workHubApprovalRequestsTable.id, request.id))
          .returning();
        if (payload.decision === "rejected" && current.subjectType === "ticket") {
          const ticketId = Number(current.subjectId);
          const [ticket] = await tx.select({ status: ticketsTable.status }).from(ticketsTable).where(eq(ticketsTable.id, ticketId));
          await tx.update(ticketsTable).set({ status: "kicked_back", lifecycleState: "off_site", kickbackReason: payload.comment! })
            .where(eq(ticketsTable.id, ticketId));
          await recordTicketTransition({ tx, ticketId, fromStatus: ticket.status, toStatus: "kicked_back", actorUserId: session.userId,
            actorRole: currentSession.role ?? null, reason: `Approval revision ${current.subjectVersion}: ${payload.comment}` });
        }
        await appendWorkHubAudit(
          {
            actorUserId: session.userId,
            owner: envelope.owner,
            action: `approval.${payload.decision}`,
            subjectType: "approval",
            subjectId: request.id,
            source: clientSource(req),
            operationId: envelope.operationId,
            metadata: { stepId: step.id, stepOrder: step.stepOrder, subjectVersion: current.subjectVersion, proofDigest: proof?.digest ?? null, approverUserId: session.userId, signerName: signer?.name ?? null },
          },
          tx,
        );
        return updated;
      },
    );
    return res.json(result);
  } catch (error) {
    return failure(res, error);
  }
});
router.post("/work-hub/tasks", async (req, res) => {
  const savedSession = actor(req);
  if (!savedSession)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    const payload = taskCreatePayload.parse(envelope.payload);
    const session = await currentTaskAssignmentSession(savedSession) as Actor;
    const access = taskCreationAccess(session, envelope.owner, payload.assigneeUserId);
    await ownAccess(session, envelope.owner, access === "supervisor" ? "task.assign" : "note.create", envelope.context);
    if (access === "hopper" && payload.channelId) throw new WorkHubAccessError("forbidden");
    await assertOwnerUsers(
      envelope.owner,
      payload.assigneeUserId ? [payload.assigneeUserId] : [],
    );
    if (payload.channelId)
      await resolveChannelAccess(session, payload.channelId, "task.assign");
    const recurrence = payload.recurrence
      ? normalizeRecurrenceRule(payload.recurrence as never)
      : null;
    const result = await executeWorkHubCommand(
      { userId: session.userId, source: clientSource(req) },
      "task.create",
      envelope,
      async (tx) => {
        const [task] = await tx
          .insert(workHubTasksTable)
          .values({
            ownerOrgType: envelope.owner.type,
            ownerOrgId: envelope.owner.id,
            channelId: payload.channelId ?? null,
            title: payload.title,
            description: payload.description ?? null,
            assigneeUserId: payload.assigneeUserId ?? null,
            dueAt: payload.dueAt ? new Date(payload.dueAt) : null,
            priority: payload.priority,
            recurrence,
            createdById: session.userId,
          })
          .returning();
        await tx.insert(workHubTaskEventsTable).values({
          taskId: task.id,
          actorUserId: session.userId,
          eventType: "created",
        });
        if (payload.ticket) await attachTaskTicketPlan(tx, session as typeof session & { userId: number }, task, payload.ticket);
        return { ...task, ...(payload.ticket ? { ticket: payload.ticket } : {}) };
      },
    );
    if (payload.ticket && JSON.stringify(result.resource.ticket) !== JSON.stringify(payload.ticket)) throw new ChangeOverError(409, "work_hub.operation_conflict", "This request was already used for a different ticket attachment.");
    if (payload.assigneeUserId && !result.replayed)
      await notifyUsers([payload.assigneeUserId], {
        type: "work_hub_task_assigned",
        category: "work_hub_tasks",
        title: "New Work Hub task",
        body: payload.title,
        link: `/work-hub/tasks/${result.resource.id}`,
        dedupeKey: `work-hub-task:${result.resource.id}:assigned`,
      });
    return res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) {
    return failure(res, error);
  }
});
router.get("/work-hub/tasks/:id/assignment-options", async (req, res) => {
  const saved = actor(req);
  if (!saved) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  res.setHeader("Cache-Control", "no-store");
  try {
    const session = await currentTaskAssignmentSession(saved);
    if (!canManageTaskAssignments(session)) throw new WorkHubAccessError("forbidden");
    const taskId = z.uuid().parse(req.params.id);
    const [task] = await db.select().from(workHubTasksTable).where(eq(workHubTasksTable.id, taskId)).limit(1);
    if (!task || !sessionCanSeeOwner(session, task.ownerOrgType, task.ownerOrgId)) throw new WorkHubAccessError("not_found");
    const owner = { type: task.ownerOrgType as WorkHubOwner["type"], id: task.ownerOrgId };
    return res.json({ owner, people: await taskAssignmentPeople(owner) });
  } catch (error) { return failure(res, error); }
});
router.get("/work-hub/task-ticket-options", async (req, res) => {
  const saved = actor(req);
  if (!saved) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  res.setHeader("Cache-Control", "no-store");
  try {
    const session = await currentTaskAssignmentSession(saved);
    const owner = z.object({ type: z.enum(["vendor", "partner"]), id: z.coerce.number().int().positive() }).parse({ type: req.query.ownerType, id: req.query.ownerId });
    if (!sessionCanSeeOwner(session, owner.type, owner.id)) throw new WorkHubAccessError("not_found");
    return res.json(await readTaskTicketCatalog(db, session, owner, taskTicketNumber.parse(req.query.number)));
  } catch (error) { return failure(res, error); }
});
router.post("/work-hub/tasks/:id/work-contributions", async (req, res) => {
  const saved = actor(req);
  if (!saved) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const session = { ...await currentTaskAssignmentSession(saved), userId: saved.userId };
    const taskId = z.uuid().parse(req.params.id);
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    const payload = taskWorkContributionPayload.parse(envelope.payload);
    const result = await executeWorkHubCommand({ userId: saved.userId, source: clientSource(req) }, "task.work-contribution", envelope,
      tx => recordTaskWorkContribution(tx, session, taskId, envelope.owner, envelope.expectedVersion, payload), async tx => {
        const [task] = await tx.select().from(workHubTasksTable).where(eq(workHubTasksTable.id, taskId)).limit(1);
        assertCanLinkTask(session, task);
        if (task.ownerOrgType !== envelope.owner.type || task.ownerOrgId !== envelope.owner.id) throw new WorkHubAccessError("not_found");
      });
    if (result.resource.taskId !== taskId || Object.entries(payload).some(([key, value]) => result.resource[key as keyof typeof result.resource] !== value)) throw new ChangeOverError(409, "work_hub.operation_conflict", "This request was already used for different work.");
    return res.json(result);
  } catch (error) { return failure(res, error); }
});

router.get("/work-hub/tasks/:id/ticket-link", async (req, res) => {
  const saved = actor(req);
  if (!saved) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  res.setHeader("Cache-Control", "no-store");
  try {
    const session = await currentTaskAssignmentSession(saved);
    const taskId = z.uuid().parse(req.params.id);
    const ticketId = taskTicketNumber.parse(req.query.number);
    const [task] = await db.select().from(workHubTasksTable).where(eq(workHubTasksTable.id, taskId)).limit(1);
    assertCanLinkTask(session, task);
    const ticket = await readTaskLinkTicket(db, session, task, ticketId);
    await assertTicketAcceptsTaskLink(db, ticketId);
    await assertTaskHasNoTicket(db, taskId);
    return res.json({ ...ticket, owner: { type: task.ownerOrgType, id: task.ownerOrgId }, taskVersion: task.version });
  } catch (error) { return failure(res, error); }
});

router.post("/work-hub/tasks/:id/ticket-link", async (req, res) => {
  const saved = actor(req);
  if (!saved) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const session = { ...await currentTaskAssignmentSession(saved), userId: saved.userId };
    const taskId = z.uuid().parse(req.params.id);
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    const payload = taskTicketAttributionPayload.parse(envelope.payload);
    const result = await executeWorkHubCommand({ userId: saved.userId, source: clientSource(req) }, "task.ticket-link", envelope,
      tx => recordTaskTicketAttribution(tx, session, taskId, envelope.owner, envelope.expectedVersion, payload), async tx => {
      const [task] = await tx.select().from(workHubTasksTable).where(eq(workHubTasksTable.id, taskId)).limit(1);
      assertCanLinkTask(session, task);
      if (task.ownerOrgType !== envelope.owner.type || task.ownerOrgId !== envelope.owner.id) throw new WorkHubAccessError("not_found");
      await readTaskLinkTicket(tx, session, task, payload.ticketId);
    });
    if (result.resource.taskId !== taskId || result.resource.ticketId !== payload.ticketId || result.resource.minutesWorked !== payload.minutesWorked || JSON.stringify(result.resource.serviceIds) !== JSON.stringify(payload.serviceIds)) {
      throw new ChangeOverError(409, "work_hub.operation_conflict", "This link request was already used for another attribution.");
    }
    return res.json(result);
  } catch (error) { return failure(res, error); }
});

router.patch("/work-hub/tasks/:id", async (req, res) => {
  const savedSession = actor(req);
  if (!savedSession)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    const payload = z
      .object({
        action: z.enum(["update", "reschedule", "cancel", "complete"]).optional(),
        title: z.string().trim().min(1).max(200).optional(),
        description: z.string().max(20_000).nullable().optional(),
        assigneeUserId: z.number().int().positive().nullable().optional(),
        dueAt: z.iso.datetime().nullable().optional(),
        priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
        status: z.enum(["open", "in_progress", "completed", "cancelled"]).optional(),
        resolution: z.string().trim().min(1).max(2000).optional(),
      })
      .refine(value => value.action !== "complete" || Boolean(value.resolution), "Resolution is required before completing this task")
      .parse(envelope.payload);
    const session = payload.assigneeUserId !== undefined || payload.action === "complete" ? await currentTaskAssignmentSession(savedSession) as Actor : savedSession;
    if (!sessionCanSeeOwner(session, envelope.owner.type, envelope.owner.id)) throw new WorkHubAccessError("not_found");
    const assignmentManager = canManageTaskAssignments(session);
    let assignmentChanged = false;
    const result = await executeWorkHubCommand(
      { userId: session.userId, source: clientSource(req) },
      "task.update",
      envelope,
      async (tx) => {
        const [current] = await tx
          .select()
          .from(workHubTasksTable)
          .where(eq(workHubTasksTable.id, req.params.id))
          .limit(1).for("update");
        if (!current) throw new WorkHubAccessError("not_found");
        if (
          current.ownerOrgType !== envelope.owner.type ||
          current.ownerOrgId !== envelope.owner.id ||
          !sessionCanSeeOwner(session, current.ownerOrgType, current.ownerOrgId)
        )
          throw new WorkHubAccessError("not_found");
        if (current.gateHopper) throw new ChangeOverError(409, "gate_task.controls_required", "Use the Gate task controls to preserve shift verification and completion notes");
        if (
          current.assigneeUserId !== session.userId &&
          current.createdById !== session.userId &&
          session.role !== "admin" &&
          session.membershipRole !== "admin" &&
          !isUnassignedTaskCompletion(current, payload) &&
          !(assignmentManager && (payload.assigneeUserId !== undefined && Object.keys(payload).every(key => key === "assigneeUserId") ||
            payload.action === "complete" && Object.keys(payload).every(key => ["action", "resolution"].includes(key))))
        )
          throw new WorkHubAccessError("forbidden");
        if (current.version !== envelope.expectedVersion)
          throw new Error("work_hub.version_conflict");
        if (payload.assigneeUserId !== undefined) {
          if (!assignmentManager) throw new WorkHubAccessError("forbidden");
          if (["completed", "cancelled"].includes(current.status)) throw new ChangeOverError(409, "work_hub.task_closed", "Only active tasks can be reassigned");
          await assertOwnerUsers(envelope.owner, payload.assigneeUserId ? [payload.assigneeUserId] : []);
          if (payload.assigneeUserId && !(await taskAssignmentPeople(envelope.owner)).some(person => person.userId === payload.assigneeUserId)) throw new WorkHubAccessError("forbidden");
        }
        if (payload.action === "complete" && ["completed", "cancelled"].includes(current.status)) throw new ChangeOverError(409, "work_hub.task_closed", "Task is no longer active");
        const status = payload.action === "complete" ? "completed" : payload.action === "cancel" ? "cancelled" : payload.status;
        const [updated] = await tx
          .update(workHubTasksTable)
          .set({
            ...(payload.title !== undefined ? { title: payload.title } : {}),
            ...(payload.description !== undefined ? { description: payload.description } : {}),
            ...(payload.assigneeUserId !== undefined ? { assigneeUserId: payload.assigneeUserId } : {}),
            ...(payload.dueAt !== undefined ? { dueAt: payload.dueAt ? new Date(payload.dueAt) : null } : {}),
            ...(payload.priority !== undefined ? { priority: payload.priority } : {}),
            ...(status !== undefined ? { status } : {}),
            version: current.version + 1,
            updatedAt: new Date(),
          })
          .where(eq(workHubTasksTable.id, current.id))
          .returning();
        await tx.insert(workHubTaskEventsTable).values({
          taskId: current.id,
          actorUserId: session.userId,
          eventType: status && status !== current.status ? `status.${status}` : "updated",
          ...(payload.action === "complete" ? { detail: { resolution: payload.resolution!, completedById: session.userId } } : {}),
        });
        if (payload.assigneeUserId !== undefined && payload.assigneeUserId !== current.assigneeUserId) {
          assignmentChanged = true;
          await tx.insert(workHubTaskEventsTable).values({ taskId: current.id, actorUserId: session.userId,
            eventType: "assigned", detail: { assigneeUserId: payload.assigneeUserId } });
        }
        return updated;
      },
    );
    if (assignmentChanged && payload.assigneeUserId && !result.replayed) await notifyUsers([payload.assigneeUserId], {
      type: "work_hub_task_assigned", category: "work_hub_tasks", title: "Work Hub task assigned", body: result.resource.title,
      link: `/work-hub/tasks?task=${result.resource.id}`, dedupeKey: `work-hub-task:${envelope.operationId}:assigned`,
    });
    return res.json(result);
  } catch (error) {
    return failure(res, error);
  }
});

router.post("/work-hub/announcements", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    await ownAccess(
      session,
      envelope.owner,
      "announcement.publish",
      envelope.context,
    );
    const payload = announcementPayload.parse(envelope.payload);
    let recipients = [...new Set(payload.recipientUserIds)];
    await assertOwnerUsers(envelope.owner, recipients);
    if (payload.channelId) {
      const { channel } = await resolveChannelAccess(session, payload.channelId, "channel.write");
      assertOwnerMatchesChannel(envelope.owner, channel);
      recipients = await currentNotificationRecipients(envelope.owner, recipients,
        `/work-hub/channels/${channel.id}`, channel.contextKind === "gate");
      if (!recipients.length) throw new WorkHubAccessError("not_found");
    }
    const result = await executeWorkHubCommand(
      { userId: session.userId, source: clientSource(req) },
      "announcement.publish",
      envelope,
      async (tx) => {
        const [announcement] = await tx
          .insert(workHubAnnouncementsTable)
          .values({
            channelId: payload.channelId ?? null,
            ownerOrgType: envelope.owner.type,
            ownerOrgId: envelope.owner.id,
            title: payload.title,
            body: payload.body,
            urgency: payload.urgency,
            acknowledgementRequired: payload.acknowledgementRequired,
            publishedById: session.userId,
            expiresAt: payload.expiresAt ? new Date(payload.expiresAt) : null,
          })
          .returning();
        await tx.insert(workHubAnnouncementRecipientsTable).values(
          recipients.map((userId) => ({
            announcementId: announcement.id,
            userId,
          })),
        );
        return announcement;
      },
      async (tx) => {
        const members = await tx.select().from(userOrgMembershipsTable).where(and(
          eq(userOrgMembershipsTable.orgType, envelope.owner.type),
          envelope.owner.type === "vendor" ? eq(userOrgMembershipsTable.vendorId, envelope.owner.id) : eq(userOrgMembershipsTable.partnerId, envelope.owner.id),
          inArray(userOrgMembershipsTable.userId, [...new Set([session.userId, ...recipients])]),
        )).for("share");
        if (!members.some(member => member.userId === session.userId && member.role === "admin") ||
          recipients.some(userId => !members.some(member => member.userId === userId))) throw new WorkHubAccessError("forbidden");
      },
    );
    if (!result.replayed)
      await notifyUsers(recipients, {
        type: payload.urgency === "urgent"
          ? "work_hub_announcement_urgent"
          : "work_hub_announcement",
        category: "work_hub_announcements",
        title: payload.title,
        body: payload.body.slice(0, 180),
        link: `/work-hub?announcement=${result.resource.id}`,
        dedupeKey: `work-hub-announcement:${result.resource.id}`,
      });
    return res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) {
    return failure(res, error);
  }
});
router.post("/work-hub/announcements/:id/acknowledge", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const recipient = await db.transaction(async (tx) => {
      const [announcement] = await tx.select().from(workHubAnnouncementsTable).where(and(
        eq(workHubAnnouncementsTable.id, req.params.id), announcementReadable(session.userId),
      )).limit(1);
      if (!announcement) throw new WorkHubAccessError("not_found");
      if (!(await announcementChannelReadable(session, announcement))) throw new WorkHubAccessError("not_found");
      const [membership] = await tx.select().from(userOrgMembershipsTable).where(and(
        eq(userOrgMembershipsTable.userId, session.userId),
        eq(userOrgMembershipsTable.orgType, announcement.ownerOrgType),
        announcement.ownerOrgType === "vendor" ? eq(userOrgMembershipsTable.vendorId, announcement.ownerOrgId) : eq(userOrgMembershipsTable.partnerId, announcement.ownerOrgId),
      )).for("share");
      if (!membership) throw new WorkHubAccessError("not_found");
      const [row] = await tx.update(workHubAnnouncementRecipientsTable).set({
        acknowledgedAt: sql`coalesce(${workHubAnnouncementRecipientsTable.acknowledgedAt}, now())`,
        viewedAt: sql`coalesce(${workHubAnnouncementRecipientsTable.viewedAt}, now())`,
      }).where(and(eq(workHubAnnouncementRecipientsTable.announcementId, announcement.id),
        eq(workHubAnnouncementRecipientsTable.userId, session.userId))).returning();
      if (!row) throw new WorkHubAccessError("not_found");
      await tx.insert(workHubAcknowledgementsTable).values({
        ownerOrgType: announcement.ownerOrgType, ownerOrgId: announcement.ownerOrgId,
        subjectType: "announcement", subjectId: announcement.id, subjectVersion: announcement.version, userId: session.userId,
      }).onConflictDoNothing();
      return row;
    });
    return res.json(recipient);
  } catch (error) {
    return failure(res, error);
  }
});

router.get("/work-hub/calendar", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const workerInput = z.coerce.number().int().positive().optional().safeParse(req.query.workerUserId);
  if (!workerInput.success) return sendApiError(res, 400, "work_hub.invalid_worker", "Invalid employee identity");
  let workerUserId:number|undefined;
  try { workerUserId=calendarWorkerScope(session,workerInput.data); }
  catch { return sendApiError(res,403,"work_hub.forbidden","Own calendar only"); }
  let employeeContext: Awaited<ReturnType<typeof workdayService.employeeCalendarContext>> | undefined;
  // Managed workers have scoped sponsorship grants rather than vendor_people rows.
  // Their own calendar is filtered by those grants and explicit participation below.
  if (workerUserId && !session.managedSubcontractor) {
    try { employeeContext = await workdayService.employeeCalendarContext(session, workerUserId); }
    catch (error) { if (error instanceof WorkdayError) return res.status(error.status).json({ code: error.code }); throw error; }
  }
  const start = new Date(String(req.query.start));
  const end = new Date(String(req.query.end));
  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    start >= end
  )
    return sendApiError(
      res,
      400,
      "work_hub.invalid_operation",
      "Invalid calendar range",
    );
  const shiftOwner =
    session.role === "admin"
      ? undefined
      : or(
          session.vendorId
            ? and(
                eq(workHubShiftsTable.ownerOrgType, "vendor"),
                eq(workHubShiftsTable.ownerOrgId, session.vendorId),
              )
            : undefined,
          session.partnerId
            ? and(
                eq(workHubShiftsTable.ownerOrgType, "partner"),
                eq(workHubShiftsTable.ownerOrgId, session.partnerId),
              )
            : undefined,
          sql`${workHubShiftsTable.sharedWithUserIds} @> ${JSON.stringify([session.userId])}::jsonb`,
        );
  const meetingOwner =
    session.role === "admin"
      ? undefined
      : or(
          session.vendorId
            ? and(
                eq(workHubMeetingsTable.ownerOrgType, "vendor"),
                eq(workHubMeetingsTable.ownerOrgId, session.vendorId),
              )
            : undefined,
          session.partnerId
            ? and(
                eq(workHubMeetingsTable.ownerOrgType, "partner"),
                eq(workHubMeetingsTable.ownerOrgId, session.partnerId),
              )
            : undefined,
        );
  const projectVisibility =
    session.role === "admin" || session.membershipRole === "admin"
      ? undefined
      : or(
          eq(workHubShiftsTable.calendarType, "company"),
          eq(workHubShiftsTable.createdById, session.userId),
          eq(workHubShiftsTable.ownerUserId, session.userId),
          sql`exists (select 1 from ${workHubShiftAssignmentsTable} assignment where assignment.shift_id = ${workHubShiftsTable.id} and assignment.user_id = ${session.userId})`,
          sql`${workHubShiftsTable.sharedWithUserIds} @> ${JSON.stringify([session.userId])}::jsonb`,
        );
  // Comms needs invitation history only, without loading unrelated shifts or tasks.
  if (req.query.kind === "meetings") {
    const meetings = await db.select({ occurrence: workHubMeetingOccurrencesTable, meeting: workHubMeetingsTable })
      .from(workHubMeetingOccurrencesTable)
      .innerJoin(workHubMeetingsTable, eq(workHubMeetingsTable.id, workHubMeetingOccurrencesTable.meetingId))
      .where(and(meetingOwner,
        req.query.excludeCalls === "true" ? sql`not exists (select 1 from work_hub_calls call where call.occurrence_id = ${workHubMeetingOccurrencesTable.id})` : undefined,
        sql`exists (select 1 from ${workHubMeetingParticipantsTable} mp where mp.occurrence_id = ${workHubMeetingOccurrencesTable.id} and mp.user_id = ${session.userId} and mp.removed_at is null)`,
        gte(workHubMeetingOccurrencesTable.startsAt, start), lte(workHubMeetingOccurrencesTable.startsAt, end)))
      .orderBy(desc(workHubMeetingOccurrencesTable.startsAt));
    if (!meetings.length) return res.json({ meetings: [] });
    const participants = await db.select({
      occurrenceId: workHubMeetingParticipantsTable.occurrenceId,
      userId: workHubMeetingParticipantsTable.userId,
      role: workHubMeetingParticipantsTable.role,
      name: usersTable.displayName,
      removedAt: workHubMeetingParticipantsTable.removedAt,
      rsvp: workHubMeetingParticipantsTable.rsvp,
      attended: sql<boolean>`exists (
        select 1 from ${workHubMeetingAttendanceTable} attendance
        where attendance.occurrence_id = ${workHubMeetingParticipantsTable.occurrenceId}
          and attendance.user_id = ${workHubMeetingParticipantsTable.userId}
      )`,
    }).from(workHubMeetingParticipantsTable)
      .innerJoin(usersTable, eq(usersTable.id, workHubMeetingParticipantsTable.userId))
      .where(inArray(workHubMeetingParticipantsTable.occurrenceId, meetings.map(item => item.occurrence.id)))
      .orderBy(usersTable.displayName);
    const meetingByOccurrence = new Map(meetings.map(item => [item.occurrence.id, item.meeting]));
    const freshAdmin = session.membershipRole === "admin" || session.role === "admin"
      ? await validateAssistantSession(session).catch(() => null)
      : null;
    const canViewResponse = (occurrenceId: string, participantId: number) => {
      const meeting = meetingByOccurrence.get(occurrenceId);
      return participantId === session.userId || meeting?.createdById === session.userId ||
        Boolean(freshAdmin && meeting && (freshAdmin.membershipRole === "admin" || freshAdmin.role === "admin") &&
          (meeting.ownerOrgType === "vendor" ? freshAdmin.vendorId === meeting.ownerOrgId :
            meeting.ownerOrgType === "partner" && freshAdmin.partnerId === meeting.ownerOrgId));
    };
    const accepted = participants.filter(person => !person.removedAt && person.rsvp === "accepted" &&
      canViewResponse(person.occurrenceId, person.userId));
    const acceptedIds = [...new Set(accepted.map(person => person.occurrenceId))];
    const operations = workHubClientOperationsTable;
    const responseOccurrence = sql<string>`${operations.resultJson}->>'occurrenceId'`;
    const responseRows = acceptedIds.length ? await db.selectDistinctOn([responseOccurrence, operations.userId], {
      occurrenceId: responseOccurrence,
      userId: operations.userId,
      receipt: operations.resultJson,
    }).from(operations).where(and(
      eq(operations.commandKind, "calendar.response"), inArray(responseOccurrence, acceptedIds),
      inArray(operations.userId, [...new Set(accepted.map(person => person.userId))]),
    )).orderBy(responseOccurrence, operations.userId, desc(operations.appliedAt)) : [];
    const receipts = new Map(responseRows.map(row => [`${row.occurrenceId}:${row.userId}`, row.receipt]));
    const rosters = new Map<string, {
      invitees: { name: string; userId: number; rsvp: string }[];
      attendees: string[];
      participantUserIds: number[];
      activeUserIds: number[];
    }>();
    for (const participant of participants) {
      const roster = rosters.get(participant.occurrenceId) ?? { invitees: [], attendees: [], participantUserIds: [], activeUserIds: [] };
      if (!participant.removedAt) {
        roster.activeUserIds.push(participant.userId);
        roster.invitees.push(participant);
      }
      if (participant.attended) roster.attendees.push(participant.name);
      if (!participant.removedAt && participant.role === "participant") roster.participantUserIds.push(participant.userId);
      rosters.set(participant.occurrenceId, roster);
    }
    return res.json({
      meetings: meetings.map(item => {
        const roster = rosters.get(item.occurrence.id);
        const { runtime, providerRoomId: _room, ...occurrence } = item.occurrence;
        const canEdit = item.occurrence.status === "scheduled" &&
          (item.meeting.createdById === session.userId || session.role === "admin" || session.membershipRole === "admin");
        const meeting = item.meeting;
        const snapshot = calendarSnapshotSchema.safeParse({
          occurrenceId: occurrence.id, meetingId: meeting.id, ownerType: meeting.ownerOrgType,
          ownerId: meeting.ownerOrgId, title: meeting.title, agenda: meeting.agenda,
          attendanceConfirmationRequired: meeting.attendanceConfirmationRequired, admissionMode: meeting.admissionMode,
          timezone: meeting.timezone, createdById: meeting.createdById, startsAt: occurrence.startsAt.toISOString(),
          endsAt: occurrence.endsAt?.toISOString() ?? null, status: occurrence.status,
          participantUserIds: roster?.activeUserIds ?? [],
        });
        const fingerprint = snapshot.success ? calendarSnapshotFingerprint(snapshot.data) : null;
        const inviteeResponses = roster?.invitees.map(person => {
          if (!canViewResponse(occurrence.id, person.userId)) return { name: person.name };
          const receipt = calendarResponseReceiptSchema.safeParse(receipts.get(`${occurrence.id}:${person.userId}`));
          const acknowledged = fingerprint !== null && receipt.success && matchesCalendarResponseReceipt(
            receipt.data, occurrence.id, person.userId, fingerprint, "accepted",
          ) && person.rsvp === "accepted";
          return {
            name: person.name,
            ...(person.rsvp !== "declined" && { acknowledged }),
            ...(person.userId === session.userId && occurrence.status === "scheduled" &&
              (runtime?.mandatoryAttendance === true || meeting.attendanceConfirmationRequired) && { canAcknowledge: true }),
          };
        }) ?? [];
        return {
          item: { meeting: item.meeting, occurrence: {
            ...occurrence,
            location: typeof runtime?.location === "string" ? runtime.location : "",
            meetingType: typeof runtime?.meetingType === "string" ? runtime.meetingType : "",
            mandatoryAttendance: runtime?.mandatoryAttendance === true,
          } },
          invitees: roster?.invitees.filter(person => person.rsvp !== "declined").map(person => person.name) ?? [],
          inviteeResponses,
          attendees: roster?.attendees ?? [],
          ...(canEdit && { editableParticipants: roster?.participantUserIds ?? [] }),
        };
      }),
    });
  }
  const [shifts, tasks, meetings] = await Promise.all([
    db
      .select()
      .from(workHubShiftsTable)
      .where(
        and(
          shiftOwner,
          projectVisibility,
          employeeContext ? and(eq(workHubShiftsTable.ownerOrgType, employeeContext.owner.type), eq(workHubShiftsTable.ownerOrgId, employeeContext.owner.id),
            sql`exists(select 1 from ${workHubShiftAssignmentsTable} worker_assignment where worker_assignment.shift_id=${workHubShiftsTable.id} and worker_assignment.user_id=${workerUserId} and worker_assignment.status NOT IN ('cancelled','declined'))`) : undefined,
          session.managedSubcontractor ? sql`(${workHubShiftsTable.createdById} = ${session.userId} or exists (select 1 from ${workHubShiftAssignmentsTable} assignment where assignment.shift_id = ${workHubShiftsTable.id} and assignment.user_id = ${session.userId}) or ${workHubShiftsTable.sharedWithUserIds} @> ${JSON.stringify([session.userId])}::jsonb)` : undefined,
          lte(workHubShiftsTable.startsAt, end),
          gte(workHubShiftsTable.endsAt, start),
        ),
      ),
    db
      .select()
      .from(workHubTasksTable)
      .where(
        and(
          ownerFilter(session),
          employeeContext ? and(eq(workHubTasksTable.ownerOrgType, employeeContext.owner.type), eq(workHubTasksTable.ownerOrgId, employeeContext.owner.id),
            or(and(sql`${workHubTasksTable.gateHopper}->>'completedById' IS NULL`, eq(workHubTasksTable.assigneeUserId, workerUserId!)), sql`${workHubTasksTable.gateHopper}->>'completedById'=${String(workerUserId)}`)) : undefined,
          gte(sql`coalesce((${workHubTasksTable.gateHopper}->>'completedAt')::timestamptz,${workHubTasksTable.dueAt})`, start),
          lte(sql`coalesce((${workHubTasksTable.gateHopper}->>'completedAt')::timestamptz,${workHubTasksTable.dueAt})`, end),
        ),
      ),
    db
      .select({
        occurrence: workHubMeetingOccurrencesTable,
        meeting: workHubMeetingsTable,
      })
      .from(workHubMeetingOccurrencesTable)
      .innerJoin(
        workHubMeetingsTable,
        eq(workHubMeetingsTable.id, workHubMeetingOccurrencesTable.meetingId),
      )
      .where(
        and(
          meetingOwner,
          employeeContext ? and(eq(workHubMeetingsTable.ownerOrgType, employeeContext.owner.type), eq(workHubMeetingsTable.ownerOrgId, employeeContext.owner.id)) : undefined,
          sql`exists (select 1 from ${workHubMeetingParticipantsTable} mp where mp.occurrence_id = ${workHubMeetingOccurrencesTable.id} and mp.user_id = ${workerUserId ?? session.userId})`,
          lte(workHubMeetingOccurrencesTable.startsAt, end),
          or(
            isNull(workHubMeetingOccurrencesTable.endsAt),
            gte(workHubMeetingOccurrencesTable.endsAt, start),
          ),
        ),
      ),
  ]);
  const canViewProjectFinancials = session.role === "admin" || session.membershipRole === "admin";
  const ownerUserIds = [...new Set([...shifts.map((item) => item.ownerUserId), ...tasks.map(item => item.gateHopper?.completedById)].filter((id): id is number => id != null))];
  const ownerUsers = ownerUserIds.length
    ? await db
        .select({ id: usersTable.id, displayName: usersTable.displayName })
        .from(usersTable)
        .where(inArray(usersTable.id, ownerUserIds))
    : [];
  const ownerDisplayNames = new Map(ownerUsers.map((user) => [user.id, user.displayName]));
  const taskGateIds = [...new Set(tasks.flatMap(item => item.gateHopper ? [item.gateHopper.stationId] : []))];
  const taskGates = taskGateIds.length ? await db.select({ id: gateStationsTable.id, gateName: gateStationsTable.name, siteName: siteLocationsTable.name })
    .from(gateStationsTable).innerJoin(siteLocationsTable, eq(siteLocationsTable.id, gateStationsTable.siteId)).where(inArray(gateStationsTable.id, taskGateIds)) : [];
  const taskGateNames = new Map(taskGates.map(gate => [gate.id, gate]));
  const calendarSiteIds = [...new Set(shifts.map(item => item.siteLocationId).filter((id): id is number => id != null))];
  const calendarShiftIds = shifts.map(item => item.id);
  const [calendarSites, assigneeRows] = await Promise.all([
    calendarSiteIds.length ? db.select({id:siteLocationsTable.id,name:siteLocationsTable.name}).from(siteLocationsTable).where(inArray(siteLocationsTable.id,calendarSiteIds)) : [],
    calendarShiftIds.length ? db.select({shiftId:workHubShiftAssignmentsTable.shiftId,userId:usersTable.id,name:usersTable.displayName,status:workHubShiftAssignmentsTable.status})
      .from(workHubShiftAssignmentsTable).innerJoin(usersTable,eq(usersTable.id,workHubShiftAssignmentsTable.userId))
      .where(and(inArray(workHubShiftAssignmentsTable.shiftId,calendarShiftIds),sql`${workHubShiftAssignmentsTable.status} not in ('cancelled','declined')`)) : [],
  ]);
  const calendarAssignees = assigneeRows as {shiftId:string;userId:number;name:string;status:string}[];
  const calendarSiteNames = new Map(calendarSites.map(site=>[site.id,site.name]));
  const shiftFilterFields = (item: typeof shifts[number]) => {
    const people=calendarAssignees.filter(person=>person.shiftId===item.id);
    return {siteName:item.siteLocationId ? calendarSiteNames.get(item.siteLocationId) ?? null : null,
      assignees:people.map(person=>({userId:person.userId,name:person.name})),assigneeUserIds:people.map(person=>person.userId),employeeName:people.map(person=>person.name).join(", "),
      assignmentStatuses:[...new Set(people.map(person=>person.status))],
      scheduleStatus:item.calendarType === "project" ? item.milestoneStatus : people.length ? "assigned" : "unassigned"};
  };
  return res.json({
    shifts: (await Promise.all(shifts.map(async (item) => {
      if (!session.managedSubcontractor || item.createdById !== session.userId) return item;
      if (!item.channelId) return null;
      try { await resolveChannelAccess(session, item.channelId, "shift.manage"); return item; } catch { return null; }
    }))).filter((item): item is typeof shifts[number] => item !== null).map((item) => ({
      source: "vndrly",
      authority: "work_hub_shift",
      item: canViewProjectFinancials ? {
        ...item,
        ...shiftFilterFields(item),
        ownerDisplayName: item.ownerUserId ? ownerDisplayNames.get(item.ownerUserId) ?? null : null,
      } : {
        ...item,
        ...shiftFilterFields(item),
        ownerDisplayName: item.ownerUserId ? ownerDisplayNames.get(item.ownerUserId) ?? null : null,
        budgetAmount: null,
        budgetUsedAmount: null,
        invoicedAmount: null,
        invoiceReference: null,
        afeCode: null,
      },
    })),
    tasks: tasks.map((item) => ({
      source: "vndrly",
      authority: "work_hub_task",
      item: { ...item, employeeName: item.gateHopper?.completedById ? ownerDisplayNames.get(item.gateHopper.completedById) ?? null : null,
        ...(item.gateHopper ? { siteName: taskGateNames.get(item.gateHopper.stationId)?.siteName ?? null, gateName: taskGateNames.get(item.gateHopper.stationId)?.gateName ?? null } : {}) },
    })),
    meetings: meetings.map((item) => ({
      source: "vndrly",
      authority: "work_hub_meeting",
      item: meetingCalendarProjection(item),
    })),
    external: [],
  });
});
router.get("/work-hub/calendar/items/:kind/:id", async (req, res) => {
  const session = actor(req);
  if (!session) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const kind = z.enum(["shift", "event", "meeting", "task"]).parse(req.params.kind);
    const itemId = z.string().uuid().parse(req.params.id);
    if (kind === "shift") {
      const [item] = await db.select().from(workHubShiftsTable).where(eq(workHubShiftsTable.id, itemId)).limit(1);
      if (!item || !sessionCanSeeOwner(session, item.ownerOrgType, item.ownerOrgId)) throw new WorkHubAccessError("not_found");
      const assigned = await db.select({ id: workHubShiftAssignmentsTable.id }).from(workHubShiftAssignmentsTable).where(and(eq(workHubShiftAssignmentsTable.shiftId, item.id), eq(workHubShiftAssignmentsTable.userId, session.userId))).limit(1);
      if (session.managedSubcontractor && item.createdById !== session.userId && !assigned.length && !(item.sharedWithUserIds ?? []).includes(session.userId)) throw new WorkHubAccessError("not_found");
      const assignees = await db.select({ userId: workHubShiftAssignmentsTable.userId }).from(workHubShiftAssignmentsTable).where(and(eq(workHubShiftAssignmentsTable.shiftId, item.id), sql`${workHubShiftAssignmentsTable.status} not in ('cancelled','declined')`));
      return res.json({ source: "vndrly", authority: "work_hub_shift", item: { ...item, assigneeUserIds: [...new Set(assignees.map(row => row.userId))].sort((a, b) => a - b) } });
    }
    if (kind === "task") {
      const [item] = await db.select().from(workHubTasksTable).where(eq(workHubTasksTable.id, itemId)).limit(1);
      if (!item || !sessionCanSeeOwner(session, item.ownerOrgType, item.ownerOrgId)) throw new WorkHubAccessError("not_found");
      if (session.managedSubcontractor && item.assigneeUserId !== session.userId && item.createdById !== session.userId && item.gateHopper?.completedById !== session.userId) throw new WorkHubAccessError("not_found");
      return res.json({ source: "vndrly", authority: "work_hub_task", item });
    }
    const [item] = await db.select({ occurrence: workHubMeetingOccurrencesTable, meeting: workHubMeetingsTable })
      .from(workHubMeetingOccurrencesTable)
      .innerJoin(workHubMeetingsTable, eq(workHubMeetingsTable.id, workHubMeetingOccurrencesTable.meetingId))
      .where(eq(workHubMeetingOccurrencesTable.id, itemId)).limit(1);
    if (!item || !sessionCanSeeOwner(session, item.meeting.ownerOrgType, item.meeting.ownerOrgId)) throw new WorkHubAccessError("not_found");
    const [participant] = await db.select({ id: workHubMeetingParticipantsTable.id }).from(workHubMeetingParticipantsTable)
      .where(and(eq(workHubMeetingParticipantsTable.occurrenceId, itemId), eq(workHubMeetingParticipantsTable.userId, session.userId))).limit(1);
    if (!participant && session.role !== "admin" && session.membershipRole !== "admin") throw new WorkHubAccessError("not_found");
    return res.json({ source: "vndrly", authority: "work_hub_meeting", item: meetingCalendarProjection(item) });
  } catch (error) { return failure(res, error); }
});
router.post("/work-hub/shifts", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    await ownAccess(session, envelope.owner, "shift.manage", envelope.context);
    const payload = shiftCreatePayload.parse(envelope.payload);
    const gateValues = [
      payload.siteLocationId,
      payload.gateStationId,
      payload.requiredStaffCount,
      payload.workStartPolicy,
    ];
    const isGateShift = gateValues.some((value) => value != null);
    if (isGateShift && gateValues.some((value) => value == null))
      throw new z.ZodError([]);
    if (isGateShift) {
      await ownAccess(session, envelope.owner, "shift.manage", {
        kind: "gate",
        id: payload.siteLocationId!,
      });
      const [station] = await db
        .select({ id: gateStationsTable.id, siteId: gateStationsTable.siteId })
        .from(gateStationsTable)
        .where(gateStationSchedulingFilter(payload.gateStationId!))
        .limit(1);
      if (!station || station.siteId !== payload.siteLocationId)
        throw new z.ZodError([]);
    }
    await assertOwnerUsers(envelope.owner, [
      ...payload.assigneeUserIds,
      ...payload.sharedWithUserIds,
      ...(payload.ownerUserId ? [payload.ownerUserId] : []),
    ]);
    if (new Date(payload.startsAt) >= new Date(payload.endsAt))
      throw new z.ZodError([]);
    const recurrence = payload.recurrence
      ? normalizeRecurrenceRule(payload.recurrence as never)
      : null;
    let managedShiftChannelId: string | undefined;
    if (session.managedSubcontractor) {
      // ownAccess already verified the site-specific supervisor grant and
      // live sponsor assignment. Provision a scoped channel idempotently.
      await db.insert(workHubChannelsTable).values({
        ownerOrgType: envelope.owner.type, ownerOrgId: envelope.owner.id,
        contextKind: envelope.context.kind, contextId: String(envelope.context.id),
        name: `${envelope.context.kind === "gate" ? "Gate" : "Site"} ${envelope.context.id}`,
        visibility: "organization", createdById: session.userId,
      }).onConflictDoNothing();
      const [channel] = await db.select({ id: workHubChannelsTable.id }).from(workHubChannelsTable).where(and(
        eq(workHubChannelsTable.ownerOrgType, envelope.owner.type), eq(workHubChannelsTable.ownerOrgId, envelope.owner.id),
        eq(workHubChannelsTable.contextKind, envelope.context.kind), eq(workHubChannelsTable.contextId, String(envelope.context.id)),
        eq(workHubChannelsTable.status, "active"),
      )).limit(1);
      if (!channel) throw new WorkHubAccessError("not_found");
      await resolveChannelAccess(session, channel.id, "shift.manage");
      managedShiftChannelId = channel.id;
    }
    const result = await executeWorkHubCommand(
      { userId: session.userId, source: clientSource(req) },
      "shift.create",
      envelope,
      async (tx) => {
        // Recheck under a row lock so deactivation cannot race scheduling.
        if (isGateShift) {
          const [station] = await tx.select({ siteId: gateStationsTable.siteId }).from(gateStationsTable)
            .where(gateStationSchedulingFilter(payload.gateStationId!)).limit(1).for("share");
          if (!station || station.siteId !== payload.siteLocationId) throw new z.ZodError([]);
        }
        const [shift] = await tx
          .insert(workHubShiftsTable)
          .values({
            ownerOrgType: envelope.owner.type,
            ownerOrgId: envelope.owner.id,
            channelId: managedShiftChannelId,
            title: payload.title,
            startsAt: new Date(payload.startsAt),
            endsAt: new Date(payload.endsAt),
            timezone: payload.timezone,
            open: payload.open,
            qualificationCodes: payload.qualificationCodes,
            recurrence,
            calendarType: payload.calendarType,
            projectName: payload.projectName ?? null,
            milestoneStatus: payload.milestoneStatus,
            percentComplete: payload.percentComplete,
            instructions: payload.instructions ?? null,
            dependencyTitle: payload.dependencyTitle ?? null,
            blockers: payload.blockers ?? null,
            ownerUserId: payload.ownerUserId ?? null,
            afeCode: payload.afeCode ?? null,
            ticketNumber: payload.ticketNumber ?? null,
            budgetAmount: payload.budgetAmount == null ? null : String(payload.budgetAmount),
            budgetUsedAmount: payload.budgetUsedAmount == null ? null : String(payload.budgetUsedAmount),
            invoicedAmount: payload.invoicedAmount == null ? null : String(payload.invoicedAmount),
            invoiceReference: payload.invoiceReference ?? null,
            sharedWithUserIds: [...new Set(payload.sharedWithUserIds)],
            siteLocationId: payload.siteLocationId ?? null,
            gateStationId: payload.gateStationId ?? null,
            requiredStaffCount: payload.requiredStaffCount ?? null,
            workStartPolicy: payload.workStartPolicy ?? null,
            createdById: session.userId,
          })
          .returning();
        if (isGateShift) await guardGateShiftAssignments(gateAssignmentTransactionClient(tx), session, shift.id, payload.assigneeUserIds);
        if (payload.assigneeUserIds.length)
          await tx
            .insert(workHubShiftAssignmentsTable)
            .values(
              [...new Set(payload.assigneeUserIds)].map((userId) => ({
                shiftId: shift.id,
                userId,
                assignedById: session.userId,
              })),
            )
            .onConflictDoNothing();
        return { ...shift, assigneeUserIds: [...new Set(payload.assigneeUserIds)].sort((a, b) => a - b) };
      },
      async (tx) => {
        const client=gateAssignmentTransactionClient(tx);
        if(isGateShift && envelope.owner.type==="vendor" && !recurrence){
          const originalOwners=[...payload.assigneeUserIds];
          const input={vendorId:envelope.owner.id,stationId:payload.gateStationId!,startsAt:payload.startsAt,endsAt:payload.endsAt,timezone:payload.timezone,owners:originalOwners,capacity:payload.requiredStaffCount??1};
          const owners=await coverageOwners(client,input);
          await lockShiftSchedulingRows(client,session.userId,null,[...originalOwners,...owners]);
          await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[`coverage-series:${envelope.owner.id}:${payload.gateStationId}`]);
          const fresh=await coverageOwners(client,input);
          if(JSON.stringify(fresh)!==JSON.stringify(owners))throw new Error("Coverage responsibility changed. Review the shift again.");
          payload.assigneeUserIds=fresh;
        }else await lockShiftSchedulingRows(client,session.userId,null,payload.assigneeUserIds);
        if (isGateShift) await authorizeGateSchedulingSite(gateAssignmentTransactionClient(tx), session, payload.siteLocationId!, payload.gateStationId!);
      },
    );
    if (!result.replayed)
      await notifyUsers(payload.assigneeUserIds, {
        type: "work_hub_shift_assigned",
        category: "work_hub_schedule",
        title: "Shift assigned",
        body: payload.title,
        link: `/work-hub/calendar?shift=${result.resource.id}`,
        dedupeKey: `work-hub-shift:${result.resource.id}`,
      });
    return res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) {
    return failure(res, error);
  }
});
router.post("/work-hub/gate/travel/start", async (req, res) => {
  const session = actor(req);
  if (!session) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const payload = z.object({
      workHubShiftId: z.string().uuid(),
      stationId: z.string().uuid(),
      idempotencyKey: z.string().uuid(),
      locationSharingActive: z.boolean().default(false),
      startLatitude: z.number().min(-90).max(90).optional(),
      startLongitude: z.number().min(-180).max(180).optional(),
    }).parse(req.body);
    return res.json(await startPaidTravel(session, { ...payload, source: clientSource(req) }));
  } catch (error) { return failure(res, error); }
});
router.patch("/work-hub/gate/work-sessions/:id/eta", async (req, res) => {
  const session = actor(req);
  if (!session) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const payload = z.object({ etaAt: z.iso.datetime(), source: z.enum(["gps", "manual"]) }).parse(req.body);
    return res.json(await setTravelEta(session, z.string().uuid().parse(req.params.id), { etaAt: new Date(payload.etaAt), source: payload.source }));
  } catch (error) { return failure(res, error); }
});
router.post("/work-hub/gate/work-sessions/:id/tracking-exception", async (req, res) => {
  const session = actor(req);
  if (!session) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const payload = z.object({ reason: z.string().trim().min(1).max(500) }).parse(req.body);
    return res.json(await recordTrackingException(session, z.string().uuid().parse(req.params.id), payload.reason));
  } catch (error) { return failure(res, error); }
});
router.post("/work-hub/gate/attendance/:id/resolve", async (req, res) => {
  const session = actor(req);
  if (!session) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const payload = z.object({ disposition: z.enum(["no_show", "excused", "reassigned"]), reason: z.string().trim().min(1).max(1000) }).parse(req.body);
    return res.json(await resolveAttendanceException(session, z.string().uuid().parse(req.params.id), payload));
  } catch (error) { return failure(res, error); }
});
router.get("/work-hub/shifts/:id/open/operations/:operationId", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const session = actor(req);
  if (!session) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try { return res.json({ receipt: await readWorkHubShiftOpening(session, z.uuid().parse(req.params.id), z.uuid().parse(req.params.operationId)) }); }
  catch (error) { return failure(res, error); }
});
router.patch("/work-hub/shifts/:id", async (req, res) => {
  const session = actor(req);
  if (!session) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    await ownAccess(session, envelope.owner, "shift.manage", envelope.context);
    if (envelope.payload && typeof envelope.payload === "object" && Object.prototype.hasOwnProperty.call(envelope.payload, "open")) return res.json(await setWorkHubShiftOpening(session, z.uuid().parse(req.params.id), envelope, clientSource(req)));
    const payload = z.object({
      action: z.enum(["update", "reschedule", "cancel"]).optional(),
      title: z.string().trim().min(1).max(200).optional(),
      startsAt: z.iso.datetime().optional(),
      endsAt: z.iso.datetime().optional(),
      timezone: z.string().min(3).max(80).optional(),
      instructions: z.string().trim().max(4000).nullable().optional(),
      assigneeUserIds: z.array(z.number().int().positive()).max(500).optional(),
      mandatory: z.boolean().optional(),
      siteLocationId: z.number().int().positive().nullable().optional(),
      gateStationId: z.string().uuid().nullable().optional(),
      requiredStaffCount: z.number().int().min(1).max(20).nullable().optional(),
      workStartPolicy: z.enum(["on_site", "paid_travel"]).nullable().optional(),
    }).parse(envelope.payload);
    if (payload.startsAt && payload.endsAt && new Date(payload.startsAt) >= new Date(payload.endsAt)) throw new z.ZodError([]);
    if (payload.assigneeUserIds) await assertOwnerUsers(envelope.owner, payload.assigneeUserIds);
    const result = await executeWorkHubCommand({ userId: session.userId, source: clientSource(req) }, "shift.update", envelope, async (tx) => {
      const [current] = await tx.select().from(workHubShiftsTable).where(eq(workHubShiftsTable.id, req.params.id)).limit(1).for("update");
      if (!current || current.ownerOrgType !== envelope.owner.type || current.ownerOrgId !== envelope.owner.id || !sessionCanSeeOwner(session, current.ownerOrgType, current.ownerOrgId)) throw new WorkHubAccessError("not_found");
      if (current.version !== envelope.expectedVersion) throw new Error("work_hub.version_conflict");
      const nextGate = {
        siteLocationId: payload.siteLocationId === undefined ? current.siteLocationId : payload.siteLocationId,
        gateStationId: payload.gateStationId === undefined ? current.gateStationId : payload.gateStationId,
        requiredStaffCount: payload.requiredStaffCount === undefined ? current.requiredStaffCount : payload.requiredStaffCount,
        workStartPolicy: payload.workStartPolicy === undefined ? current.workStartPolicy : payload.workStartPolicy,
      };
      const nextGateValues = Object.values(nextGate);
      if (nextGateValues.some((value) => value != null) && nextGateValues.some((value) => value == null)) throw new z.ZodError([]);
      if (nextGate.gateStationId && nextGate.siteLocationId) {
        const [station] = await tx.select({ siteId: gateStationsTable.siteId }).from(gateStationsTable).where(gateStationSchedulingFilter(nextGate.gateStationId, payload.action === "cancel")).limit(1).for("share");
        if (!station || station.siteId !== nextGate.siteLocationId) throw new z.ZodError([]);
      }
      const instructions = payload.mandatory === undefined ? payload.instructions : `${payload.instructions ?? current.instructions ?? ""}${payload.instructions || current.instructions ? "\n" : ""}Mandatory: ${payload.mandatory ? "Yes" : "No"}`;
      const [updated] = await tx.update(workHubShiftsTable).set({
        ...(payload.title !== undefined ? { title: payload.title } : {}),
        ...(payload.startsAt !== undefined ? { startsAt: new Date(payload.startsAt) } : {}),
        ...(payload.endsAt !== undefined ? { endsAt: new Date(payload.endsAt) } : {}),
        ...(payload.timezone !== undefined ? { timezone: payload.timezone } : {}),
        ...(instructions !== undefined ? { instructions } : {}),
        ...(payload.siteLocationId !== undefined ? { siteLocationId: payload.siteLocationId } : {}),
        ...(payload.gateStationId !== undefined ? { gateStationId: payload.gateStationId } : {}),
        ...(payload.requiredStaffCount !== undefined ? { requiredStaffCount: payload.requiredStaffCount } : {}),
        ...(payload.workStartPolicy !== undefined ? { workStartPolicy: payload.workStartPolicy } : {}),
        ...(payload.action === "cancel" ? { milestoneStatus: "cancelled", open: false } : {}),
        version: current.version + 1, updatedAt: new Date(),
      }).where(eq(workHubShiftsTable.id, current.id)).returning();
      if (nextGate.gateStationId && payload.action !== "cancel") {
        const assignees = payload.assigneeUserIds ?? (await tx.select({ userId: workHubShiftAssignmentsTable.userId }).from(workHubShiftAssignmentsTable).where(eq(workHubShiftAssignmentsTable.shiftId, current.id))).map(item => item.userId);
        await guardGateShiftAssignments(gateAssignmentTransactionClient(tx), session, current.id, assignees);
      }
      if (payload.assigneeUserIds) {
        await tx.delete(workHubShiftAssignmentsTable).where(eq(workHubShiftAssignmentsTable.shiftId, current.id));
        if (payload.assigneeUserIds.length) await tx.insert(workHubShiftAssignmentsTable).values([...new Set(payload.assigneeUserIds)].map((userId) => ({ shiftId: current.id, userId, assignedById: session.userId })));
      }
      return updated;
    }, async (tx) => {
      await lockShiftSchedulingRows(gateAssignmentTransactionClient(tx),session.userId,String(req.params.id),payload.assigneeUserIds??[]);
      const [current] = await tx.select().from(workHubShiftsTable).where(eq(workHubShiftsTable.id, req.params.id)).limit(1).for("update");
      if (current?.gateStationId && current.siteLocationId) await authorizeGateSchedulingSite(gateAssignmentTransactionClient(tx), session, current.siteLocationId, current.gateStationId, true, payload.action === "cancel");
    });
    return res.json(result);
  } catch (error) { return failure(res, error); }
});
router.post("/work-hub/shifts/:id/claim", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const [shift] = await db
    .select()
    .from(workHubShiftsTable)
    .where(eq(workHubShiftsTable.id, req.params.id));
  if (!shift) return sendApiError(res, 404, "work_hub.not_found", "Not found");
  if (!sessionCanSeeOwner(session, shift.ownerOrgType, shift.ownerOrgId))
    return sendApiError(res, 404, "work_hub.not_found", "Not found");
  if (session.managedSubcontractor && !(shift.sharedWithUserIds ?? []).includes(session.userId))
    return sendApiError(res, 404, "work_hub.not_found", "Not found");
  if (shift.gateStationId) {
    try { return res.json(await executeGateShiftClaim(session, shift.id, req.body)); }
    catch (error) { return failure(res, error); }
  }
  if (!shift.open)
    return sendApiError(
      res,
      409,
      "work_hub.invalid_operation",
      "Shift is not open",
    );
  let assignment;
  try { assignment = await claimOpenShift(shift.id, session.userId, session); }
  catch (error) { return failure(res, error); }
  if (!assignment)
    return sendApiError(
      res,
      409,
      "work_hub.invalid_operation",
      "Shift was already claimed",
    );
  return res.status(201).json(assignment);
});

router.post("/work-hub/meetings", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    const payload = meetingCreatePayload.extend({
      mandatoryAttendance: z.boolean().default(false),
    }).parse(envelope.payload);
    if (payload.calendarEvent) assertCalendarEventAccess(session, envelope.owner, payload);
    else await ownAccess(session, envelope.owner, "meeting.host", envelope.context);
    const recurrence = payload.recurrence
      ? normalizeRecurrenceRule(payload.recurrence as never)
      : null;
    const participants = [
      ...new Set([session.userId, ...payload.participantUserIds]),
    ];
    await assertOwnerUsers(envelope.owner, payload.participantUserIds);
    const result = await executeWorkHubCommand(
      { userId: session.userId, source: clientSource(req) },
      "meeting.create",
      envelope,
      async (tx) => {
        for (const userId of [...participants].sort((a, b) => a - b)) {
          await tx.execute(sql`select pg_advisory_xact_lock(73009, ${userId})`);
        }
        const startsAt = new Date(payload.startsAt);
        const endsAt = payload.endsAt
          ? new Date(payload.endsAt)
          : new Date(startsAt.getTime() + 30 * 60_000);
        const searchEnd = new Date(endsAt.getTime() + 8 * 60 * 60_000);
        const busy = await getParticipantBusyIntervals(
          tx,
          envelope.owner,
          participants,
          startsAt,
          searchEnd,
        );
        const availability = requestedMeetingAvailability(startsAt, endsAt, busy);
        if (!availability.available) {
          throw new MeetingAvailabilityConflictError({
            conflicts: availability.conflicts,
            suggestions: findAvailableMeetingTimes({
              searchStart: startsAt,
              searchEnd,
              durationMinutes: Math.max(5, Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000)),
              busy,
              limit: 3,
            }),
          });
        }
        const [meeting] = await tx
          .insert(workHubMeetingsTable)
          .values({
            ownerOrgType: envelope.owner.type,
            ownerOrgId: envelope.owner.id,
            title: payload.title,
            agenda: payload.agenda ?? null,
            admissionMode: payload.admissionMode ?? null,
            timezone: payload.timezone,
            recurrence,
            attendanceConfirmationRequired: payload.attendanceConfirmationRequired,
            recordingAllowed: payload.recordingAllowed,
            createdById: session.userId,
          })
          .returning();
        const [occurrence] = await tx
          .insert(workHubMeetingOccurrencesTable)
          .values({
            meetingId: meeting.id,
            startsAt,
            endsAt,
            runtime: {
              invitedUserIds: participants.filter(userId => userId !== session.userId),
              ...(payload.mandatoryAttendance && { mandatoryAttendance: true }),
            },
          })
          .returning();
        await tx.insert(workHubMeetingParticipantsTable).values(
          participants.map((userId) => ({
            occurrenceId: occurrence.id,
            userId,
            role: userId === session.userId ? "host" : "participant",
            admissionState: payload.admissionMode ? (userId===session.userId?"admitted":"pending") : null,
          })),
        );
        return { meeting, occurrence };
      },
    );
    if (!result.replayed)
      await notifyUsers(
        participants.filter((id) => id !== session.userId),
        {
          type: "work_hub_meeting_invite",
          category: "system",
          title: "Meeting invitation",
          body: meetingInvitationBody([
            payload.title,
            ...(payload.mandatoryAttendance ? ["Attendance is mandatory"] : []),
            ...(payload.attendanceConfirmationRequired ? ["Please acknowledge this invitation"] : []),
          ].join(" · "), payload.agenda),
          link: `/work-hub/meetings/${result.resource.occurrence.id}`,
          dedupeKey: `work-hub-meeting:${result.resource.occurrence.id}:invite`,
        },
      );
    return res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) {
    return failure(res, error);
  }
});
router.patch("/work-hub/meetings/:occurrenceId", async (req, res) => {
  const session = actor(req);
  if (!session) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    await ownAccess(session, envelope.owner, "meeting.host", envelope.context);
    const payload = z.object({
      action: z.enum(["update", "reschedule", "cancel"]).optional(),
      title: z.string().trim().min(1).max(200).optional(),
      agenda: z.string().max(50_000).nullable().optional(),
      startsAt: z.iso.datetime().optional(),
      endsAt: z.iso.datetime().nullable().optional(),
      timezone: z.string().min(3).max(80).optional(),
      location: z.string().trim().max(200).optional(),
      meetingType: z.string().trim().max(120).optional(),
      mandatoryAttendance: z.boolean().optional(),
      attendanceConfirmationRequired: z.boolean().optional(),
      participantUserIds: z.array(z.number().int().positive()).max(500).optional(),
    }).parse(envelope.payload);
    if (payload.participantUserIds) await assertOwnerUsers(envelope.owner, payload.participantUserIds);
    const result = await executeWorkHubCommand({ userId: session.userId, source: clientSource(req) }, "meeting.update", envelope, async (tx) => {
      const [current] = await tx.select({ occurrence: workHubMeetingOccurrencesTable, meeting: workHubMeetingsTable })
        .from(workHubMeetingOccurrencesTable).innerJoin(workHubMeetingsTable, eq(workHubMeetingsTable.id, workHubMeetingOccurrencesTable.meetingId))
        .where(eq(workHubMeetingOccurrencesTable.id, req.params.occurrenceId)).limit(1).for("update");
      if (!current || current.meeting.ownerOrgType !== envelope.owner.type || current.meeting.ownerOrgId !== envelope.owner.id || !sessionCanSeeOwner(session, current.meeting.ownerOrgType, current.meeting.ownerOrgId)) throw new WorkHubAccessError("not_found");
      if (current.meeting.createdById !== session.userId && session.role !== "admin" && session.membershipRole !== "admin") throw new WorkHubAccessError("forbidden");
      if (current.occurrence.status !== "scheduled") throw new Error("version_conflict");
      if (payload.action === "cancel") {
        const [occurrence] = await tx.update(workHubMeetingOccurrencesTable).set({ status: "cancelled" })
          .where(eq(workHubMeetingOccurrencesTable.id, current.occurrence.id)).returning();
        return { meeting: current.meeting, occurrence };
      }
      const startsAt = payload.startsAt ? new Date(payload.startsAt) : current.occurrence.startsAt;
      const endsAt = payload.endsAt === undefined ? current.occurrence.endsAt : payload.endsAt ? new Date(payload.endsAt) : null;
      if (endsAt && endsAt <= startsAt) throw new MeetingAvailabilityConflictError({ reason: "invalid_time_range" });
      const runtime = { ...current.occurrence.runtime };
      if (payload.location !== undefined) runtime.location = payload.location;
      if (payload.meetingType !== undefined) runtime.meetingType = payload.meetingType;
      if (payload.mandatoryAttendance !== undefined) runtime.mandatoryAttendance = payload.mandatoryAttendance;
      const addedUserIds: number[] = [];
      const timeChanged = startsAt.getTime() !== current.occurrence.startsAt.getTime() ||
        endsAt?.getTime() !== current.occurrence.endsAt?.getTime();
      const existing = timeChanged || payload.participantUserIds
        ? await tx.select().from(workHubMeetingParticipantsTable)
          .where(eq(workHubMeetingParticipantsTable.occurrenceId, current.occurrence.id))
        : [];
      if (timeChanged || payload.participantUserIds) {
        const activeIds = existing.filter(person => !person.removedAt && person.rsvp !== "declined" &&
          (!payload.participantUserIds || person.role !== "participant" || payload.participantUserIds.includes(person.userId)))
          .map(person => person.userId);
        for (const userId of payload.participantUserIds ?? []) {
          if (!existing.some(person => person.userId === userId && !person.removedAt)) addedUserIds.push(userId);
        }
        const checkedIds = [...new Set(timeChanged ? [...activeIds, ...addedUserIds] : addedUserIds)].sort((a, b) => a - b);
        if (checkedIds.length) {
          for (const userId of checkedIds) await tx.execute(sql`select pg_advisory_xact_lock(73009, ${userId})`);
          const effectiveEnd = endsAt ?? new Date(startsAt.getTime() + 60 * 60_000);
          const busy = await getParticipantBusyIntervals(tx, envelope.owner, checkedIds, startsAt, effectiveEnd, current.occurrence.id);
          const availability = requestedMeetingAvailability(startsAt, effectiveEnd, busy);
          if (!availability.available) throw new MeetingAvailabilityConflictError({ conflicts: availability.conflicts });
        }
      }
      if (payload.participantUserIds) {
        const hosts = new Set(existing.filter(person => person.role !== "participant").map(person => person.userId));
        const invited = [...new Set(payload.participantUserIds)].filter(id => !hosts.has(id));
        const inviteSet = new Set(invited);
        const removed = existing.filter(person => person.role === "participant" && !person.removedAt && !inviteSet.has(person.userId));
        if (removed.length) await tx.update(workHubMeetingParticipantsTable)
          .set({ removedAt: new Date(), removedById: session.userId, muted: true })
          .where(inArray(workHubMeetingParticipantsTable.id, removed.map(person => person.id)));
        for (const userId of invited) {
          const person = existing.find(entry => entry.userId === userId);
          const admissionState = current.meeting.admissionMode ? "pending" : null;
          if (!person) await tx.insert(workHubMeetingParticipantsTable)
            .values({ occurrenceId: current.occurrence.id, userId, role: "participant", admissionState });
          else if (person.removedAt) await tx.update(workHubMeetingParticipantsTable)
            .set({ removedAt: null, removedById: null, rsvp: "pending", admissionState, admissionRequestedAt: null, admissionDecidedAt: null, admissionDecidedById: null })
            .where(eq(workHubMeetingParticipantsTable.id, person.id));
        }
        runtime.invitedUserIds = invited;
      }
      if (payload.title !== undefined || payload.agenda !== undefined || payload.timezone !== undefined ||
        payload.attendanceConfirmationRequired !== undefined) await tx.update(workHubMeetingsTable).set({
        ...(payload.title !== undefined ? { title: payload.title } : {}),
        ...(payload.agenda !== undefined ? { agenda: payload.agenda } : {}),
        ...(payload.timezone !== undefined ? { timezone: payload.timezone } : {}),
        ...(payload.attendanceConfirmationRequired !== undefined ? { attendanceConfirmationRequired: payload.attendanceConfirmationRequired } : {}),
      }).where(eq(workHubMeetingsTable.id, current.meeting.id));
      const [occurrence] = await tx.update(workHubMeetingOccurrencesTable).set({
        startsAt,
        endsAt,
        runtime,
      }).where(eq(workHubMeetingOccurrencesTable.id, current.occurrence.id)).returning();
      return { meeting: { ...current.meeting, ...payload }, occurrence, addedUserIds: [...new Set(addedUserIds)] };
    });
    if (!result.replayed && result.resource.addedUserIds?.length) {
      await notifyUsers(result.resource.addedUserIds, {
        type: "work_hub_meeting_invite",
        category: "system",
        title: "Meeting invitation",
        body: meetingInvitationBody(result.resource.meeting.title, result.resource.meeting.agenda),
        link: `/work-hub/meetings/${result.resource.occurrence.id}`,
        dedupeKey: `work-hub-meeting:${result.resource.occurrence.id}:invite:${envelope.operationId}`,
      });
    }
    return res.json(result);
  } catch (error) { return failure(res, error); }
});
type MeetingTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
class MeetingMutationError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
async function meetingMutation(
  req: Request,
  res: Response,
  apply: (tx: MeetingTx, session: Actor, id: string) => Promise<unknown>,
) {
  const session = actor(req);
  if (!session)
    return res.status(401).json({ message: "Authentication required" });
  try {
    const id = z.string().uuid().parse(req.params.occurrenceId);
    const result = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${"meeting-capture:" + id}))`,
      );
      // The new meeting router uses this same row lock for consent and presence.
      // Keep legacy capture uploads/start serialized with withdrawal and leave.
      await tx.execute(sql`select ${workHubMeetingOccurrencesTable.id} from ${workHubMeetingOccurrencesTable} where ${workHubMeetingOccurrencesTable.id} = ${id} for update`);
      return apply(tx, session, id);
    });
    return res.json(result);
  } catch (error) {
    return res
      .status(error instanceof MeetingMutationError ? error.status : 400)
      .json({
        message:
          error instanceof Error ? error.message : "Meeting operation failed",
      });
  }
}
async function requireMeetingMember(
  tx: MeetingTx,
  id: string,
  userId: number,
  hostOnly = false,
) {
  const [member] = await tx
    .select()
    .from(workHubMeetingParticipantsTable)
    .where(
      and(
        eq(workHubMeetingParticipantsTable.occurrenceId, id),
        eq(workHubMeetingParticipantsTable.userId, userId),
      ),
    )
    .limit(1);
  if (!member || member.removedAt) throw new MeetingMutationError(404, "Meeting not found");
  const entry=await meetingEntry(tx,id);
  if(entry.meeting.admissionMode && member.admissionState!=="admitted")throw new MeetingMutationError(403,"Host admission required");
  if (hostOnly && member.role !== "host")
    throw new MeetingMutationError(
      403,
      "Only the meeting host can record or transcribe",
    );
  return member;
}
async function meetingEntry(tx: MeetingTx, id: string) {
  const [entry] = await tx
    .select({
      occurrence: workHubMeetingOccurrencesTable,
      meeting: workHubMeetingsTable,
    })
    .from(workHubMeetingOccurrencesTable)
    .innerJoin(
      workHubMeetingsTable,
      eq(workHubMeetingsTable.id, workHubMeetingOccurrencesTable.meetingId),
    )
    .where(eq(workHubMeetingOccurrencesTable.id, id));
  if (!entry) throw new MeetingMutationError(404, "Meeting not found");
  return entry;
}
async function requireCaptureConsent(
  tx: MeetingTx,
  id: string,
  userId: number,
) {
  const member = await requireMeetingMember(tx, id, userId, true);
  const entry = await meetingEntry(tx, id);
  if (["ended", "cancelled"].includes(entry.occurrence.status))
    throw new MeetingMutationError(409, "Meeting has ended");
  const present = await tx
    .select()
    .from(workHubMeetingAttendanceTable)
    .where(
      and(
        eq(workHubMeetingAttendanceTable.occurrenceId, id),
        isNull(workHubMeetingAttendanceTable.leftAt),
      ),
    );
  const consents = await tx
    .select()
    .from(workHubMeetingConsentsTable)
    .where(eq(workHubMeetingConsentsTable.occurrenceId, id));
  if (
    !present.some((p) => p.userId === userId) ||
    !captureAllowed({
      role: member.role,
      recordingAllowed: entry.meeting.recordingAllowed,
      policyVersion: entry.meeting.policyVersion,
      consents,
      present: present.map((p) => p.userId),
    })
  )
    throw new MeetingMutationError(
      409,
      "Every present participant must consent before capture",
    );
  return entry;
}
router.post("/work-hub/meetings/:occurrenceId/consent", (req, res) =>
  meetingMutation(req, res, async (tx, session, id) => {
    await requireMeetingMember(tx, id, session.userId);
    const entry = await meetingEntry(tx, id);
    const p = z
      .object({
        policyVersion: z.number().int().positive(),
        response: z.enum(["accepted", "declined"]),
      })
      .parse(req.body);
    if (p.policyVersion !== entry.meeting.policyVersion)
      throw new MeetingMutationError(
        409,
        "Consent policy changed; refresh the meeting",
      );
    const [consent] = await tx
      .insert(workHubMeetingConsentsTable)
      .values({ occurrenceId: id, userId: session.userId, ...p })
      .onConflictDoUpdate({
        target: [
          workHubMeetingConsentsTable.occurrenceId,
          workHubMeetingConsentsTable.userId,
          workHubMeetingConsentsTable.policyVersion,
        ],
        set: { response: p.response, respondedAt: new Date() },
      })
      .returning();
    if (p.response === "declined")
      await tx
        .update(workHubMeetingOccurrencesTable)
        .set({ recordingState: "off", transcriptState: "off" })
        .where(eq(workHubMeetingOccurrencesTable.id, id));
    return consent;
  }),
);

router.post("/work-hub/meetings/:occurrenceId/join", (req, res) =>
  meetingMutation(req, res, async (tx, session, id) => {
    await requireMeetingMember(tx, id, session.userId);
    const { occurrence, meeting } = await meetingEntry(tx, id);
    if (["ended", "cancelled"].includes(occurrence.status))
      throw new MeetingMutationError(409, "Meeting has ended");
    const roomId = occurrence.providerRoomId ?? "vndrly-" + randomUUID();
    const [attending] = await tx
      .select()
      .from(workHubMeetingAttendanceTable)
      .where(
        and(
          eq(workHubMeetingAttendanceTable.occurrenceId, id),
          eq(workHubMeetingAttendanceTable.userId, session.userId),
          isNull(workHubMeetingAttendanceTable.leftAt),
        ),
      );
    if (!attending) {
      await tx
        .update(workHubMeetingOccurrencesTable)
        .set({
          providerRoomId: roomId,
          status: "live",
          recordingState: "off",
          transcriptState: "off",
        })
        .where(eq(workHubMeetingOccurrencesTable.id, id));
      await tx
        .insert(workHubMeetingAttendanceTable)
        .values({ occurrenceId: id, userId: session.userId });
      await tx
        .insert(workHubMeetingConsentsTable)
        .values({
          occurrenceId: id,
          userId: session.userId,
          policyVersion: meeting.policyVersion,
          response: "declined",
        })
        .onConflictDoUpdate({
          target: [
            workHubMeetingConsentsTable.occurrenceId,
            workHubMeetingConsentsTable.userId,
            workHubMeetingConsentsTable.policyVersion,
          ],
          set: { response: "declined", respondedAt: new Date() },
        });
    }
    const [currentConsent] = await tx
      .select()
      .from(workHubMeetingConsentsTable)
      .where(
        and(
          eq(workHubMeetingConsentsTable.occurrenceId, id),
          eq(workHubMeetingConsentsTable.userId, session.userId),
          eq(workHubMeetingConsentsTable.policyVersion, meeting.policyVersion),
        ),
      )
      .limit(1);
    const participants = await tx
      .select()
      .from(workHubMeetingParticipantsTable)
      .where(eq(workHubMeetingParticipantsTable.occurrenceId, id));
    return {
      roomId,
      consentAccepted: currentConsent?.response === "accepted",
      userId: session.userId,
      participants: participants.map(
        ({ userId, role, muted, handRaisedAt }) => ({
          userId,
          role,
          muted,
          handRaisedAt,
        }),
      ),
      transcription: false,
      recordingAllowed: meeting.recordingAllowed,
      policyVersion: meeting.policyVersion,
      iceServers: audioIceServers(process.env, session.userId),
    };
  }),
);

router.post("/work-hub/meetings/:occurrenceId/signal", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const [participant] = await db
    .select()
    .from(workHubMeetingParticipantsTable)
    .where(
      and(
        eq(
          workHubMeetingParticipantsTable.occurrenceId,
          req.params.occurrenceId,
        ),
        eq(workHubMeetingParticipantsTable.userId, session.userId),
      ),
    );
  if (!participant)
    return sendApiError(res, 404, "work_hub.not_found", "Not found");
  const payload = z
    .object({
      toUserId: z.number().int().positive(),
      kind: z.enum(["offer", "answer", "ice"]),
      payload: z.unknown(),
    })
    .parse(req.body);
  if ((JSON.stringify(payload.payload) ?? "").length > 65536)
    return sendApiError(
      res,
      413,
      "work_hub.signal_too_large",
      "Audio signal too large",
    );
  const [target] = await db
    .select()
    .from(workHubMeetingParticipantsTable)
    .where(
      and(
        eq(
          workHubMeetingParticipantsTable.occurrenceId,
          req.params.occurrenceId,
        ),
        eq(workHubMeetingParticipantsTable.userId, payload.toUserId),
      ),
    );
  if (!target)
    return sendApiError(
      res,
      404,
      "work_hub.not_found",
      "Participant not found",
    );
  const signal = meetingSignals.append(
    req.params.occurrenceId,
    session.userId,
    payload.toUserId,
    payload.kind,
    payload.payload,
  );
  return res.status(201).json({ id: signal.id });
});

router.get("/work-hub/meetings/:occurrenceId/signals", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const [participant] = await db
    .select()
    .from(workHubMeetingParticipantsTable)
    .where(
      and(
        eq(
          workHubMeetingParticipantsTable.occurrenceId,
          req.params.occurrenceId,
        ),
        eq(workHubMeetingParticipantsTable.userId, session.userId),
      ),
    );
  if (!participant)
    return sendApiError(res, 404, "work_hub.not_found", "Not found");
  const since = Number(req.query.since ?? 0);
  if (!Number.isFinite(since) || since < 0)
    return sendApiError(
      res,
      400,
      "work_hub.invalid_cursor",
      "Invalid audio cursor",
    );
  return res.json(
    meetingSignals.read(req.params.occurrenceId, session.userId, since),
  );
});

router.get("/work-hub/meetings/:occurrenceId/audio-state", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const [member] = await db
    .select()
    .from(workHubMeetingParticipantsTable)
    .where(
      and(
        eq(
          workHubMeetingParticipantsTable.occurrenceId,
          req.params.occurrenceId,
        ),
        eq(workHubMeetingParticipantsTable.userId, session.userId),
      ),
    );
  if (!member) return sendApiError(res, 404, "work_hub.not_found", "Not found");
  const [occurrence] = await db
    .select()
    .from(workHubMeetingOccurrencesTable)
    .where(eq(workHubMeetingOccurrencesTable.id, req.params.occurrenceId));
  const present = await db
    .select({ userId: workHubMeetingAttendanceTable.userId })
    .from(workHubMeetingAttendanceTable)
    .where(
      and(
        eq(workHubMeetingAttendanceTable.occurrenceId, req.params.occurrenceId),
        isNull(workHubMeetingAttendanceTable.leftAt),
      ),
    );
  return res.json({
    recordingState: occurrence?.recordingState ?? "off",
    presentUserIds: [...new Set(present.map((x) => x.userId))],
  });
});

router.post("/work-hub/meetings/:occurrenceId/leave", (req, res) =>
  meetingMutation(req, res, async (tx, session, id) => {
    await requireMeetingMember(tx, id, session.userId);
    await tx
      .update(workHubMeetingAttendanceTable)
      .set({ leftAt: new Date() })
      .where(
        and(
          eq(workHubMeetingAttendanceTable.occurrenceId, id),
          eq(workHubMeetingAttendanceTable.userId, session.userId),
          isNull(workHubMeetingAttendanceTable.leftAt),
        ),
      );
    await tx
      .update(workHubMeetingOccurrencesTable)
      .set({ recordingState: "off", transcriptState: "off" })
      .where(eq(workHubMeetingOccurrencesTable.id, id));
    return { left: true };
  }),
);

router.post("/work-hub/meetings/:occurrenceId/recording", (req, res) =>
  meetingMutation(req, res, async (tx, session, id) => {
    await requireMeetingMember(tx, id, session.userId, true);
    const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
    const entry = enabled
      ? await requireCaptureConsent(tx, id, session.userId)
      : await meetingEntry(tx, id);
    await tx
      .update(workHubMeetingOccurrencesTable)
      .set({
        recordingState: enabled ? "active" : "off",
        transcriptState: enabled ? "active" : "off",
      })
      .where(eq(workHubMeetingOccurrencesTable.id, id));
    await appendWorkHubAudit(
      {
        actorUserId: session.userId,
        owner: {
          type: entry.meeting.ownerOrgType as "vendor" | "partner",
          id: entry.meeting.ownerOrgId,
        },
        action: enabled
          ? "meeting.recording_started"
          : "meeting.recording_stopped",
        subjectType: "meeting_occurrence",
        subjectId: id,
        source: clientSource(req),
      },
      tx,
    );
    return { recordingState: enabled ? "active" : "off" };
  }),
);

router.post("/work-hub/meetings/:occurrenceId/audio-chunks", (req, res) =>
  meetingMutation(req, res, async (tx, session, id) => {
    await requireMeetingMember(tx, id, session.userId, true);
    const p = z
      .object({
        id: z.uuid(),
        audioBase64: z
          .string()
          .min(1)
          .max(2_000_000)
          .regex(/^[A-Za-z0-9+/]*={0,2}$/),
        contentType: z.enum([
          "audio/webm",
          "audio/webm;codecs=opus",
          "audio/ogg",
          "audio/ogg;codecs=opus",
          "audio/mp4",
        ]),
        startsAtMs: z.number().int().min(0).max(2147483647),
        endsAtMs: z.number().int().min(0).max(2147483647),
      })
      .refine(
        (x) =>
          x.endsAtMs >= x.startsAtMs && x.endsAtMs - x.startsAtMs <= 120000,
      )
      .parse(req.body);
    const storageKey =
      "/objects/work-hub-recordings/" + id + "/" + session.userId + "/" + p.id;
    const bytes = Buffer.from(p.audioBase64, "base64");
    const checksum = createHash("sha256").update(bytes).digest("hex");
    const [prior] = await tx
      .select()
      .from(workHubMeetingArtifactsTable)
      .where(eq(workHubMeetingArtifactsTable.id, p.id));
    if (prior) {
      if (
        prior.storageKey !== storageKey ||
        prior.metadata?.checksum !== checksum ||
        prior.metadata?.startsAtMs !== p.startsAtMs ||
        prior.metadata?.endsAtMs !== p.endsAtMs
      )
        throw new MeetingMutationError(
          409,
          "Recording identifier already used for different audio",
        );
      return { id: prior.id, replayed: true };
    }
    const entry = await requireCaptureConsent(tx, id, session.userId);
    if (entry.occurrence.recordingState !== "active")
      throw new MeetingMutationError(409, "Capture is inactive");
    await getObjectStore().putObject(storageKey, p.contentType, bytes, {
      owner: "workhub-recording:" + id,
      visibility: "private",
    });
    await tx.insert(workHubMeetingArtifactsTable).values({
      id: p.id,
      occurrenceId: id,
      artifactType: "audio",
      storageKey,
      state: "ready",
      metadata: {
        uploadedBy: session.userId,
        mixedAudio: true,
        checksum,
        startsAtMs: p.startsAtMs,
        endsAtMs: p.endsAtMs,
      },
    });
    return { id: p.id };
  }),
);

router.get(
  "/work-hub/meetings/:occurrenceId/audio-chunks/:artifactId",
  async (req, res) => {
    const session = actor(req);
    if (!session)
      return sendApiError(
        res,
        401,
        "auth.unauthenticated",
        "Authentication required",
      );
    const [member] = await db
      .select()
      .from(workHubMeetingParticipantsTable)
      .where(
        and(
          eq(
            workHubMeetingParticipantsTable.occurrenceId,
            req.params.occurrenceId,
          ),
          eq(workHubMeetingParticipantsTable.userId, session.userId),
        ),
      );
    if (!member || member.removedAt)
      return sendApiError(res, 404, "work_hub.not_found", "Not found");
    const [artifact] = await db
      .select()
      .from(workHubMeetingArtifactsTable)
      .where(
        and(
          eq(
            workHubMeetingArtifactsTable.occurrenceId,
            req.params.occurrenceId,
          ),
          eq(workHubMeetingArtifactsTable.id, req.params.artifactId),
          eq(workHubMeetingArtifactsTable.artifactType, "audio"),
        ),
      );
    if (!artifact?.storageKey)
      return sendApiError(res, 404, "work_hub.not_found", "Not found");
    const object = await storage.getStoredObject(artifact.storageKey);
    res.setHeader("Cache-Control", "private, no-store");
    return res.type(object.contentType).send(object.body);
  },
);

router.post("/work-hub/meetings/:occurrenceId/presence", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const payload = z
    .object({
      muted: z.boolean().optional(),
      handRaised: z.boolean().optional(),
    })
    .parse(req.body);
  const [updated] = await db
    .update(workHubMeetingParticipantsTable)
    .set({
      ...(payload.muted === undefined ? {} : { muted: payload.muted }),
      ...(payload.handRaised === undefined
        ? {}
        : { handRaisedAt: payload.handRaised ? new Date() : null }),
    })
    .where(
      and(
        eq(
          workHubMeetingParticipantsTable.occurrenceId,
          req.params.occurrenceId,
        ),
        eq(workHubMeetingParticipantsTable.userId, session.userId),
      ),
    )
    .returning();
  if (!updated)
    return sendApiError(res, 404, "work_hub.not_found", "Not found");
  return res.json(updated);
});

router.post("/work-hub/meetings/:occurrenceId/transcript", (req, res) =>
  meetingMutation(req, res, async (tx, session, id) => {
    await requireMeetingMember(tx, id, session.userId, true);
    const p = z
      .object({
        id: z.string().uuid(),
        text: z.string().trim().min(1).max(20000),
        startsAtMs: z.number().int().min(0).max(2147483647),
        endsAtMs: z.number().int().min(0).max(2147483647),
      })
      .refine((x) => x.endsAtMs >= x.startsAtMs)
      .parse(req.body);
    const [audio] = await tx
      .select()
      .from(workHubMeetingArtifactsTable)
      .where(
        and(
          eq(workHubMeetingArtifactsTable.id, p.id),
          eq(workHubMeetingArtifactsTable.occurrenceId, id),
          eq(workHubMeetingArtifactsTable.artifactType, "audio"),
          eq(workHubMeetingArtifactsTable.state, "ready"),
        ),
      );
    if (
      !audio ||
      audio.metadata?.startsAtMs !== p.startsAtMs ||
      audio.metadata?.endsAtMs !== p.endsAtMs
    )
      throw new MeetingMutationError(
        409,
        "Transcript requires its previously authorized audio chunk",
      );
    const [prior] = await tx
      .select()
      .from(workHubTranscriptSegmentsTable)
      .where(eq(workHubTranscriptSegmentsTable.id, p.id));
    if (prior) {
      if (prior.text !== p.text)
        throw new MeetingMutationError(
          409,
          "Transcript identifier already used",
        );
      return prior;
    }
    let [artifact] = await tx
      .select()
      .from(workHubMeetingArtifactsTable)
      .where(
        and(
          eq(workHubMeetingArtifactsTable.occurrenceId, id),
          eq(workHubMeetingArtifactsTable.artifactType, "transcript"),
        ),
      );
    if (!artifact)
      [artifact] = await tx
        .insert(workHubMeetingArtifactsTable)
        .values({
          occurrenceId: id,
          artifactType: "transcript",
          state: "active",
          metadata: { consentNotice: true, mixedAudio: true },
        })
        .returning();
    const [segment] = await tx
      .insert(workHubTranscriptSegmentsTable)
      .values({
        id: p.id,
        artifactId: artifact.id,
        speakerUserId: null,
        text: p.text,
        startsAtMs: p.startsAtMs,
        endsAtMs: p.endsAtMs,
      })
      .returning();
    return segment;
  }),
);

router.post("/work-hub/meetings/:occurrenceId/chat", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const body = z.string().trim().min(1).max(10_000).parse(req.body?.body);
  const [participant] = await db
    .select()
    .from(workHubMeetingParticipantsTable)
    .where(
      and(
        eq(
          workHubMeetingParticipantsTable.occurrenceId,
          req.params.occurrenceId,
        ),
        eq(workHubMeetingParticipantsTable.userId, session.userId),
      ),
    );
  if (!participant)
    return sendApiError(res, 404, "work_hub.not_found", "Not found");
  const [message] = await db
    .insert(workHubMeetingChatTable)
    .values({
      occurrenceId: req.params.occurrenceId,
      userId: session.userId,
      body,
    })
    .returning();
  return res.status(201).json(message);
});
router.get("/work-hub/meetings/:occurrenceId/catch-up", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const [participant] = await db
    .select()
    .from(workHubMeetingParticipantsTable)
    .where(
      and(
        eq(
          workHubMeetingParticipantsTable.occurrenceId,
          req.params.occurrenceId,
        ),
        eq(workHubMeetingParticipantsTable.userId, session.userId),
      ),
    );
  if (!participant || participant.removedAt)
    return sendApiError(res, 404, "work_hub.not_found", "Not found");
  const [occurrence] = await db
    .select({
      occurrence: workHubMeetingOccurrencesTable,
      meeting: workHubMeetingsTable,
    })
    .from(workHubMeetingOccurrencesTable)
    .innerJoin(
      workHubMeetingsTable,
      eq(workHubMeetingsTable.id, workHubMeetingOccurrencesTable.meetingId),
    )
    .where(eq(workHubMeetingOccurrencesTable.id, req.params.occurrenceId));
  const artifacts = await db
    .select()
    .from(workHubMeetingArtifactsTable)
    .where(
      eq(workHubMeetingArtifactsTable.occurrenceId, req.params.occurrenceId),
    );
  const artifactIds = artifacts.map((item) => item.id);
  const [attendance, chat, transcript] = await Promise.all([
    db
      .select()
      .from(workHubMeetingAttendanceTable)
      .where(
        eq(workHubMeetingAttendanceTable.occurrenceId, req.params.occurrenceId),
      ),
    db
      .select()
      .from(workHubMeetingChatTable)
      .where(eq(workHubMeetingChatTable.occurrenceId, req.params.occurrenceId))
      .orderBy(asc(workHubMeetingChatTable.createdAt)),
    artifactIds.length
      ? db
          .select()
          .from(workHubTranscriptSegmentsTable)
          .where(
            inArray(workHubTranscriptSegmentsTable.artifactId, artifactIds),
          )
          .orderBy(asc(workHubTranscriptSegmentsTable.startsAtMs))
      : Promise.resolve([]),
  ]);
  return res.json({
    ...occurrence,
    attendance,
    chat,
    artifacts,
    transcript,
    recap: null,
    suggestedTasks: [],
  });
});

router.post("/work-hub/files/reserve", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    const payload = z
      .object({
        channelId: z.string().uuid(),
        fileName: z.string().trim().min(1).max(255),
        contentType: z.string().trim().min(1).max(120),
        byteSize: z
          .number()
          .int()
          .positive()
          .max(25 * 1024 * 1024),
        checksumSha256: z.string().regex(/^[a-f0-9]{64}$/i),
        voiceMetadata: z.unknown().nullable().optional(),
        category: z.string().trim().max(80).default("General Notes"),
        accessLevel: z.enum(["internal", "shared"]).default("internal"),
        tags: z.array(z.string().trim().max(50)).max(30).default([]),
      })
      .parse(envelope.payload);
    const { channel } = await resolveChannelAccess(
      session,
      payload.channelId,
      "channel.write",
    );
    assertOwnerMatchesChannel(envelope.owner, channel);
    const voiceMetadata = payload.voiceMetadata
      ? validateVoiceNoteMetadata(payload.voiceMetadata)
      : null;
    const mediaMetadata = {
      ...(voiceMetadata ?? {}),
      category: payload.category,
      accessLevel: payload.accessLevel,
      tags: payload.tags,
    };
    const descriptor = storage.getUploadDescriptor();
    const result = await executeWorkHubCommand(
      { userId: session.userId, source: clientSource(req) },
      "file.reserve",
      envelope,
      async (tx) => {
        const [file] = await tx
          .insert(workHubFilesTable)
          .values({
            ownerOrgType: envelope.owner.type,
            ownerOrgId: envelope.owner.id,
            channelId: payload.channelId,
            uploadedById: session.userId,
            storageKey: descriptor.objectPath,
            fileName: payload.fileName,
            contentType: payload.contentType,
            byteSize: payload.byteSize,
            checksumSha256: payload.checksumSha256.toLowerCase(),
            mediaMetadata,
            expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
          })
          .returning();
        return {
          file,
          uploadURL: absoluteUploadUrl(req, descriptor.uploadURL),
        };
      },
    );
    return res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) {
    return failure(res, error);
  }
});
router.post("/work-hub/files/:id/finalize", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const payload = z.object({ objectURL: z.string().min(1) }).parse(req.body);
  const [file] = await db
    .select()
    .from(workHubFilesTable)
    .where(eq(workHubFilesTable.id, req.params.id));
  if (!file) return sendApiError(res, 404, "work_hub.not_found", "Not found");
  if (!file.channelId)
    return sendApiError(
      res,
      409,
      "work_hub.invalid_operation",
      "File context missing",
    );
  await resolveChannelAccess(session, file.channelId, "channel.write");
  const objectPath = await storage.trySetObjectEntityAclPolicy(
    payload.objectURL,
    { owner: String(session.userId), visibility: "private" },
  );
  if (objectPath !== file.storageKey)
    return sendApiError(
      res,
      409,
      "work_hub.invalid_operation",
      "Upload reservation mismatch",
    );
  const [updated] = await db
    .update(workHubFilesTable)
    .set({ state: "finalized", finalizedAt: new Date(), expiresAt: null })
    .where(eq(workHubFilesTable.id, file.id))
    .returning();
  await db.transaction(async tx => { await indexChannelRepositoryFile(tx, updated); });
  return res.json(updated);
});

router.get("/work-hub/search", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const q = z.string().trim().min(2).max(200).parse(req.query.q);
  const start = req.query.start ? new Date(String(req.query.start)) : null;
  const end = req.query.end ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(req.query.end)) ? `${req.query.end}T23:59:59.999Z` : String(req.query.end)) : null;
  const subjectTypes = req.query.type
    ? z.string().trim().max(200).parse(req.query.type).split(",").filter(Boolean)
    : [];
  if (
    (start && Number.isNaN(start.getTime())) ||
    (end && Number.isNaN(end.getTime())) ||
    (start && end && start > end)
  )
    return sendApiError(
      res,
      400,
      "work_hub.invalid_operation",
      "Invalid search date range",
    );
  const inRange = (value: Date | string | null | undefined) => {
    const time = value ? new Date(value).getTime() : 0;
    return (
      (!start || time >= start.getTime()) && (!end || time <= end.getTime())
    );
  };
  const matches = (...values: unknown[]) =>
    q.toLowerCase() === "all" ||
    values.some((value) =>
      String(value ?? "")
        .toLowerCase()
        .includes(q.toLowerCase()),
    );
  const wants = (type: string) => subjectTypes.length === 0 || subjectTypes.includes(type);
  const ownerType = session.vendorId ? "vendor" : session.partnerId ? "partner" : null;
  const ownerId = session.vendorId ?? session.partnerId ?? null;
  const currentMemberships = await currentChannelMemberships(session.userId);
  const currentMembership = currentMemberships.filter(row => row.orgType === ownerType &&
    (ownerType === "vendor" ? row.vendorId : row.partnerId) === ownerId);
  const currentSponsorship = ownerType === "vendor" && ownerId ? await db.select({ id: managedSubcontractorWorkerSponsorshipsTable.id })
    .from(managedSubcontractorWorkerSponsorshipsTable)
    .where(and(eq(managedSubcontractorWorkerSponsorshipsTable.workerUserId, session.userId),
      eq(managedSubcontractorWorkerSponsorshipsTable.sponsorVendorId, ownerId),
      eq(managedSubcontractorWorkerSponsorshipsTable.status, "active"))).limit(1) : [];
  const canSearchAssets = session.role === "admin" || currentMembership.length > 0 || currentSponsorship.length > 0;
  const currentlyVisibleOwner = (type: string, id: number) => session.role === "admin" ||
    type === ownerType && id === ownerId && (currentMembership.length > 0 || currentSponsorship.length > 0);
  const currentlyMemberOfOwner = (type: string, id: number) => session.role === "admin" ||
    currentMemberships.some(row => row.orgType === type && (type === "vendor" ? row.vendorId : row.partnerId) === id);
  const assetOnly = subjectTypes.length === 1 && subjectTypes[0] === "asset";
  let assetCursor: ReturnType<typeof decodeAssetCursor> | null = null;
  if (req.query.cursor) {
    if (!assetOnly) return sendApiError(res, 400, "work_hub.invalid_operation", "Cursor requires inventory filter");
    try {
      assetCursor = decodeAssetCursor(String(req.query.cursor));
    } catch {
      return sendApiError(res, 400, "work_hub.invalid_operation", "Invalid search cursor");
    }
  }
  const assetTerm = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const assetMatches = q.toLowerCase() === "all" ? undefined : or(
    ilike(assetsTable.name, assetTerm), ilike(assetsTable.category, assetTerm), ilike(assetsTable.status, assetTerm),
    ilike(assetsTable.legalOwnerName, assetTerm), ilike(assetsTable.manufacturer, assetTerm), ilike(assetsTable.model, assetTerm),
    ilike(assetsTable.currentLocationType, assetTerm), ilike(assetsTable.currentLocationId, assetTerm),
    sql`exists (select 1 from ${usersTable} holder where holder.id = ${assetsTable.currentHolderUserId} and holder.display_name ilike ${assetTerm})`,
    sql`exists (select 1 from ${assetAliasesTable} alias where alias.asset_id = ${assetsTable.id} and alias.active = true and alias.display_value ilike ${assetTerm})`,
    sql`exists (select 1 from ${assetConditionEvidenceTable} evidence where evidence.asset_id = ${assetsTable.id} and evidence.condition ilike ${assetTerm})`,
    sql`exists (select 1 from ${assetHoldsTable} hold where hold.asset_id = ${assetsTable.id} and hold.released_at is null and hold.reason ilike ${assetTerm})`,
  );
  const assets = wants("asset") && canSearchAssets ? await db.select({
    ...getTableColumns(assetsTable),
    cursorUpdatedAt: sql<string>`to_char(${assetsTable.updatedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
  }).from(assetsTable)
    .where(and(session.role === "admin" ? undefined : ownerType && ownerId
      ? and(eq(assetsTable.responsibleOrgType, ownerType), eq(assetsTable.responsibleOrgId, ownerId))
      : sql`false`, isNull(assetsTable.mergedIntoId), assetMatches,
      start ? gte(assetsTable.updatedAt, start) : undefined, end ? lte(assetsTable.updatedAt, end) : undefined,
      assetCursor ? assetCursorCondition(assetCursor) : undefined))
    .orderBy(desc(assetsTable.updatedAt), desc(assetsTable.id)).limit(assetOnly ? 101 : 200) : [];
  const [tasks, meetings, files, announcements, channels] = await Promise.all([
    db
      .select()
      .from(workHubTasksTable)
      .where(ownerFilter(session))
      .orderBy(desc(workHubTasksTable.updatedAt))
      .limit(200),
    db
      .select({
        occurrence: workHubMeetingOccurrencesTable,
        meeting: workHubMeetingsTable,
      })
      .from(workHubMeetingOccurrencesTable)
      .innerJoin(
        workHubMeetingsTable,
        eq(workHubMeetingsTable.id, workHubMeetingOccurrencesTable.meetingId),
      )
      .orderBy(desc(workHubMeetingOccurrencesTable.startsAt))
      .limit(200),
    db
      .select()
      .from(workHubFilesTable)
      .where(eq(workHubFilesTable.state, "finalized"))
      .orderBy(desc(workHubFilesTable.finalizedAt))
      .limit(200),
    db
      .select()
      .from(workHubAnnouncementsTable)
      .where(announcementReadable(session.userId))
      .orderBy(desc(workHubAnnouncementsTable.publishedAt))
      .limit(200),
    db.select().from(workHubChannelsTable).limit(500),
  ]);
  const visibleChannels = new Set<string>();
  await Promise.all(
    channels.map(async (channel) => {
      try {
        await searchChannelAccess(session, channel, currentMemberships,
          channel.ownerOrgType === "vendor" && channel.ownerOrgId === ownerId && currentSponsorship.length > 0);
        visibleChannels.add(channel.id);
      } catch {
        /* hidden */
      }
    }),
  );
  const [messages, notes] = await Promise.all([
    visibleChannels.size
      ? db
          .select()
          .from(workHubMessagesTable)
          .where(inArray(workHubMessagesTable.channelId, [...visibleChannels]))
          .orderBy(desc(workHubMessagesTable.createdAt))
          .limit(300)
      : Promise.resolve([]),
    visibleChannels.size
      ? db
          .select()
          .from(workHubNotesTable)
          .where(inArray(workHubNotesTable.channelId, [...visibleChannels]))
          .orderBy(desc(workHubNotesTable.updatedAt))
          .limit(200)
      : Promise.resolve([]),
  ]);
  const visibleMessages = messages as Array<
    typeof workHubMessagesTable.$inferSelect
  >;
  const visibleNotes = notes as Array<typeof workHubNotesTable.$inferSelect>;
  const meetingParticipantIds = new Set(
    (
      await db
        .select({ occurrenceId: workHubMeetingParticipantsTable.occurrenceId })
        .from(workHubMeetingParticipantsTable)
        .where(and(eq(workHubMeetingParticipantsTable.userId, session.userId),isNull(workHubMeetingParticipantsTable.removedAt),or(isNull(workHubMeetingParticipantsTable.admissionState),eq(workHubMeetingParticipantsTable.admissionState,"admitted"))))
    ).map((row) => row.occurrenceId),
  );
  const [forms, transcripts] = await Promise.all([
    db
      .select({
        instance: workHubFormInstancesTable,
        template: workHubFormTemplatesTable,
      })
      .from(workHubFormInstancesTable)
      .innerJoin(
        workHubFormTemplatesTable,
        eq(workHubFormTemplatesTable.id, workHubFormInstancesTable.templateId),
      )
      .where(
        session.role === "admin"
          ? undefined
          : eq(workHubFormInstancesTable.assigneeUserId, session.userId),
      )
      .limit(200),
    db
      .select({
        segment: workHubTranscriptSegmentsTable,
        occurrenceId: workHubMeetingArtifactsTable.occurrenceId,
        startsAt: workHubMeetingOccurrencesTable.startsAt,
        ownerOrgType: workHubMeetingsTable.ownerOrgType,
        ownerOrgId: workHubMeetingsTable.ownerOrgId,
      })
      .from(workHubTranscriptSegmentsTable)
      .innerJoin(
        workHubMeetingArtifactsTable,
        eq(
          workHubMeetingArtifactsTable.id,
          workHubTranscriptSegmentsTable.artifactId,
        ),
      )
      .innerJoin(
        workHubMeetingOccurrencesTable,
        eq(
          workHubMeetingOccurrencesTable.id,
          workHubMeetingArtifactsTable.occurrenceId,
        ),
      )
      .innerJoin(workHubMeetingsTable, eq(workHubMeetingsTable.id, workHubMeetingOccurrencesTable.meetingId))
      .limit(500),
  ]);
  const allResults = [
    ...assets.slice(0, assetOnly ? 100 : 200).map((row) => ({
      id: `asset:${row.id}`, subjectType: "asset", subjectId: row.id,
      title: row.name, contextKind: "organization", contextId: `${row.responsibleOrgType}:${row.responsibleOrgId}`,
      updatedAt: row.updatedAt,
      destination: { module: "files-notes", section: "inventory", assetId: row.id },
    })),
    ...tasks
      .filter(
        (row) =>
          wants("task") &&
          currentlyVisibleOwner(row.ownerOrgType, row.ownerOrgId) &&
          inRange(row.updatedAt) &&
          matches(row.title, row.description),
      )
      .map((row) => ({
        id: `task:${row.id}`,
        subjectType: "task",
        subjectId: row.id,
        title: row.title,
        contextKind: "organization",
        contextId: `${row.ownerOrgType}:${row.ownerOrgId}`,
        updatedAt: row.updatedAt,
      })),
    ...meetings
      .filter(
        ({ occurrence, meeting }) =>
          wants("meeting") &&
          meetingParticipantIds.has(occurrence.id) &&
          currentlyVisibleOwner(meeting.ownerOrgType, meeting.ownerOrgId) &&
          inRange(occurrence.startsAt) &&
          matches(meeting.title, meeting.agenda),
      )
      .map(({ occurrence, meeting }) => ({
        id: `meeting:${occurrence.id}`,
        subjectType: "meeting",
        subjectId: occurrence.id,
        title: meeting.title,
        contextKind: "meeting",
        contextId: occurrence.id,
        updatedAt: occurrence.startsAt,
      })),
    ...files
      .filter(
        (row) =>
          wants("file") &&
          row.channelId &&
          visibleChannels.has(row.channelId) &&
          inRange(row.finalizedAt) &&
          matches(row.fileName, row.mediaMetadata?.category),
      )
      .map((row) => ({
        id: `file:${row.id}`,
        subjectType: "file",
        subjectId: row.id,
        title: row.fileName,
        contextKind: "channel",
        contextId: row.channelId!,
        updatedAt: row.finalizedAt,
      })),
    ...announcements
      .filter(
        (row) =>
          wants("announcement") &&
          currentlyMemberOfOwner(row.ownerOrgType, row.ownerOrgId) &&
          (!row.channelId || visibleChannels.has(row.channelId)) &&
          inRange(row.publishedAt) &&
          matches(row.title, row.body),
      )
      .map((row) => ({
        id: `announcement:${row.id}`,
        subjectType: "announcement",
        subjectId: row.id,
        title: row.title,
        contextKind: "organization",
        contextId: `${row.ownerOrgType}:${row.ownerOrgId}`,
        updatedAt: row.publishedAt,
      })),
    ...visibleMessages
      .filter(
        (row) =>
          wants("message") && inRange(row.createdAt) && matches(row.body),
      )
      .map((row) => ({
        id: `message:${row.id}`,
        subjectType: "message",
        subjectId: row.id,
        title: row.body.slice(0, 120),
        contextKind: "channel",
        contextId: row.channelId,
        updatedAt: row.createdAt,
      })),
    ...visibleNotes
      .filter(
        (row) =>
          wants("note") &&
          inRange(row.updatedAt) &&
          matches(row.title, row.body),
      )
      .map((row) => ({
        id: `note:${row.id}`,
        subjectType: "note",
        subjectId: row.id,
        title: row.title,
        contextKind: "channel",
        contextId: row.channelId,
        updatedAt: row.updatedAt,
      })),
    ...forms
      .filter(
        ({ instance, template }) =>
          wants("form") &&
          currentlyVisibleOwner(template.ownerOrgType, template.ownerOrgId) &&
          inRange(instance.createdAt) &&
          matches(template.name, instance.definitionSnapshot),
      )
      .map(({ instance, template }) => ({
        id: `form:${instance.id}`,
        subjectType: "form",
        subjectId: instance.id,
        title: template.name,
        contextKind: "organization",
        contextId: `${template.ownerOrgType}:${template.ownerOrgId}`,
        updatedAt: instance.createdAt,
      })),
    ...transcripts
      .filter(
        ({ occurrenceId, segment, startsAt, ownerOrgType, ownerOrgId }) =>
          (wants("transcript") || wants("meeting")) &&
          meetingParticipantIds.has(occurrenceId) &&
          currentlyVisibleOwner(ownerOrgType, ownerOrgId) &&
          inRange(startsAt) &&
          matches(segment.text),
      )
      .map(({ occurrenceId, segment, startsAt }) => ({
        id: `transcript:${segment.id}`,
        subjectType: "transcript",
        subjectId: segment.id,
        title: segment.text.slice(0, 120),
        contextKind: "meeting",
        contextId: occurrenceId,
        updatedAt: startsAt,
      })),
  ];
  if (!assetOnly) allResults.sort(
      (a, b) =>
        new Date(b.updatedAt ?? 0).getTime() -
        new Date(a.updatedAt ?? 0).getTime() || b.id.localeCompare(a.id),
    );
  const results = allResults.slice(0, 100);
  const destinationFor = (row: (typeof results)[number]) => {
    if ("destination" in row) return row.destination;
    if (row.subjectType === "meeting")
      return { module: "meeting", occurrenceId: row.contextId };
    return { module: "search-item", section: row.subjectType, itemId: row.subjectId };
  };
  const cappedSources = searchCappedSources({
    types: subjectTypes, channelCount: channels.length, combinedCount: allResults.length, assetOnly,
    sourceCounts: { task: tasks.length, meeting: meetings.length, file: files.length,
      announcement: announcements.length, message: messages.length, note: notes.length,
      form: forms.length, transcript: transcripts.length, asset: assets.length },
  });
  const lastAsset = assetOnly && assets.length > 100 ? assets[99] : null;
  const nextCursor = lastAsset ? encodeAssetCursor({ updatedAt: lastAsset.cursorUpdatedAt, id: lastAsset.id }) : null;
  return res.json({ results: results.map(row => ({ ...row, destination: destinationFor(row) })), cappedSources, nextCursor });
});
router.get("/work-hub/search/items/:type/:id", async (req, res) => {
  const session = actor(req);
  if (!session) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  const kind = z.enum(["task", "meeting", "file", "announcement", "message", "note", "form", "transcript"]).safeParse(req.params.type);
  const id = z.uuid().safeParse(req.params.id);
  if (!kind.success || !id.success) return sendApiError(res, 400, "work_hub.invalid_operation", "Invalid search item");
  const notFound = () => sendApiError(res, 404, "work_hub.not_found", "Item not found");
  const liveOwner = async (ownerType: string, ownerId: number) => {
    if (!sessionCanSeeOwner(session, ownerType, ownerId)) return false;
    if (session.role === "admin") return true;
    const memberships = await db.select({ id: userOrgMembershipsTable.id }).from(userOrgMembershipsTable)
      .where(and(eq(userOrgMembershipsTable.userId, session.userId), eq(userOrgMembershipsTable.orgType, ownerType),
        ownerType === "vendor" ? eq(userOrgMembershipsTable.vendorId, ownerId) : eq(userOrgMembershipsTable.partnerId, ownerId))).limit(1);
    if (memberships.length) return true;
    if (ownerType !== "vendor" || !session.managedSubcontractor) return false;
    const sponsorship = await db.select({ id: managedSubcontractorWorkerSponsorshipsTable.id }).from(managedSubcontractorWorkerSponsorshipsTable)
      .where(and(eq(managedSubcontractorWorkerSponsorshipsTable.workerUserId, session.userId),
        eq(managedSubcontractorWorkerSponsorshipsTable.sponsorVendorId, ownerId),
        eq(managedSubcontractorWorkerSponsorshipsTable.status, "active"))).limit(1);
    return sponsorship.length > 0;
  };
  if (kind.data === "task") {
    const [row] = await db.select().from(workHubTasksTable).where(eq(workHubTasksTable.id, id.data)).limit(1);
    if (!row || !await liveOwner(row.ownerOrgType, row.ownerOrgId) || session.managedSubcontractor && row.assigneeUserId !== session.userId && row.createdById !== session.userId) return notFound();
    return res.json({ id: row.id, subjectType: "task", title: row.title, body: row.description, description: row.description, ownerOrgType: row.ownerOrgType, ownerOrgId: row.ownerOrgId, version: row.version, assigneeUserId: row.assigneeUserId, status: row.status, updatedAt: row.updatedAt });
  }
  if (kind.data === "meeting") {
    const [row] = await db.select({ occurrence: workHubMeetingOccurrencesTable, meeting: workHubMeetingsTable })
      .from(workHubMeetingOccurrencesTable).innerJoin(workHubMeetingsTable, eq(workHubMeetingsTable.id, workHubMeetingOccurrencesTable.meetingId))
      .where(eq(workHubMeetingOccurrencesTable.id, id.data)).limit(1);
    if (!row || !await liveOwner(row.meeting.ownerOrgType, row.meeting.ownerOrgId)) return notFound();
    const [participant] = await db.select({ id: workHubMeetingParticipantsTable.id }).from(workHubMeetingParticipantsTable)
      .where(and(eq(workHubMeetingParticipantsTable.occurrenceId, id.data), eq(workHubMeetingParticipantsTable.userId, session.userId))).limit(1);
    if (!participant) return notFound();
    return res.json({ id: row.occurrence.id, subjectType: "meeting", title: row.meeting.title, body: row.meeting.agenda, startsAt: row.occurrence.startsAt });
  }
  if (kind.data === "file") {
    const [row] = await db.select().from(workHubFilesTable).where(and(eq(workHubFilesTable.id, id.data), eq(workHubFilesTable.state, "finalized"))).limit(1);
    if (!row?.channelId) return notFound();
    try {
      const [channel] = await db.select().from(workHubChannelsTable).where(eq(workHubChannelsTable.id, row.channelId)).limit(1);
      if (!channel) return notFound();
      await searchChannelAccess(session, channel, await currentChannelMemberships(session.userId), await currentChannelSponsorship(session, channel));
    } catch { return notFound(); }
    return res.json({ id: row.id, subjectType: "file", title: row.fileName, channelId: row.channelId, updatedAt: row.finalizedAt });
  }
  if (kind.data === "message" || kind.data === "note") {
    const [row] = kind.data === "message"
      ? await db.select().from(workHubMessagesTable).where(eq(workHubMessagesTable.id, id.data)).limit(1)
      : await db.select().from(workHubNotesTable).where(eq(workHubNotesTable.id, id.data)).limit(1);
    if (!row) return notFound();
    try {
      const [channel] = await db.select().from(workHubChannelsTable).where(eq(workHubChannelsTable.id, row.channelId)).limit(1);
      if (!channel) return notFound();
      await searchChannelAccess(session, channel, await currentChannelMemberships(session.userId), await currentChannelSponsorship(session, channel));
    } catch { return notFound(); }
    return res.json({ id: row.id, subjectType: kind.data, title: "title" in row ? row.title : row.body.slice(0, 120), body: row.body, channelId: row.channelId });
  }
  if (kind.data === "announcement") {
    const [row] = await db.select().from(workHubAnnouncementsTable)
      .where(and(eq(workHubAnnouncementsTable.id, id.data), announcementReadable(session.userId))).limit(1);
    if (!row) return notFound();
    const memberships = await currentChannelMemberships(session.userId);
    if (session.role !== "admin" && !memberships.some(membership => membership.orgType === row.ownerOrgType &&
      (row.ownerOrgType === "vendor" ? membership.vendorId : membership.partnerId) === row.ownerOrgId)) return notFound();
    if (row.channelId) {
      const [channel] = await db.select().from(workHubChannelsTable).where(eq(workHubChannelsTable.id, row.channelId)).limit(1);
      if (!channel) return notFound();
      try { await searchChannelAccess(session, channel, memberships, await currentChannelSponsorship(session, channel)); }
      catch { return notFound(); }
    }
    return res.json({ id: row.id, subjectType: "announcement", title: row.title, body: row.body, updatedAt: row.publishedAt });
  }
  if (kind.data === "form") {
    const [row] = await db.select({ instance: workHubFormInstancesTable, template: workHubFormTemplatesTable })
      .from(workHubFormInstancesTable).innerJoin(workHubFormTemplatesTable, eq(workHubFormTemplatesTable.id, workHubFormInstancesTable.templateId))
      .where(eq(workHubFormInstancesTable.id, id.data)).limit(1);
    if (!row || !await liveOwner(row.template.ownerOrgType, row.template.ownerOrgId) || session.role !== "admin" && row.instance.assigneeUserId !== session.userId) return notFound();
    return res.json({ id: row.instance.id, subjectType: "form", title: row.template.name, body: row.instance.definitionSnapshot, updatedAt: row.instance.createdAt });
  }
  const [row] = await db.select({ segment: workHubTranscriptSegmentsTable, occurrence: workHubMeetingOccurrencesTable, meeting: workHubMeetingsTable })
    .from(workHubTranscriptSegmentsTable)
    .innerJoin(workHubMeetingArtifactsTable, eq(workHubMeetingArtifactsTable.id, workHubTranscriptSegmentsTable.artifactId))
    .innerJoin(workHubMeetingOccurrencesTable, eq(workHubMeetingOccurrencesTable.id, workHubMeetingArtifactsTable.occurrenceId))
    .innerJoin(workHubMeetingsTable, eq(workHubMeetingsTable.id, workHubMeetingOccurrencesTable.meetingId))
    .where(eq(workHubTranscriptSegmentsTable.id, id.data)).limit(1);
  if (!row || !await liveOwner(row.meeting.ownerOrgType, row.meeting.ownerOrgId)) return notFound();
  const [participant] = await db.select({ id: workHubMeetingParticipantsTable.id }).from(workHubMeetingParticipantsTable)
    .where(and(eq(workHubMeetingParticipantsTable.occurrenceId, row.occurrence.id), eq(workHubMeetingParticipantsTable.userId, session.userId))).limit(1);
  if (!participant) return notFound();
  if(row.meeting.admissionMode!==null)try{await requireRoomAdmission(db,{...session,userId:session.userId},row.occurrence.id);}catch{return notFound();}
  return res.json({ id: row.segment.id, subjectType: "transcript", title: row.meeting.title, body: row.segment.text, occurrenceId: row.occurrence.id });
});
router.get("/work-hub/connectors/microsoft-365", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const configured = Boolean(
    process.env.MICROSOFT_365_CLIENT_ID &&
    process.env.MICROSOFT_365_CLIENT_SECRET,
  );
  return res.json(microsoftImportStatus(configured));
});
router.get("/work-hub/connectors/microsoft-365/imports", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const batches = await db
    .select()
    .from(workHubImportBatchesTable)
    .where(ownerFilterFor(session, workHubImportBatchesTable))
    .orderBy(desc(workHubImportBatchesTable.createdAt))
    .limit(50);
  const items = batches.length
    ? await db
        .select()
        .from(workHubImportItemsTable)
        .where(
          inArray(
            workHubImportItemsTable.batchId,
            batches.map((batch) => batch.id),
          ),
        )
        .orderBy(desc(workHubImportItemsTable.importedAt))
    : [];
  return res.json({ batches, items });
});
router.post("/work-hub/connectors/microsoft-365/connect", async (req, res) => {
  const session = actor(req);
  if (!session)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const owner = z
    .object({
      type: z.enum(["vendor", "partner"]),
      id: z.number().int().positive(),
    })
    .parse(req.body?.owner);
  await ownAccess(session, owner, "connector.manage");
  return sendApiError(
    res,
    503,
    "work_hub.provider_unavailable",
    "Microsoft 365 registration is required before connection",
    {
      capability: "staged_import",
      direction: "microsoft_to_vndrly",
      writeBack: false,
      safeDisabled: true,
    },
  );
});

export default router;
