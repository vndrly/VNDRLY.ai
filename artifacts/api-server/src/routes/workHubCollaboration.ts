import { preferencesPayload, crewNamePayload, crewMemberPayload } from "../work-hub/assistant-payload-schemas";
import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod/v4";
import {
  db,
  usersTable,
  userOrgMembershipsTable,
  workHubChannelsTable,
  workHubChannelMembersTable,
  workHubMessagesTable,
  workHubCrewsTable,
  workHubCrewMembersTable,
  workHubCollaborationChannelsTable,
  workHubChatInvitationsTable,
  workHubPreferencesTable,
} from "@workspace/db";
import { getSessionFromRequest, type SessionPayload } from "../lib/session";
import { sendApiError } from "../lib/apiError";
import { expectedWorkforceContext } from "../lib/workforce-context";
import { isWorkHubEnabled } from "../work-hub/feature-access";
import { WorkHubAccessError } from "../work-hub/context-access";
import { listOwnedWorkHubChannels } from "../work-hub/queries";
import { executeWorkHubCommand } from "../work-hub/commands";
import { resolveChannelAccess } from "../work-hub/queries";
import { canManageCrew } from "../work-hub/collaboration-policy";
import { appendWorkHubAudit } from "../work-hub/audit";
import { awayActor, createDatabaseAwayResponder, readAwayResponder, listAwayResponderChannels, readAwayResponderOperation } from "../services/work-hub-away-responder-repository";
import {
  listEligibleWorkHubPeople,
  listCompanyWorkHubPeople,
  resolveWorkHubInviteEligibility,
} from "../work-hub/people-directory";

const router: IRouter = Router();
type Actor = SessionPayload & { userId: number };
const name = crewNamePayload.shape.name;
const ownerSchema = z.object({
  type: z.enum(["vendor", "partner"]),
  id: z.number().int().positive(),
});
const preferenceSchema = preferencesPayload;
function owns(a: Actor, type: string, id: number) {
  return type === "vendor" ? a.vendorId === id : a.partnerId === id;
}
function admin(a: Actor, type: string, id: number) {
  return owns(a, type, id) && a.membershipRole === "admin";
}
function activeOwner(a: Actor) {
  if (a.vendorId) return { type: "vendor" as const, id: a.vendorId };
  if (a.partnerId) return { type: "partner" as const, id: a.partnerId };
  throw new WorkHubAccessError("forbidden");
}
async function memberOf(userId: number, type: string, id: number) {
  const [row] = await db
    .select()
    .from(userOrgMembershipsTable)
    .where(
      and(
        eq(userOrgMembershipsTable.userId, userId),
        eq(userOrgMembershipsTable.orgType, type),
        type === "vendor"
          ? eq(userOrgMembershipsTable.vendorId, id)
          : eq(userOrgMembershipsTable.partnerId, id),
      ),
    )
    .limit(1);
  return Boolean(row);
}
async function crewAccess(a: Actor, id: string, manage = false) {
  const [crew] = await db
    .select()
    .from(workHubCrewsTable)
    .where(eq(workHubCrewsTable.id, z.string().uuid().parse(id)))
    .limit(1);
  if (!crew || crew.workCrew || crew.status === "deleted") throw new WorkHubAccessError("not_found");
  if (!owns(a, crew.ownerOrgType, crew.ownerOrgId)) throw new WorkHubAccessError("not_found");
  const [membership] = await db
    .select()
    .from(workHubCrewMembersTable)
    .where(
      and(
        eq(workHubCrewMembersTable.crewId, id),
        eq(workHubCrewMembersTable.userId, a.userId),
      ),
    )
    .limit(1);
  const isAdmin = admin(a, crew.ownerOrgType, crew.ownerOrgId);
  if (
    membership &&
    !(await memberOf(a.userId, crew.ownerOrgType, crew.ownerOrgId))
  )
    throw new WorkHubAccessError("not_found");
  if (!membership && !isAdmin) throw new WorkHubAccessError("not_found");
  if (
    manage &&
    !canManageCrew({
      ownerMatch: owns(a, crew.ownerOrgType, crew.ownerOrgId),
      companyAdmin: isAdmin,
      crewRole: membership?.mode ?? null,
    })
  )
    throw new WorkHubAccessError("forbidden");
  return { crew, role: isAdmin ? "admin" : membership!.mode };
}

router.use("/work-hub", async (req, res, next) => {
  if (!(await isWorkHubEnabled()))
    return sendApiError(res, 404, "work_hub.not_found", "Not found");
  const actor = getSessionFromRequest(req);
  if (!actor?.userId)
    return sendApiError(
      res,
      401,
      "auth.unauthenticated",
      "Authentication required",
    );
  // Revalidate active company membership; stale session roles cannot administer a Crew.
  const orgType = actor.vendorId ? "vendor" : "partner";
  const orgId = actor.vendorId ?? actor.partnerId;
  const [membership] = orgId
    ? await db
        .select()
        .from(userOrgMembershipsTable)
        .where(
          and(
            eq(userOrgMembershipsTable.userId, actor.userId),
            eq(userOrgMembershipsTable.orgType, orgType),
            orgType === "vendor"
              ? eq(userOrgMembershipsTable.vendorId, orgId)
              : eq(userOrgMembershipsTable.partnerId, orgId),
          ),
        )
        .limit(1)
    : [];
  res.locals.collaborationActor = {
    ...actor,
    membershipRole: membership?.role ?? null,
    vendorId: membership?.vendorId ?? null,
    partnerId: membership?.partnerId ?? null,
  };
  return next();
});

router.get("/work-hub/crews", async (_req, res) => {
  const a = res.locals.collaborationActor as Actor;
  const memberships = await db
    .select()
    .from(workHubCrewMembersTable)
    .where(eq(workHubCrewMembersTable.userId, a.userId));
  const ids = memberships.map((x) => x.crewId);
  const own =
    a.membershipRole === "admin"
      ? a.vendorId
        ? and(
            eq(workHubCrewsTable.ownerOrgType, "vendor"),
            eq(workHubCrewsTable.ownerOrgId, a.vendorId),
          )
        : a.partnerId
          ? and(
              eq(workHubCrewsTable.ownerOrgType, "partner"),
              eq(workHubCrewsTable.ownerOrgId, a.partnerId),
            )
          : undefined
      : undefined;
  if (!ids.length && !own) return res.json([]);
  const crews = await db
    .select()
    .from(workHubCrewsTable)
    .where(
      and(
        or(ids.length ? inArray(workHubCrewsTable.id, ids) : undefined, own),
        eq(workHubCrewsTable.status, "active"),
        isNull(workHubCrewsTable.workCrew),
      ),
    )
    .orderBy(desc(workHubCrewsTable.createdAt));
  const eligible = await Promise.all(
    crews.map(async (c) =>
      owns(a, c.ownerOrgType, c.ownerOrgId) && (await memberOf(a.userId, c.ownerOrgType, c.ownerOrgId)) ? c : null,
    ),
  );
  return res.json(
    eligible
      .filter((c): c is (typeof crews)[number] => c !== null)
      .map((c) => ({
        ...c,
        role: admin(a, c.ownerOrgType, c.ownerOrgId)
          ? "admin"
          : memberships.find((m) => m.crewId === c.id)?.mode,
      })),
  );
});
router.post("/work-hub/crews", async (req, res) => {
  const a = res.locals.collaborationActor as Actor;
  const p = z
    .object({
      owner: ownerSchema,
      name,
      operationId: z.string().uuid().optional(),
    })
    .parse(req.body);
  if (!admin(a, p.owner.type, p.owner.id))
    throw new WorkHubAccessError("forbidden");
  const result = await executeWorkHubCommand(
    { userId: a.userId, source: "web" },
    "crew.create",
    {
      operationId: p.operationId ?? randomUUID(),
      expectedVersion: null,
      payloadVersion: 1,
      owner: p.owner,
      context: { kind: "organization", id: String(p.owner.id) },
      payload: p,
    },
    async (tx) => {
      const [c] = await tx
        .insert(workHubCrewsTable)
        .values({
          name: p.name,
          ownerOrgType: p.owner.type,
          ownerOrgId: p.owner.id,
          createdById: a.userId,
        })
        .returning();
      await tx
        .insert(workHubCrewMembersTable)
        .values({ crewId: c.id, userId: a.userId, mode: "owner" });
      await appendWorkHubAudit(
        {
          actorUserId: a.userId,
          owner: p.owner,
          action: "crew.created",
          subjectType: "crew",
          subjectId: c.id,
          source: "web",
        },
        tx,
      );
      return c;
    },
  );
  return res.status(result.replayed ? 200 : 201).json(result.resource);
});
router.patch("/work-hub/crews/:id", async (req, res) => {
  const { crew } = await crewAccess(
    res.locals.collaborationActor,
    req.params.id,
    true,
  );
  const p = z.object({ name }).parse(req.body);
  const [updated] = await db
    .update(workHubCrewsTable)
    .set(p)
    .where(eq(workHubCrewsTable.id, crew.id))
    .returning();
  return res.json(updated);
});
router.post("/work-hub/crews/:id/archive", async (req, res) => {
  const a = res.locals.collaborationActor as Actor;
  const { crew } = await crewAccess(a, req.params.id, true);
  if (!admin(a, crew.ownerOrgType, crew.ownerOrgId))
    throw new WorkHubAccessError("forbidden");
  const [updated] = await db
    .update(workHubCrewsTable)
    .set({ status: "archived", archivedAt: new Date() })
    .where(eq(workHubCrewsTable.id, crew.id))
    .returning();
  await appendWorkHubAudit({
    actorUserId: a.userId,
    owner: { type: crew.ownerOrgType as "vendor" | "partner", id: crew.ownerOrgId },
    action: "crew.archived",
    subjectType: "crew",
    subjectId: crew.id,
    source: "web",
  });
  return res.json(updated);
});
router.delete("/work-hub/crews/:id", async (req, res) => {
  const a = res.locals.collaborationActor as Actor;
  const { crew } = await crewAccess(a, req.params.id, true);
  if (!admin(a, crew.ownerOrgType, crew.ownerOrgId))
    throw new WorkHubAccessError("forbidden");
  await db
    .update(workHubCrewsTable)
    .set({ status: "deleted", archivedAt: new Date() })
    .where(eq(workHubCrewsTable.id, crew.id));
  await appendWorkHubAudit({
    actorUserId: a.userId,
    owner: { type: crew.ownerOrgType as "vendor" | "partner", id: crew.ownerOrgId },
    action: "crew.deleted",
    subjectType: "crew",
    subjectId: crew.id,
    source: "web",
  });
  return res.json({ deleted: true });
});
router.get("/work-hub/crews/:id/members", async (req, res) => {
  await crewAccess(res.locals.collaborationActor, req.params.id);
  return res.json(
    await db
      .select({
        userId: usersTable.id,
        displayName: usersTable.displayName,
        email: usersTable.email,
        mode: workHubCrewMembersTable.mode,
      })
      .from(workHubCrewMembersTable)
      .innerJoin(usersTable, eq(usersTable.id, workHubCrewMembersTable.userId))
      .where(eq(workHubCrewMembersTable.crewId, req.params.id)),
  );
});
router.post("/work-hub/crews/:id/members", async (req, res) => {
  const a = res.locals.collaborationActor as Actor;
  const { crew } = await crewAccess(a, req.params.id, true);
  const p = z
    .object({
      userId: z.number().int().positive(),
      mode: crewMemberPayload.shape.mode,
    })
    .parse(req.body);
  if (!(await memberOf(p.userId, crew.ownerOrgType, crew.ownerOrgId)))
    throw new WorkHubAccessError("forbidden");
  const mutation = await db.transaction(async (tx) => {
    await tx
      .select({ id: workHubCrewsTable.id })
      .from(workHubCrewsTable)
      .where(eq(workHubCrewsTable.id, crew.id))
      .for("update");
    const [existing] = await tx
      .select()
      .from(workHubCrewMembersTable)
      .where(
        and(
          eq(workHubCrewMembersTable.crewId, crew.id),
          eq(workHubCrewMembersTable.userId, p.userId),
        ),
      )
      .limit(1);
    if (existing?.mode === "owner" && p.mode === "member") {
      const [{ ownerCount }] = await tx
        .select({ ownerCount: sql<number>`count(*)::int` })
        .from(workHubCrewMembersTable)
        .where(
          and(
            eq(workHubCrewMembersTable.crewId, crew.id),
            eq(workHubCrewMembersTable.mode, "owner"),
          ),
        );
      if (ownerCount <= 1) return { blocked: true as const };
    }
    const [member] = await tx
      .insert(workHubCrewMembersTable)
      .values({ crewId: crew.id, ...p })
      .onConflictDoUpdate({
        target: [workHubCrewMembersTable.crewId, workHubCrewMembersTable.userId],
        set: { mode: p.mode },
      })
      .returning();
    return { blocked: false as const, member };
  });
  if (mutation.blocked)
    return sendApiError(
      res,
      409,
      "crew.last_owner",
      "A crew must always have at least one owner",
    );
  await appendWorkHubAudit({
    actorUserId: a.userId,
    owner: {
      type: crew.ownerOrgType as "vendor" | "partner",
      id: crew.ownerOrgId,
    },
    action: "crew.membership_changed",
    subjectType: "crew",
    subjectId: crew.id,
    source: "web",
    metadata: p,
  });
  return res.json(mutation.member);
});
router.post("/work-hub/crews/:id/channels", async (req, res) => {
  const a = res.locals.collaborationActor as Actor;
  const { crew } = await crewAccess(a, req.params.id);
  if (!admin(a, crew.ownerOrgType, crew.ownerOrgId))
    throw new WorkHubAccessError("forbidden");
  const p = z
    .object({
      name,
      visibility: z.enum(["crew", "private", "shared"]).default("crew"),
      operationId: z.string().uuid().optional(),
    })
    .parse(req.body);
  const result = await executeWorkHubCommand(
    { userId: a.userId, source: "web" },
    "crew.channel.create",
    {
      operationId: p.operationId ?? randomUUID(),
      expectedVersion: null,
      payloadVersion: 1,
      owner: {
        type: crew.ownerOrgType as "vendor" | "partner",
        id: crew.ownerOrgId,
      },
      context: { kind: "crew", id: crew.id },
      payload: p,
    },
    async (tx) => {
      const [c] = await tx
        .insert(workHubChannelsTable)
        .values({
          name: p.name,
          ownerOrgType: crew.ownerOrgType,
          ownerOrgId: crew.ownerOrgId,
          contextKind: "crew",
          contextId: `${crew.id}:${randomUUID()}`,
          visibility: p.visibility === "crew" ? "group" : "private",
          createdById: a.userId,
        })
        .returning();
      await tx
        .insert(workHubCollaborationChannelsTable)
        .values({ channelId: c.id, crewId: crew.id, kind: p.visibility });
      await tx
        .insert(workHubChannelMembersTable)
        .values({ channelId: c.id, userId: a.userId, mode: "owner" });
      return c;
    },
  );
  return res.status(result.replayed ? 200 : 201).json(result.resource);
});
router.get("/work-hub/crews/:id/channels", async (req, res) => {
  await crewAccess(res.locals.collaborationActor, req.params.id);
  const rows = await db
    .select({
      channel: workHubChannelsTable,
      classification: workHubCollaborationChannelsTable.kind,
    })
    .from(workHubCollaborationChannelsTable)
    .innerJoin(
      workHubChannelsTable,
      eq(workHubChannelsTable.id, workHubCollaborationChannelsTable.channelId),
    )
    .where(
      and(
        eq(workHubCollaborationChannelsTable.crewId, req.params.id),
        eq(workHubChannelsTable.status, "active"),
      ),
    );
  const visible = await Promise.all(
    rows.map(async (row) => {
      try {
        await resolveChannelAccess(
          res.locals.collaborationActor,
          row.channel.id,
          "channel.read",
        );
        return { ...row.channel, classification: row.classification };
      } catch (error) {
        if (error instanceof WorkHubAccessError) return null;
        throw error;
      }
    }),
  );
  return res.json(visible.filter(Boolean));
});
router.get("/work-hub/people", async (req, res) => {
  const a = res.locals.collaborationActor as Actor;
  if (req.query.companyOnly === "1") return res.json(await listCompanyWorkHubPeople(a));
  const search = z
    .string()
    .trim()
    .max(100)
    .parse(req.query.search ?? "");
  return res.json(await listEligibleWorkHubPeople(a, search, {
    prioritizeSpeedDial: req.query.speedDial === "1",
    includeAll: req.query.directory === "calls",
  }));
});
router.delete("/work-hub/crews/:id/members/:userId", async (req, res) => {
  const a = res.locals.collaborationActor as Actor;
  const { crew } = await crewAccess(a, req.params.id, true);
  const userId = z.coerce.number().int().positive().parse(req.params.userId);
  const mutation = await db.transaction(async (tx) => {
    await tx
      .select({ id: workHubCrewsTable.id })
      .from(workHubCrewsTable)
      .where(eq(workHubCrewsTable.id, crew.id))
      .for("update");
    const [target] = await tx
      .select()
      .from(workHubCrewMembersTable)
      .where(
        and(
          eq(workHubCrewMembersTable.crewId, crew.id),
          eq(workHubCrewMembersTable.userId, userId),
        ),
      )
      .limit(1);
    if (!target) return { blocked: false as const };
    if (target.mode === "owner") {
      const [{ ownerCount }] = await tx
        .select({ ownerCount: sql<number>`count(*)::int` })
        .from(workHubCrewMembersTable)
        .where(
          and(
            eq(workHubCrewMembersTable.crewId, crew.id),
            eq(workHubCrewMembersTable.mode, "owner"),
          ),
        );
      if (ownerCount <= 1) return { blocked: true as const };
    }
    await tx
      .delete(workHubCrewMembersTable)
      .where(
        and(
          eq(workHubCrewMembersTable.crewId, crew.id),
          eq(workHubCrewMembersTable.userId, userId),
        ),
      );
    const channels = await tx
      .select()
      .from(workHubCollaborationChannelsTable)
      .where(eq(workHubCollaborationChannelsTable.crewId, crew.id));
    if (channels.length)
      await tx.delete(workHubChannelMembersTable).where(
        and(
          inArray(
            workHubChannelMembersTable.channelId,
            channels.map((c) => c.channelId),
          ),
          eq(workHubChannelMembersTable.userId, userId),
        ),
      );
    return { blocked: false as const };
  });
  if (mutation.blocked)
    return sendApiError(
      res,
      409,
      "crew.last_owner",
      "A crew must always have at least one owner",
    );
  return res.json({ removed: true });
});
router.post("/work-hub/channels/:channelId/invitations", async (req, res) => {
  const a = res.locals.collaborationActor as Actor;
  const { channel } = await resolveChannelAccess(
    a,
    req.params.channelId,
    "channel.manage",
  );
  const [scope] = await db
    .select()
    .from(workHubCollaborationChannelsTable)
    .where(eq(workHubCollaborationChannelsTable.channelId, channel.id))
    .limit(1);
  if (scope?.kind !== "shared") throw new WorkHubAccessError("forbidden");
  const { recipientUserId } = z
    .object({ recipientUserId: z.number().int().positive() })
    .parse(req.body);
  await resolveWorkHubInviteEligibility(a, recipientUserId);
  const result = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(workHubChatInvitationsTable)
      .values({
        channelId: channel.id,
        senderUserId: a.userId,
        recipientUserId,
      })
      .onConflictDoNothing()
      .returning();
    if (created) return created;
    const [existing] = await tx
      .select()
      .from(workHubChatInvitationsTable)
      .where(
        and(
          eq(workHubChatInvitationsTable.channelId, channel.id),
          eq(workHubChatInvitationsTable.recipientUserId, recipientUserId),
        ),
      )
      .limit(1);
    return existing;
  });
  return res.status(201).json(result);
});
router.get("/work-hub/preferences", async (_req, res) => {
  const [row] = await db
    .select()
    .from(workHubPreferencesTable)
    .where(
      eq(workHubPreferencesTable.userId, res.locals.collaborationActor.userId),
    )
    .limit(1);
  return res.json(
    preferenceSchema.parse(
      row?.preferences ?? {
        pinned: [
          "activity",
          "chat",
          "channels",
          "calendar",
          "calls",
          "files",
          "askv",
        ],
      },
    ),
  );
});
router.put("/work-hub/preferences", async (req, res) => {
  const preferences = preferenceSchema.parse(req.body);
  await db
    .insert(workHubPreferencesTable)
    .values({ userId: res.locals.collaborationActor.userId, preferences })
    .onConflictDoUpdate({
      target: workHubPreferencesTable.userId,
      // Public preference updates cannot erase or replace server-owned settings.
      set: { preferences: sql`${workHubPreferencesTable.preferences} || ${JSON.stringify(preferences)}::jsonb` },
    });
  return res.json(preferences);
});
router.get("/work-hub/away-responder/channels", async (req, res) => {
  const actor=getSessionFromRequest(req);
  if(!actor?.userId)return sendApiError(res,401,"auth.unauthenticated","Authentication required");
  try{return res.json(await listAwayResponderChannels(actor));}
  catch{return sendApiError(res,403,"work_hub.forbidden","Away conversations unavailable in the current account");}
});
router.get("/work-hub/away-responder/operations/:operationId", async (req, res) => {
  const actor=getSessionFromRequest(req);
  if(!actor?.userId)return sendApiError(res,401,"auth.unauthenticated","Authentication required");
  try{return res.json(await readAwayResponderOperation(actor,req.params.operationId));}
  catch{return sendApiError(res,403,"work_hub.forbidden","Away request unavailable in the current account");}
});
router.get("/work-hub/away-responder", async (req, res) => {
  const actor = getSessionFromRequest(req);
  if (!actor?.userId) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try { return res.json(await readAwayResponder(actor)); }
  catch { return sendApiError(res, 403, "work_hub.forbidden", "Away setting unavailable in the current account"); }
});
router.post("/work-hub/away-responder", async (req, res) => {
  const actor = getSessionFromRequest(req);
  if (!actor?.userId) return sendApiError(res, 401, "auth.unauthenticated", "Authentication required");
  try { return res.json(await createDatabaseAwayResponder(actor).configure(req.body, awayActor(actor))); }
  catch (error) {
    if (error instanceof z.ZodError) return sendApiError(res, 400, "validation.invalid_request", "Invalid away setting");
    const conflict = error instanceof Error && /(?:version_conflict|operation_conflict)/.test(error.message);
    if (conflict) return sendApiError(res,409,"work_hub.forbidden","Away setting changed; review the current setting");
    if (error instanceof Error && error.message==="away_responder.invalid_window") return sendApiError(res,400,"validation.invalid_request","Invalid away time window");
    if (error instanceof Error && /^away_responder\.(?:current_owner_required|current_authority_required|rule_not_found)$/.test(error.message)) return sendApiError(res,403,"work_hub.forbidden","Away setting unavailable in the current account");
    // A database/commit failure cannot establish that this operation was refused.
    return sendApiError(res,503,"server.internal_error","Away request result is unverified; check the exact saved request before retrying");
  }
});
router.get("/work-hub/chats", async (_req, res) =>
  res.json(
    (
      await listOwnedWorkHubChannels(
        res.locals.collaborationActor,
        undefined,
        100,
      )
    ).filter((c) => c.contextKind === "chat"),
  ),
);
router.post("/work-hub/chats/groups", async (req, res) => {
  const a = res.locals.collaborationActor as Actor;
  const { crewId, operationId } = z
    .object({
      crewId: z.string().uuid(),
      operationId: z.string().uuid(),
    })
    .parse(req.body);
  const { crew } = await crewAccess(a, crewId);
  if (crew.status !== "active") throw new WorkHubAccessError("not_found");
  const currentMembers = await db
    .select({ userId: workHubCrewMembersTable.userId })
    .from(workHubCrewMembersTable)
    .where(eq(workHubCrewMembersTable.crewId, crew.id));
  if (!currentMembers.length) throw new WorkHubAccessError("not_found");
  const owner = {
    type: crew.ownerOrgType as "vendor" | "partner",
    id: crew.ownerOrgId,
  };
  const contextId = `group:${crew.id}`;
  const result = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`${owner.type}:${owner.id}:${contextId}`}))`,
    );
    const [existing] = await tx
      .select()
      .from(workHubChannelsTable)
      .where(
        and(
          eq(workHubChannelsTable.ownerOrgType, owner.type),
          eq(workHubChannelsTable.ownerOrgId, owner.id),
          eq(workHubChannelsTable.contextKind, "chat"),
          eq(workHubChannelsTable.contextId, contextId),
          eq(workHubChannelsTable.status, "active"),
        ),
      )
      .limit(1);
    if (existing) return { channel: existing, reopened: true };
    const [channel] = await tx
      .insert(workHubChannelsTable)
      .values({
        ownerOrgType: owner.type,
        ownerOrgId: owner.id,
        contextKind: "chat",
        contextId,
        name: `${crew.name} Chat`,
        visibility: "private",
        createdById: a.userId,
      })
      .returning();
    await tx
      .insert(workHubCollaborationChannelsTable)
      .values({ channelId: channel.id, crewId: crew.id, kind: "chat" });
    const memberIds = [...new Set([...currentMembers.map((member) => member.userId), a.userId])];
    await tx.insert(workHubChannelMembersTable).values(
      memberIds.map((userId) => ({
        channelId: channel.id,
        userId,
        mode: userId === a.userId ? "owner" : "member",
      })),
    );
    await appendWorkHubAudit(
      {
        actorUserId: a.userId,
        owner,
        action: "chat.group_started",
        subjectType: "channel",
        subjectId: channel.id,
        source: "web",
        operationId,
        metadata: { crewId: crew.id },
      },
      tx,
    );
    return { channel, reopened: false };
  });
  return res.status(result.reopened ? 200 : 201).json(result);
});
router.get("/work-hub/invitations", async (_req, res) => {
  const id = res.locals.collaborationActor.userId;
  return res.json(
    await db
      .select()
      .from(workHubChatInvitationsTable)
      .where(
        or(
          eq(workHubChatInvitationsTable.senderUserId, id),
          eq(workHubChatInvitationsTable.recipientUserId, id),
        ),
      )
      .orderBy(desc(workHubChatInvitationsTable.createdAt))
      .limit(100),
  );
});
router.post("/work-hub/chats", expectedWorkforceContext, async (req, res) => {
  const a = res.locals.collaborationActor as Actor;
  const p = z
    .object({
      recipientUserId: z.number().int().positive(),
      name: name.optional(),
    })
    .parse(req.body);
  const owner = activeOwner(a);
  const { sameCompany: sameOrg } = await resolveWorkHubInviteEligibility(
    a,
    p.recipientUserId,
  );
  const pair = [a.userId, p.recipientUserId].sort((x, y) => x - y).join(":");
  const result = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${owner.type + ":" + owner.id + ":" + pair}))`,
    );
    const [existing] = await tx
      .select()
      .from(workHubChannelsTable)
      .where(
        and(
          eq(workHubChannelsTable.ownerOrgType, owner.type),
          eq(workHubChannelsTable.ownerOrgId, owner.id),
          eq(workHubChannelsTable.contextKind, "chat"),
          eq(workHubChannelsTable.contextId, pair),
        ),
      )
      .limit(1);
    if (existing) {
      const [invitation] = await tx
        .select()
        .from(workHubChatInvitationsTable)
        .where(eq(workHubChatInvitationsTable.channelId, existing.id))
        .limit(1);
      return invitation && invitation.status !== "accepted"
        ? { invitation }
        : { channel: existing };
    }
    const [recipient] = await tx
      .select({ displayName: usersTable.displayName })
      .from(usersTable)
      .where(eq(usersTable.id, p.recipientUserId))
      .limit(1);
    if (!recipient) throw new WorkHubAccessError("not_found");
    const [channel] = await tx
      .insert(workHubChannelsTable)
      .values({
        ownerOrgType: owner.type,
        ownerOrgId: owner.id,
        contextKind: "chat",
        contextId: pair,
        name: p.name ?? recipient.displayName,
        visibility: "private",
        createdById: a.userId,
      })
      .returning();
    await tx
      .insert(workHubCollaborationChannelsTable)
      .values({ channelId: channel.id, kind: "chat" });
    if (sameOrg) {
      await tx.insert(workHubChannelMembersTable).values([
        { channelId: channel.id, userId: a.userId, mode: "owner" },
        { channelId: channel.id, userId: p.recipientUserId, mode: "member" },
      ]);
      return { channel };
    }
    const [invitation] = await tx
      .insert(workHubChatInvitationsTable)
      .values({
        channelId: channel.id,
        senderUserId: a.userId,
        recipientUserId: p.recipientUserId,
      })
      .returning();
    return { invitation };
  });
  return res.status(201).json(result);
});
router.post("/work-hub/invitations/:id/respond", async (req, res) => {
  const a = res.locals.collaborationActor as Actor;
  const { accept } = z.object({ accept: z.boolean() }).parse(req.body);
  const result = await db.transaction(async (tx) => {
    const [invitation] = await tx
      .select()
      .from(workHubChatInvitationsTable)
      .where(
        and(
          eq(
            workHubChatInvitationsTable.id,
            z.string().uuid().parse(req.params.id),
          ),
          eq(workHubChatInvitationsTable.recipientUserId, a.userId),
        ),
      )
      .for("update")
      .limit(1);
    if (!invitation) throw new WorkHubAccessError("not_found");
    if (invitation.status !== "pending") return invitation;
    if (accept)
      await tx
        .insert(workHubChannelMembersTable)
        .values([
          {
            channelId: invitation.channelId,
            userId: invitation.senderUserId,
            mode: "owner",
          },
          { channelId: invitation.channelId, userId: a.userId, mode: "member" },
        ])
        .onConflictDoNothing();
    const [updated] = await tx
      .update(workHubChatInvitationsTable)
      .set({ status: accept ? "accepted" : "declined" })
      .where(eq(workHubChatInvitationsTable.id, invitation.id))
      .returning();
    return updated;
  });
  return res.json(result);
});
router.get("/work-hub/activity", async (_req, res) => {
  const channels = await listOwnedWorkHubChannels(
    res.locals.collaborationActor,
    undefined,
    100,
  );
  if (!channels.length) return res.json([]);
  const rows = await db
    .select({
      id: workHubMessagesTable.id,
      channelId: workHubMessagesTable.channelId,
      channelName: workHubChannelsTable.name,
      body: workHubMessagesTable.body,
      authorUserId: workHubMessagesTable.authorUserId,
      createdAt: workHubMessagesTable.createdAt,
      kind: workHubMessagesTable.kind,
    })
    .from(workHubMessagesTable)
    .innerJoin(
      workHubChannelsTable,
      eq(workHubChannelsTable.id, workHubMessagesTable.channelId),
    )
    .where(
      inArray(
        workHubMessagesTable.channelId,
        channels.map((c) => c.id),
      ),
    )
    .orderBy(desc(workHubMessagesTable.createdAt))
    .limit(100);
  return res.json(rows);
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
    if (error instanceof z.ZodError)
      return sendApiError(
        res,
        400,
        "work_hub.invalid_operation",
        "Invalid collaboration request",
        { issues: error.issues },
      );
    return next(error);
  },
);
export default router;
