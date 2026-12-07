import { channelCreatePayload as createChannelPayload } from "../work-hub/assistant-payload-schemas";
import { assertCollaborationInvite } from "../work-hub/collaboration-access";
import { resolveWorkHubInviteEligibility } from "../work-hub/people-directory";
import unreadRoutes, { unreadFor } from "./workHubUnread";
import { expectedWorkforceContext } from "../lib/workforce-context";
import { changeChatParticipants } from "../work-hub/chat-participants";
import { startChat } from "../work-hub/start-chat";
import { addChannelMember, readChannelMemberAccess, readChannelMembers } from "../work-hub/channel-members";
import { messageReactionPayload, reactionActive, assertReactionReceipt, type ReactionIntent } from "../work-hub/message-reaction";
import { resolveMessageThread } from "../work-hub/message-thread";
import {
  assertMessageMutationReceipt,
  assertMessageMutationTarget,
  canDeleteWorkHubMessage,
  canModerateWorkHubOwner,
  type MessageMutationIntent,
} from "../work-hub/message-mutation";
import { validateAssistantSession } from "../assistant/chatgpt-grant-store";
import { applyAwayRepliesForIncoming } from "../services/work-hub-away-responder-repository";
import { answerChannelQuestion, CHANNEL_ASSISTANT_MESSAGE_KIND } from "../work-hub/channel-assistant";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, asc, desc, eq, gt, isNull, lt, ne, sql, inArray } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db,
  userOrgMembershipsTable,
  usersTable,
  workHubChannelMembersTable,
  workHubChannelsTable,
  workHubMessagesTable,
  workHubMessageMetadataTable,
  workHubClientOperationsTable,
  workHubMessageVersionsTable,
  workHubMentionsTable,
  workHubReactionsTable,
  workHubReadCursorsTable,
  workHubNotesTable,
  workHubNoteVersionsTable,
} from "@workspace/db";
import { workHubCommandEnvelopeSchema } from "@workspace/api-zod";
import { getSessionFromRequest, type SessionPayload } from "../lib/session";
import { sendApiError } from "../lib/apiError";
import { executeWorkHubCommand } from "../work-hub/commands";
import { appendWorkHubAudit } from "../work-hub/audit";
import {
  WorkHubAccessError,
} from "../work-hub/context-access";
import {
  listOwnedWorkHubChannels,
  decodeChannelCursor,
  resolveChannelAccess,
} from "../work-hub/queries";
import { publishWorkHubEvent } from "../work-hub/events";
import { isWorkHubEnabled } from "../work-hub/feature-access";
import { currentNotificationRecipients } from "../work-hub/notification-recipients";
import { notifyUsers } from "./notifications";

const router: IRouter = Router();
const uuid = z.string().uuid();

const createMessagePayload = z.object({
  body: z.string().trim().min(1).max(20_000),
  kind: z.enum(["text", "voice_note", "system"]).default("text"),
  rootMessageId: uuid.nullable().optional(),
  parentMessageId: uuid.nullable().optional(),
  mentionUserIds: z.array(z.number().int().positive()).max(100).default([]),
});
const updateMessagePayload = z.object({
  body: z.string().trim().min(1).max(20_000),
});
const NOTE_AUTHOR_EDIT_WINDOW_MS = 15 * 60 * 1000;

function canEditNote(actor: SessionPayload & { userId: number }, channel: typeof workHubChannelsTable.$inferSelect, note: typeof workHubNotesTable.$inferSelect, now = Date.now()): boolean {
  const ownsChannelOrganization = channel.ownerOrgType === "vendor"
    ? actor.vendorId === channel.ownerOrgId
    : actor.partnerId === channel.ownerOrgId;
  if (ownsChannelOrganization && actor.membershipRole === "admin") return true;
  if (ownsChannelOrganization && actor.vendorRole === "gate_supervisor") return true;
  return note.createdById === actor.userId && now - note.updatedAt.getTime() < NOTE_AUTHOR_EDIT_WINDOW_MS;
}

function session(req: Request): (SessionPayload & { userId: number }) | null {
  const value = getSessionFromRequest(req);
  return value?.userId ? (value as SessionPayload & { userId: number }) : null;
}
function source(req: Request): "web" | "ios" {
  return req.header("x-vndrly-client") === "ios" ? "ios" : "web";
}
async function requireOrganizationAdmin(
  actor: SessionPayload & { userId: number },
  owner: { type: "vendor" | "partner"; id: number },
) {
  if ((owner.type === "vendor" ? actor.vendorId : actor.partnerId) !== owner.id) throw new WorkHubAccessError("forbidden");
  const [membership] = await db
    .select({ id: userOrgMembershipsTable.id })
    .from(userOrgMembershipsTable)
    .where(
      and(
        eq(userOrgMembershipsTable.userId, actor.userId),
        eq(userOrgMembershipsTable.orgType, owner.type),
        eq(userOrgMembershipsTable.role, "admin"),
        owner.type === "vendor"
          ? eq(userOrgMembershipsTable.vendorId, owner.id)
          : eq(userOrgMembershipsTable.partnerId, owner.id),
      ),
    )
    .limit(1);
  if (!membership) throw new WorkHubAccessError("forbidden");
}
async function requireOrganizationChannelCreator(
  actor: SessionPayload & { userId: number },
  owner: { type: "vendor" | "partner"; id: number },
) {
  await requireOrganizationAdmin(actor, owner);
}
function fail(res: Response, error: unknown): void {
  if (error instanceof WorkHubAccessError) {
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
  if (error instanceof Error && error.message === "work_hub.version_conflict") {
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

router.use("/work-hub", async (_req, res, next) => {
  if (!(await isWorkHubEnabled())) {
    sendApiError(res, 404, "work_hub.not_found", "Not found");
    return;
  }
  next();
});

router.use(unreadRoutes);

router.patch("/work-hub/channels/:channelId", async (req, res) => {
  const actor = session(req);
  if (!actor) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const id = uuid.parse(req.params.channelId);
    const input = z.object({ name: z.string().trim().min(1).max(120), expectedName: z.string() }).strict().parse(req.body);
    const channel = await db.transaction(async tx => {
      await validateAssistantSession(actor, tx);
      const { channel } = await resolveChannelAccess(actor, id, "channel.manage", tx);
      const [admin] = await tx.select({ id: userOrgMembershipsTable.id }).from(userOrgMembershipsTable).where(and(
        eq(userOrgMembershipsTable.userId, actor.userId), eq(userOrgMembershipsTable.role, "admin"),
        eq(userOrgMembershipsTable.orgType, channel.ownerOrgType),
        channel.ownerOrgType === "vendor" ? eq(userOrgMembershipsTable.vendorId, channel.ownerOrgId) : eq(userOrgMembershipsTable.partnerId, channel.ownerOrgId),
      )).limit(1);
      if (!admin && !(channel.contextKind === "chat" && channel.createdById === actor.userId)) throw new WorkHubAccessError("forbidden");
      const [updated] = await tx.update(workHubChannelsTable).set({ name: input.name, updatedAt: new Date() })
        .where(and(eq(workHubChannelsTable.id, id), eq(workHubChannelsTable.name, input.expectedName))).returning();
      if (!updated) throw new Error("work_hub.version_conflict");
      return updated;
    });
    return res.json({ channel });
  } catch (error) { return fail(res, error); }
});

router.post("/work-hub/channels/start-chat", async (req, res) => {
  const actor = session(req);
  if (!actor) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try { return res.status(201).json(await startChat(actor, req.body)); }
  catch (error) { return fail(res, error); }
});

router.get("/work-hub/channels", async (req, res) => {
  const actor = session(req);
  if (!actor)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  const before =
    typeof req.query.before === "string"
      ? new Date(req.query.before)
      : undefined;
  const beforeId = typeof req.query.beforeId === "string" && uuid.safeParse(req.query.beforeId).success
    ? req.query.beforeId
    : undefined;
  let cursor: ReturnType<typeof decodeChannelCursor> | undefined;
  if (req.query.cursor !== undefined) {
    try { cursor = decodeChannelCursor(z.string().parse(req.query.cursor)); }
    catch { return sendApiError(res, 400, "validation.invalid_request", "Invalid channel cursor"); }
  }
  const channels = await listOwnedWorkHubChannels(
    actor,
    cursor ?? (before && !Number.isNaN(before.getTime()) ? before : undefined),
    Number(req.query.limit) || 50,
    beforeId,
  );
  if (!channels.length) return res.json([]);

  const chatIds = channels
    .filter(channel => channel.contextKind === "chat" && !channel.contextId.startsWith("group:"))
    .map(channel => channel.id);
  const [directContacts, activity, unreadCounts] = await Promise.all([
    chatIds.length > 0
      ? db.select({
          channelId: workHubChannelMembersTable.channelId,
          userId: sql<number>`max(${workHubChannelMembersTable.userId}) filter (where ${workHubChannelMembersTable.userId} <> ${actor.userId})`,
        }).from(workHubChannelMembersTable)
        .where(inArray(workHubChannelMembersTable.channelId, chatIds))
        .groupBy(workHubChannelMembersTable.channelId)
        .having(sql`count(*) = 2 and bool_or(${workHubChannelMembersTable.userId} = ${actor.userId})`)
      : [],
    db.select({
      channelId: workHubMessagesTable.channelId,
      lastMessageAt: sql<Date>`max(${workHubMessagesTable.createdAt})`
        .mapWith(workHubMessagesTable.createdAt),
      lastMessagePreview: sql<string>`(array_agg(left(${workHubMessagesTable.body}, 300) order by ${workHubMessagesTable.createdAt} desc, ${workHubMessagesTable.id} desc))[1]`,
      lastMessageAuthorName: sql<string>`(array_agg(case when ${workHubMessagesTable.kind} = ${CHANNEL_ASSISTANT_MESSAGE_KIND} then 'V' else coalesce(${usersTable.displayName}, 'Unknown sender') end order by ${workHubMessagesTable.createdAt} desc, ${workHubMessagesTable.id} desc))[1]`,
    }).from(workHubMessagesTable)
      .leftJoin(usersTable, eq(usersTable.id, workHubMessagesTable.authorUserId))
      .where(and(inArray(workHubMessagesTable.channelId, channels.map(channel => channel.id)), isNull(workHubMessagesTable.deletedAt)))
      .groupBy(workHubMessagesTable.channelId),
    Promise.all(channels.map(async channel => {
      const [row] = await db.select({ unreadCount: sql<number>`count(*)::int` })
        .from(workHubMessagesTable).where(unreadFor(channel.id, actor.userId));
      return row?.unreadCount ?? 0;
    })),
  ]);
  const directContactByChannel = new Map(directContacts.map(row => [row.channelId, row.userId]));
  const activityByChannel = new Map(activity.map(row => [row.channelId, row]));
  const enriched = channels.map((channel, index) => ({
    ...channel,
    unreadCount: unreadCounts[index],
    directContactUserId: directContactByChannel.get(channel.id) ?? null,
    lastMessageAt: activityByChannel.get(channel.id)?.lastMessageAt ?? null,
    lastMessagePreview: activityByChannel.get(channel.id)?.lastMessagePreview ?? null,
    lastMessageAuthorName: activityByChannel.get(channel.id)?.lastMessageAuthorName ?? null,
  }));
  return res.json(enriched);
});

router.post("/work-hub/channels", async (req, res) => {
  const actor = session(req);
  if (!actor)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    const payload = createChannelPayload.extend({ participantUserIds: z.array(z.number().int().positive()).max(100).default([]) }).parse(envelope.payload);
    await requireOrganizationChannelCreator(actor, envelope.owner);
    for (const userId of new Set(payload.participantUserIds)) {
      if (userId !== actor.userId) await resolveWorkHubInviteEligibility(actor, userId);
    }
    const result = await executeWorkHubCommand(
      { userId: actor.userId, source: source(req) },
      "channel.create",
      envelope,
      async (tx) => {
        const contextId =
          envelope.context.kind === "organization"
            ? `${envelope.owner.id}:${envelope.operationId}`
            : String(envelope.context.id);
        const [channel] = await tx
          .insert(workHubChannelsTable)
          .values({
            ownerOrgType: envelope.owner.type,
            ownerOrgId: envelope.owner.id,
            contextKind: envelope.context.kind,
            contextId,
            name: payload.name,
            visibility: payload.visibility,
            createdById: actor.userId,
          })
          .returning();
        await tx
          .insert(workHubChannelMembersTable)
          .values({
            channelId: channel.id,
            userId: actor.userId,
            mode: "owner",
          })
          .onConflictDoNothing();
        for (const userId of new Set(payload.participantUserIds)) {
          if (userId === actor.userId) continue;
          await assertCollaborationInvite(channel, userId, tx);
          await tx.insert(workHubChannelMembersTable).values({ channelId: channel.id, userId, mode: "member" }).onConflictDoNothing();
        }
        await appendWorkHubAudit(
          {
            actorUserId: actor.userId,
            owner: envelope.owner,
            action: "channel.created",
            subjectType: "channel",
            subjectId: channel.id,
            newVersion: 1,
            source: source(req),
            operationId: envelope.operationId,
          },
          tx,
        );
        return channel;
      },
    );
    return res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) {
    return fail(res, error);
  }
});

router.delete("/work-hub/channels/:channelId", async (req, res) => {
  const actor = session(req);
  if (!actor)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    const result = await executeWorkHubCommand(
      { userId: actor.userId, source: source(req) },
      "channel.delete",
      envelope,
      async (tx) => {
        const { channel } = await resolveChannelAccess(
          actor,
          req.params.channelId,
          "channel.manage",
        );
        if (
          envelope.owner.type !== channel.ownerOrgType ||
          envelope.owner.id !== channel.ownerOrgId
        )
          throw new WorkHubAccessError("forbidden");
        await requireOrganizationAdmin(actor, {
          type: channel.ownerOrgType as "vendor" | "partner",
          id: channel.ownerOrgId,
        });
        const [deleted] = await tx
          .update(workHubChannelsTable)
          .set({ status: "deleted", updatedAt: new Date() })
          .where(
            and(
              eq(workHubChannelsTable.id, channel.id),
              eq(workHubChannelsTable.status, "active"),
            ),
          )
          .returning();
        if (!deleted) throw new WorkHubAccessError("not_found");
        await appendWorkHubAudit(
          {
            actorUserId: actor.userId,
            owner: envelope.owner,
            action: "channel.deleted",
            subjectType: "channel",
            subjectId: channel.id,
            source: source(req),
            operationId: envelope.operationId,
          },
          tx,
        );
        return { id: channel.id, deleted: true };
      },
    );
    return res.json(result);
  } catch (error) {
    return fail(res, error);
  }
});

router.get("/work-hub/channels/:channelId/member-access", async (req, res) => {
  const actor = session(req);
  if (!actor) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try { return res.json(await readChannelMemberAccess(actor, uuid.parse(req.params.channelId))); }
  catch (error) { return fail(res, error); }
});

router.patch("/work-hub/channels/:channelId/chat-participants", async (req, res) => {
  const actor = session(req);
  if (!actor) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try { return res.json(await changeChatParticipants(actor, uuid.parse(req.params.channelId), req.body)); }
  catch (error) { return fail(res, error); }
});

router.get("/work-hub/channels/:channelId/members", async (req, res) => {
  const actor = session(req);
  if (!actor)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    return res.json(await readChannelMembers(actor, uuid.parse(req.params.channelId)));
  } catch (error) {
    return fail(res, error);
  }
});

router.post("/work-hub/channels/:channelId/members", async (req, res) => {
  const actor = session(req);
  if (!actor)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const member = await addChannelMember(actor, uuid.parse(req.params.channelId), req.body, source(req));
    if (!member) return sendApiError(res, 404, "work_hub.invitee_not_found", "No VNDRLY user was found for that email");
    return res.status(201).json(member);
  } catch (error) {
    return fail(res, error);
  }
});

router.get("/work-hub/channels/:channelId/transcript", async (req, res) => {
  const actor = session(req);
  if (!actor) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const { channel } = await resolveChannelAccess(actor, uuid.parse(req.params.channelId), "channel.read");
    const messages = await db.select({
      id: workHubMessagesTable.id,
      createdAt: workHubMessagesTable.createdAt,
      authorName: sql<string>`CASE WHEN ${workHubMessagesTable.kind} = ${CHANNEL_ASSISTANT_MESSAGE_KIND} THEN 'V' ELSE ${usersTable.displayName} END`,
      body: sql<string>`CASE WHEN ${workHubMessagesTable.deletedAt} IS NULL THEN ${workHubMessagesTable.body} ELSE '[Message deleted]' END`,
      parentMessageId: workHubMessagesTable.parentMessageId,
    }).from(workHubMessagesTable).leftJoin(usersTable, eq(usersTable.id, workHubMessagesTable.authorUserId))
      .where(eq(workHubMessagesTable.channelId, channel.id))
      .orderBy(asc(workHubMessagesTable.createdAt), asc(workHubMessagesTable.id));
    res.setHeader("Cache-Control", "private, no-store");
    return res.json({ title: channel.name, messages });
  } catch (error) { return fail(res, error); }
});

router.get("/work-hub/channels/:channelId/messages", async (req, res) => {
  const actor = session(req);
  if (!actor)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const { channel } = await resolveChannelAccess(actor, req.params.channelId, "channel.read");
    const before = typeof req.query.before === "string" ? new Date(req.query.before) : undefined;
    const rows = await db.select().from(workHubMessagesTable).where(and(eq(workHubMessagesTable.channelId, req.params.channelId), before && !Number.isNaN(before.getTime()) ? lt(workHubMessagesTable.createdAt, before) : undefined)).orderBy(desc(workHubMessagesTable.createdAt), desc(workHubMessagesTable.id)).limit(Math.min(100, Number(req.query.limit) || 50));
    const reactions = rows.length ? await db.select().from(workHubReactionsTable).where(inArray(workHubReactionsTable.messageId, rows.map(r => r.id))) : [];
    const authors = rows.length ? await db.select({ id: usersTable.id, displayName: usersTable.displayName }).from(usersTable).where(inArray(usersTable.id, [...new Set(rows.map(r => r.authorUserId))])) : [];
    const admins = rows.length ? await db.select({ userId: userOrgMembershipsTable.userId }).from(userOrgMembershipsTable).where(and(
      inArray(userOrgMembershipsTable.userId, rows.map(r => r.authorUserId)), eq(userOrgMembershipsTable.role, "admin"),
      eq(userOrgMembershipsTable.orgType, channel.ownerOrgType), channel.ownerOrgType === "vendor" ? eq(userOrgMembershipsTable.vendorId, channel.ownerOrgId) : eq(userOrgMembershipsTable.partnerId, channel.ownerOrgId),
    )) : [];
    const threadRoots = [...new Set(rows.map(row => row.rootMessageId ?? row.id))];
    const rootId = sql<string>`coalesce(${workHubMessagesTable.rootMessageId}, ${workHubMessagesTable.id})`;
    const threadActivity = threadRoots.length ? await db.select({
      rootId,
      updatedAt: sql<Date>`max(${workHubMessagesTable.createdAt})`
        .mapWith(workHubMessagesTable.createdAt),
    }).from(workHubMessagesTable)
      .where(and(
        eq(workHubMessagesTable.channelId, channel.id),
        inArray(rootId, threadRoots),
        isNull(workHubMessagesTable.deletedAt),
      ))
      .groupBy(rootId) : [];
    const updatedByThread = new Map(threadActivity.map(row => [row.rootId, row.updatedAt]));
    return res.json(rows.map(row => ({ ...row, threadUpdatedAt: updatedByThread.get(row.rootMessageId ?? row.id) ?? null, body: row.deletedAt ? "" : row.body, authorIsAdmin: row.kind !== CHANNEL_ASSISTANT_MESSAGE_KIND && admins.some(a => a.userId === row.authorUserId), authorName: row.kind === CHANNEL_ASSISTANT_MESSAGE_KIND ? "V" : authors.find(a => a.id === row.authorUserId)?.displayName ?? "", reactions: row.deletedAt ? [] : reactions.filter(r => r.messageId === row.id) })));
  } catch (error) { return fail(res, error); }
});

router.get("/work-hub/channels/:channelId/messages/:messageId", async (req,res) => {
  const actor=session(req);
  if(!actor)return sendApiError(res,401,"auth.unauthenticated","Authentication required");
  try{
    const channelId=z.string().uuid().parse(req.params.channelId),messageId=z.string().uuid().parse(req.params.messageId);
    const {channel}=await resolveChannelAccess(actor,channelId,"channel.read");
    const [message]=await db.select().from(workHubMessagesTable).where(and(eq(workHubMessagesTable.id,messageId),eq(workHubMessagesTable.channelId,channel.id))).limit(1);
    if(!message)throw new WorkHubAccessError("not_found");
    return res.json({source:"vndrly",authority:"work_hub_message",channel:{id:channel.id,ownerOrgType:channel.ownerOrgType,ownerOrgId:channel.ownerOrgId},message:{...message,body:message.deletedAt?"":message.body}});
  }catch(error){return fail(res,error);}
});

router.post("/work-hub/channels/:channelId/messages", expectedWorkforceContext, async (req, res) => {
  const actor = session(req);
  if (!actor)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const { channel } = await resolveChannelAccess(actor, z.string().parse(req.params.channelId), "channel.write");
    const envelope = workHubCommandEnvelopeSchema.parse(req.body); const payload = createMessagePayload.parse(envelope.payload);
    if (envelope.owner.type !== channel.ownerOrgType || envelope.owner.id !== channel.ownerOrgId) throw new WorkHubAccessError("forbidden");
    let thread = { parentMessageId: null as string | null, rootMessageId: null as string | null };
    const result = await executeWorkHubCommand({ userId: actor.userId, source: source(req) }, "message.create", envelope, async (tx) => {
      const [message] = await tx.insert(workHubMessagesTable).values({ channelId: channel.id, authorUserId: actor.userId, body: payload.body, kind: payload.kind, rootMessageId: thread.rootMessageId, parentMessageId: thread.parentMessageId, clientOperationId: envelope.operationId }).returning();
      if (payload.mentionUserIds.length) await tx.insert(workHubMentionsTable).values([...new Set(payload.mentionUserIds)].map((mentionedUserId) => ({ messageId: message.id, mentionedUserId }))).onConflictDoNothing();
      await appendWorkHubAudit({ actorUserId: actor.userId, owner: envelope.owner, action: "message.created", subjectType: "message", subjectId: message.id, newVersion: 1, source: source(req), operationId: envelope.operationId }, tx);
      if (message.kind === "text") await applyAwayRepliesForIncoming(tx, actor, message.id, channel.id);
      return message;
    }, async (tx) => {
      thread = await resolveMessageThread(channel.id, payload, async (referenceId) => {
        const [reference] = await tx.select().from(workHubMessagesTable).where(and(eq(workHubMessagesTable.id, referenceId), eq(workHubMessagesTable.channelId, channel.id))).limit(1);
        return reference;
      });
      const [prior] = await tx.select().from(workHubClientOperationsTable).where(and(eq(workHubClientOperationsTable.userId, actor.userId), eq(workHubClientOperationsTable.commandKind, "message.create"), eq(workHubClientOperationsTable.operationId, envelope.operationId))).limit(1);
      if (prior?.resultJson) {
        const saved = prior.resultJson;
        if (saved.channelId !== channel.id || saved.authorUserId !== actor.userId || saved.body !== payload.body || saved.kind !== payload.kind || saved.parentMessageId !== thread.parentMessageId || saved.rootMessageId !== thread.rootMessageId) throw new WorkHubAccessError("forbidden");
        const mentions = await tx.select({ userId: workHubMentionsTable.mentionedUserId }).from(workHubMentionsTable).where(eq(workHubMentionsTable.messageId, String(saved.id)));
        const actual = mentions.map(row => row.userId).sort((a, b) => a - b);
        const requested = [...new Set(payload.mentionUserIds)].sort((a, b) => a - b);
        if (JSON.stringify(actual) !== JSON.stringify(requested)) throw new WorkHubAccessError("forbidden");
      }
    });
    if (result.resource.channelId !== channel.id || result.resource.authorUserId !== actor.userId || result.resource.body !== payload.body || result.resource.kind !== payload.kind || result.resource.parentMessageId !== thread.parentMessageId || result.resource.rootMessageId !== thread.rootMessageId) throw new WorkHubAccessError("forbidden");
    const savedMentions = await db.select({ userId: workHubMentionsTable.mentionedUserId }).from(workHubMentionsTable).where(eq(workHubMentionsTable.messageId, result.resource.id));
    if (JSON.stringify(savedMentions.map(row => row.userId).sort((a, b) => a - b)) !== JSON.stringify([...new Set(payload.mentionUserIds)].sort((a, b) => a - b))) throw new WorkHubAccessError("forbidden");
    void answerChannelQuestion(actor, result.resource).catch(() => {
      req.log?.warn?.({ channelId: channel.id, messageId: result.resource.id }, "Work Hub chat answer did not complete");
    });
    if (!result.replayed) {
      const members = await db.select({ userId: workHubChannelMembersTable.userId }).from(workHubChannelMembersTable)
        .where(eq(workHubChannelMembersTable.channelId, channel.id));
      const link = `/work-hub/channels/${channel.id}?message=${result.resource.id}`;
      const recipients = await currentNotificationRecipients(envelope.owner,
        [...members.map(m => m.userId), ...payload.mentionUserIds].filter(id => id !== actor.userId), link);
      const mentioned = new Set(payload.mentionUserIds);
      for (const type of ["work_hub_message", "work_hub_mention"] as const) {
        const ids = recipients.filter(id => mentioned.has(id) === (type === "work_hub_mention"));
        if (ids.length) await notifyUsers(ids, { type, title: type === "work_hub_mention" ? "You were mentioned" : "New Work Hub message",
          body: payload.body.slice(0, 180), link, dedupeKey: `work-hub-message:${result.resource.id}:1` });
      }
    }
    return res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) {
    return fail(res, error);
  }
});

router.patch("/work-hub/channels/:channelId/messages/:messageId", async (req, res) => {
  const actor = session(req); if (!actor) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const { channel } = await resolveChannelAccess(actor, req.params.channelId, "channel.write");
    const envelope = workHubCommandEnvelopeSchema.parse(req.body); const payload = updateMessagePayload.parse(envelope.payload);
    if (envelope.owner.type !== channel.ownerOrgType || envelope.owner.id !== channel.ownerOrgId) throw new WorkHubAccessError("forbidden");
    const intent: MessageMutationIntent = { action: "update", actorUserId: actor.userId, channelId: channel.id, messageId: req.params.messageId, expectedVersion: envelope.expectedVersion, body: payload.body };
    const result = await executeWorkHubCommand({ userId: actor.userId, source: source(req) }, "message.update", envelope, async (tx) => {
      const [current] = await tx.select().from(workHubMessagesTable).where(and(eq(workHubMessagesTable.id, req.params.messageId), eq(workHubMessagesTable.channelId, channel.id))).for("update").limit(1);
      if (!current) throw new WorkHubAccessError("not_found");
      if (current.authorUserId !== actor.userId || current.kind === CHANNEL_ASSISTANT_MESSAGE_KIND) throw new WorkHubAccessError("forbidden");
      if (current.deletedAt) throw new WorkHubAccessError("forbidden");
      if (envelope.expectedVersion !== current.version) throw new Error("work_hub.version_conflict");
      await tx.insert(workHubMessageVersionsTable).values({ messageId: current.id, version: current.version, body: current.body, editorUserId: actor.userId });
      const [updated] = await tx.update(workHubMessagesTable).set({ body: payload.body, version: current.version + 1, editedAt: new Date() }).where(eq(workHubMessagesTable.id, current.id)).returning();
      await appendWorkHubAudit({ actorUserId: actor.userId, owner: envelope.owner, action: "message.updated", subjectType: "message", subjectId: current.id, priorVersion: current.version, newVersion: updated.version, source: source(req), operationId: envelope.operationId }, tx);
      return updated;
    }, async tx => {
      await tx.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.id, actor.userId)).for("share");
      if (actor.activeMembershipId) await tx.select({ id: userOrgMembershipsTable.id }).from(userOrgMembershipsTable).where(eq(userOrgMembershipsTable.id, actor.activeMembershipId)).for("share");
      await tx.select({ id: workHubChannelsTable.id }).from(workHubChannelsTable).where(eq(workHubChannelsTable.id, channel.id)).for("share");
      await tx.select({ userId: workHubChannelMembersTable.userId }).from(workHubChannelMembersTable).where(and(eq(workHubChannelMembersTable.channelId, channel.id), eq(workHubChannelMembersTable.userId, actor.userId))).for("share");
      try { await validateAssistantSession(actor, tx); } catch { throw new WorkHubAccessError("forbidden"); }
      const liveAccess = await resolveChannelAccess(actor, channel.id, "channel.write", tx);
      if (envelope.owner.type !== liveAccess.channel.ownerOrgType || envelope.owner.id !== liveAccess.channel.ownerOrgId) throw new WorkHubAccessError("forbidden");
      const [current] = await tx.select().from(workHubMessagesTable).where(and(eq(workHubMessagesTable.id, intent.messageId), eq(workHubMessagesTable.channelId, channel.id))).for("update").limit(1);
      assertMessageMutationTarget(intent, current);
      const [prior] = await tx.select().from(workHubClientOperationsTable).where(and(eq(workHubClientOperationsTable.userId, actor.userId), eq(workHubClientOperationsTable.commandKind, "message.update"), eq(workHubClientOperationsTable.operationId, envelope.operationId))).limit(1);
      if (prior?.resultJson) assertMessageMutationReceipt(intent, prior.resultJson);
    });
    assertMessageMutationReceipt(intent, result.resource);
    return res.json(result);
  } catch (error) { return fail(res, error); }
});

router.delete("/work-hub/channels/:channelId/messages/:messageId", async (req, res) => {
  const actor = session(req); if (!actor) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const { channel } = await resolveChannelAccess(actor, req.params.channelId, "channel.write");
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    z.object({}).strict().parse(envelope.payload);
    if (envelope.owner.type !== channel.ownerOrgType || envelope.owner.id !== channel.ownerOrgId) throw new WorkHubAccessError("forbidden");
    const channelOwner = {
      type: channel.ownerOrgType as "vendor" | "partner",
      id: channel.ownerOrgId,
    };
    const intent: MessageMutationIntent = {
      action: "delete",
      actorUserId: actor.userId,
      channelId: channel.id,
      messageId: req.params.messageId,
      expectedVersion: envelope.expectedVersion,
      canDeleteOtherMessages: (channelOwner.type === "vendor" ? actor.vendorId === channelOwner.id : actor.partnerId === channelOwner.id)
        && canModerateWorkHubOwner(actor, channelOwner),
    };
    const result = await executeWorkHubCommand({ userId: actor.userId, source: source(req) }, "message.delete", envelope, async tx => {
      const [current] = await tx.select().from(workHubMessagesTable).where(and(eq(workHubMessagesTable.id, req.params.messageId), eq(workHubMessagesTable.channelId, channel.id))).for("update").limit(1);
      if (!current) throw new WorkHubAccessError("not_found");
      if (!canDeleteWorkHubMessage({
        actorUserId: actor.userId,
        messageAuthorUserId: current.authorUserId,
        canModerate: intent.canDeleteOtherMessages === true,
      })) throw new WorkHubAccessError("forbidden");
      if (current.deletedAt) throw new WorkHubAccessError("forbidden");
      if (envelope.expectedVersion !== current.version) throw new Error("work_hub.version_conflict");
      await tx.insert(workHubMessageVersionsTable).values({ messageId: current.id, version: current.version, body: current.body, editorUserId: actor.userId });
      const [updated] = await tx.update(workHubMessagesTable).set({ body: "", deletedAt: new Date(), deletedById: actor.userId, version: current.version + 1 }).where(eq(workHubMessagesTable.id, current.id)).returning();
      await appendWorkHubAudit({ actorUserId: actor.userId, owner: envelope.owner, action: "message.deleted", subjectType: "message", subjectId: current.id, source: source(req), operationId: envelope.operationId }, tx);
      return updated;
    }, async tx => {
      await tx.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.id, actor.userId)).for("share");
      if (actor.activeMembershipId) await tx.select({ id: userOrgMembershipsTable.id }).from(userOrgMembershipsTable).where(eq(userOrgMembershipsTable.id, actor.activeMembershipId)).for("share");
      await tx.select({ id: workHubChannelsTable.id }).from(workHubChannelsTable).where(eq(workHubChannelsTable.id, channel.id)).for("share");
      await tx.select({ userId: workHubChannelMembersTable.userId }).from(workHubChannelMembersTable).where(and(eq(workHubChannelMembersTable.channelId, channel.id), eq(workHubChannelMembersTable.userId, actor.userId))).for("share");
      try { await validateAssistantSession(actor, tx); } catch { throw new WorkHubAccessError("forbidden"); }
      const liveAccess = await resolveChannelAccess(actor, channel.id, "channel.write", tx);
      if (envelope.owner.type !== liveAccess.channel.ownerOrgType || envelope.owner.id !== liveAccess.channel.ownerOrgId) throw new WorkHubAccessError("forbidden");
      const [current] = await tx.select().from(workHubMessagesTable).where(and(eq(workHubMessagesTable.id, intent.messageId), eq(workHubMessagesTable.channelId, channel.id))).for("update").limit(1);
      assertMessageMutationTarget(intent, current);
      const [prior] = await tx.select().from(workHubClientOperationsTable).where(and(eq(workHubClientOperationsTable.userId, actor.userId), eq(workHubClientOperationsTable.commandKind, "message.delete"), eq(workHubClientOperationsTable.operationId, envelope.operationId))).limit(1);
      if (prior?.resultJson) assertMessageMutationReceipt(intent, prior.resultJson);
    });
    assertMessageMutationReceipt(intent, result.resource);
    return res.json(result);
  } catch (error) { return fail(res, error); }
});
router.post("/work-hub/channels/:channelId/messages/:messageId/reactions", async (req, res) => {
  const actor = session(req); if (!actor) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try {
    const { channel } = await resolveChannelAccess(actor, uuid.parse(req.params.channelId), "channel.write");
    const messageId = uuid.parse(req.params.messageId);
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    const payload = messageReactionPayload.parse(envelope.payload);
    if (envelope.owner.type !== channel.ownerOrgType || envelope.owner.id !== channel.ownerOrgId) throw new WorkHubAccessError("forbidden");
    const intent: ReactionIntent = { actorUserId: actor.userId, channelId: channel.id, messageId,
      emoji: payload.emoji, action: payload.action ?? "toggle", expectedVersion: envelope.expectedVersion };
    const result = await executeWorkHubCommand({ userId: actor.userId, source: source(req) }, "reaction.toggle", envelope, async tx => {
      const [message] = await tx.select().from(workHubMessagesTable).where(and(eq(workHubMessagesTable.id, messageId), eq(workHubMessagesTable.channelId, channel.id))).for("update").limit(1);
      if (!message || message.deletedAt) throw new WorkHubAccessError("not_found");
      if (intent.expectedVersion !== null && intent.expectedVersion !== message.version) throw new Error("work_hub.version_conflict");
      const where = and(eq(workHubReactionsTable.messageId, messageId), eq(workHubReactionsTable.userId, actor.userId), eq(workHubReactionsTable.emoji, payload.emoji));
      const [existing] = await tx.select().from(workHubReactionsTable).where(where).limit(1);
      const active = reactionActive(intent.action, !!existing);
      if (!active && existing) await tx.delete(workHubReactionsTable).where(eq(workHubReactionsTable.id, existing.id));
      if (active && !existing) await tx.insert(workHubReactionsTable).values({ messageId, userId: actor.userId, emoji: payload.emoji });
      await appendWorkHubAudit({ actorUserId: actor.userId, owner: envelope.owner, action: "message.reaction_changed", subjectType: "message", subjectId: messageId, source: source(req), operationId: envelope.operationId }, tx);
      return { ...intent, active };
    }, async tx => {
      await tx.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.id, actor.userId)).for("share");
      if (actor.activeMembershipId) await tx.select({ id: userOrgMembershipsTable.id }).from(userOrgMembershipsTable).where(eq(userOrgMembershipsTable.id, actor.activeMembershipId)).for("share");
      await tx.select({ id: workHubChannelsTable.id }).from(workHubChannelsTable).where(eq(workHubChannelsTable.id, channel.id)).for("share");
      await tx.select({ userId: workHubChannelMembersTable.userId }).from(workHubChannelMembersTable).where(and(eq(workHubChannelMembersTable.channelId, channel.id), eq(workHubChannelMembersTable.userId, actor.userId))).for("share");
      try { await validateAssistantSession(actor, tx); } catch { throw new WorkHubAccessError("forbidden"); }
      const current = await resolveChannelAccess(actor, channel.id, "channel.write", tx);
      if (envelope.owner.type !== current.channel.ownerOrgType || envelope.owner.id !== current.channel.ownerOrgId) throw new WorkHubAccessError("forbidden");
      const [message] = await tx.select().from(workHubMessagesTable).where(and(eq(workHubMessagesTable.id, messageId), eq(workHubMessagesTable.channelId, channel.id))).for("update").limit(1);
      if (!message) throw new WorkHubAccessError("not_found");
      const [prior] = await tx.select().from(workHubClientOperationsTable).where(and(eq(workHubClientOperationsTable.userId, actor.userId), eq(workHubClientOperationsTable.commandKind, "reaction.toggle"), eq(workHubClientOperationsTable.operationId, envelope.operationId))).limit(1);
      if (prior?.resultJson) assertReactionReceipt(intent, prior.resultJson);
    });
    assertReactionReceipt(intent, result.resource);
    return res.json(result);
  } catch (error) { return fail(res, error); }
});

router.put("/work-hub/channels/:channelId/read-cursor", async (req, res) => {
  const actor = session(req);
  if (!actor)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    await resolveChannelAccess(actor, req.params.channelId, "channel.read");
    const lastMessageId = uuid.nullable().parse(req.body?.lastMessageId ?? null);
    if (lastMessageId) {
      const [message] = await db.select().from(workHubMessagesTable).where(and(eq(workHubMessagesTable.id, lastMessageId), eq(workHubMessagesTable.channelId, req.params.channelId))).limit(1);
      if (!message) throw new WorkHubAccessError("not_found");
    }
    const [cursor] = await db.insert(workHubReadCursorsTable).values({ channelId: req.params.channelId, userId: actor.userId, lastMessageId }).onConflictDoUpdate({ target: [workHubReadCursorsTable.channelId, workHubReadCursorsTable.userId], set: { lastMessageId, seenAt: new Date() } }).returning();
    return res.json(cursor);
  } catch (error) {
    return fail(res, error);
  }
});

router.get("/work-hub/channels/:channelId/notes", async (req, res) => {
  const actor = session(req);
  if (!actor)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const { channel, access } = await resolveChannelAccess(actor, req.params.channelId, "channel.read");
    const notes = await db
        .select()
        .from(workHubNotesTable)
        .where(eq(workHubNotesTable.channelId, req.params.channelId))
        .orderBy(desc(workHubNotesTable.updatedAt));
    return res.json(notes.map(note => ({ ...note, capabilities: { canEdit: access.capabilities.has("note.edit") && canEditNote(actor, channel, note) } })));
  } catch (error) {
    return fail(res, error);
  }
});

router.post("/work-hub/channels/:channelId/notes", async (req, res) => {
  const actor = session(req);
  if (!actor)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  try {
    const { channel } = await resolveChannelAccess(
      actor,
      req.params.channelId,
      "note.create",
    );
    const envelope = workHubCommandEnvelopeSchema.parse(req.body);
    if (envelope.owner.type !== channel.ownerOrgType || envelope.owner.id !== channel.ownerOrgId) throw new WorkHubAccessError("forbidden");
    const payload = z
      .object({
        title: z.string().trim().min(1).max(180),
        body: z.string().max(100_000).default(""),
      })
      .parse(envelope.payload);
    const result = await executeWorkHubCommand(
      { userId: actor.userId, source: source(req) },
      "note.create",
      envelope,
      async (tx) => {
        const [note] = await tx
          .insert(workHubNotesTable)
          .values({
            channelId: channel.id,
            title: payload.title,
            body: payload.body,
            createdById: actor.userId,
            updatedById: actor.userId,
          })
          .returning();
        return note;
      },
    );
    return res.status(result.replayed ? 200 : 201).json(result);
  } catch (error) {
    return fail(res, error);
  }
});

router.patch(
  "/work-hub/channels/:channelId/notes/:noteId",
  async (req, res) => {
    const actor = session(req);
    if (!actor)
      return sendApiError(
        res,
        401,
        "auth.unauthenticated",
        "Authentication required",
      );
    try {
      const { channel } = await resolveChannelAccess(actor, req.params.channelId, "note.edit");
      const envelope = workHubCommandEnvelopeSchema.parse(req.body);
      if (envelope.owner.type !== channel.ownerOrgType || envelope.owner.id !== channel.ownerOrgId) throw new WorkHubAccessError("forbidden");
      const payload = z
        .object({
          title: z.string().trim().min(1).max(180),
          body: z.string().max(100_000),
        })
        .parse(envelope.payload);
      // Check record authority before command replay can return a cached edit.
      const [noteAtRequest] = await db.select().from(workHubNotesTable).where(and(
        eq(workHubNotesTable.id, req.params.noteId),
        eq(workHubNotesTable.channelId, req.params.channelId),
      )).limit(1);
      if (!noteAtRequest) throw new WorkHubAccessError("not_found");
      if (!canEditNote(actor, channel, noteAtRequest)) throw new WorkHubAccessError("forbidden");
      const result = await executeWorkHubCommand(
        { userId: actor.userId, source: source(req) },
        "note.update",
        envelope,
        async (tx) => {
          const [current] = await tx
            .select()
            .from(workHubNotesTable)
            .where(
              and(
                eq(workHubNotesTable.id, req.params.noteId),
                eq(workHubNotesTable.channelId, req.params.channelId),
              ),
            )
            .for("update")
            .limit(1);
          if (!current) throw new WorkHubAccessError("not_found");
          if (!canEditNote(actor, channel, current)) throw new WorkHubAccessError("forbidden");
          if (current.version !== envelope.expectedVersion)
            throw new Error("work_hub.version_conflict");
          await tx
            .insert(workHubNoteVersionsTable)
            .values({
              noteId: current.id,
              version: current.version,
              title: current.title,
              body: current.body,
              editorUserId: actor.userId,
            });
          const [updated] = await tx
            .update(workHubNotesTable)
            .set({
              ...payload,
              version: current.version + 1,
              updatedById: actor.userId,
              updatedAt: new Date(),
            })
            .where(eq(workHubNotesTable.id, current.id))
            .returning();
          return updated;
        },
      );
      return res.json(result);
    } catch (error) {
      return fail(res, error);
    }
  },
);

export default router;
