import { meetingCompanyPolicyAuthorization } from "../work-hub/meeting-company-policy";
import { liveKitMeetingVideoToken } from "../work-hub/livekit-call";
import { meetingHasSeat } from "../work-hub/meeting-runtime";
import { scheduleMeetingRecap } from "../work-hub/meeting-live-recap-worker";
import type { LiveRecap } from "../work-hub/meeting-live-recap";
import { meetingInvitationBody } from "../work-hub/meeting-invitation-body";
import {indexMeetingRepositoryFile} from "../work-hub/repository-meeting-files";
import { applyMeetingSpeakRequest, MeetingSpeakRequestError } from "../work-hub/meeting-speak-request";
import { canManageLiveMeeting, requireRoomAdmission } from "../work-hub/live-meetings";
import { queueLiveMeetingNotification } from "../work-hub/live-meeting-notifications";
import { MeetingSpeakRequestInputSchema } from "@workspace/api-zod";
import { meetingMessageReceipt } from "../work-hub/meeting-message";
import express, { Router, type Request, type Response, type NextFunction } from "express";
import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db, vendorsTable, usersTable, workHubMeetingsTable as meetings, workHubMeetingOccurrencesTable as occurrences,
  workHubMeetingParticipantsTable as participants, workHubMeetingAttendanceTable as attendance,
  workHubMeetingConsentsTable as consents, workHubMeetingChatTable as chat,
  workHubMeetingArtifactsTable as artifacts, workHubTranscriptSegmentsTable as segments,
  workHubMeetingSpeakRequestsTable as speakRequests,
  workHubAudioLeasesTable as audioLeases,
  workHubCallsTable as calls,
  vendorPeopleTable, partnerContactsTable,
  userOrgMembershipsTable, workHubClientOperationsTable,
} from "@workspace/db";
import { workHubMeetingParticipationAuthorizationsTable as participationAuthorizations } from "@workspace/db/schema";
import { getSessionFromRequest } from "../lib/session";
import { sendApiError } from "../lib/apiError";
import { getObjectStore } from "../lib/objectStore";
import { sessionCanSeeOwner } from "../work-hub/owner-boundary";
import { appendWorkHubAudit } from "../work-hub/audit";
import { resolveVndrlyIceServers } from "../work-hub/audio-provider";
import { audioIceServers } from "../work-hub/internal-audio";
import { nativeTranscriptionAvailable, transcribeNativeAudio } from "../work-hub/native-transcription";
import {
  AssemblyAIStreamError, assemblyAIStreamingAvailable, closeAllAssemblyAIStreams,
  closeAssemblyAIStream, openAssemblyAIStream, sendAssemblyAIFrame,
} from "../work-hub/assemblyai-streaming";
import { canReadMeetingMessage, canRemoveMeetingParticipant } from "../work-hub/meeting-collaboration";
import { aggregateUserPresence, appendMeetingSignal, captureAllowed, devicePresenceForUser, meetingAdmittedUserIds, meetingAudioPeerConnections, meetingDeviceConnections, MeetingSignalCapacityError, presentUserIds, removeDevicePresence, removeUserPresence, signalsForConnection, signalsForParticipant, upsertDevicePresence, visibleMeetingActivities, type MeetingRuntime } from "../work-hub/meeting-runtime";
import { deviceCoordinator, WorkHubDeviceError, type DeviceActor } from "../work-hub/device-coordinator";
import { imposeHostMute, releaseHostMute, routeSpeakRequest, MeetingModerationError } from "../work-hub/meeting-moderation";
import { answerMeetingQuestion } from "../work-hub/meeting-answer";
import {
  buildMeetingAnswerInput,
  meetingAnswerReservationOwned,
  parseMeetingWakeQuestion,
  releaseMeetingAnswerReservation,
  reserveMeetingAnswer,
  selectMeetingAnswerContext,
  type MeetingAnswerSourceRow,
} from "../work-hub/meeting-answer-context";
import { meetingParticipantPhotoUrls } from "../work-hub/meeting-participant-photos";
import { audioLeaseService, audioLeaseServiceInTransaction } from "../work-hub/audio-lease-database";
import { AudioLeaseError, selectFailoverCandidate } from "../work-hub/audio-lease";
import { getDevicePreferences, recordSuccessfulHandoff } from "../work-hub/device-preferences";
import { acceptParticipationAuthorization, askVParticipantState, participationState } from "../services/meeting-participation";

import { validateAssistantSession } from "../assistant/chatgpt-grant-store";
import { applyMeetingInvitation, MeetingInvitationError, meetingInvitationVersion } from "../work-hub/meeting-assistant-invitation";
import { MeetingAssistantInvitationInputSchema } from "@workspace/api-zod";
import { activeOwnerFromSession } from "./workHubDevices";

const router = Router();
type TranscriptionProvider = "native" | "assemblyai";
export function effectiveMeetingTranscriptionPolicyVersion(baseVersion: number, provider: TranscriptionProvider) {
  if (!Number.isSafeInteger(baseVersion) || baseVersion < 0 || !["native", "assemblyai"].includes(provider)) throw new Error("Invalid meeting transcription policy version");
  // This integration retains the existing audio-consent policy. Any broader
  // provider-disclosure policy change must be reviewed separately before rollout.
  return baseVersion;
}
function transcriptionProvider(env: NodeJS.ProcessEnv = process.env): TranscriptionProvider {
  return env.VNDRLY_MEETING_STT_PROVIDER === "assemblyai" ? "assemblyai" : "native";
}
function streamingTrialAudienceAllows(userIds: number[], env: NodeJS.ProcessEnv = process.env) {
  const allowed = new Set((env.VNDRLY_MEETING_STT_TRIAL_USER_IDS ?? "").split(",").map((value) => Number(value.trim())).filter((value) => Number.isSafeInteger(value) && value > 0));
  return allowed.size > 0 && userIds.length > 0 && userIds.every((userId) => allowed.has(userId));
}
const committedTasks = new WeakMap<Request, Array<() => Promise<unknown>>>();
const rollbackTasks = new WeakMap<Request, Array<() => Promise<unknown>>>();
function afterCommit(req: Request, task: () => Promise<unknown>) {
  const tasks = committedTasks.get(req) ?? []; tasks.push(task); committedTasks.set(req, tasks);
}
function afterRollback(req: Request, task: () => Promise<unknown>) {
  const tasks = rollbackTasks.get(req) ?? []; tasks.push(task); rollbackTasks.set(req, tasks);
}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
class MeetingError extends Error {
  constructor(readonly status: number, message: string, readonly code = "work_hub.meeting") { super(message); }
}
function clientSource(req: Request): "web" | "ios" {
  return req.header("x-vndrly-client") === "ios" ? "ios" : "web";
}

/** All meeting mutations share a row lock, including consent, join, and removal. */
async function context(req: Request, tx: Tx, currentSession?: ReturnType<typeof getSessionFromRequest>, occurrenceId = req.params.occurrenceId) {
  const session = currentSession ?? getSessionFromRequest(req);
  if (!session?.userId) throw new MeetingError(401, "Authentication required");
  const id = z.string().uuid().parse(occurrenceId);
  const [occurrence] = await tx.select().from(occurrences).where(eq(occurrences.id, id)).for("update");
  if (!occurrence) throw new MeetingError(404, "Meeting not found");
  const [meeting] = await tx.select().from(meetings).where(eq(meetings.id, occurrence.meetingId));
  const all = await tx.select().from(participants).where(eq(participants.occurrenceId, id));
  const participantRecord = all.find((item) => item.userId === session.userId);
  if (!meeting || !participantRecord) {
    throw new MeetingError(404, "Meeting not found");
  }
  if (participantRecord.removedAt) {
    throw new MeetingError(403, "You no longer have access to this meeting");
  }
  const participant = participantRecord;
  if (!sessionCanSeeOwner(session, meeting.ownerOrgType, meeting.ownerOrgId)) {
    // Calls can connect an explicitly accepted external contact. Invitation to a
    // regular meeting alone does not grant access across organization boundaries.
    const [call] = await tx.select().from(calls).where(and(eq(calls.occurrenceId, id), eq(calls.status, "active"), isNotNull(calls.answeredAt), or(eq(calls.callerUserId, session.userId), eq(calls.recipientUserId, session.userId)))).limit(1);
    if (!call) throw new MeetingError(403, "You no longer have access to this meeting");
  }
  const runtime = (occurrence.runtime ?? {}) as MeetingRuntime;
  if(meeting.admissionMode) await requireRoomAdmission(tx,{...session,userId:session.userId},id);
  const canManageLive = meeting.admissionMode ? await canManageLiveMeeting(tx,{...session,userId:session.userId},id) : false;
  return { session: { ...session, userId: session.userId }, id, meeting, occurrence, participant, all, runtime, canManageLive, source: clientSource(req) };
}
type Context = Awaited<ReturnType<typeof context>>;
function active(ctx: Context) {
  if (["ended", "cancelled"].includes(ctx.occurrence.status)) throw new MeetingError(409, "This meeting has ended");
}
function host(ctx: Context) {
  if (ctx.participant.role !== "host" && !ctx.canManageLive) throw new MeetingError(403, "Only the meeting host can do this");
}
const meetingConnectionFields = z.object({ deviceId: z.string().uuid().optional(), connectionId: z.string().uuid().optional() }).superRefine((value, issue) => {
  if (Boolean(value.deviceId) !== Boolean(value.connectionId)) issue.addIssue({ code: "custom", message: "Device and connection identity must be sent together" });
});
function meetingDeviceActor(ctx: Context) {
  const activeActor = activeOwnerFromSession(ctx.session);
  const owner = { type: ctx.meeting.ownerOrgType as "vendor" | "partner", id: ctx.meeting.ownerOrgId };
  // Calls can cross companies. Device registration follows the user's active company.
  return activeActor ?? (sessionCanSeeOwner(ctx.session, owner.type, owner.id) ? { userId: ctx.session.userId, owner } : null);
}
async function meetingConnection(req: Request, ctx: Context, source: "body" | "query" = "body") {
  const raw = source === "body" ? req.body ?? {} : req.query;
  const identity = meetingConnectionFields.parse({ deviceId: raw.deviceId ?? req.header("x-vndrly-device-id"), connectionId: raw.connectionId ?? req.header("x-vndrly-connection-id") });
  if (!identity.deviceId || !identity.connectionId) {
    const legacyId = `legacy:${ctx.session.userId}`;
    return { deviceId: legacyId, connectionId: legacyId, legacy: true as const };
  }
  const actor = meetingDeviceActor(ctx);
  if (!actor) throw new MeetingError(404, "Meeting device connection not found");
  try {
    const { connection } = await deviceCoordinator.requireDeviceConnection(actor, identity.deviceId, identity.connectionId);
    return { ...identity, deviceId: identity.deviceId, connectionId: identity.connectionId, legacy: false as const, actor, microphonePermission: connection.microphonePermission };
  } catch (error) {
    if (error instanceof WorkHubDeviceError) throw new MeetingError(404, "Meeting device connection not found");
    throw error;
  }
}
async function audit(tx: Tx, ctx: Context, action: string, metadata: Record<string, unknown> = {}) {
  await appendWorkHubAudit({ actorUserId: ctx.session.userId, owner: { type: ctx.meeting.ownerOrgType as "vendor" | "partner", id: ctx.meeting.ownerOrgId }, action, subjectType: "meeting_occurrence", subjectId: ctx.id, source: ctx.source, metadata }, tx);
}
async function companyAuthorization(tx: Tx, ctx: Context) {
  const denied = { authorized: false as const, source: "individual_consent" as const };
  if (ctx.meeting.ownerOrgType !== "vendor" || ctx.session.vendorId !== ctx.meeting.ownerOrgId) return denied;
  // Lock policy and identities through this operation; disabling the policy cannot
  // race authorization of another audio frame. Never insert individual consent.
  const [vendor] = await tx.select({ policy: vendorsTable.callTranscriptionPolicy }).from(vendorsTable).where(eq(vendorsTable.id, ctx.meeting.ownerOrgId)).for("share").limit(1);
  if (!vendor?.policy?.enabled) return denied;
  const ids = ctx.all.filter(p => !p.removedAt).map(p => p.userId);
  if (!ids.length) return denied;
  const members = await tx.select({ userId: userOrgMembershipsTable.userId, sessionVersion: usersTable.sessionVersion, activeMembershipId: usersTable.activeMembershipId })
    .from(userOrgMembershipsTable).innerJoin(usersTable, eq(usersTable.id, userOrgMembershipsTable.userId))
    .where(and(eq(userOrgMembershipsTable.orgType, "vendor"), eq(userOrgMembershipsTable.vendorId, ctx.meeting.ownerOrgId), inArray(userOrgMembershipsTable.userId, ids), isNull(usersTable.suspendedAt))).for("share");
  const actor = members.find(m => m.userId === ctx.session.userId);
  if (!actor || !ctx.session.sv || actor.sessionVersion !== ctx.session.sv || (actor.activeMembershipId !== null && actor.activeMembershipId !== ctx.session.activeMembershipId)) return denied;
  return meetingCompanyPolicyAuthorization({ ownerOrgType: ctx.meeting.ownerOrgType, ownerOrgId: ctx.meeting.ownerOrgId, actorOrgId: ctx.session.vendorId, actorUserId: ctx.session.userId, participantIds: ids, currentMemberIds: members.map(m => m.userId), policy: vendor.policy });
}
async function captureState(tx: Tx, ctx: Context, runtime = ctx.runtime) {
  const company = await companyAuthorization(tx, ctx);
  if (company.authorized) return ctx.occurrence.status === "live" && presentUserIds(runtime).length > 0;
  const policyVersion = effectiveMeetingTranscriptionPolicyVersion(ctx.meeting.policyVersion, transcriptionProvider());
  const accepted = await tx.select().from(consents).where(and(eq(consents.occurrenceId, ctx.id), eq(consents.policyVersion, policyVersion), eq(consents.response, "accepted")));
  return !["ended", "cancelled"].includes(ctx.occurrence.status) && captureAllowed(Boolean(ctx.occurrence.askvInvitedAt), runtime, ctx.all.filter((p) => !p.removedAt).map((p) => p.userId), accepted.map((p) => p.userId));
}
async function participationAccepted(tx: Tx, ctx: Context, lock = false) {
  const company = await companyAuthorization(tx, ctx);
  if (company.authorized) return new Date(company.effectiveAt);
  const authorizationQuery = tx.select().from(participationAuthorizations).where(and(eq(participationAuthorizations.userId, ctx.session.userId), eq(participationAuthorizations.policyVersion, ctx.meeting.policyVersion), isNull(participationAuthorizations.revokedAt))).limit(1);
  const [authorization] = await (lock ? authorizationQuery.for("share") : authorizationQuery);
  if (authorization) return authorization.acceptedAt;
  // Keep already-authorized active meetings compatible while onboarding authorization rolls out.
  const consentQuery = tx.select().from(consents).where(and(eq(consents.occurrenceId, ctx.id), eq(consents.userId, ctx.session.userId), eq(consents.policyVersion, ctx.meeting.policyVersion), eq(consents.response, "accepted"))).limit(1);
  const [meetingConsent] = await (lock ? consentQuery.for("share") : consentQuery);
  return meetingConsent?.respondedAt ?? null;
}
async function activePhoneCall(tx: Tx, ctx: Context) {
  const [call] = await tx.select({ id: calls.id }).from(calls).where(and(
    eq(calls.occurrenceId, ctx.id),
    eq(calls.status, "active"),
    or(eq(calls.callerUserId, ctx.session.userId), eq(calls.recipientUserId, ctx.session.userId)),
  )).limit(1);
  return Boolean(call);
}
async function requireParticipation(tx: Tx, ctx: Context, lock = false) {
  // A phone call is live when it is answered. It does not use the meeting consent step.
  if (await activePhoneCall(tx, ctx)) return new Date();
  const acceptedAt = await participationAccepted(tx, ctx, lock);
  if (!acceptedAt) throw new MeetingError(403, "Accept the work participation authorization to speak or post in this meeting.", "meeting.authorization_required");
  return acceptedAt;
}

async function saveRuntime(tx: Tx, ctx: Context, runtime: MeetingRuntime, extra: Partial<typeof occurrences.$inferInsert> = {}) {
  await tx.update(occurrences).set({ runtime: runtime as Record<string, unknown>, ...extra }).where(eq(occurrences.id, ctx.id));
}
type Handler = (req: Request, res: Response, tx: Tx, ctx: Context) => Promise<unknown>;
function route(handler: Handler, freshActor = false) {
  return async (req: Request, res: Response, next: NextFunction): Promise<Response | void> => {
    try {
      // Respond after commit: a successful HTTP response must mean the write persisted.
      let status = 200;
      const result = await db.transaction(async (tx) => {
        let currentSession;
        if (freshActor) {
          const signed = getSessionFromRequest(req);
          if (!signed?.userId) throw new MeetingError(401, "Authentication required");
          await tx.execute(sql`SELECT id FROM users WHERE id=${signed.userId} FOR SHARE`);
          if (signed.activeMembershipId) await tx.execute(sql`SELECT id FROM user_org_memberships WHERE id=${signed.activeMembershipId} FOR SHARE`);
          try { currentSession = await validateAssistantSession(signed, tx); } catch { throw new MeetingError(403, "Current account cannot post in this meeting"); }
        }
        const ctx = await context(req, tx, currentSession);
        const value = await handler(req, res, tx, ctx);
        status = res.statusCode;
        return value;
      });
      const tasks = committedTasks.get(req) ?? []; committedTasks.delete(req);
      rollbackTasks.delete(req);
      await Promise.allSettled(tasks.map((task) => task()));
      if (!res.headersSent) res.status(status).json(result);
    } catch (error) {
      committedTasks.delete(req);
      const cleanups = rollbackTasks.get(req) ?? []; rollbackTasks.delete(req);
      const cleanupResults = await Promise.allSettled(cleanups.map((task) => task()));
      for (const result of cleanupResults) {
        if (result.status === "rejected") req.log?.error?.({ err: result.reason }, "Meeting rollback cleanup failed");
      }
      if (error instanceof z.ZodError) return sendApiError(res, 400, "work_hub.invalid_operation", "Invalid meeting request");
      if (error instanceof MeetingError || error instanceof MeetingSpeakRequestError) return sendApiError(res, error.status, error.code, error.message);
      if (error instanceof AudioLeaseError) return sendApiError(res, error.code === "meeting.host_muted" || error.code === "audio.in_use" || error.code === "audio.failover_warning" ? 409 : 404, error.code, error.message);
      return next(error);
    }
  };
}

router.post("/:occurrenceId/consent", route(async (req, _res, tx, ctx) => {
  active(ctx);
  const payload = z.object({ policyVersion: z.number().int(), response: z.enum(["accepted", "declined"]) }).parse(req.body);
  const policyVersion = effectiveMeetingTranscriptionPolicyVersion(ctx.meeting.policyVersion, transcriptionProvider());
  if (payload.policyVersion !== policyVersion) throw new MeetingError(409, "Please review the latest transcription notice");
  const [consent] = await tx.insert(consents).values({ occurrenceId: ctx.id, userId: ctx.session.userId, ...payload }).onConflictDoUpdate({ target: [consents.occurrenceId, consents.userId, consents.policyVersion], set: { response: payload.response, respondedAt: new Date() } }).returning();
  if (payload.response === "accepted") {
    const authorization = acceptParticipationAuthorization({ userId: ctx.session.userId, policyVersion, source: "in_meeting" });
    await tx.insert(participationAuthorizations).values({ userId: authorization.userId, policyVersion: authorization.policyVersion, source: authorization.source, acceptedAt: authorization.acceptedAt, revokedAt: null }).onConflictDoUpdate({ target: [participationAuthorizations.userId, participationAuthorizations.policyVersion], set: { source: authorization.source, acceptedAt: authorization.acceptedAt, revokedAt: null } });
  }
  if (payload.response === "declined") await tx.update(occurrences).set({ recordingState: "off", transcriptState: "off" }).where(eq(occurrences.id, ctx.id));
  if (payload.response === "declined") afterCommit(req, () => closeAllAssemblyAIStreams(ctx.id));
  await audit(tx, ctx, "meeting.consent", { response: payload.response, policyVersion: payload.policyVersion });
  return { ...consent, ...participationState({ authorizationAcceptedAt: payload.response === "accepted" ? consent.respondedAt : null }), rejoinRequired: false };
}));

router.post("/:occurrenceId/video", route(async (_req, _res, tx, ctx) => {
  active(ctx);
  await requireParticipation(tx, ctx);
  if (!presentUserIds(ctx.runtime).includes(ctx.session.userId)) throw new MeetingError(403, "Join this meeting before connecting video");
  try { return await liveKitMeetingVideoToken(ctx.session.userId, ctx.id); }
  catch (error) {
    if (error instanceof Error && error.message === "livekit.unconfigured") throw new MeetingError(503, "Meeting video is not configured");
    throw error;
  }
}));

router.post("/:occurrenceId/join", route(async (req, _res, tx, ctx) => {
  active(ctx);
  if (!meetingHasSeat(ctx.runtime, ctx.session.userId)) {
    throw new MeetingError(409, "This meeting has reached its 18-person limit. Try again when someone leaves.", "meeting.full");
  }
  const connection = await meetingConnection(req, ctx);
  const { audioStandby } = z.object({ audioStandby: z.boolean().optional() }).parse(req.body ?? {});
  const now = Date.now();
  const onPhone = await activePhoneCall(tx, ctx);
  const company = await companyAuthorization(tx, ctx);
  const authorizationAcceptedAt = onPhone ? new Date() : company.authorized ? new Date(company.effectiveAt) : await participationAccepted(tx, ctx);
  if (!authorizationAcceptedAt) {
    const participation = participationState({ authorizationAcceptedAt: null });
    return { roomId: null, userId: ctx.session.userId, deviceId: connection.deviceId, connectionId: connection.connectionId, startedAt: ctx.runtime.startedAt ?? null, participants: [ctx.participant], peerConnections: [], recordingAllowed: false, policyVersion: ctx.meeting.policyVersion, consentAccepted: false, participationMode: participation.mode, authorizationRequired: true, transcription: false, iceServers: [] };
  }
  const [attending] = await tx.select().from(attendance).where(and(eq(attendance.occurrenceId, ctx.id), eq(attendance.userId, ctx.session.userId), isNull(attendance.leftAt))).limit(1);
  const joinedAt = attending ? aggregateUserPresence(ctx.runtime, ctx.session.userId, now)?.joinedAt ?? attending.joinedAt.getTime() : now;
  const currentAudioDevice = meetingAudioPeerConnections(ctx.runtime, "", new Map()).find(device => device.userId === ctx.session.userId)?.deviceId;
  const cleanRuntime = {
    ...(attending ? ctx.runtime : { ...ctx.runtime, signals: (ctx.runtime.signals ?? []).filter((s) => s.fromUserId !== ctx.session.userId && s.toUserId !== ctx.session.userId) }),
    admittedUserIds: meetingAdmittedUserIds(ctx.runtime).filter((userId) => userId !== ctx.session.userId),
    preferredAudioDevices: { ...ctx.runtime.preferredAudioDevices, [ctx.session.userId]: currentAudioDevice ?? connection.deviceId },
  };
  const runtime = upsertDevicePresence({ ...cleanRuntime, startedAt: ctx.runtime.startedAt ?? new Date(now).toISOString() }, { userId: ctx.session.userId, deviceId: connection.deviceId, connectionId: connection.connectionId, seenAt: now, joinedAt, speaking: false, ...(audioStandby ? { audioStandby } : {}) });
  if (!attending) {
    await tx.insert(attendance).values({ occurrenceId: ctx.id, userId: ctx.session.userId });
    if (company.authorized) await audit(tx, ctx, "meeting.company_policy_participation", { ...company, disclosure: "persistent", individualConsentRecorded: false });
    if (!company.authorized) await tx.insert(consents).values({ occurrenceId: ctx.id, userId: ctx.session.userId, policyVersion: ctx.meeting.policyVersion, response: authorizationAcceptedAt ? "accepted" : "declined" }).onConflictDoUpdate({ target: [consents.occurrenceId, consents.userId, consents.policyVersion], set: authorizationAcceptedAt ? { response: "accepted", respondedAt: new Date(now) } : { respondedAt: new Date(now) } });
  }
  const roomId = ctx.occurrence.providerRoomId ?? `vndrly-${ctx.id}`;
  await saveRuntime(tx, ctx, runtime, { providerRoomId: roomId, status: "live", ...(!attending ? { recordingState: "off", transcriptState: "off" } : {}) });
  const [consent] = await tx.select().from(consents).where(and(eq(consents.occurrenceId, ctx.id), eq(consents.userId, ctx.session.userId), eq(consents.policyVersion, ctx.meeting.policyVersion)));
  if (!attending) afterCommit(req, () => closeAllAssemblyAIStreams(ctx.id));
  const legacyIceServers = audioIceServers(process.env, ctx.session.userId);
  const joinConnections = Object.values(meetingDeviceConnections(runtime));
  const activeAudioRows = new Set(joinConnections.map(value => value.userId)).size < joinConnections.length
    ? await tx.select({ userId: audioLeases.userId, deviceId: audioLeases.deviceId }).from(audioLeases).where(and(eq(audioLeases.occurrenceId, ctx.id), eq(audioLeases.state, "active"), gt(audioLeases.expiresAt, new Date())))
    : [];
  const peerConnections = meetingAudioPeerConnections(runtime, connection.connectionId, new Map(activeAudioRows.map(value => [value.userId, value.deviceId]))).filter(value => value.userId !== ctx.session.userId).map(value => ({ userId: value.userId, deviceId: value.deviceId, connectionId: value.connectionId }));
  const participation = onPhone || company.authorized ? participationState({ authorizationAcceptedAt: new Date() }) : participationState({ authorizationAcceptedAt: consent?.response === "accepted" ? consent.respondedAt : null });
  return { roomId, userId: ctx.session.userId, deviceId: connection.deviceId, connectionId: connection.connectionId, startedAt: runtime.startedAt, participants: ctx.all.filter((p) => !p.removedAt && (p.userId === ctx.session.userId || presentUserIds(runtime).includes(p.userId))), peerConnections: participation.audioAllowed ? peerConnections : [], recordingAllowed: ctx.meeting.recordingAllowed, policyVersion: ctx.meeting.policyVersion, consentAccepted: consent?.response === "accepted", transcriptionAuthorization: company, participationMode: participation.mode, authorizationRequired: participation.mode === "view_only", transcription: await captureState(tx, ctx, runtime), iceServers: legacyIceServers.length ? legacyIceServers : resolveVndrlyIceServers() };
}));

async function saveDeviceDeparture(req: Request, tx: Tx, ctx: Context, runtime: MeetingRuntime) {
  const userStillPresent = presentUserIds(runtime).includes(ctx.session.userId);
  await saveRuntime(tx, ctx, runtime, userStillPresent ? {} : { recordingState: "off", transcriptState: "off" });
  if (!userStillPresent) {
    await tx.update(attendance).set({ leftAt: new Date() }).where(and(eq(attendance.occurrenceId, ctx.id), eq(attendance.userId, ctx.session.userId), isNull(attendance.leftAt)));
    await tx.update(participants).set({ muted: true, handRaisedAt: null }).where(eq(participants.id, ctx.participant.id));
    afterCommit(req, () => closeAllAssemblyAIStreams(ctx.id));
  }
  return { left: true, userStillPresent };
}

router.post("/:occurrenceId/leave", route(async (req, _res, tx, ctx) => {
  const connection = await meetingConnection(req, ctx);
  return saveDeviceDeparture(req, tx, ctx, removeDevicePresence(ctx.runtime, connection.connectionId));
}));

router.post("/:occurrenceId/presence", route(async (req, _res, tx, ctx) => {
  active(ctx);
  const connection = await meetingConnection(req, ctx);
  const current = meetingDeviceConnections(ctx.runtime)[connection.connectionId];
  if (!current || current.userId !== ctx.session.userId) throw new MeetingError(409, "Join the meeting first");
  const payload = z.object({ muted: z.boolean().optional(), handRaised: z.boolean().optional(), speaking: z.boolean().default(false), deviceId: z.string().optional(), connectionId: z.string().optional() }).parse(req.body);
  if (payload.muted === false || payload.speaking) await requireParticipation(tx, ctx);
  if (ctx.participant.hostMutedAt && payload.muted === false) throw new MeetingError(409, "Muted by the meeting host. Request to speak instead.");
  const muted = ctx.participant.hostMutedAt ? true : payload.muted ?? ctx.participant.muted;
  await tx.update(participants).set({ muted, ...(payload.handRaised === undefined ? {} : { handRaisedAt: payload.handRaised ? new Date() : null }) }).where(eq(participants.id, ctx.participant.id));
  const runtime = upsertDevicePresence(ctx.runtime, { ...current, seenAt: Date.now(), speaking: !muted && payload.speaking });
  await saveRuntime(tx, ctx, runtime);
  if (payload.muted !== undefined && payload.muted !== ctx.participant.muted) afterCommit(req, () => closeAllAssemblyAIStreams(ctx.id));
  return { transcription: await captureState(tx, ctx, runtime), hostMutedAt: ctx.participant.hostMutedAt, hostMuteGeneration: ctx.participant.hostMuteGeneration };
}));

router.post("/:occurrenceId/signal", route(async (req, _res, tx, ctx) => {
  active(ctx);
  await requireParticipation(tx, ctx);
  const connection = await meetingConnection(req, ctx);
  const payload = z.object({ toUserId: z.number().int().positive(), toDeviceId: z.string().max(64).optional(), kind: z.enum(["offer", "answer", "ice"]), payload: z.unknown(), deviceId: z.string().optional(), connectionId: z.string().optional() }).parse(req.body);
  const present = presentUserIds(ctx.runtime);
  if (!present.includes(ctx.session.userId) || !present.includes(payload.toUserId) || !ctx.all.some((p) => p.userId === payload.toUserId && !p.removedAt)) throw new MeetingError(409, "Participant is no longer connected");
  if (!connection.legacy && !payload.toDeviceId) throw new MeetingError(400, "A destination device is required");
  if (payload.toDeviceId) {
    const target = meetingDeviceConnections(ctx.runtime)[payload.toDeviceId];
    if (!target || target.userId !== payload.toUserId) throw new MeetingError(409, "Participant device is no longer connected");
  }
  if (JSON.stringify(payload.payload ?? null).length > 64_000) throw new MeetingError(413, "Audio signal too large");
  let runtime: MeetingRuntime;
  try {
    runtime = appendMeetingSignal(ctx.runtime, { toUserId: payload.toUserId, toDeviceId: payload.toDeviceId, kind: payload.kind, payload: payload.payload, fromUserId: ctx.session.userId, fromDeviceId: connection.legacy ? undefined : connection.connectionId });
  } catch (error) {
    if (error instanceof MeetingSignalCapacityError) throw new MeetingError(429, "Audio signaling is busy");
    throw error;
  }
  await saveRuntime(tx, ctx, runtime);
  return { sequence: runtime.sequence };
}));

router.get("/:occurrenceId/audio-state", route(async (_req, _res, tx, ctx) => {
  if (["ended", "cancelled"].includes(ctx.occurrence.status)) return { presentUserIds: [], recordingState: "off" };
  // Shipped clients use this poll as their heartbeat and send presence only
  // when toggling controls. A late poll must not undo an explicit leave.
  const connection = await meetingConnection(_req, ctx, "query");
  const presence = meetingDeviceConnections(ctx.runtime)[connection.connectionId];
  const runtime = presence ? upsertDevicePresence(ctx.runtime, { ...presence, seenAt: Date.now() }) : ctx.runtime;
  if (presence) await saveRuntime(tx, ctx, runtime);
  const deviceActor = meetingDeviceActor(ctx);
  const audioOwnership = await audioLeaseService.state(ctx.id, ctx.session.userId);
  const automaticBackupDeviceId = deviceActor && audioOwnership && !audioOwnership.active && !ctx.participant.muted && !ctx.participant.hostMutedAt
    ? (await rankedAudioBackup(runtime, deviceActor, audioOwnership.deviceId))?.deviceId ?? null
    : null;
  const stateConnections = Object.values(meetingDeviceConnections(runtime));
  const activeAudioRows = new Set(stateConnections.map(value => value.userId)).size < stateConnections.length
    ? await tx.select({ userId: audioLeases.userId, deviceId: audioLeases.deviceId }).from(audioLeases).where(and(eq(audioLeases.occurrenceId, ctx.id), eq(audioLeases.state, "active"), gt(audioLeases.expiresAt, new Date())))
    : [];
  const owners = new Map(activeAudioRows.map(value => [value.userId, value.deviceId]));
  const mediaConnections = meetingAudioPeerConnections(runtime, "", owners);
  const activeHere = connection.legacy || mediaConnections.some(device => device.connectionId === connection.connectionId);
  const peerConnections = activeHere ? mediaConnections.filter(value => value.userId !== ctx.session.userId)
    .map(value => ({ userId: value.userId, deviceId: value.deviceId, connectionId: value.connectionId })) : [];
  const transcriptionAuthorization = await companyAuthorization(tx, ctx);
  return { transcriptionAuthorization, transcription: await captureState(tx, ctx, runtime), presentUserIds: presentUserIds(runtime).filter((id) => ctx.all.some((p) => p.userId === id && !p.removedAt)), connectionPresent: Boolean(presence), peerConnections, recordingState: ctx.occurrence.recordingState ?? "off", audioOwnership, automaticBackupDeviceId };
}));

function requireModernAudioConnection(connection: Awaited<ReturnType<typeof meetingConnection>>) {
  if (connection.legacy) throw new MeetingError(409, "Register this device before moving meeting audio");
  return connection;
}
function leaseActor(ctx: Context, deviceId: string) {
  return { occurrenceId: ctx.id, userId: ctx.session.userId, deviceId, hostMuted: Boolean(ctx.participant.hostMutedAt) };
}

async function rankedAudioBackup(runtime: MeetingRuntime, actor: DeviceActor, sourceDeviceId: string) {
  const readyConnections = new Map(devicePresenceForUser(runtime, actor.userId)
    .filter(device => !device.audioStandby && device.deviceId !== sourceDeviceId)
    .map(device => [device.connectionId, device.deviceId]));
  if (!readyConnections.size) return null;
  const [devices, preferences] = await Promise.all([deviceCoordinator.eligibleAudioDevices(actor), getDevicePreferences(actor)]);
  return selectFailoverCandidate(devices.flatMap(({ device, connection }) => readyConnections.get(connection.connectionId) === device.id
    ? [{ deviceId: device.id, connectionId: connection.connectionId, seenAt: connection.seenAt.getTime(), microphonePermission: connection.microphonePermission }]
    : []), preferences);
}

router.post("/:occurrenceId/audio-disconnect", route(async (req, _res, tx, ctx) => {
  active(ctx);
  const connection = requireModernAudioConnection(await meetingConnection(req, ctx));
  const { lease } = z.object({ lease: z.object({ token: z.string().min(32).max(256), generation: z.number().int().positive() }).optional() }).parse(req.body);
  const source = meetingDeviceConnections(ctx.runtime)[connection.connectionId];
  if (!source) return { disconnected: true };
  const service = audioLeaseServiceInTransaction(tx);
  const current = await service.state(ctx.id, ctx.session.userId);
  const owners = current?.active ? new Map([[ctx.session.userId, current.deviceId]]) : new Map<number, string>();
  const selected = meetingAudioPeerConnections(ctx.runtime, "", owners).find(device => device.userId === ctx.session.userId);
  if ((current?.active && current.deviceId !== connection.deviceId) || selected?.connectionId !== source.connectionId
      || source.userId !== ctx.session.userId || source.deviceId !== connection.deviceId) {
    throw new MeetingError(409, "Audio is active on another device.");
  }

  const runtime = removeDevicePresence(ctx.runtime, connection.connectionId);
  const backup = await rankedAudioBackup(runtime, connection.actor, connection.deviceId);
  if (current?.active && current.deviceId === connection.deviceId) {
    if (lease) await service.release(leaseActor(ctx, connection.deviceId), lease.token, lease.generation);
    else if (ctx.participant.muted || ctx.participant.hostMutedAt) await service.fence(ctx.id, ctx.session.userId);
    else throw new MeetingError(409, "Audio ownership changed. Try again.");
  }
  if (backup) {
    const preferredAudioDevices = { ...runtime.preferredAudioDevices, [ctx.session.userId]: backup.deviceId };
    await saveDeviceDeparture(req, tx, ctx, { ...runtime, preferredAudioDevices });
  } else {
    const departure = await saveDeviceDeparture(req, tx, ctx, runtime);
    if (departure.userStillPresent && !ctx.participant.muted) {
      await tx.update(participants).set({ muted: true }).where(eq(participants.id, ctx.participant.id));
    }
  }
  return { disconnected: true, backupDeviceId: backup?.deviceId ?? null };
}));

router.post("/:occurrenceId/audio-lease", route(async (req, _res, _tx, ctx) => {
  active(ctx);
  await requireParticipation(_tx, ctx);
  const connection = await meetingConnection(req, ctx);
  const lease = await audioLeaseServiceInTransaction(_tx).acquire(leaseActor(ctx, connection.deviceId));
  afterCommit(req, () => deviceCoordinator.publishUserEvent({ userId: ctx.session.userId, owner: { type: ctx.meeting.ownerOrgType as "vendor" | "partner", id: ctx.meeting.ownerOrgId } }, { eventType: "work_hub.meeting.audio_owner_changed", payload: { context: { kind: "meeting", id: ctx.id }, occurrenceId: ctx.id, deviceId: connection.deviceId, generation: lease.generation } }));
  return lease;
}));

router.put("/:occurrenceId/audio-lease", route(async (req, _res, _tx, ctx) => {
  active(ctx);
  await requireParticipation(_tx, ctx);
  const connection = requireModernAudioConnection(await meetingConnection(req, ctx));
  const payload = z.object({ token: z.string().min(32).max(256), generation: z.number().int().positive(), deviceId: z.string().optional(), connectionId: z.string().optional() }).parse(req.body);
  return audioLeaseServiceInTransaction(_tx).renew(leaseActor(ctx, connection.deviceId), payload.token, payload.generation);
}));

router.delete("/:occurrenceId/audio-lease", route(async (req, _res, _tx, ctx) => {
  const connection = requireModernAudioConnection(await meetingConnection(req, ctx));
  const payload = z.object({ token: z.string().min(32).max(256), generation: z.number().int().positive(), deviceId: z.string().optional(), connectionId: z.string().optional() }).parse(req.body);
  return audioLeaseServiceInTransaction(_tx).release(leaseActor(ctx, connection.deviceId), payload.token, payload.generation);
}));

router.post("/:occurrenceId/audio-handoff", route(async (req, _res, _tx, ctx) => {
  active(ctx);
  const connection = requireModernAudioConnection(await meetingConnection(req, ctx));
  const payload = z.object({ token: z.string().min(32).max(256), destinationDeviceId: z.string().uuid(), deviceId: z.string().optional(), connectionId: z.string().optional() }).parse(req.body);
  const actor = { userId: ctx.session.userId, owner: { type: ctx.meeting.ownerOrgType as "vendor" | "partner", id: ctx.meeting.ownerOrgId } };
  const eligible = await deviceCoordinator.eligibleAudioDevices(actor);
  if (!eligible.some(({ device }) => device.id === payload.destinationDeviceId)) throw new MeetingError(404, "Destination audio device not found");
  const offer = await audioLeaseServiceInTransaction(_tx).offerHandoff(leaseActor(ctx, connection.deviceId), payload.token, payload.destinationDeviceId);
  afterCommit(req, () => deviceCoordinator.publishUserEvent(actor, { eventType: "work_hub.meeting.audio_handoff_offered", payload: { context: { kind: "meeting", id: ctx.id }, occurrenceId: ctx.id, sourceDeviceId: connection.deviceId, destinationDeviceId: payload.destinationDeviceId, offerToken: offer.offerToken, expiresAt: offer.expiresAt.toISOString() } }));
  return { destinationDeviceId: offer.destinationDeviceId, expiresAt: offer.expiresAt };
}));

router.post("/:occurrenceId/audio-handoff/request", route(async (req, _res, _tx, ctx) => {
  active(ctx);
  const connection = requireModernAudioConnection(await meetingConnection(req, ctx));
  const actor = { userId: ctx.session.userId, owner: { type: ctx.meeting.ownerOrgType as "vendor" | "partner", id: ctx.meeting.ownerOrgId } };
  const eligible = await deviceCoordinator.eligibleAudioDevices(actor);
  if (!eligible.some(({ device, connection: value }) => device.id === connection.deviceId && value.connectionId === connection.connectionId)) throw new MeetingError(404, "Destination audio device not found");
  const offer = await audioLeaseServiceInTransaction(_tx).requestHandoff(leaseActor(ctx, connection.deviceId));
  afterCommit(req, () => deviceCoordinator.publishUserEvent(actor, { eventType: "work_hub.meeting.audio_handoff_offered", payload: { context: { kind: "meeting", id: ctx.id }, occurrenceId: ctx.id, destinationDeviceId: connection.deviceId, expiresAt: offer.expiresAt.toISOString() } }));
  return offer;
}));

router.post("/:occurrenceId/audio-handoff/accept", route(async (req, _res, _tx, ctx) => {
  active(ctx);
  await requireParticipation(_tx, ctx);
  const connection = requireModernAudioConnection(await meetingConnection(req, ctx));
  const payload = z.object({ offerToken: z.string().min(32).max(256).optional(), deviceId: z.string().optional(), connectionId: z.string().optional() }).parse(req.body);
  const lease = await audioLeaseServiceInTransaction(_tx).acceptHandoff(leaseActor(ctx, connection.deviceId), payload.offerToken);
  afterCommit(req, () => recordSuccessfulHandoff({ userId: ctx.session.userId, owner: { type: ctx.meeting.ownerOrgType as "vendor" | "partner", id: ctx.meeting.ownerOrgId } }, connection.deviceId));
  afterCommit(req, () => deviceCoordinator.publishUserEvent({ userId: ctx.session.userId, owner: { type: ctx.meeting.ownerOrgType as "vendor" | "partner", id: ctx.meeting.ownerOrgId } }, { eventType: "work_hub.meeting.audio_owner_changed", payload: { context: { kind: "meeting", id: ctx.id }, occurrenceId: ctx.id, deviceId: connection.deviceId, generation: lease.generation } }));
  return lease;
}));

router.post("/:occurrenceId/audio-takeover", route(async (req, _res, tx, ctx) => {
  active(ctx);
  await requireParticipation(tx, ctx);
  const { sourceDeviceId } = z.object({ sourceDeviceId: z.string().uuid() }).parse(req.body);
  const destination = requireModernAudioConnection(await meetingConnection(req, ctx));
  const joined = devicePresenceForUser(ctx.runtime, ctx.session.userId);
  const receiving = joined.find(device => device.connectionId === destination.connectionId && device.deviceId === destination.deviceId);
  if (!receiving || receiving.deviceId === sourceDeviceId || !joined.some(device => !device.audioStandby && device.deviceId === sourceDeviceId)) {
    throw new MeetingError(409, "The previous audio device changed. Refresh and try again.");
  }
  if (destination.microphonePermission !== "granted") throw new MeetingError(409, "Allow microphone access on this device before taking over.");

  const service = audioLeaseServiceInTransaction(tx);
  const current = await service.state(ctx.id, ctx.session.userId);
  if (current?.active && current.deviceId !== sourceDeviceId) {
    throw new MeetingError(409, "The previous audio device changed. Refresh and try again.");
  }
  const muted = !current?.active || ctx.participant.muted || Boolean(ctx.participant.hostMutedAt);
  const actor = leaseActor(ctx, destination.deviceId);
  if (!muted) await service.requestHandoff(actor);
  const lease = muted ? null : await service.acceptHandoff(actor);
  if (muted && current) await service.fence(ctx.id, ctx.session.userId);

  // Move the media connection while preserving the user's attendance and room.
  const runtime = upsertDevicePresence({
    ...removeUserPresence(ctx.runtime, ctx.session.userId),
    preferredAudioDevices: { ...ctx.runtime.preferredAudioDevices, [ctx.session.userId]: destination.deviceId },
  }, { ...receiving, audioStandby: false, seenAt: Date.now(), speaking: false });
  await saveRuntime(tx, ctx, runtime);
  if (ctx.participant.muted !== muted) await tx.update(participants).set({ muted }).where(eq(participants.id, ctx.participant.id));
  afterCommit(req, () => recordSuccessfulHandoff(destination.actor, destination.deviceId));
  afterCommit(req, () => deviceCoordinator.publishUserEvent(destination.actor, {
    eventType: "work_hub.meeting.audio_owner_changed",
    payload: { context: { kind: "meeting", id: ctx.id }, occurrenceId: ctx.id, deviceId: destination.deviceId, generation: lease?.generation ?? null },
  }));
  return { muted, lease };
}));

router.post("/:occurrenceId/audio-failover/prepare", route(async (req, _res, _tx, ctx) => {
  active(ctx);
  await requireParticipation(_tx, ctx);
  const connection = requireModernAudioConnection(await meetingConnection(req, ctx));
  const payload = z.object({ expectedGeneration: z.number().int().positive(), deviceId: z.string().optional(), connectionId: z.string().optional() }).parse(req.body);
  const current = await audioLeaseService.state(ctx.id, ctx.session.userId);
  const candidate = current && !ctx.participant.muted && !ctx.participant.hostMutedAt
    ? await rankedAudioBackup(ctx.runtime, connection.actor, current.deviceId) : null;
  if (!candidate || candidate.deviceId !== connection.deviceId || candidate.connectionId !== connection.connectionId) throw new MeetingError(404, "Backup audio device not found");
  return audioLeaseServiceInTransaction(_tx).prepareFailover(leaseActor(ctx, connection.deviceId), payload.expectedGeneration);
}));

router.post("/:occurrenceId/audio-failover/cancel", route(async (req, _res, _tx, ctx) => {
  const connection = requireModernAudioConnection(await meetingConnection(req, ctx));
  const payload = z.object({ expectedGeneration: z.number().int().positive(), deviceId: z.string().optional(), connectionId: z.string().optional() }).parse(req.body);
  return audioLeaseServiceInTransaction(_tx).cancelFailover(leaseActor(ctx, connection.deviceId), payload.expectedGeneration);
}));

router.post("/:occurrenceId/audio-handoff/decline", route(async (req, _res, _tx, ctx) => {
  const connection = requireModernAudioConnection(await meetingConnection(req, ctx));
  const result = await audioLeaseServiceInTransaction(_tx).declineHandoff(leaseActor(ctx, connection.deviceId));
  afterCommit(req, () => deviceCoordinator.publishUserEvent({ userId: ctx.session.userId, owner: { type: ctx.meeting.ownerOrgType as "vendor" | "partner", id: ctx.meeting.ownerOrgId } }, { eventType: "work_hub.meeting.audio_handoff_declined", payload: { context: { kind: "meeting", id: ctx.id }, occurrenceId: ctx.id, destinationDeviceId: connection.deviceId } }));
  return result;
}));

router.post("/:occurrenceId/audio-failover/activate", route(async (req, _res, _tx, ctx) => {
  active(ctx);
  await requireParticipation(_tx, ctx);
  const connection = requireModernAudioConnection(await meetingConnection(req, ctx));
  const payload = z.object({ expectedGeneration: z.number().int().positive(), deviceId: z.string().optional(), connectionId: z.string().optional() }).parse(req.body);
  const current = await audioLeaseService.state(ctx.id, ctx.session.userId);
  const candidate = current && !ctx.participant.muted && !ctx.participant.hostMutedAt
    ? await rankedAudioBackup(ctx.runtime, connection.actor, current.deviceId) : null;
  if (!candidate || candidate.deviceId !== connection.deviceId || candidate.connectionId !== connection.connectionId) throw new MeetingError(404, "Backup audio device not found");
  const lease = await audioLeaseServiceInTransaction(_tx).activateFailover(leaseActor(ctx, connection.deviceId), payload.expectedGeneration);
  await saveRuntime(_tx, ctx, { ...ctx.runtime, preferredAudioDevices: { ...ctx.runtime.preferredAudioDevices, [ctx.session.userId]: connection.deviceId } });
  afterCommit(req, () => deviceCoordinator.publishUserEvent(connection.actor, { eventType: "work_hub.meeting.audio_owner_changed", payload: { context: { kind: "meeting", id: ctx.id }, occurrenceId: ctx.id, deviceId: connection.deviceId, generation: lease.generation, automaticFailover: true } }));
  return lease;
}));

router.get("/:occurrenceId/signals", route(async (req, _res, _tx, ctx) => {
  active(ctx);
  const connection = await meetingConnection(req, ctx, "query");
  const after = z.coerce.number().int().nonnegative().parse(req.query.after ?? req.query.since ?? 0);
  const signals = connection.legacy ? signalsForParticipant(ctx.runtime, ctx.session.userId, after) : signalsForConnection(ctx.runtime, connection.connectionId, after, ctx.session.userId);
  return req.query.after === undefined && req.query.since !== undefined ? signals : { sequence: ctx.runtime.sequence ?? 0, signals };
}));

/** Actor locks precede the occurrence lock; first effect and receipt replay share current authority. */
async function invitationCommand(req: Request, readOnly: boolean) {
  const rawSession = getSessionFromRequest(req);
  if (!rawSession?.userId)
    throw new MeetingError(401, "Authentication required");
  const command = MeetingAssistantInvitationInputSchema.parse(
    readOnly
      ? {
          operationId: req.params.operationId,
          expectedVersion: Number(req.query.expectedVersion),
          invited:
            req.query.invited === "true"
              ? true
              : req.query.invited === "false"
                ? false
                : undefined,
        }
      : req.body,
  );
  return db.transaction(async (tx) => {
    await tx
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.id, rawSession.userId!))
      .for("share");
    if (rawSession.activeMembershipId)
      await tx
        .select({ id: userOrgMembershipsTable.id })
        .from(userOrgMembershipsTable)
        .where(eq(userOrgMembershipsTable.id, rawSession.activeMembershipId))
        .for("share");
    let session;
    try {
      session = await validateAssistantSession(rawSession, tx);
    } catch {
      throw new MeetingError(
        403,
        "Your current account can no longer manage this meeting",
      );
    }
    const ctx = await context(req, tx);
    active(ctx);
    host(ctx);
    if (
      !sessionCanSeeOwner(
        session,
        ctx.meeting.ownerOrgType,
        ctx.meeting.ownerOrgId,
      )
    )
      throw new MeetingError(
        403,
        "Meeting is outside the current organization",
      );
    const actor = {
      userId: session.userId!,
      actorMembershipId: session.activeMembershipId ?? null,
      actorSessionVersion: session.sv!,
      ownerOrgType: ctx.meeting.ownerOrgType as "vendor" | "partner",
      ownerOrgId: ctx.meeting.ownerOrgId,
    };
    return applyMeetingInvitation(
      ctx.id,
      actor,
      command,
      {
        authorize: async () => {
          active(ctx);
          host(ctx);
        },
        prior: async (operationId) => {
          const [row] = await tx
            .select()
            .from(workHubClientOperationsTable)
            .where(
              and(
                eq(workHubClientOperationsTable.userId, actor.userId),
                eq(workHubClientOperationsTable.commandKind, "meeting.askv"),
                eq(workHubClientOperationsTable.operationId, operationId),
              ),
            )
            .limit(1);
          if (!row) return null;
          if (
            !row.appliedAt ||
            !row.resultJson ||
            row.ownerOrgType !== actor.ownerOrgType ||
            row.ownerOrgId !== actor.ownerOrgId
          )
            throw new MeetingError(409, "Invalid saved invitation operation");
          return row.resultJson;
        },
        state: () => ({
          runtime: ctx.occurrence.runtime ?? {},
          invited: Boolean(ctx.occurrence.askvInvitedAt),
        }),
        now: () => new Date(),
        save: async (receipt, runtime) => {
          await tx
            .update(occurrences)
            .set({
              runtime,
              ...(receipt.changed
                ? {
                    askvInvitedAt: receipt.invited
                      ? new Date(receipt.recordedAt)
                      : null,
                    askvInvitedById: receipt.invited ? actor.userId : null,
                    transcriptState: receipt.invited
                      ? "waiting_for_consent"
                      : "paused",
                  }
                : {}),
            })
            .where(eq(occurrences.id, ctx.id));
          if (receipt.changed)
            await tx
              .insert(chat)
              .values({
                occurrenceId: ctx.id,
                userId: actor.userId,
                messageType: "system",
                body: receipt.invited
                  ? "Ask V was invited. Transcription starts when everyone present accepts the notice. Ask V stays silent unless addressed."
                  : "Ask V was removed. Transcription is paused.",
              });
          await appendWorkHubAudit(
            {
              actorUserId: actor.userId,
              owner: { type: actor.ownerOrgType, id: actor.ownerOrgId },
              action: receipt.invited
                ? "meeting.askv_invited"
                : "meeting.askv_removed",
              subjectType: "meeting_occurrence",
              subjectId: ctx.id,
              source: clientSource(req),
              operationId: command.operationId,
              priorVersion: command.expectedVersion,
              newVersion: receipt.version,
              metadata: {
                invited: receipt.invited,
                changed: receipt.changed,
                consentAccepted: false,
                deviceCaptureStarted: false,
              },
            },
            tx,
          );
          await tx
            .insert(workHubClientOperationsTable)
            .values({
              userId: actor.userId,
              ownerOrgType: actor.ownerOrgType,
              ownerOrgId: actor.ownerOrgId,
              commandKind: "meeting.askv",
              operationId: command.operationId,
              appliedAt: new Date(receipt.recordedAt),
              resultJson: receipt,
            });
          if (receipt.changed && !receipt.invited)
            afterCommit(req, () => closeAllAssemblyAIStreams(ctx.id));
        },
      },
      readOnly,
    );
  });
}
function invitationRoute(readOnly: boolean) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const receipt = await invitationCommand(req, readOnly);
      const tasks = committedTasks.get(req) ?? [];
      committedTasks.delete(req);
      await Promise.allSettled(tasks.map((task) => task()));
      res.json(readOnly ? { receipt } : receipt);
    } catch (error) {
      committedTasks.delete(req);
      if (error instanceof z.ZodError)
        return sendApiError(
          res,
          400,
          "work_hub.invalid_operation",
          "Review an exact invitation request",
        );
      if (
        error instanceof MeetingError ||
        error instanceof MeetingInvitationError
      )
        return sendApiError(
          res,
          error.status,
          "work_hub.meeting",
          error.message,
        );
      return next(error);
    }
  };
}
router.post("/:occurrenceId/askv", invitationRoute(false));
router.get(
  "/:occurrenceId/askv/operations/:operationId",
  invitationRoute(true),
);
const nativeAudioLimit = 4 * 1024 * 1024;
const nativeAudioPayload = z.object({
  audioBase64: z.string().min(1).regex(/^[A-Za-z0-9+/]*={0,2}$/),
  mimeType: z.enum(["audio/webm", "audio/webm;codecs=opus", "audio/ogg", "audio/ogg;codecs=opus", "audio/mp4", "audio/wav", "audio/x-wav"]),
});
type CaptureBudget = { startedAt: number; count: number; active: number };
const nativeCaptureBudgets = new Map<string, CaptureBudget>();
function admitNativeCapture(meetingId: string, userId: number) {
  const now = Date.now();
  for (const [key, value] of nativeCaptureBudgets) if (!value.active && now - value.startedAt >= 60_000) nativeCaptureBudgets.delete(key);
  const keys = [`meeting:${meetingId}`, `participant:${meetingId}:${userId}`];
  if (nativeCaptureBudgets.size + keys.filter((key) => !nativeCaptureBudgets.has(key)).length > 2_000) throw new MeetingError(503, "Native transcription is busy. Please try again shortly.");
  const [meeting, participant] = keys.map((key) => {
    const value = nativeCaptureBudgets.get(key) ?? { startedAt: now, count: 0, active: 0 };
    if (now - value.startedAt >= 60_000) { value.startedAt = now; value.count = 0; }
    nativeCaptureBudgets.set(key, value);
    return value;
  });
  if (participant.active || participant.count >= 12 || meeting.count >= 60) throw new MeetingError(429, "Native transcription is receiving too much audio. Please wait before trying again.");
  meeting.count++; participant.count++; meeting.active++; participant.active++;
  return () => { meeting.active--; participant.active--; };
}
async function requireMeetingCapture(req: Request, tx: Tx) {
  const ctx = await context(req, tx);
  active(ctx);
  const connection = await meetingConnection(req, ctx);
  const authorization = z.object({ token: z.string().min(32).max(256), generation: z.number().int().positive() }).safeParse(req.body);
  if (connection.legacy && !authorization.success) {
    // One-release compatibility bridge for the currently installed client.
    // It is allowed only while this participant has no modern endpoint and no
    // active server lease, so a legacy capture can never compete with the new
    // multi-device ownership contract.
    const hasModernEndpoint = Object.values(meetingDeviceConnections(ctx.runtime)).some(value => value.userId === ctx.session.userId && !value.connectionId.startsWith("legacy:") && Date.now() - value.seenAt < 30_000);
    const currentLease = await audioLeaseService.state(ctx.id, ctx.session.userId);
    if (hasModernEndpoint || currentLease?.active) throw new MeetingError(409, "Audio ownership expired or moved to another device.");
  } else if (!authorization.success || !await audioLeaseService.validate(leaseActor(ctx, connection.deviceId), authorization.data.token, authorization.data.generation)) {
    throw new MeetingError(409, "Audio ownership expired or moved to another device.");
  }
  if (ctx.participant.muted || !presentUserIds(ctx.runtime).includes(ctx.session.userId) || !await captureState(tx, ctx)) throw new MeetingError(409, "Audio capture is paused until you are present, unmuted, and transcription is authorized.");
  return ctx;
}

async function requireStreamingCapture(req: Request, tx: Tx) {
  const ctx = await requireMeetingCapture(req, tx);
  if (transcriptionProvider() !== "assemblyai" || !assemblyAIStreamingAvailable()) throw new MeetingError(503, "Streaming transcription is not configured on this server.");
  if (!streamingTrialAudienceAllows(ctx.all.filter((participant) => !participant.removedAt).map((participant) => participant.userId))) throw new MeetingError(409, "Streaming transcription is not enabled for every attendee.");
  return ctx;
}

function streamStatus(error: AssemblyAIStreamError) {
  if (error.code === "assemblyai_session_owner") return 403;
  if (["assemblyai_invalid_audio", "assemblyai_invalid_ack", "assemblyai_sequence_gap", "assemblyai_sequence_conflict", "assemblyai_invalid_start"].includes(error.code)) return 400;
  if (["assemblyai_queue_full", "assemblyai_busy"].includes(error.code)) return 429;
  if (["assemblyai_session_missing", "assemblyai_not_ready"].includes(error.code)) return 409;
  return 503;
}

function streamRouteError(res: Response, next: NextFunction, error: unknown) {
  if (error instanceof z.ZodError) return sendApiError(res, 400, "work_hub.invalid_audio", "Invalid meeting audio request");
  if (error instanceof MeetingError) return sendApiError(res, error.status, error.code, error.message);
  if (error instanceof AssemblyAIStreamError) return sendApiError(res, streamStatus(error), "work_hub.streaming_transcription", error.message);
  return next(error);
}

router.post("/:occurrenceId/transcription-stream", async (req, res, next): Promise<Response | void> => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const disconnected = () => { if (!res.writableEnded) abort(); };
  req.once("aborted", abort); res.once("close", disconnected);
  let opened: Awaited<ReturnType<typeof openAssemblyAIStream>> | undefined;
  try {
    const ctx = await db.transaction((tx) => requireStreamingCapture(req, tx));
    const meetingStart = Date.parse(ctx.runtime.startedAt ?? "");
    if (!Number.isFinite(meetingStart)) throw new MeetingError(409, "Join the meeting before starting transcription.");
    opened = await openAssemblyAIStream({ occurrenceId: ctx.id, userId: ctx.session.userId, startedAtMs: Math.max(0, Date.now() - meetingStart), signal: controller.signal });
    await db.transaction((tx) => requireStreamingCapture(req, tx));
    if (controller.signal.aborted || res.destroyed || res.writableEnded) {
      await closeAssemblyAIStream({ sessionId: opened.sessionId, occurrenceId: ctx.id, userId: ctx.session.userId }).catch(() => undefined);
      return;
    }
    return res.json(opened);
  } catch (error) {
    const userId = getSessionFromRequest(req)?.userId;
    if (opened && userId) await closeAssemblyAIStream({ sessionId: opened.sessionId, occurrenceId: req.params.occurrenceId, userId }).catch(() => undefined);
    if (controller.signal.aborted || res.destroyed) return;
    return streamRouteError(res, next, error);
  } finally { req.off("aborted", abort); res.off("close", disconnected); }
});

router.post("/:occurrenceId/transcription-stream/:sessionId/frame", async (req, res, next): Promise<Response | void> => {
  const sessionId = req.params.sessionId;
  const payloadSchema = z.object({ sequence: z.number().int().nonnegative(), pcmBase64: z.string().min(1), ackTurnOrder: z.number().int().nonnegative().optional() });
  const requestSession = getSessionFromRequest(req);
  const owner = requestSession?.userId ? { occurrenceId: req.params.occurrenceId, userId: requestSession.userId } : undefined;
  try {
    const ctx = await db.transaction((tx) => requireStreamingCapture(req, tx));
    if (!owner || owner.occurrenceId !== ctx.id || owner.userId !== ctx.session.userId) throw new MeetingError(403, "Meeting transcription session does not belong to this attendee.");
    const payload = payloadSchema.parse(req.body);
    const result = await sendAssemblyAIFrame({
      sessionId, ...owner, ...payload,
      // Pacing happens in the manager before this callback. The final current
      // authorization check and synchronous socket write share the short row lock.
      authorizeAndSend: async (send) => db.transaction(async (tx) => {
        const fresh = await requireStreamingCapture(req, tx);
        if (fresh.id !== owner.occurrenceId || fresh.session.userId !== owner.userId) throw new MeetingError(403, "Meeting transcription session does not belong to this attendee.");
        send();
      }),
    });
    try { await db.transaction((tx) => requireStreamingCapture(req, tx)); }
    catch (error) { await closeAssemblyAIStream({ sessionId, ...owner }).catch(() => undefined); throw error; }
    return res.json(result);
  } catch (error) {
    if (owner && error instanceof MeetingError) await closeAssemblyAIStream({ sessionId, ...owner }).catch(() => undefined);
    return streamRouteError(res, next, error);
  }
});

router.post("/:occurrenceId/transcription-stream/:sessionId/close", async (req, res, next): Promise<Response | void> => {
  try {
    const ctx = await db.transaction((tx) => context(req, tx));
    return res.json(await closeAssemblyAIStream({ sessionId: req.params.sessionId, occurrenceId: ctx.id, userId: ctx.session.userId }));
  } catch (error) { return streamRouteError(res, next, error); }
});

router.post("/:occurrenceId/transcribe-audio", async (req, res, next): Promise<Response | void> => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const disconnected = () => { if (!res.writableEnded) abort(); };
  req.once("aborted", abort); res.once("close", disconnected);
  let release: (() => void) | undefined;
  try {
    if (req.aborted || res.destroyed) { abort(); return; }
    const ctx = await db.transaction((tx) => requireMeetingCapture(req, tx));
    if (transcriptionProvider() !== "native") throw new MeetingError(503, "Native transcription is not selected on this server.");
    if (!nativeTranscriptionAvailable()) throw new MeetingError(503, "Native transcription is not configured on this server.");
    if (typeof req.body?.audioBase64 === "string" && req.body.audioBase64.length > Math.ceil(nativeAudioLimit / 3) * 4) throw new MeetingError(413, "Audio must be no larger than 4 MiB.");
    const payload = nativeAudioPayload.parse(req.body);
    const audio = Buffer.from(payload.audioBase64, "base64");
    if (audio.length > nativeAudioLimit) throw new MeetingError(413, "Audio must be no larger than 4 MiB.");
    if (!audio.length || audio.toString("base64") !== payload.audioBase64) throw new MeetingError(400, "Audio must use valid, padded base64.");
    release = admitNativeCapture(ctx.id, ctx.session.userId);
    controller.signal.throwIfAborted();
    let text: string;
    try {
      // This is a local executable, never an external audio service. The first
      // transaction has committed so processing cannot hold the occurrence lock.
      text = await transcribeNativeAudio(audio, payload.mimeType, controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      const invalid = (error as { code?: string })?.code === "native_transcription_invalid";
      throw new MeetingError(invalid ? 422 : 503, invalid ? "Native transcription could not process this audio." : "Native transcription is unavailable. Please try again shortly.");
    }
    if (controller.signal.aborted) return;
    if (typeof text !== "string" || text.length > 20_000) throw new MeetingError(422, "The native engine returned an invalid audio transcript.");
    // Consent, attendance, mute, removal, and meeting status may change while
    // the executable runs. Never return audio-derived text after access changes.
    await db.transaction((tx) => requireMeetingCapture(req, tx));
    if (!controller.signal.aborted && !res.destroyed) return res.json({ text: text.trim() });
  } catch (error) {
    if (controller.signal.aborted || res.destroyed) return;
    if (error instanceof z.ZodError) return sendApiError(res, 400, "work_hub.invalid_audio", "Invalid meeting audio request");
    if (error instanceof MeetingError) {
      if (error.status === 429) res.setHeader("Retry-After", "60");
      return sendApiError(res, error.status, "work_hub.native_transcription", error.message);
    }
    return next(error);
  } finally {
    release?.(); req.off("aborted", abort); res.off("close", disconnected);
  }
});

router.post("/:occurrenceId/transcript", route(async (req, _res, tx, ctx) => {
  await requireParticipation(tx, ctx);
  const payload = z.object({ id: z.string().uuid().optional(), text: z.string().trim().min(1).max(20_000), startsAtMs: z.number().int().min(0).max(2147483647), endsAtMs: z.number().int().min(0).max(2147483647) }).refine((p) => p.endsAtMs >= p.startsAtMs).parse(req.body);
  const [audio] = payload.id ? await tx.select().from(artifacts).where(and(eq(artifacts.id, payload.id), eq(artifacts.occurrenceId, ctx.id), eq(artifacts.artifactType, "audio"), eq(artifacts.state, "ready"))) : [];
  if (audio) {
    // Older hosts transcribe their already-authorized mixed audio asynchronously,
    // including after capture stops. That authorization belongs to the chunk.
    host(ctx);
    if (audio.metadata?.startsAtMs !== payload.startsAtMs || audio.metadata?.endsAtMs !== payload.endsAtMs) throw new MeetingError(409, "Transcript requires its previously authorized audio chunk");
    const [prior] = await tx.select().from(segments).where(eq(segments.id, payload.id!));
    if (prior) {
      if (prior.text !== payload.text || prior.startsAtMs !== payload.startsAtMs || prior.endsAtMs !== payload.endsAtMs || prior.speakerUserId !== null) throw new MeetingError(409, "Transcript identifier already used");
      return prior;
    }
    let [artifact] = await tx.select().from(artifacts).where(and(eq(artifacts.occurrenceId, ctx.id), eq(artifacts.artifactType, "transcript")));
    if (!artifact) [artifact] = await tx.insert(artifacts).values({ occurrenceId: ctx.id, artifactType: "transcript", state: ctx.occurrence.status === "ended" ? "complete" : "active", metadata: { consentNotice: true, mixedAudio: true } }).returning();
    const [segment] = await tx.insert(segments).values({ ...payload, artifactId: artifact.id, speakerUserId: null }).returning();
    return segment;
  }
  active(ctx);
  if (!presentUserIds(ctx.runtime).includes(ctx.session.userId) || !await captureState(tx, ctx)) throw new MeetingError(409, "Transcription is paused until authorized");
  let [artifact] = await tx.select().from(artifacts).where(and(eq(artifacts.occurrenceId, ctx.id), eq(artifacts.artifactType, "transcript")));
  if (!artifact) [artifact] = await tx.insert(artifacts).values({ occurrenceId: ctx.id, artifactType: "transcript", state: "active", metadata: { policyVersion: ctx.meeting.policyVersion } }).returning();
  const company = await companyAuthorization(tx, ctx);
  if (company.authorized) await audit(tx, ctx, "meeting.company_policy_transcript", { ...company, disclosure: "persistent", individualConsentRecorded: false });
  const [segment] = await tx.insert(segments).values({ ...payload, artifactId: artifact.id, speakerUserId: ctx.session.userId }).onConflictDoNothing().returning();
  await tx.update(occurrences).set({ transcriptState: "active" }).where(eq(occurrences.id, ctx.id));
  if (segment) answerMeetingWakeAfterCommit(req, ctx, "transcript", segment.id, segment.text);
  return { saved: true, segment: segment ?? null };
}));

router.post("/:occurrenceId/chat", route(async (req, _res, tx, ctx) => {
  active(ctx);
  await requireParticipation(tx, ctx);
  const payload = z.object({ id: z.string().uuid().optional(), body: z.string().trim().min(1).max(1_000_000), recipientUserId: z.number().int().positive().nullable().default(null) }).parse(req.body);
  if (payload.recipientUserId !== null && !ctx.all.some((p) => p.userId === payload.recipientUserId && !p.removedAt)) throw new MeetingError(404, "Recipient not found");
  const [message] = await tx.insert(chat).values({ ...payload, occurrenceId: ctx.id, userId: ctx.session.userId, messageType: "typed" }).onConflictDoNothing().returning();
  if (!message) {
    const [existing] = await tx.select().from(chat).where(and(eq(chat.id, payload.id!), eq(chat.occurrenceId, ctx.id), eq(chat.userId, ctx.session.userId)));
    if (!existing || existing.messageType !== "typed" || existing.body !== payload.body || existing.recipientUserId !== payload.recipientUserId) throw new MeetingError(409, "Message identifier conflict");
    answerMeetingWakeAfterCommit(req, ctx, "chat", existing.id, existing.body);
    return existing;
  }
  await audit(tx, ctx, "meeting.message_sent", { messageId: message.id, private: payload.recipientUserId !== null });
  const activity = { ...ctx.runtime.activity }; delete activity[ctx.session.userId];
  await saveRuntime(tx, ctx, { ...ctx.runtime, activity });
  answerMeetingWakeAfterCommit(req, ctx, "chat", message.id, message.body);
  return message;
}, true));

type MeetingQuestionSource = {
  id: string;
  sourceType: "chat" | "transcript";
  userId: number | null;
  recipientUserId: number | null;
  text: string;
  createdAt: string | null;
  startsAtMs: number | null;
  endsAtMs: number | null;
  messageType: string;
};

function answerMessageId(sourceType: "chat" | "transcript", sourceId: string) {
  const hex = createHash("sha256").update(`meeting-answer:${sourceType}:${sourceId}`).digest("hex").slice(0, 32).split("");
  hex[12] = "5";
  hex[16] = ((Number.parseInt(hex[16], 16) & 3) | 8).toString(16);
  const value = hex.join("");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}

function sourceFingerprint(source: MeetingQuestionSource) {
  return createHash("sha256").update(JSON.stringify({
    id: source.id,
    sourceType: source.sourceType,
    userId: source.userId,
    recipientUserId: source.recipientUserId,
    text: source.text,
    createdAt: source.createdAt,
    startsAtMs: source.startsAtMs,
    endsAtMs: source.endsAtMs,
    messageType: source.messageType,
  })).digest("hex");
}

async function releaseOwnedMeetingAnswerReservation(occurrenceId: string, reservationKey: string, owner: string, fingerprint: string) {
  await db.transaction(async (tx) => {
    const [occurrence] = await tx.select().from(occurrences).where(eq(occurrences.id, occurrenceId)).for("update");
    if (!occurrence) return;
    const runtime = (occurrence.runtime ?? {}) as MeetingRuntime;
    if (!meetingAnswerReservationOwned(runtime, reservationKey, owner, fingerprint)) return;
    await tx.update(occurrences).set({ runtime: releaseMeetingAnswerReservation(runtime, reservationKey, owner) }).where(eq(occurrences.id, occurrenceId));
  });
}

async function loadMeetingQuestionSource(tx: Tx, ctx: Context, sourceType: "chat" | "transcript", sourceId: string): Promise<MeetingQuestionSource | null> {
  if (sourceType === "chat") {
    const [message] = await tx.select().from(chat).where(and(eq(chat.id, sourceId), eq(chat.occurrenceId, ctx.id))).limit(1);
    if (!message) return null;
    return {
      id: message.id,
      sourceType,
      userId: message.userId,
      recipientUserId: message.recipientUserId,
      text: message.body,
      createdAt: message.createdAt.toISOString(),
      startsAtMs: null,
      endsAtMs: null,
      messageType: message.messageType,
    };
  }
  const [segment] = await tx.select().from(segments).where(eq(segments.id, sourceId)).limit(1);
  if (!segment) return null;
  const [artifact] = await tx.select().from(artifacts).where(and(eq(artifacts.id, segment.artifactId), eq(artifacts.occurrenceId, ctx.id), eq(artifacts.artifactType, "transcript"))).limit(1);
  if (!artifact) return null;
  return {
    id: segment.id,
    sourceType,
    userId: segment.speakerUserId,
    recipientUserId: null,
    text: segment.text,
    createdAt: null,
    startsAtMs: segment.startsAtMs,
    endsAtMs: segment.endsAtMs,
    messageType: "transcript",
  };
}

function existingMeetingAnswer(message: typeof chat.$inferSelect | undefined, fingerprint: string) {
  if (!message) return null;
  const metadata = message.attachment as Record<string, unknown> | null;
  if (message.messageType !== "askv" || metadata?.kind !== "askv_answer" || metadata.sourceFingerprint !== fingerprint) {
    throw new MeetingError(409, "The saved question changed after it was answered");
  }
  return safeMeetingMessage(message);
}

const meetingQuestionPayload = z.object({
  sourceId: z.string().uuid(),
  sourceType: z.enum(["chat", "transcript"]),
}).strict();

function answerMeetingWakeAfterCommit(req: Request, ctx: Context, sourceType: "chat" | "transcript", sourceId: string, text: string) {
  if (!ctx.occurrence.askvInvitedAt || !parseMeetingWakeQuestion(text)) return;
  afterCommit(req, async () => {
    void answerSavedMeetingQuestion(req, ctx.id, { sourceType, sourceId }, AbortSignal.timeout(25_000), true)
      .catch((error: unknown) => {
        req.log?.warn?.({ occurrenceId: ctx.id, sourceType, sourceId, status: error instanceof MeetingError ? error.status : undefined }, "Meeting wake question did not complete");
      });
  });
}

async function answerSavedMeetingQuestion(req: Request, occurrenceId: string, payload: z.infer<typeof meetingQuestionPayload>, signal: AbortSignal, automatic = false) {
  const reservationOwner = randomUUID();
    const prepared = await db.transaction(async (tx) => {
      const ctx = await context(req, tx, undefined, occurrenceId);
      active(ctx);
      if (!ctx.occurrence.askvInvitedAt) throw new MeetingError(409, "Invite V before asking a meeting question");
      if (automatic && payload.sourceType === "transcript" && !await captureState(tx, ctx)) throw new MeetingError(409, "Meeting transcription is paused");
      const source = await loadMeetingQuestionSource(tx, ctx, payload.sourceType, payload.sourceId);
      if (!source || source.userId !== ctx.session.userId || source.messageType === "askv") throw new MeetingError(422, "Ask V from your own saved meeting message");
      const question = parseMeetingWakeQuestion(source.text);
      if (!question) throw new MeetingError(422, "Begin the saved question with Hey V, V, or Ask V");
      if (question.length > 2_000) throw new MeetingError(422, "Meeting questions must be 2,000 characters or fewer");
      const audience = source.recipientUserId === null ? "shared" as const : "private" as const;
      const otherUserId = audience === "private" ? source.recipientUserId! : undefined;
      if (otherUserId !== undefined && !ctx.all.some((participant) => participant.userId === otherUserId && !participant.removedAt)) {
        throw new MeetingError(403, "The private meeting participant is unavailable");
      }
      const fingerprint = sourceFingerprint(source);
      const answerId = answerMessageId(payload.sourceType, payload.sourceId);
      const [prior] = await tx.select().from(chat).where(and(eq(chat.id, answerId), eq(chat.occurrenceId, ctx.id))).limit(1);
      const replay = existingMeetingAnswer(prior, fingerprint);
      if (replay) return { replay };

      const nameRows = await tx.select({ id: usersTable.id, displayName: usersTable.displayName }).from(usersTable).where(inArray(usersTable.id, ctx.all.filter((participant) => !participant.removedAt).map((participant) => participant.userId)));
      const names = new Map(nameRows.map((row) => [row.id, row.displayName]));
      const messageRows = audience === "shared"
        ? await tx.select().from(chat).where(and(eq(chat.occurrenceId, ctx.id), isNull(chat.recipientUserId))).orderBy(asc(chat.createdAt))
        : await tx.select().from(chat).where(and(
          eq(chat.occurrenceId, ctx.id),
          or(
            and(eq(chat.userId, ctx.session.userId), eq(chat.recipientUserId, otherUserId!)),
            and(eq(chat.userId, otherUserId!), eq(chat.recipientUserId, ctx.session.userId)),
          ),
        )).orderBy(asc(chat.createdAt));
      const contextRows: MeetingAnswerSourceRow[] = messageRows.map((message) => ({
        id: message.id,
        kind: "chat",
        userId: message.userId,
        recipientUserId: message.recipientUserId,
        speaker: names.get(message.userId) ?? "Attendee",
        text: message.body,
        occurredAt: message.createdAt.getTime(),
        messageType: message.messageType,
      }));
      if (audience === "shared") {
        const transcriptArtifacts = await tx.select().from(artifacts).where(and(eq(artifacts.occurrenceId, ctx.id), eq(artifacts.artifactType, "transcript")));
        if (transcriptArtifacts.length) {
          const transcriptRows = await tx.select().from(segments).where(inArray(segments.artifactId, transcriptArtifacts.map((artifact) => artifact.id))).orderBy(asc(segments.startsAtMs));
          const startedAt = Date.parse(ctx.runtime.startedAt ?? "");
          const transcriptEpoch = Number.isFinite(startedAt) ? startedAt : (ctx.occurrence.startsAt?.getTime() ?? 0);
          contextRows.push(...transcriptRows.map((segment) => ({
            id: segment.id,
            kind: "transcript" as const,
            userId: segment.speakerUserId,
            recipientUserId: null,
            speaker: names.get(segment.speakerUserId ?? 0) ?? "Attendee",
            text: segment.text,
            occurredAt: transcriptEpoch + segment.startsAtMs,
            messageType: "transcript",
          })));
        }
      }
      const selected = selectMeetingAnswerContext({
        audience,
        requesterUserId: ctx.session.userId,
        otherUserId,
        rows: contextRows,
        maxBytes: 40 * 1024,
      });
      const reservationKey = `${payload.sourceType}:${payload.sourceId}`;
      const claim = reserveMeetingAnswer(ctx.runtime, reservationKey, fingerprint, reservationOwner);
      if (!claim.claimed) throw new MeetingError(409, "V is already answering this question");
      await saveRuntime(tx, ctx, claim.runtime);
      return {
        replay: null,
        payload,
        source,
        fingerprint,
        answerId,
        audience,
        otherUserId,
        input: buildMeetingAnswerInput({ question, audience, selected }),
      };
    });
    if (prepared.replay) return { answer: prepared.replay, replayed: true };
    let answerText: string;
    try {
      signal.throwIfAborted();
      answerText = await answerMeetingQuestion(prepared.input, signal);
    } catch {
      await releaseOwnedMeetingAnswerReservation(
        occurrenceId,
        `${prepared.payload.sourceType}:${prepared.payload.sourceId}`,
        reservationOwner,
        prepared.fingerprint,
      );
      signal.throwIfAborted();
      throw new MeetingError(503, "V could not answer this meeting question right now");
    }
    const saved = await db.transaction(async (tx) => {
      signal.throwIfAborted();
      const ctx = await context(req, tx, undefined, occurrenceId);
      active(ctx);
      if (!ctx.occurrence.askvInvitedAt) throw new MeetingError(409, "V is no longer invited to this meeting");
      if (automatic && prepared.payload.sourceType === "transcript" && !await captureState(tx, ctx)) throw new MeetingError(409, "Meeting transcription is paused");
      const freshSource = await loadMeetingQuestionSource(tx, ctx, prepared.payload.sourceType, prepared.payload.sourceId);
      if (!freshSource || freshSource.userId !== ctx.session.userId || sourceFingerprint(freshSource) !== prepared.fingerprint) {
        throw new MeetingError(409, "The saved question changed while V was answering");
      }
      if (prepared.audience === "private" && !ctx.all.some((participant) => participant.userId === prepared.otherUserId && !participant.removedAt)) {
        throw new MeetingError(403, "The private meeting participant is unavailable");
      }
      const [prior] = await tx.select().from(chat).where(and(eq(chat.id, prepared.answerId), eq(chat.occurrenceId, ctx.id))).limit(1);
      const replay = existingMeetingAnswer(prior, prepared.fingerprint);
      if (replay) return { answer: replay, replayed: true };
      const reservationKey = `${prepared.payload.sourceType}:${prepared.payload.sourceId}`;
      if (!meetingAnswerReservationOwned(ctx.runtime, reservationKey, reservationOwner, prepared.fingerprint)) {
        throw new MeetingError(409, "The meeting answer reservation expired");
      }
      const answeredAt = new Date();
      const [message] = await tx.insert(chat).values({
        id: prepared.answerId,
        occurrenceId: ctx.id,
        userId: ctx.session.userId,
        recipientUserId: prepared.otherUserId ?? null,
        body: answerText,
        messageType: "askv",
        attachment: {
          kind: "askv_answer",
          sourceFingerprint: prepared.fingerprint,
          sourceId: prepared.source.id,
          sourceType: prepared.source.sourceType,
          requestedByUserId: ctx.session.userId,
          sourceCreatedAt: prepared.source.createdAt,
          sourceStartsAtMs: prepared.source.startsAtMs,
          sourceEndsAtMs: prepared.source.endsAtMs,
          answeredAt: answeredAt.toISOString(),
        },
        createdAt: answeredAt,
      }).returning();
      if (!message) throw new MeetingError(409, "The meeting answer could not be saved");
      await saveRuntime(tx, ctx, releaseMeetingAnswerReservation(ctx.runtime, reservationKey, reservationOwner));
      await audit(tx, ctx, "meeting.askv_answered", { private: prepared.audience === "private", sourceType: prepared.source.sourceType });
      return { answer: safeMeetingMessage(message), replayed: false };
    });
    return saved;
}

router.post("/:occurrenceId/askv/question", async (req, res, next): Promise<Response | void> => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const disconnected = () => { if (!res.writableEnded) abort(); };
  req.once("aborted", abort);
  res.once("close", disconnected);
  try {
    const saved = await answerSavedMeetingQuestion(req, req.params.occurrenceId, meetingQuestionPayload.parse(req.body), controller.signal);
    if (!controller.signal.aborted && !res.destroyed) return res.json(saved);
  } catch (error) {
    if (controller.signal.aborted || res.destroyed) return;
    if (error instanceof z.ZodError) return sendApiError(res, 400, "work_hub.invalid_operation", "Invalid meeting question request");
    if (error instanceof MeetingError) return sendApiError(res, error.status, error.code, error.message);
    return next(error);
  } finally {
    req.off("aborted", abort);
    res.off("close", disconnected);
  }
});

router.post("/:occurrenceId/activity", route(async (req, _res, tx, ctx) => {
  active(ctx);
  const payload = z.object({ kind: z.enum(["typing", "file"]).nullable(), recipientUserId: z.number().int().positive().nullable().default(null) }).parse(req.body);
  if (payload.recipientUserId !== null && !ctx.all.some((p) => p.userId === payload.recipientUserId && !p.removedAt)) throw new MeetingError(404, "Recipient not found");
  const activity = { ...ctx.runtime.activity };
  if (payload.kind === null) delete activity[ctx.session.userId];
  else activity[ctx.session.userId] = { kind: payload.kind, recipientUserId: payload.recipientUserId, expiresAt: Date.now() + 8_000 };
  await saveRuntime(tx, ctx, { ...ctx.runtime, activity });
  return { saved: true };
}));

// Invitation changes do not create attendance or audio presence.
async function meetingInviteCandidates(tx: Tx, ctx: Context) {
  host(ctx); active(ctx);
  const members = await tx.select({ userId: usersTable.id, displayName: usersTable.displayName })
    .from(userOrgMembershipsTable).innerJoin(usersTable, eq(usersTable.id, userOrgMembershipsTable.userId))
    .where(and(eq(userOrgMembershipsTable.orgType, ctx.meeting.ownerOrgType), isNull(usersTable.suspendedAt),
      ctx.meeting.ownerOrgType === "vendor" ? eq(userOrgMembershipsTable.vendorId, ctx.meeting.ownerOrgId) : eq(userOrgMembershipsTable.partnerId, ctx.meeting.ownerOrgId)));
  return members.filter((person, index) => !ctx.all.some(p => p.userId === person.userId) && members.findIndex(p => p.userId === person.userId) === index);
}
router.get("/:occurrenceId/invite-candidates", route(async (_req, _res, tx, ctx) => ({ people: await meetingInviteCandidates(tx, ctx) })));
router.post("/:occurrenceId/invitations", route(async (req, _res, tx, ctx) => {
  host(ctx); active(ctx);
  const { userId } = z.object({ userId: z.number().int().positive() }).parse(req.body);
  const existing = ctx.all.find(p => p.userId === userId);
  if (existing && !existing.removedAt) return { userId, invited: true };
  const candidates = await meetingInviteCandidates(tx, ctx);
  if (!candidates.some(p => p.userId === userId)) throw new MeetingError(403, "This person cannot be invited to this meeting");
  await tx.insert(participants).values({ occurrenceId: ctx.id, userId, ...(ctx.meeting.admissionMode ? { admissionState: "pending" as const } : {}) }).onConflictDoNothing();
  await queueLiveMeetingNotification(tx, { userIds: [userId], occurrenceId: ctx.id, identity: `participant:${userId}`, title: "Meeting invitation", body: meetingInvitationBody(ctx.meeting.title, ctx.meeting.agenda) });
  await audit(tx, ctx, "meeting.participant_invited", { invitedUserId: userId });
  return { userId, invited: true };
}));

router.post("/:occurrenceId/participants/:userId/remove", route(async (req, _res, tx, ctx) => {
  active(ctx);
  const userId = z.coerce.number().int().positive().parse(req.params.userId);
  const target = ctx.all.find((p) => p.userId === userId);
  if (!target || !canRemoveMeetingParticipant(ctx.participant, target)) throw new MeetingError(403, "Only the host can remove another attendee");
  if (!presentUserIds(ctx.runtime).includes(userId) && !meetingAdmittedUserIds(ctx.runtime).includes(userId)) throw new MeetingError(409, "This invited participant is absent");
  const removedAt = new Date();
  await tx.update(participants).set({ removedAt, removedById: ctx.session.userId, muted: true }).where(eq(participants.id, target.id));
  await tx.update(attendance).set({ leftAt: removedAt }).where(and(eq(attendance.occurrenceId, ctx.id), eq(attendance.userId, userId), isNull(attendance.leftAt)));
  await saveRuntime(tx, ctx, { ...removeUserPresence(ctx.runtime, userId), signals: (ctx.runtime.signals ?? []).filter((s) => s.fromUserId !== userId && s.toUserId !== userId) });
  const [user] = await tx.select({ name: usersTable.displayName }).from(usersTable).where(eq(usersTable.id, userId));
  await tx.insert(chat).values({ occurrenceId: ctx.id, userId: ctx.session.userId, messageType: "system", body: `${user?.name ?? "An attendee"} was removed by the host.` });
  await audit(tx, ctx, "meeting.participant_removed", { removedUserId: userId });
  afterCommit(req, () => closeAllAssemblyAIStreams(ctx.id));
  return { userId, removedAt };
}));

router.post("/:occurrenceId/participants/:userId/check-in", route(async (req, _res, tx, ctx) => {
  active(ctx);
  if (!["host", "co_host"].includes(ctx.participant.role)) throw new MeetingError(403, "Only the meeting host or co-host can check in another attendee");
  const userId = z.coerce.number().int().positive().parse(req.params.userId);
  const target = ctx.all.find((participant) => participant.userId === userId && !participant.removedAt);
  if (!target) throw new MeetingError(404, "Invited attendee not found");
  if (!meetingHasSeat(ctx.runtime, userId)) throw new MeetingError(409, "This meeting has reached its 18-person limit.", "meeting.full");
  const admittedUserIds = meetingAdmittedUserIds(ctx.runtime);
  const [attending] = await tx.select({ id: attendance.id }).from(attendance).where(and(eq(attendance.occurrenceId, ctx.id), eq(attendance.userId, userId), isNull(attendance.leftAt))).limit(1);
  if (!attending) await tx.insert(attendance).values({ occurrenceId: ctx.id, userId });
  if (!admittedUserIds.includes(userId)) admittedUserIds.push(userId);
  await saveRuntime(tx, ctx, { ...ctx.runtime, admittedUserIds });
  await audit(tx, ctx, "meeting.participant_checked_in_by_host", { admittedUserId: userId, verification: "host_confirmed_invitation" });
  afterCommit(req, () => deviceCoordinator.publishUserEvent({ userId, owner: { type: ctx.meeting.ownerOrgType as "vendor" | "partner", id: ctx.meeting.ownerOrgId } }, { eventType: "work_hub.meeting.participant_checked_in", payload: { context: { kind: "meeting", id: ctx.id }, subject: { type: "meeting_participant", id: userId }, occurrenceId: ctx.id, verification: "host_confirmed_invitation" } }));
  return { userId, present: true, verification: "host_confirmed_invitation" };
}));

router.delete("/:occurrenceId/participants/:userId/check-in", route(async (req, _res, tx, ctx) => {
  active(ctx);
  if (!["host", "co_host"].includes(ctx.participant.role)) throw new MeetingError(403, "Only the meeting host or co-host can check out another attendee");
  const userId = z.coerce.number().int().positive().parse(req.params.userId);
  const target = ctx.all.find((participant) => participant.userId === userId && !participant.removedAt);
  if (!target) throw new MeetingError(404, "Invited attendee not found");
  if (presentUserIds(ctx.runtime).includes(userId)) throw new MeetingError(409, "This attendee is connected on their own device");
  const leftAt = new Date();
  await tx.update(attendance).set({ leftAt }).where(and(eq(attendance.occurrenceId, ctx.id), eq(attendance.userId, userId), isNull(attendance.leftAt)));
  await saveRuntime(tx, ctx, { ...ctx.runtime, admittedUserIds: meetingAdmittedUserIds(ctx.runtime).filter((value) => value !== userId) });
  await audit(tx, ctx, "meeting.participant_checked_out_by_host", { admittedUserId: userId });
  return { userId, present: false, leftAt };
}));

function moderationParticipant(row: typeof participants.$inferSelect, present: number[], adminUserIds: Set<number>) {
  return {
    userId: row.userId, role: row.role, present: present.includes(row.userId), removedAt: row.removedAt,
    organizationAdmin: adminUserIds.has(row.userId), hostMutedAt: row.hostMutedAt,
    hostMutedById: row.hostMutedById, hostMuteGeneration: row.hostMuteGeneration,
  };
}

router.post("/:occurrenceId/participants/:userId/host-mute", route(async (req, _res, tx, ctx) => {
  active(ctx);
  const userId = z.coerce.number().int().positive().parse(req.params.userId);
  const target = ctx.all.find(value => value.userId === userId);
  if (!target) throw new MeetingError(404, "Attendee not found");
  let patch;
  try { patch = imposeHostMute(moderationParticipant(ctx.participant, presentUserIds(ctx.runtime), new Set()), moderationParticipant(target, presentUserIds(ctx.runtime), new Set())); }
  catch (error) { if (error instanceof MeetingModerationError) throw new MeetingError(403, error.message); throw error; }
  await tx.update(participants).set(patch).where(eq(participants.id, target.id));
  const leaseClock = new Date();
  await tx.update(audioLeases).set({ generation: sql`${audioLeases.generation} + 1`, state: "source_lost", expiresAt: leaseClock, updatedAt: leaseClock, pendingDeviceId: null, offerTokenHash: null, offerExpiresAt: null }).where(and(eq(audioLeases.occurrenceId, ctx.id), eq(audioLeases.userId, userId), eq(audioLeases.state, "active")));
  const current = devicePresenceForUser(ctx.runtime, userId);
  let runtime = ctx.runtime;
  for (const connection of current) runtime = upsertDevicePresence(runtime, { ...connection, speaking: false });
  await saveRuntime(tx, ctx, runtime);
  await tx.insert(chat).values({ occurrenceId: ctx.id, userId: ctx.session.userId, messageType: "system", body: "An attendee was muted by the meeting host." });
  await audit(tx, ctx, "meeting.participant_host_muted", { mutedUserId: userId, generation: patch.hostMuteGeneration });
  afterCommit(req, () => deviceCoordinator.publishUserEvent({ userId, owner: { type: ctx.meeting.ownerOrgType as "vendor" | "partner", id: ctx.meeting.ownerOrgId } }, { eventType: "work_hub.meeting.host_muted", payload: { context: { kind: "meeting", id: ctx.id }, subject: { type: "meeting_participant", id: userId }, occurrenceId: ctx.id, generation: patch.hostMuteGeneration } }));
  afterCommit(req, () => closeAllAssemblyAIStreams(ctx.id));
  return { userId, ...patch };
}));

router.delete("/:occurrenceId/participants/:userId/host-mute", route(async (req, _res, tx, ctx) => {
  active(ctx);
  const userId = z.coerce.number().int().positive().parse(req.params.userId);
  const target = ctx.all.find(value => value.userId === userId);
  if (!target) throw new MeetingError(404, "Attendee not found");
  if (!presentUserIds(ctx.runtime).includes(userId)) throw new MeetingError(409, "This invited participant is absent");
  let patch;
  try { patch = releaseHostMute(moderationParticipant(ctx.participant, presentUserIds(ctx.runtime), new Set()), moderationParticipant(target, presentUserIds(ctx.runtime), new Set())); }
  catch (error) { if (error instanceof MeetingModerationError) throw new MeetingError(error.code === "not_host_muted" ? 409 : 403, error.message); throw error; }
  await tx.update(participants).set(patch).where(eq(participants.id, target.id));
  await tx.update(speakRequests).set({ status: sql`'resolved:' || ${speakRequests.id}::text`, resolvedAt: new Date(), resolvedById: ctx.session.userId }).where(and(eq(speakRequests.occurrenceId, ctx.id), eq(speakRequests.userId, userId), eq(speakRequests.status, "pending")));
  await audit(tx, ctx, "meeting.participant_host_mute_released", { mutedUserId: userId, generation: patch.hostMuteGeneration });
  afterCommit(req, () => deviceCoordinator.publishUserEvent({ userId, owner: { type: ctx.meeting.ownerOrgType as "vendor" | "partner", id: ctx.meeting.ownerOrgId } }, { eventType: "work_hub.meeting.host_mute_released", payload: { context: { kind: "meeting", id: ctx.id }, subject: { type: "meeting_participant", id: userId }, occurrenceId: ctx.id, generation: patch.hostMuteGeneration } }));
  return { userId, ...patch };
}));

function speakRequestRoute(readOnly: boolean) {
  return route(async (req, _res, tx, ctx) => {
    await requireParticipation(tx, ctx, true);
    const { operationId } = MeetingSpeakRequestInputSchema.parse(
      readOnly ? { operationId: req.params.operationId } : req.body,
    );
    // Serializes an actor's operation across occurrences as well as concurrent exact retries.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${"meeting.speak:" + ctx.session.userId + ":" + operationId}))`,
    );
    const actor = {
      actorUserId: ctx.session.userId,
      actorMembershipId: ctx.session.activeMembershipId ?? null,
      actorSessionVersion: ctx.session.sv!,
      ownerOrgType: ctx.meeting.ownerOrgType as "vendor" | "partner",
      ownerOrgId: ctx.meeting.ownerOrgId,
    };
    const receipt = await applyMeetingSpeakRequest(
      ctx.id,
      actor,
      operationId,
      {
        authorize: async () => {
          await requireParticipation(tx, ctx, true);
        },
        prior: async () => {
          const [row] = await tx
            .select()
            .from(workHubClientOperationsTable)
            .where(
              and(
                eq(workHubClientOperationsTable.userId, ctx.session.userId),
                eq(workHubClientOperationsTable.commandKind, "meeting.speak"),
                eq(workHubClientOperationsTable.operationId, operationId),
              ),
            )
            .limit(1);
          if (!row) return null;
          if (
            !row.appliedAt ||
            !row.resultJson ||
            row.ownerOrgType !== actor.ownerOrgType ||
            row.ownerOrgId !== actor.ownerOrgId
          )
            throw new MeetingSpeakRequestError(
              409,
              "Invalid saved speak request operation",
            );
          return row.resultJson;
        },
        create: async () => {
          active(ctx);
          const present = presentUserIds(ctx.runtime);
          const ownerColumn =
            ctx.meeting.ownerOrgType === "vendor"
              ? userOrgMembershipsTable.vendorId
              : userOrgMembershipsTable.partnerId;
          const adminMemberships = await tx
            .select({ userId: userOrgMembershipsTable.userId })
            .from(userOrgMembershipsTable)
            .innerJoin(usersTable, eq(usersTable.id, userOrgMembershipsTable.userId))
            .where(
              and(
                inArray(
                  userOrgMembershipsTable.userId,
                  ctx.all.map((value) => value.userId),
                ),
                eq(userOrgMembershipsTable.orgType, ctx.meeting.ownerOrgType), isNull(usersTable.suspendedAt),
                eq(ownerColumn, ctx.meeting.ownerOrgId),
                eq(userOrgMembershipsTable.role, "admin"),
              ),
            );
          const adminUserIds = new Set(
            adminMemberships.map((value) => value.userId),
          );
          let routing;
          try {
            routing = routeSpeakRequest(
              ctx.all.map((value) =>
                moderationParticipant(value, present, adminUserIds),
              ),
              ctx.session.userId,
            );
          } catch (error) {
            if (error instanceof MeetingModerationError)
              throw new MeetingError(
                error.code === "not_found" ? 404 : 409,
                error.message,
              );
            throw error;
          }

          const [pending] = await tx
            .select()
            .from(speakRequests)
            .where(
              and(
                eq(speakRequests.occurrenceId, ctx.id),
                eq(speakRequests.userId, ctx.session.userId),
                eq(speakRequests.status, "pending"),
              ),
            )
            .limit(1);
          // A new explicit operation while the same request remains pending does not repeat the alert.
          if (pending)
            return { requestId: pending.id, requestedAt: pending.requestedAt };
          const [request] = await tx
            .insert(speakRequests)
            .values({
              occurrenceId: ctx.id,
              userId: ctx.session.userId,
              status: "pending",
              requestedAt: new Date(),
              resolvedAt: null,
              resolvedById: null,
            })
            .returning();
          const recipients = [
            ...new Set([
              ...routing.authorityUserIds,
              ...routing.fallbackAdminUserIds,
            ]),
          ];
          for (const recipientUserId of recipients)
            afterCommit(req, () =>
              deviceCoordinator.publishUserEvent(
                {
                  userId: recipientUserId,
                  owner: {
                    type: ctx.meeting.ownerOrgType as "vendor" | "partner",
                    id: ctx.meeting.ownerOrgId,
                  },
                },
                {
                  eventType: "work_hub.meeting.speak_requested",
                  payload: {
                    context: { kind: "meeting", id: ctx.id },
                    subject: { type: "meeting_speak_request", id: request!.id },
                    occurrenceId: ctx.id,
                    requesterUserId: ctx.session.userId,
                    canRelease:
                      routing.authorityUserIds.includes(recipientUserId),
                  },
                },
              ),
            );
          await audit(tx, ctx, "meeting.speak_requested", {
            authorityUserIds: routing.authorityUserIds,
            fallbackAdminUserIds: routing.fallbackAdminUserIds,
          });
          return { requestId: request!.id, requestedAt: request!.requestedAt };
        },
        save: async (receipt) => {
          await tx
            .insert(workHubClientOperationsTable)
            .values({
              userId: ctx.session.userId,
              ownerOrgType: actor.ownerOrgType,
              ownerOrgId: actor.ownerOrgId,
              commandKind: "meeting.speak",
              operationId,
              appliedAt: new Date(),
              resultJson: receipt,
            });
        },
      },
      readOnly,
    );
    return readOnly ? { receipt } : receipt;
  }, true);
}
router.post("/:occurrenceId/request-to-speak", speakRequestRoute(false));
router.get(
  "/:occurrenceId/request-to-speak/operations/:operationId",
  speakRequestRoute(true),
);
router.get("/:occurrenceId/catch-up", route(async (req, _res, tx, ctx) => {
  const rows = await tx.select({ id: usersTable.id, displayName: usersTable.displayName }).from(usersTable).where(inArray(usersTable.id, ctx.all.map((p) => p.userId)));
  const names = new Map(rows.map((u) => [u.id, u.displayName]));
  const meetingArtifacts = await tx.select().from(artifacts).where(eq(artifacts.occurrenceId, ctx.id));
  const artifactIds = meetingArtifacts.filter((a) => a.artifactType === "transcript").map((a) => a.id);
  const messages = await tx.select().from(chat).where(and(eq(chat.occurrenceId, ctx.id), or(isNull(chat.recipientUserId), eq(chat.userId, ctx.session.userId), eq(chat.recipientUserId, ctx.session.userId)))).orderBy(asc(chat.createdAt));
  const transcript = artifactIds.length ? await tx.select().from(segments).where(inArray(segments.artifactId, artifactIds)).orderBy(asc(segments.startsAtMs)) : [];
  const liveRecap = meetingArtifacts.find(a => a.artifactType === "live_recap")?.metadata as LiveRecap | undefined;
  const startedAt = Date.parse(String(ctx.runtime.startedAt ?? ctx.occurrence.startsAt.toISOString()));
  const recapSources = [
    ...messages.filter(m => m.recipientUserId === null && m.messageType === "typed").map(m => ({id: `chat:${m.id}`, text:m.body, speaker:names.get(m.userId) ?? "Attendee", time:m.createdAt.getTime()})),
    ...transcript.map(s => ({id:`transcript:${s.id}`,text:s.text,speaker:names.get(s.speakerUserId ?? 0) ?? "Attendee",time:startedAt+s.startsAtMs})),
  ];
  afterCommit(req, async () => { scheduleMeetingRecap(ctx.id, liveRecap ?? null, recapSources, error => req.log?.error?.({err:error}, "Live meeting recap update failed")); });
  const consent = await tx.select().from(consents).where(and(eq(consents.occurrenceId, ctx.id), eq(consents.policyVersion, ctx.meeting.policyVersion), eq(consents.userId, ctx.session.userId)));
  const [mySpeakRequest] = await tx.select().from(speakRequests).where(and(eq(speakRequests.occurrenceId, ctx.id), eq(speakRequests.userId, ctx.session.userId), eq(speakRequests.status, "pending"))).limit(1);
  const connected = presentUserIds(ctx.runtime);
  const admitted = meetingAdmittedUserIds(ctx.runtime);
  const present = [...new Set([...connected, ...admitted])];
  const privileged = ["host", "co_host"].includes(ctx.participant.role) || ctx.session.role === "admin";
  const records = privileged ? await tx.select().from(attendance).where(eq(attendance.occurrenceId, ctx.id)).orderBy(asc(attendance.joinedAt)) : [];
  const transcription = await captureState(tx, ctx);
  const attendeeUserIds = ctx.all.map((participant) => participant.userId);
  const canViewOwnerProfiles = sessionCanSeeOwner(
    ctx.session,
    ctx.meeting.ownerOrgType,
    ctx.meeting.ownerOrgId,
  );
  const vendorPeople = canViewOwnerProfiles && ctx.meeting.ownerOrgType === "vendor"
    ? await tx.select({
      userId: vendorPeopleTable.userId,
      vendorId: vendorPeopleTable.vendorId,
      isActive: vendorPeopleTable.isActive,
      deletedAt: vendorPeopleTable.deletedAt,
      profilePhotoPath: vendorPeopleTable.profilePhotoPath,
      photoUrl: vendorPeopleTable.photoUrl,
    }).from(vendorPeopleTable).where(and(
      eq(vendorPeopleTable.vendorId, ctx.meeting.ownerOrgId),
      inArray(vendorPeopleTable.userId, attendeeUserIds),
      eq(vendorPeopleTable.isActive, true),
      isNull(vendorPeopleTable.deletedAt),
    ))
    : [];
  const partnerContacts = canViewOwnerProfiles && ctx.meeting.ownerOrgType === "partner"
    ? await tx.select({
      userId: partnerContactsTable.userId,
      partnerId: partnerContactsTable.partnerId,
      deletedAt: partnerContactsTable.deletedAt,
      photoUrl: partnerContactsTable.photoUrl,
    }).from(partnerContactsTable).where(and(
      eq(partnerContactsTable.partnerId, ctx.meeting.ownerOrgId),
      inArray(partnerContactsTable.userId, attendeeUserIds),
      isNull(partnerContactsTable.deletedAt),
    ))
    : [];
  const participantPhotos = meetingParticipantPhotoUrls({
    ownerOrgType: ctx.meeting.ownerOrgType,
    ownerOrgId: ctx.meeting.ownerOrgId,
    attendeeUserIds,
    canViewOwnerProfiles,
    vendorPeople,
    partnerContacts,
  });
  // Runtime includes SDP/ICE for other participants and must never be serialized.
  const { runtime: _runtime, providerRoomId: _room, ...occurrence } = ctx.occurrence;
  const provider = transcriptionProvider();
  const transcriptionAuthorization = await companyAuthorization(tx, ctx);
  const myParticipation = transcriptionAuthorization.authorized || await activePhoneCall(tx, ctx)
    ? participationState({ authorizationAcceptedAt: new Date() })
    : participationState({ authorizationAcceptedAt: await participationAccepted(tx, ctx) });
  let canManageAssistantInvitation = false;
  if (ctx.participant.role === "host" && !["ended", "cancelled"].includes(ctx.occurrence.status)) {
    try { const fresh = await validateAssistantSession(ctx.session, tx); canManageAssistantInvitation = sessionCanSeeOwner(fresh, ctx.meeting.ownerOrgType, ctx.meeting.ownerOrgId); } catch { /* Current authority is unavailable; invitation controls stay closed. */ }
  }
  const assistantParticipant = askVParticipantState({ invited: Boolean(ctx.occurrence.askvInvitedAt), paused: Boolean(ctx.occurrence.askvInvitedAt) && !transcription });
  return {
    occurrence: {
      ...occurrence, startedAt: ctx.runtime.startedAt ?? null, endedAt: ctx.runtime.endedAt ?? null,
      location: typeof _runtime?.location === "string" ? _runtime.location : "",
      meetingType: typeof _runtime?.meetingType === "string" ? _runtime.meetingType : "",
      mandatoryAttendance: _runtime?.mandatoryAttendance === true,
    },
    ...(occurrence.status === "scheduled" && canViewOwnerProfiles &&
      (ctx.meeting.createdById === ctx.session.userId || ctx.session.role === "admin" || ctx.session.membershipRole === "admin") &&
      { editableParticipants: ctx.all.filter(p => p.role === "participant" && !p.removedAt).map(p => p.userId) }),
    meeting: ctx.meeting, userId: ctx.session.userId, canManage: ctx.participant.role === "host", canManageAssistantInvitation, assistantInvitationVersion: meetingInvitationVersion(ctx.occurrence.runtime ?? {}), canModerate: ["host", "co_host"].includes(ctx.participant.role), canViewAttendance: privileged,
    transcription, nativeCaptureAvailable: provider === "native" && nativeTranscriptionAvailable(),
    streamingCaptureAvailable: provider === "assemblyai" && assemblyAIStreamingAvailable() && streamingTrialAudienceAllows(ctx.all.filter((participant) => !participant.removedAt).map((participant) => participant.userId)),
    transcriptionAuthorization,
    myConsent: consent[0]?.response ?? "pending", participationMode: myParticipation.mode, authorizationRequired: myParticipation.mode === "view_only", transcriptionIndicator: transcriptionAuthorization.authorized || ctx.occurrence.askvInvitedAt ? "persistent" : "off", assistantParticipant, mySpeakRequest: mySpeakRequest ?? null,
    participants: ctx.all.map((p) => { const presence = aggregateUserPresence(ctx.runtime, p.userId); return { userId: p.userId, displayName: names.get(p.userId) ?? "Attendee", photoUrl: participantPhotos.get(p.userId) ?? null, role: p.role, joinedAt: presence?.joinedAt, muted: p.muted, hostMutedAt: p.hostMutedAt, hostMutedById: p.hostMutedById, hostMuteGeneration: p.hostMuteGeneration, handRaisedAt: p.handRaisedAt, removedAt: p.removedAt, present: !p.removedAt && present.includes(p.userId), presenceKind: admitted.includes(p.userId) && !connected.includes(p.userId) ? "host_confirmed_invitation" : connected.includes(p.userId) ? "authenticated_device" : null, speaking: !p.removedAt && connected.includes(p.userId) && !p.muted && !p.hostMutedAt && Boolean(presence?.speaking) }; }),
    activity: visibleMeetingActivities(ctx.runtime, ctx.session.userId, ctx.all.filter((p) => !p.removedAt).map((p) => p.userId)),
    attendance: records, chat: messages.map((m) => {
      const safe = safeMeetingMessage(m);
      return safe ? { ...safe, displayName: m.messageType === "askv" ? "Ask V" : names.get(m.userId) ?? "Attendee" } : null;
    }).filter((message) => message !== null),
    artifacts: meetingArtifacts, transcript: transcript.map((s) => ({ ...s, displayName: names.get(s.speakerUserId ?? 0) ?? "Attendee" })),
    recap: liveRecap ?? meetingArtifacts.find((a) => a.artifactType === "summary")?.metadata ?? null,
  };
}));

router.post("/:occurrenceId/end", route(async (req, _res, tx, ctx) => {
  host(ctx);
  if (ctx.occurrence.status === "ended") return { ended: true };
  const endedAt = new Date();
  await saveRuntime(tx, ctx, { ...ctx.runtime, endedAt: endedAt.toISOString(), presence: {}, connections: {}, signals: [], activity: {} }, { status: "ended", transcriptState: "complete", recordingState: "off" });
  await tx.update(attendance).set({ leftAt: endedAt }).where(and(eq(attendance.occurrenceId, ctx.id), isNull(attendance.leftAt)));
  await tx.update(artifacts).set({ state: "complete" }).where(and(eq(artifacts.occurrenceId, ctx.id), eq(artifacts.artifactType, "transcript")));
  await tx.insert(chat).values({ occurrenceId: ctx.id, userId: ctx.session.userId, messageType: "system", body: "The host ended the meeting." });
  await audit(tx, ctx, "meeting.ended");
  if(ctx.meeting.admissionMode) await queueLiveMeetingNotification(tx,{userIds:ctx.all.filter(p=>p.admissionState==="pending"&&p.admissionRequestedAt&&!p.removedAt).map(p=>p.userId),occurrenceId:ctx.id,identity:"ended",title:"Meeting ended",body:ctx.meeting.title});
  afterCommit(req, () => closeAllAssemblyAIStreams(ctx.id));
  return { ended: true };
}));

const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf", "text/plain"]);
function publicMeetingFile(message: typeof chat.$inferSelect) {
  const attachment = message.attachment as Record<string, unknown> | null;
  return {
    ...message,
    attachment: attachment ? {
      fileName: String(attachment.fileName),
      contentType: String(attachment.contentType),
      byteSize: Number(attachment.byteSize),
      removedAt: typeof attachment.removedAt === "string" ? attachment.removedAt : null,
    } : null,
  };
}
const meetingAnswerMetadataSchema = z.object({
  kind: z.literal("askv_answer"),
  sourceFingerprint: z.string().min(1),
  sourceId: z.string().uuid(),
  sourceType: z.enum(["chat", "transcript"]),
  requestedByUserId: z.number().int().positive(),
  sourceCreatedAt: z.iso.datetime({ offset: true }).nullable(),
  sourceStartsAtMs: z.number().int().nonnegative().nullable(),
  sourceEndsAtMs: z.number().int().nonnegative().nullable(),
  answeredAt: z.iso.datetime({ offset: true }),
}).strict().superRefine((metadata, ctx) => {
  const chatShape = metadata.sourceCreatedAt !== null && metadata.sourceStartsAtMs === null && metadata.sourceEndsAtMs === null;
  const transcriptShape = metadata.sourceCreatedAt === null && metadata.sourceStartsAtMs !== null && metadata.sourceEndsAtMs !== null && metadata.sourceEndsAtMs >= metadata.sourceStartsAtMs;
  if ((metadata.sourceType === "chat" && !chatShape) || (metadata.sourceType === "transcript" && !transcriptShape)) {
    ctx.addIssue({ code: "custom", message: "Invalid meeting answer source provenance" });
  }
});
function safeMeetingMessage(message: typeof chat.$inferSelect) {
  if (message.messageType === "askv") {
    const parsed = meetingAnswerMetadataSchema.safeParse(message.attachment);
    if (!parsed.success) return null;
    const metadata = parsed.data;
    return {
      ...message,
      displayName: "Ask V",
      attachment: null,
      askv: {
        sourceId: metadata.sourceId,
        sourceType: metadata.sourceType,
        requestedByUserId: metadata.requestedByUserId,
        sourceCreatedAt: metadata.sourceCreatedAt,
        sourceStartsAtMs: metadata.sourceStartsAtMs,
        sourceEndsAtMs: metadata.sourceEndsAtMs,
        answeredAt: metadata.answeredAt,
      },
    };
  }
  return message.messageType === "attachment" ? publicMeetingFile(message) : message;
}
router.put("/:occurrenceId/files/:fileId", express.raw({ type: () => true, limit: "25mb" }), route(async (req, _res, tx, ctx) => {
  active(ctx);
  const id = z.string().uuid().parse(req.params.fileId);
  const recipientUserId = req.query.recipient ? z.coerce.number().int().positive().parse(req.query.recipient) : null;
  if (recipientUserId !== null && !ctx.all.some((p) => p.userId === recipientUserId && !p.removedAt)) throw new MeetingError(404, "Recipient not found");
  let decodedFileName: string;
  try { decodedFileName = decodeURIComponent(req.header("x-file-name") ?? ""); }
  catch { throw new MeetingError(400, "Invalid file name"); }
  const fileName = z.string().min(1).max(255).parse(decodedFileName);
  const contentType = (req.header("content-type") ?? "").split(";")[0];
  if (!allowedTypes.has(contentType) || !Buffer.isBuffer(req.body) || req.body.length === 0) throw new MeetingError(400, "Choose a photo, PDF, or text file");
  const sha256 = createHash("sha256").update(req.body).digest("hex");
  const [existing] = await tx.select().from(chat).where(eq(chat.id, id));
  if (existing) {
    const attachment = existing.attachment as Record<string, unknown> | null;
    const matches = existing.occurrenceId === ctx.id &&
      existing.userId === ctx.session.userId &&
      (existing.recipientUserId ?? null) === recipientUserId &&
      existing.messageType === "attachment" &&
      existing.body === fileName &&
      attachment?.fileName === fileName &&
      attachment?.contentType === contentType &&
      attachment?.byteSize === req.body.length &&
      attachment?.sha256 === sha256;
    if (!matches) throw new MeetingError(409, "This file was already submitted");
    return { ...publicMeetingFile(existing), replayed: true };
  }
  const storageKey = `/objects/meetings/${ctx.id}/${id}`;
  await getObjectStore().putObject(storageKey, contentType, req.body, { owner: String(ctx.session.userId), visibility: "private" });
  afterRollback(req, () => getObjectStore().deleteObject(storageKey));
  const [message] = await tx.insert(chat).values({ id, occurrenceId: ctx.id, userId: ctx.session.userId, recipientUserId, body: fileName, messageType: "attachment", attachment: { fileName, contentType, byteSize: req.body.length, storageKey, sha256 } }).returning();
  await indexMeetingRepositoryFile(tx,message,{type:ctx.meeting.ownerOrgType,id:ctx.meeting.ownerOrgId});
  await audit(tx, ctx, "meeting.file_added", { fileId: id, private: recipientUserId !== null });
  const activity = { ...ctx.runtime.activity }; delete activity[ctx.session.userId];
  await saveRuntime(tx, ctx, { ...ctx.runtime, activity });
  return { ...publicMeetingFile(message), replayed: false };
}));

router.get("/:occurrenceId/files/:fileId", async (req, res, next): Promise<Response | void> => {
  try {
    const file = await db.transaction(async (tx) => {
      const ctx = await context(req, tx);
      const id = z.string().uuid().parse(req.params.fileId);
      const [message] = await tx.select().from(chat).where(and(eq(chat.id, id), eq(chat.occurrenceId, ctx.id)));
      if (!message || !canReadMeetingMessage(ctx.session.userId, message.userId, message.recipientUserId) || !message.attachment || message.attachment.removedAt) throw new MeetingError(404, "File not found");
      const expectedKey = `/objects/meetings/${ctx.id}/${message.id}`;
      if (message.attachment.storageKey !== expectedKey) throw new MeetingError(404, "File not found");
      return { key: expectedKey, fileName: String(message.attachment.fileName), contentType: String(message.attachment.contentType) };
    });
    const object = await getObjectStore().getObject(file.key);
    if (!object) throw new MeetingError(404, "File not found");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `${file.contentType.startsWith("image/") || file.contentType === "application/pdf" ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    return res.type(file.contentType).send(object.body);
  } catch (error) {
    if (error instanceof MeetingError) return sendApiError(res, error.status, error.code, error.message);
    if (error instanceof z.ZodError) return sendApiError(res, 400, "work_hub.invalid_operation", "Invalid file request");
    return next(error);
  }
});

router.delete("/:occurrenceId/files/:fileId", route(async (req, _res, tx, ctx) => {
  host(ctx);
  const id = z.string().uuid().parse(req.params.fileId);
  const [message] = await tx.select().from(chat).where(and(eq(chat.id, id), eq(chat.occurrenceId, ctx.id)));
  if (!message?.attachment || !canReadMeetingMessage(ctx.session.userId, message.userId, message.recipientUserId)) throw new MeetingError(404, "File not found");
  await tx.update(chat).set({ attachment: { ...message.attachment, removedAt: new Date().toISOString(), removedById: ctx.session.userId } }).where(eq(chat.id, id));
  await audit(tx, ctx, "meeting.file_removed", { fileId: id });
  return { removed: true };
}));

export default router;
router.get("/:occurrenceId/chat/operations/:messageId", route(async (req, _res, tx, ctx) => {
  active(ctx);
  await requireParticipation(tx, ctx);
  const id = z.uuid().parse(req.params.messageId);
  const [message] = await tx.select().from(chat).where(and(eq(chat.id, id), eq(chat.occurrenceId, ctx.id), eq(chat.userId, ctx.session.userId)));
  if (!message) return { receipt: null };
  if (message.messageType !== "typed") throw new MeetingError(409, "Message identifier conflict");
  if (message.recipientUserId !== null && !ctx.all.some(p => p.userId === message.recipientUserId && !p.removedAt)) throw new MeetingError(403, "Recipient is no longer available");
  return { receipt: meetingMessageReceipt({ id:message.id, occurrenceId:message.occurrenceId, userId:message.userId, body:message.body, recipientUserId:message.recipientUserId, createdAt:message.createdAt, messageType:message.messageType }) };
}, true));
