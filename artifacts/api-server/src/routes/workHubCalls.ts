import { Router, raw, type IRouter } from "express";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db,
  usersTable,
  workHubCallsTable,
  workHubVoicemailTable,
  workHubCallSettingsTable,
  workHubMeetingsTable,
  workHubMeetingOccurrencesTable,
  workHubMeetingParticipantsTable,
  workHubMeetingParticipationAuthorizationsTable,
  workHubAudioLeasesTable,
  workHubMeetingArtifactsTable,
  workHubTranscriptSegmentsTable,
  vendorsTable,
  userOrgMembershipsTable,
} from "@workspace/db";
import { getSessionFromRequest, type SessionPayload } from "../lib/session";
import { sendApiError } from "../lib/apiError";
import { WorkHubAccessError } from "../work-hub/context-access";
import { authorizeCallContact as authorizedContact } from "../work-hub/call-access";
import { executeWorkHubCommand } from "../work-hub/commands";
import { isWorkHubEnabled } from "../work-hub/feature-access";
import { getObjectStore } from "../lib/objectStore";
import { notifyUsers } from "./notifications";
import { transcribeCallVoicemail } from "../work-hub/call-voicemail-transcription";
import {
  callCanTransition,
  validVoicemailAudio,
} from "../work-hub/calls-policy";
import {
  deviceCoordinator,
  WorkHubDeviceError,
  type DeviceActor,
} from "../work-hub/device-coordinator";
import {
  meetingDeviceConnections,
  type MeetingRuntime,
} from "../work-hub/meeting-runtime";
import { authorizeCallTranscript } from "../work-hub/call-transcript-access";
import {
  openCallStream,
  appendCallStream,
  closeCallStream,
} from "../work-hub/call-transcript-stream";
import { audioLeaseService } from "../work-hub/audio-lease-database";
import { liveKitCallToken } from "../work-hub/livekit-call";
import { acceptParticipationAuthorization } from "../services/meeting-participation";
import { nativeTranscriptionAvailable } from "../work-hub/native-transcription";
const router: IRouter = Router();
type Actor = SessionPayload & { userId: number };
const uuid = z.string().uuid();
function ownerForActor(a: Actor) {
  const id = a.vendorId ?? a.partnerId;
  return id
    ? { type: (a.vendorId ? "vendor" : "partner") as "vendor" | "partner", id }
    : null;
}
async function ownedCall(a: Actor, id: string, includeInvited = false) {
  const callId = uuid.parse(id);
  const [call] = await db
    .select()
    .from(workHubCallsTable)
    .where(
      and(
        eq(workHubCallsTable.id, callId),
        or(
          eq(workHubCallsTable.callerUserId, a.userId),
          eq(workHubCallsTable.recipientUserId, a.userId),
        ),
      ),
    )
    .limit(1);
  if (call) return call;
  const [guest] = await db
    .select({ call: workHubCallsTable })
    .from(workHubCallsTable)
    .innerJoin(
      workHubMeetingParticipantsTable,
      and(
        eq(workHubMeetingParticipantsTable.occurrenceId, workHubCallsTable.occurrenceId),
        eq(workHubMeetingParticipantsTable.userId, a.userId),
        isNull(workHubMeetingParticipantsTable.removedAt),
        inArray(workHubMeetingParticipantsTable.rsvp, includeInvited ? ["accepted", "invited"] : ["accepted"]),
      ),
    )
    .where(eq(workHubCallsTable.id, callId))
    .limit(1);
  if (!guest) throw new WorkHubAccessError("not_found");
  return guest.call;
}
const CALL_RING_TIMEOUT_MS = 60_000;

async function expireCalls(
  userId: number,
  owner: ReturnType<typeof ownerForActor>,
) {
  const expired = await db.transaction(async (tx) => {
    const expired = await tx
      .update(workHubCallsTable)
      .set({ status: "missed", endedAt: new Date() })
      .where(
        and(
          eq(workHubCallsTable.status, "ringing"),
          lt(workHubCallsTable.createdAt, new Date(Date.now() - CALL_RING_TIMEOUT_MS)),
          or(
            eq(workHubCallsTable.callerUserId, userId),
            eq(workHubCallsTable.recipientUserId, userId),
          ),
        ),
      )
      .returning();
    if (expired.length)
      await tx
        .update(workHubMeetingOccurrencesTable)
        .set({ status: "ended", endsAt: new Date() })
        .where(
          inArray(
            workHubMeetingOccurrencesTable.id,
            expired.map((c) => c.occurrenceId),
          ),
        );
    return expired;
  });
  if (owner && expired.length > 0) {
    await Promise.allSettled(
      expired.flatMap((call) =>
        [call.callerUserId, call.recipientUserId].map((recipientUserId) =>
          deviceCoordinator.publishUserEvent(
            { userId: recipientUserId, owner },
            {
              eventType: "work_hub.call.missed",
              payload: {
                context: { kind: "meeting", id: call.occurrenceId },
                subject: { type: "work_hub_call", id: call.id },
                callId: call.id,
                occurrenceId: call.occurrenceId,
                status: "missed",
              },
            },
          ),
        ),
      ),
    );
  }
}
router.use("/work-hub", async (req, res, next) => {
  if (!(await isWorkHubEnabled()))
    return sendApiError(res, 404, "work_hub.not_found", "Not found");
  const a = getSessionFromRequest(req);
  if (!a?.userId)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  res.locals.callActor = a;
  return next();
});
router.get("/work-hub/calls/settings", async (_req, res) => {
  const [settings] = await db
    .select()
    .from(workHubCallSettingsTable)
    .where(eq(workHubCallSettingsTable.userId, res.locals.callActor.userId))
    .limit(1);
  return res.json(settings ?? { available: true, speedDial: [] });
});
router.put("/work-hub/calls/settings", async (req, res) => {
  const a = res.locals.callActor as Actor;
  const p = z
    .object({
      available: z.boolean().optional(),
      speedDial: z.array(z.number().int().positive()).max(30).optional(),
      speedDialContact: z.object({
        id: z.number().int().positive(),
        saved: z.boolean(),
      }).optional(),
    })
    .refine(
      (value) => value.available !== undefined || value.speedDial !== undefined || value.speedDialContact !== undefined,
    )
    .refine((value) => !value.speedDial || !value.speedDialContact)
    .parse(req.body);
  const contact = p.speedDialContact;
  for (const id of p.speedDial ?? []) await authorizedContact(a, id);
  if (contact?.saved) await authorizedContact(a, contact.id);

  const settings = await db.transaction(async tx => {
    await tx.insert(workHubCallSettingsTable).values({ userId: a.userId }).onConflictDoNothing();
    const [current] = await tx.select().from(workHubCallSettingsTable)
      .where(eq(workHubCallSettingsTable.userId, a.userId)).for("update");
    let speedDial = p.speedDial ?? current.speedDial;
    if (contact) {
      if (!contact.saved) {
        speedDial = speedDial.filter(id => id !== contact.id);
      } else if (!speedDial.includes(contact.id)) {
        if (speedDial.length >= 30) return null;
        speedDial = [...speedDial, contact.id];
      }
    }
    const [updated] = await tx.update(workHubCallSettingsTable)
      .set({ available: p.available ?? current.available, speedDial })
      .where(eq(workHubCallSettingsTable.userId, a.userId))
      .returning();
    return updated;
  });
  if (!settings)
    return sendApiError(res, 400, "work_hub.speed_dial_full", "Speed dial holds up to 30 contacts. Remove a contact before adding another.");
  return res.json(settings);
});
router.get("/work-hub/calls", async (req, res) => {
  const a = res.locals.callActor as Actor;
  await expireCalls(a.userId, ownerForActor(a));
  const filter = z
    .enum(["all", "incoming", "outgoing", "missed", "live"])
    .parse(req.query.filter ?? "all");
  if (filter === "live") res.setHeader("Cache-Control", "private, no-store");
  const callId = uuid.optional().parse(req.query.callId);
  const rows = await db
    .select()
    .from(workHubCallsTable)
    .where(
      and(
        or(
          eq(workHubCallsTable.callerUserId, a.userId),
          eq(workHubCallsTable.recipientUserId, a.userId),
        ),
        callId ? eq(workHubCallsTable.id, callId) : undefined,
        filter === "live" ? inArray(workHubCallsTable.status, ["ringing", "active"]) : undefined,
        filter === "incoming" || filter === "missed"
          ? eq(workHubCallsTable.recipientUserId, a.userId)
          : filter === "outgoing"
            ? eq(workHubCallsTable.callerUserId, a.userId)
            : undefined,
        filter === "missed"
          ? inArray(workHubCallsTable.status, [
              "missed",
              "declined",
              "busy",
              "unavailable",
            ])
          : undefined,
      ),
    )
    .orderBy(desc(workHubCallsTable.createdAt))
    .limit(100);
  const guestRsvp = new Map<string, string>();
  if (filter === "live" || filter === "all" || filter === "incoming") {
    const invited = await db
      .select({ call: workHubCallsTable, rsvp: workHubMeetingParticipantsTable.rsvp })
      .from(workHubMeetingParticipantsTable)
      .innerJoin(workHubCallsTable, eq(workHubCallsTable.occurrenceId, workHubMeetingParticipantsTable.occurrenceId))
      .where(and(
        eq(workHubMeetingParticipantsTable.userId, a.userId),
        isNull(workHubMeetingParticipantsTable.removedAt),
        inArray(workHubMeetingParticipantsTable.rsvp, filter === "incoming" ? ["invited"] : ["invited", "accepted"]),
        eq(workHubCallsTable.status, "active"),
        callId ? eq(workHubCallsTable.id, callId) : undefined,
      ));
    for (const row of invited) {
      if (row.call.callerUserId === a.userId || row.call.recipientUserId === a.userId) continue;
      if (rows.some(existing => existing.id === row.call.id)) continue;
      guestRsvp.set(row.call.id, row.rsvp);
      rows.push(row.call);
    }
  }
  const ids = [
    ...new Set(rows.flatMap((r) => [r.callerUserId, r.recipientUserId])),
  ];
  const people = ids.length
    ? await db
        .select({ id: usersTable.id, displayName: usersTable.displayName })
        .from(usersTable)
        .where(inArray(usersTable.id, ids))
    : [];
  const transcriptCalls = rows.length && filter !== "live"
    ? await db
        .select({ occurrenceId: workHubMeetingArtifactsTable.occurrenceId })
        .from(workHubMeetingArtifactsTable)
        .innerJoin(
          workHubTranscriptSegmentsTable,
          eq(
            workHubTranscriptSegmentsTable.artifactId,
            workHubMeetingArtifactsTable.id,
          ),
        )
        .where(
          and(
            inArray(
              workHubMeetingArtifactsTable.occurrenceId,
              rows.map((r) => r.occurrenceId),
            ),
            eq(workHubMeetingArtifactsTable.artifactType, "transcript"),
          ),
        )
    : [];
  return res.json(
    rows.map((r) => {
      const invited = guestRsvp.get(r.id) === "invited";
      return {
        transcriptAvailable: transcriptCalls.some(
          (t) => t.occurrenceId === r.occurrenceId,
        ),
        ...r,
        incoming: invited || r.recipientUserId === a.userId,
        status: invited ? "ringing" : r.status,
        ...(guestRsvp.has(r.id) ? { guest: true } : {}),
        callerName: people.find((p) => p.id === r.callerUserId)?.displayName,
        recipientName: people.find((p) => p.id === r.recipientUserId)
          ?.displayName,
      };
    }),
  );
});
router.get("/work-hub/calls/voicemail-capability", (_req,res) => res.json({ directVoicemail: true }));
router.post("/work-hub/calls", async (req, res) => {
  const a = res.locals.callActor as Actor;
  const p = z
    .object({ recipientUserId: z.number().int().positive(), operationId: uuid, delivery: z.literal("voicemail").optional() })
    .parse(req.body);
  const { owner, recipient } = await authorizedContact(a, p.recipientUserId);
  await expireCalls(a.userId, owner);
  await expireCalls(p.recipientUserId, owner);
  const result = await executeWorkHubCommand(
    { userId: a.userId, source: "web" },
    "call.create",
    {
      operationId: p.operationId,
      owner,
      context: { kind: "organization", id: owner.id },
      expectedVersion: null,
      payloadVersion: 1,
      payload: p,
    },
    async (tx) => {
      for (const userId of [a.userId, p.recipientUserId].sort((x, y) => x - y))
        await tx.execute(sql`select pg_advisory_xact_lock(73009, ${userId})`);
      const [settings] = await tx
        .select()
        .from(workHubCallSettingsTable)
        .where(eq(workHubCallSettingsTable.userId, p.recipientUserId))
        .limit(1);
      const [busy] = await tx
        .select()
        .from(workHubCallsTable)
        .where(
          and(
            inArray(workHubCallsTable.status, ["ringing", "active"]),
            gt(
              workHubCallsTable.createdAt,
              new Date(Date.now() - 2 * 60 * 60_000),
            ),
            or(
              inArray(workHubCallsTable.callerUserId, [
                a.userId,
                p.recipientUserId,
              ]),
              inArray(workHubCallsTable.recipientUserId, [
                a.userId,
                p.recipientUserId,
              ]),
            ),
          ),
        )
        .limit(1);
      const status = p.delivery === "voicemail" ? "voicemail" :
        settings?.available === false
          ? "unavailable"
          : busy
            ? "busy"
            : "ringing";
      const [meeting] = await tx
        .insert(workHubMeetingsTable)
        .values({
          ownerOrgType: owner.type,
          ownerOrgId: owner.id,
          title: `${p.delivery === "voicemail" ? "Private audio message to" : "Internal call with"} ${recipient.displayName}`,
          timezone: "UTC",
          recordingAllowed: false,
          createdById: a.userId,
        })
        .returning();
      const [occurrence] = await tx
        .insert(workHubMeetingOccurrencesTable)
        .values({
          meetingId: meeting.id,
          startsAt: new Date(),
          status: status === "ringing" ? "scheduled" : "ended",
          endsAt: status === "ringing" ? null : new Date(),
        })
        .returning();
      const [call] = await tx
        .insert(workHubCallsTable)
        .values({
          callerUserId: a.userId,
          recipientUserId: p.recipientUserId,
          occurrenceId: occurrence.id,
          status,
          endedAt: status === "ringing" ? null : new Date(),
        })
        .returning();
      // Neither party can join audio before acceptance; consent grants both participants atomically.
      return call;
    },
  );
  if (!result.replayed && result.resource.status === "ringing")
    await notifyUsers([p.recipientUserId], {
      type: "work_hub_call",
      category: "system",
      title: "Incoming internal call",
      body: a.displayName ?? "A VNDRLY contact is calling",
      link: `/work-hub/calls?callId=${result.resource.id}`,
      dedupeKey: `call:${result.resource.id}`,
      pushData: {
        callExpiresAt: Math.floor((new Date(result.resource.createdAt).getTime() + CALL_RING_TIMEOUT_MS) / 1000),
      },
    });
  return res.status(result.replayed ? 200 : 201).json(result.resource);
});
router.post("/work-hub/calls/:id/respond", async (req, res) => {
  const a = res.locals.callActor as Actor;
  const { action, deviceId, connectionId } = z
    .object({
      action: z.enum(["accept", "decline", "end"]),
      deviceId: uuid.optional(),
      connectionId: uuid.optional(),
    })
    .refine(
      (value) =>
        (value.deviceId === undefined) === (value.connectionId === undefined),
      "Device and connection must be provided together",
    )
    .parse(req.body);
  const owner = ownerForActor(a);
  const deviceActor: DeviceActor | null = owner
    ? { userId: a.userId, owner }
    : null;
  if (action === "accept" && deviceId && connectionId) {
    if (!deviceActor) throw new WorkHubAccessError("forbidden");
    await deviceCoordinator.requireDeviceConnection(
      deviceActor,
      deviceId,
      connectionId,
    );
  }
  await expireCalls(a.userId, owner);
  await ownedCall(a, req.params.id, true);
  const result = await db.transaction(async (tx) => {
    const [call] = await tx
      .select()
      .from(workHubCallsTable)
      .where(eq(workHubCallsTable.id, req.params.id))
      .for("update")
      .limit(1);
    const [guestSeat] = await tx
      .select()
      .from(workHubMeetingParticipantsTable)
      .where(and(
        eq(workHubMeetingParticipantsTable.occurrenceId, call.occurrenceId),
        eq(workHubMeetingParticipantsTable.userId, a.userId),
        isNull(workHubMeetingParticipantsTable.removedAt),
      ))
      .limit(1);
    const addedParty = Boolean(guestSeat) && call.callerUserId !== a.userId && call.recipientUserId !== a.userId;
    if (addedParty && guestSeat && (action === "decline" || action === "end" || (action === "accept" && guestSeat.rsvp === "accepted"))) {
      if (action !== "accept") {
        await tx.update(workHubMeetingParticipantsTable).set({ rsvp: "declined", removedAt: new Date() }).where(eq(workHubMeetingParticipantsTable.id, guestSeat.id));
      }
      return { call, selectedAudioOwner: action === "accept" && Boolean(deviceId), transitioned: action !== "accept", guestOnly: true };
    }
    if (addedParty && guestSeat?.rsvp === "invited" && action === "accept" && call.status === "active") {
      await tx.update(workHubMeetingParticipantsTable).set({ rsvp: "accepted" }).where(eq(workHubMeetingParticipantsTable.id, guestSeat.id));
      const [callMeeting] = await tx
        .select({ policyVersion: workHubMeetingsTable.policyVersion })
        .from(workHubMeetingOccurrencesTable)
        .innerJoin(workHubMeetingsTable, eq(workHubMeetingsTable.id, workHubMeetingOccurrencesTable.meetingId))
        .where(eq(workHubMeetingOccurrencesTable.id, call.occurrenceId))
        .limit(1);
      if (callMeeting) {
        const authorization = acceptParticipationAuthorization({ userId: a.userId, policyVersion: callMeeting.policyVersion, source: "in_meeting" });
        await tx.insert(workHubMeetingParticipationAuthorizationsTable).values({
          userId: authorization.userId,
          policyVersion: authorization.policyVersion,
          source: authorization.source,
          acceptedAt: authorization.acceptedAt,
          revokedAt: null,
        }).onConflictDoUpdate({
          target: [workHubMeetingParticipationAuthorizationsTable.userId, workHubMeetingParticipationAuthorizationsTable.policyVersion],
          set: { source: authorization.source, acceptedAt: authorization.acceptedAt, revokedAt: null },
        });
      }
      let audioLease: { token: string; generation: number; expiresAt: Date } | undefined;
      if (deviceId) {
        const token = randomBytes(32).toString("base64url");
        const expiresAt = new Date(Date.now() + 20_000);
        const [lease] = await tx.insert(workHubAudioLeasesTable).values({
          occurrenceId: call.occurrenceId,
          userId: a.userId,
          deviceId,
          generation: 1,
          tokenHash: createHash("sha256").update(token).digest("hex"),
          state: "active",
          expiresAt,
          pendingDeviceId: null,
          offerTokenHash: null,
          offerExpiresAt: null,
          updatedAt: new Date(),
        }).onConflictDoNothing().returning();
        if (lease) audioLease = { token, generation: lease.generation, expiresAt: lease.expiresAt };
      }
      return { call, selectedAudioOwner: Boolean(deviceId), transitioned: true, guestOnly: true, ...(audioLease ? { audioLease } : {}) };
    }
    if (
      action === "accept" &&
      call.status === "active" &&
      call.recipientUserId === a.userId
    )
      return {
        call,
        selectedAudioOwner: Boolean(
          deviceId &&
          call.answeredDeviceId === deviceId &&
          call.answeredConnectionId === connectionId,
        ),
        transitioned: false,
      };
    if (action === "end" && call.endedAt)
      return { call, selectedAudioOwner: false, transitioned: false };
    if (
      action === "decline" &&
      call.status === "declined" &&
      call.recipientUserId === a.userId
    )
      return { call, selectedAudioOwner: false, transitioned: false };
    if (
      !callCanTransition(call.status, action, call.recipientUserId === a.userId)
    )
      throw new WorkHubAccessError("forbidden");
    let audioLease:
      | { token: string; generation: number; expiresAt: Date }
      | undefined;
    if (action === "accept") {
      await tx
        .insert(workHubMeetingParticipantsTable)
        .values([
          {
            occurrenceId: call.occurrenceId,
            userId: call.callerUserId,
            role: "host",
            rsvp: "accepted",
          },
          {
            occurrenceId: call.occurrenceId,
            userId: call.recipientUserId,
            role: "participant",
            rsvp: "accepted",
          },
        ])
        .onConflictDoNothing();
      const [callMeeting] = await tx
        .select({ policyVersion: workHubMeetingsTable.policyVersion })
        .from(workHubMeetingOccurrencesTable)
        .innerJoin(workHubMeetingsTable, eq(workHubMeetingsTable.id, workHubMeetingOccurrencesTable.meetingId))
        .where(eq(workHubMeetingOccurrencesTable.id, call.occurrenceId))
        .limit(1);
      if (callMeeting) {
        for (const userId of [call.callerUserId, call.recipientUserId]) {
          const authorization = acceptParticipationAuthorization({ userId, policyVersion: callMeeting.policyVersion, source: "in_meeting" });
          await tx.insert(workHubMeetingParticipationAuthorizationsTable).values({
            userId: authorization.userId,
            policyVersion: authorization.policyVersion,
            source: authorization.source,
            acceptedAt: authorization.acceptedAt,
            revokedAt: null,
          }).onConflictDoUpdate({
            target: [workHubMeetingParticipationAuthorizationsTable.userId, workHubMeetingParticipationAuthorizationsTable.policyVersion],
            set: { source: authorization.source, acceptedAt: authorization.acceptedAt, revokedAt: null },
          });
        }
      }
      if (deviceId) {
        const token = randomBytes(32).toString("base64url");
        const expiresAt = new Date(Date.now() + 20_000);
        const [lease] = await tx
          .insert(workHubAudioLeasesTable)
          .values({
            occurrenceId: call.occurrenceId,
            userId: a.userId,
            deviceId,
            generation: 1,
            tokenHash: createHash("sha256").update(token).digest("hex"),
            state: "active",
            expiresAt,
            pendingDeviceId: null,
            offerTokenHash: null,
            offerExpiresAt: null,
            updatedAt: new Date(),
          })
          .onConflictDoNothing()
          .returning();
        if (!lease) throw new WorkHubAccessError("forbidden");
        audioLease = {
          token,
          generation: lease.generation,
          expiresAt: lease.expiresAt,
        };
      }
    } else
      await tx
        .update(workHubMeetingOccurrencesTable)
        .set({
          status: "ended",
          endsAt: new Date(),
          recordingState: "off",
          transcriptState: "off",
        })
        .where(eq(workHubMeetingOccurrencesTable.id, call.occurrenceId));
    const [updated] = await tx
      .update(workHubCallsTable)
      .set(
        action === "accept"
          ? {
              status: "active",
              answeredAt: new Date(),
              answeredDeviceId: deviceId ?? null,
              answeredConnectionId: connectionId ?? null,
            }
          : {
              status:
                action === "decline"
                  ? "declined"
                  : call.status === "ringing"
                    ? "missed"
                    : "ended",
              endedAt: new Date(),
            },
      )
      .where(eq(workHubCallsTable.id, call.id))
      .returning();
    return {
      call: updated,
      selectedAudioOwner: Boolean(deviceId),
      transitioned: true,
      ...(audioLease ? { audioLease } : {}),
    };
  });
  const guestOnly = "guestOnly" in result && result.guestOnly;
  if (result.transitioned && owner && !guestOnly) {
    const eventType = `work_hub.call.${action === "accept" ? "answered" : action === "decline" ? "declined" : "ended"}`;
    const payload = {
      context: { kind: "meeting", id: result.call.occurrenceId },
      subject: { type: "work_hub_call", id: result.call.id },
      callId: result.call.id,
      occurrenceId: result.call.occurrenceId,
      status: result.call.status,
      answeringDeviceId: result.call.answeredDeviceId ?? null,
    };
    await Promise.allSettled(
      [result.call.callerUserId, result.call.recipientUserId].map((userId) =>
        deviceCoordinator.publishUserEvent(
          { userId, owner },
          { eventType, payload },
        ),
      ),
    );
  }
  return res.json({
    ...result.call,
    selectedAudioOwner: result.selectedAudioOwner,
    answeringDeviceId: result.call.answeredDeviceId ?? null,
    answeringConnectionId: result.call.answeredConnectionId ?? null,
    ...(result.audioLease ? { audioLease: result.audioLease } : {}),
  });
});
router.post("/work-hub/calls/:id/livekit", async (req, res) => {
  const a = res.locals.callActor as Actor;
  const call = await ownedCall(a, String(req.params.id));
  if (call.status !== "ringing" && call.status !== "active") {
    return sendApiError(res, 409, "call.not_live", "This call is not live.");
  }
  try {
    return res.json(await liveKitCallToken(a.userId, call.id));
  } catch (cause) {
    if (cause instanceof Error && cause.message === "livekit.unconfigured") {
      return sendApiError(res, 503, "call.livekit_unconfigured", "Call audio is not available.");
    }
    throw cause;
  }
});
router.post("/work-hub/calls/:id/invite", async (req, res) => {
  const a = res.locals.callActor as Actor;
  const { recipientUserId } = z.object({ recipientUserId: z.number().int().positive() }).parse(req.body);
  const call = await ownedCall(a, String(req.params.id));
  if (call.status !== "active") return sendApiError(res, 409, "call.not_live", "Add someone after the call is answered.");
  if (recipientUserId === a.userId || recipientUserId === call.callerUserId || recipientUserId === call.recipientUserId) {
    return sendApiError(res, 409, "call.already_on_call", "That person is already on this call.");
  }
  const { owner } = await authorizedContact(a, recipientUserId);
  const [busy] = await db.select({ id: workHubCallsTable.id }).from(workHubCallsTable).where(and(
    inArray(workHubCallsTable.status, ["ringing", "active"]),
    or(eq(workHubCallsTable.callerUserId, recipientUserId), eq(workHubCallsTable.recipientUserId, recipientUserId)),
  )).limit(1);
  if (busy) return sendApiError(res, 409, "call.busy", "That person is already on a call.");
  const [existing] = await db.select().from(workHubMeetingParticipantsTable).where(and(
    eq(workHubMeetingParticipantsTable.occurrenceId, call.occurrenceId),
    eq(workHubMeetingParticipantsTable.userId, recipientUserId),
  )).limit(1);
  if (existing && !existing.removedAt && (existing.rsvp === "invited" || existing.rsvp === "accepted")) {
    return sendApiError(res, 409, "call.already_on_call", "That person is already on this call.");
  }
  const seated = await db.select({ id: workHubMeetingParticipantsTable.id }).from(workHubMeetingParticipantsTable).where(and(
    eq(workHubMeetingParticipantsTable.occurrenceId, call.occurrenceId),
    isNull(workHubMeetingParticipantsTable.removedAt),
    inArray(workHubMeetingParticipantsTable.rsvp, ["accepted", "invited"]),
  ));
  if (seated.length >= 3) return sendApiError(res, 409, "call.full", "This call already has three people.");
  if (existing) {
    await db.update(workHubMeetingParticipantsTable).set({ rsvp: "invited", removedAt: null }).where(eq(workHubMeetingParticipantsTable.id, existing.id));
  } else {
    await db.insert(workHubMeetingParticipantsTable).values({
      occurrenceId: call.occurrenceId,
      userId: recipientUserId,
      role: "participant",
      rsvp: "invited",
    });
  }
  await notifyUsers([recipientUserId], {
    type: "work_hub_call",
    category: "system",
    title: "Added to a call",
    body: `${a.displayName ?? "A VNDRLY contact"} added you to a call`,
    link: `/work-hub/calls?callId=${call.id}`,
    dedupeKey: `call-invite:${call.id}:${recipientUserId}`,
  });
  if (owner) {
    await deviceCoordinator.publishUserEvent({ userId: recipientUserId, owner }, {
      eventType: "work_hub.call.invited",
      payload: { context: { kind: "meeting", id: call.occurrenceId }, subject: { type: "work_hub_call", id: call.id }, callId: call.id, occurrenceId: call.occurrenceId, status: "ringing" },
    });
  }
  return res.json({ invited: true, userId: recipientUserId });
});
router.get("/work-hub/voicemail", async (_req, res) => {
  const rows = await db
    .select({
      id: workHubVoicemailTable.id,
      callId: workHubVoicemailTable.callId,
      senderUserId: workHubVoicemailTable.senderUserId,
      senderName: usersTable.displayName,
      durationMs: workHubVoicemailTable.durationMs,
      transcript: workHubVoicemailTable.transcript,
      transcriptionState: workHubVoicemailTable.transcriptionState,
      createdAt: workHubVoicemailTable.createdAt,
      readAt: workHubVoicemailTable.readAt,
    })
    .from(workHubVoicemailTable)
    .innerJoin(
      usersTable,
      eq(usersTable.id, workHubVoicemailTable.senderUserId),
    )
    .where(
      and(
        eq(workHubVoicemailTable.recipientUserId, res.locals.callActor.userId),
        isNull(workHubVoicemailTable.deletedAt),
      ),
    )
    .orderBy(desc(workHubVoicemailTable.createdAt))
    .limit(100);
  return res.json(rows);
});
router.post(
  "/work-hub/calls/:id/voicemail",
  raw({ type: "audio/*", limit: "4mb" }),
  async (req, res) => {
    const a = res.locals.callActor as Actor;
    const call = await ownedCall(a, req.params.id);
    const id = uuid.parse(req.header("x-operation-id"));
    const durationMs = z.coerce
      .number()
      .int()
      .min(1)
      .max(120000)
      .parse(req.header("x-duration-ms"));
    const contentType = (req.header("content-type") ?? "").split(";")[0]!;
    if (
      call.callerUserId !== a.userId ||
      !["missed", "declined", "busy", "unavailable", "voicemail"].includes(call.status)
    )
      throw new WorkHubAccessError("forbidden");
    if (
      !Buffer.isBuffer(req.body) ||
      !validVoicemailAudio(contentType, req.body)
    )
      return sendApiError(
        res,
        400,
        "work_hub.invalid_audio",
        "Record a supported audio message up to two minutes and 4 MB",
      );
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${id}))`);
      const [existing] = await tx
        .select()
        .from(workHubVoicemailTable)
        .where(eq(workHubVoicemailTable.id, id))
        .limit(1);
      if (existing) {
        if (existing.callId !== call.id || existing.senderUserId !== a.userId)
          throw new WorkHubAccessError("forbidden");
        return { id: existing.id, replayed: true };
      }
      const storageKey = `/objects/work-hub-voicemail/${call.recipientUserId}/${id}`;
      await getObjectStore().putObject(storageKey, contentType, req.body, {
        owner: `voicemail:${id}`,
        visibility: "private",
      });
      await tx.insert(workHubVoicemailTable).values({
        id,
        callId: call.id,
        recipientUserId: call.recipientUserId,
        senderUserId: a.userId,
        storageKey,
        contentType,
        durationMs,
      });
      return { id, replayed: false };
    });
    if (!result.replayed) {
      await notifyUsers([call.recipientUserId], {
        type: "work_hub_voicemail",
        category: "system",
        title: "New private voicemail",
        body: "An internal contact left you an audio message",
        link: "/work-hub/calls",
        dedupeKey: `voicemail:${id}`,
      });
      const owner = ownerForActor(a);
      if (owner)
        await deviceCoordinator.publishUserEvent(
          { userId: call.recipientUserId, owner },
          {
            eventType: "work_hub.voicemail.created",
            payload: {
              context: { kind: "meeting", id: call.occurrenceId },
              subject: { type: "work_hub_voicemail", id },
              callId: call.id,
            },
          },
        );
    }
    void transcribeCallVoicemail(a, id).catch(() => undefined);
    return res.status(result.replayed ? 200 : 201).json(result);
  },
);
async function privateVoicemail(userId: number, id: string) {
  const [row] = await db
    .select()
    .from(workHubVoicemailTable)
    .where(
      and(
        eq(workHubVoicemailTable.id, uuid.parse(id)),
        eq(workHubVoicemailTable.recipientUserId, userId),
        isNull(workHubVoicemailTable.deletedAt),
      ),
    )
    .limit(1);
  if (!row) throw new WorkHubAccessError("not_found");
  return row;
}
router.get("/work-hub/voicemail/:id/audio", async (req, res) => {
  const a = res.locals.callActor as Actor;
  const row = await privateVoicemail(a.userId, req.params.id);
  const object = await getObjectStore().getObject(row.storageKey);
  if (!object)
    return sendApiError(
      res,
      404,
      "work_hub.audio_missing",
      "Audio is unavailable",
    );
  const changed = await db
    .update(workHubVoicemailTable)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(workHubVoicemailTable.id, row.id),
        isNull(workHubVoicemailTable.readAt),
      ),
    )
    .returning({ id: workHubVoicemailTable.id });
  const owner = ownerForActor(a);
  if (owner && changed[0])
    await deviceCoordinator.publishUserEvent(
      { userId: a.userId, owner },
      {
        eventType: "work_hub.voicemail.read",
        payload: {
          context: { kind: "meeting", id: row.callId },
          subject: { type: "work_hub_voicemail", id: row.id },
        },
      },
    );
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.type(row.contentType).send(object.body);
});
router.delete("/work-hub/voicemail/:id", async (req, res) => {
  const a = res.locals.callActor as Actor;
  const [row] = await db
    .select()
    .from(workHubVoicemailTable)
    .where(
      and(
        eq(workHubVoicemailTable.id, uuid.parse(req.params.id)),
        eq(workHubVoicemailTable.recipientUserId, a.userId),
      ),
    )
    .limit(1);
  if (!row) throw new WorkHubAccessError("not_found");
  if (row.deletedAt) return res.json({ deleted: true });
  await db
    .update(workHubVoicemailTable)
    .set({ deletedAt: new Date() })
    .where(eq(workHubVoicemailTable.id, row.id));
  const owner = ownerForActor(a);
  if (owner)
    await deviceCoordinator.publishUserEvent(
      { userId: a.userId, owner },
      {
        eventType: "work_hub.voicemail.deleted",
        payload: {
          context: { kind: "meeting", id: row.callId },
          subject: { type: "work_hub_voicemail", id: row.id },
        },
      },
    );
  return res.json({ deleted: true });
});
router.post("/work-hub/voicemail/:id/transcribe", async (req, res) => {
  const row = await privateVoicemail(
    res.locals.callActor.userId,
    req.params.id,
  );
  if (row.transcript) return res.json({ text: row.transcript });
  await transcribeCallVoicemail(res.locals.callActor, row.id);
  const updated = await privateVoicemail(res.locals.callActor.userId, row.id);
  return res.json({
    text: updated.transcript,
    state: updated.transcriptionState,
  });
});
async function callAudioAuthority(req: any, actor: Actor, callId: string) {
  const row = await authorizeCallTranscript(actor, callId, "capture");
  const identity = z
    .object({
      deviceId: uuid,
      connectionId: uuid,
      token: z.string().min(1),
      generation: z.number().int().positive(),
    })
    .parse(req.body);
  const [participant] = await db
    .select()
    .from(workHubMeetingParticipantsTable)
    .where(
      and(
        eq(workHubMeetingParticipantsTable.occurrenceId, row.call.occurrenceId),
        eq(workHubMeetingParticipantsTable.userId, actor.userId),
        isNull(workHubMeetingParticipantsTable.removedAt),
      ),
    )
    .limit(1);
  const connections = Object.values(
    meetingDeviceConnections(row.occurrence.runtime as MeetingRuntime),
  );
  if (
    !participant ||
    participant.muted ||
    !connections.some(
      (c) =>
        c.userId === actor.userId &&
        c.deviceId === identity.deviceId &&
        c.connectionId === identity.connectionId &&
        Date.now() - c.seenAt < 30000,
    )
  )
    throw new WorkHubAccessError("forbidden");
  if (
    !(await audioLeaseService.validate(
      {
        occurrenceId: row.call.occurrenceId,
        userId: actor.userId,
        deviceId: identity.deviceId,
      },
      identity.token,
      identity.generation,
    ))
  )
    throw new WorkHubAccessError("forbidden");
  return identity;
}
router.get("/work-hub/calls/:id/transcription-state", async (req, res) => {
  const actor = res.locals.callActor as Actor;
  try {
    const row = await authorizeCallTranscript(
      actor,
      uuid.parse(req.params.id),
      "capture",
    );
    return res.json({
      enabled: nativeTranscriptionAvailable(),
      policyVersion: row.policy?.version ?? 1,
    });
  } catch {
    return res.json({ enabled: false, policyVersion: 1 });
  }
});
router.get("/work-hub/calls/:id/transcript", async (req, res) => {
  const actor = res.locals.callActor as Actor;
  const row = await authorizeCallTranscript(
    actor,
    uuid.parse(req.params.id),
    "read",
  );
  const result = await db
    .select({
      id: workHubTranscriptSegmentsTable.id,
      speakerUserId: workHubTranscriptSegmentsTable.speakerUserId,
      startsAtMs: workHubTranscriptSegmentsTable.startsAtMs,
      endsAtMs: workHubTranscriptSegmentsTable.endsAtMs,
      text: workHubTranscriptSegmentsTable.text,
      speakerName: usersTable.displayName,
    })
    .from(workHubTranscriptSegmentsTable)
    .innerJoin(
      workHubMeetingArtifactsTable,
      eq(
        workHubMeetingArtifactsTable.id,
        workHubTranscriptSegmentsTable.artifactId,
      ),
    )
    .leftJoin(
      usersTable,
      eq(usersTable.id, workHubTranscriptSegmentsTable.speakerUserId),
    )
    .where(
      and(
        eq(workHubMeetingArtifactsTable.occurrenceId, row.call.occurrenceId),
        eq(workHubMeetingArtifactsTable.artifactType, "transcript"),
      ),
    )
    .orderBy(workHubTranscriptSegmentsTable.startsAtMs)
    .limit(5000);
  res.setHeader("Cache-Control", "private, no-store");
  return res.json({ segments: result });
});
router.post("/work-hub/calls/:id/transcription-stream", async (req, res) => {
  const actor = res.locals.callActor as Actor,
    callId = uuid.parse(req.params.id),
    identity = await callAudioAuthority(req, actor, callId);
  return res.json(await openCallStream(actor, callId, identity));
});
router.post(
  "/work-hub/calls/:id/transcription-stream/:sessionId/frame",
  async (req, res) => {
    const actor = res.locals.callActor as Actor,
      callId = uuid.parse(req.params.id),
      identity = await callAudioAuthority(req, actor, callId);
    const p = z
      .object({
        sequence: z.number().int().nonnegative(),
        pcmBase64: z.string().min(1).max(22000),
      })
      .parse(req.body);
    const pcm = Buffer.from(p.pcmBase64, "base64");
    if (pcm.length !== 16000 || pcm.toString("base64") !== p.pcmBase64)
      throw new WorkHubAccessError("forbidden");
    return res.json(
      await appendCallStream(
        actor,
        callId,
        uuid.parse(req.params.sessionId),
        identity.deviceId,
        p.sequence,
        pcm,
      ),
    );
  },
);
router.post(
  "/work-hub/calls/:id/transcription-stream/:sessionId/close",
  async (req, res) => {
    const actor = res.locals.callActor as Actor,
      deviceId = uuid.parse(req.body.deviceId);
    return res.json(
      await closeCallStream(
        actor,
        uuid.parse(req.params.id),
        uuid.parse(req.params.sessionId),
        deviceId,
        z.enum(["hangup", "pause"]).default("pause").parse(req.body.reason),
      ),
    );
  },
);
router.get("/work-hub/calls/transcription-policy", async (_req, res) => {
  const actor = res.locals.callActor as Actor;
  if (!actor.vendorId) throw new WorkHubAccessError("forbidden");
  const [membership] = await db
    .select()
    .from(userOrgMembershipsTable)
    .where(
      and(
        eq(userOrgMembershipsTable.userId, actor.userId),
        eq(userOrgMembershipsTable.orgType, "vendor"),
        eq(userOrgMembershipsTable.vendorId, actor.vendorId),
      ),
    )
    .limit(1);
  if (membership?.role !== "admin") throw new WorkHubAccessError("forbidden");
  const [vendor] = await db
    .select({ policy: vendorsTable.callTranscriptionPolicy })
    .from(vendorsTable)
    .where(eq(vendorsTable.id, actor.vendorId))
    .limit(1);
  return res.json({
    policy: vendor?.policy ?? null,
    available: nativeTranscriptionAvailable(),
  });
});
router.put("/work-hub/calls/transcription-policy", async (req, res) => {
  const actor = res.locals.callActor as Actor;
  if (!actor.vendorId) throw new WorkHubAccessError("forbidden");
  const [membership] = await db
    .select()
    .from(userOrgMembershipsTable)
    .where(
      and(
        eq(userOrgMembershipsTable.userId, actor.userId),
        eq(userOrgMembershipsTable.orgType, "vendor"),
        eq(userOrgMembershipsTable.vendorId, actor.vendorId),
      ),
    )
    .limit(1);
  if (membership?.role !== "admin") throw new WorkHubAccessError("forbidden");
  const input = z
    .object({
      enabled: z.boolean(),
      expectedVersion: z.number().int().nonnegative(),
      operationId: uuid,
    })
    .parse(req.body);
  const result = await executeWorkHubCommand(
    { userId: actor.userId, source: "web" },
    "call.transcription_policy",
    {
      operationId: input.operationId,
      owner: { type: "vendor", id: actor.vendorId },
      context: { kind: "organization", id: actor.vendorId },
      expectedVersion: input.expectedVersion,
      payloadVersion: 1,
      payload: input,
    },
    async (tx) => {
      const [vendor] = await tx
        .select()
        .from(vendorsTable)
        .where(eq(vendorsTable.id, actor.vendorId!))
        .for("update")
        .limit(1);
      if (
        !vendor ||
        (vendor.callTranscriptionPolicy?.version ?? 0) !== input.expectedVersion
      )
        throw Object.assign(
          new Error("Policy changed; refresh before saving"),
          { status: 409 },
        );
      const next = {
        enabled: input.enabled,
        version: input.expectedVersion + 1,
        verifiedByUserId: actor.userId,
        effectiveAt: new Date().toISOString(),
      };
      await tx
        .update(vendorsTable)
        .set({ callTranscriptionPolicy: next })
        .where(eq(vendorsTable.id, actor.vendorId!));
      return next;
    },
  );
  return res.json({
    policy: result.resource,
    available: nativeTranscriptionAvailable(),
  });
});
router.use(
  (
    error: unknown,
    _req: import("express").Request,
    res: import("express").Response,
    next: import("express").NextFunction,
  ) => {
    if (error instanceof WorkHubAccessError)
      return sendApiError(res, error.status, error.code, error.message);
    if (error instanceof WorkHubDeviceError)
      return sendApiError(
        res,
        error.code === "work_hub.not_found" ? 404 : 400,
        error.code,
        error.message,
      );
    if (error instanceof z.ZodError)
      return sendApiError(
        res,
        400,
        "work_hub.invalid_operation",
        "Invalid call request",
      );
    if (
      error instanceof Error &&
      [409, 429, 503].includes((error as any).status)
    )
      return sendApiError(
        res,
        (error as any).status,
        "work_hub.transcription_unavailable",
        error.message,
      );
    return next(error);
  },
);
export default router;

