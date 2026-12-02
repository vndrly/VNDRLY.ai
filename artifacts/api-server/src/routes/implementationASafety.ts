import { Router, type Request, type Response } from "express";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod/v4";
import {
  CloseSafetyIncidentInputSchema,
  CreateSafetyIncidentInputSchema,
  EvidenceHoldInputSchema,
  IncidentEvidenceInputSchema,
} from "@workspace/api-zod";
import {
  db,
  safetyEscalationChainsTable,
  safetyEvidenceHoldsTable,
  safetyEventsTable,
  safetyIncidentDeliveriesTable,
  safetyIncidentEvidenceTable,
  safetyIncidentResponsesTable,
  userOrgMembershipsTable,
  usersTable,
  siteLocationsTable,
} from "@workspace/db";
import { getSessionFromRequest } from "../lib/session";
import { isSafetyIncidentInScope } from "../services/safety-incident-scope";
import { notifyUsers } from "./notifications";

const router = Router();
const EventIdSchema = z.coerce.number().int().positive();

function context(req: Request) {
  const session = getSessionFromRequest(req);
  if (!session?.userId)
    throw Object.assign(new Error("Sign in required"), {
      status: 401,
      code: "safety.unauthenticated",
    });
  const owner = session.vendorId
    ? ({ type: "vendor", id: session.vendorId } as const)
    : session.partnerId
      ? ({ type: "partner", id: session.partnerId } as const)
      : null;
  return { session, owner, userId: session.userId };
}

function sendError(res: Response, error: unknown) {
  if (error instanceof z.ZodError)
    return res
      .status(400)
      .json({ code: "safety.invalid_request", details: error.issues });
  const value = error as { status?: number; code?: string; message?: string };
  return res.status(value.status ?? 500).json({
    code: value.code ?? "safety.internal_error",
    message: value.message,
  });
}

async function fallbackAdmins(owner: {
  type: "vendor" | "partner";
  id: number;
}): Promise<number[]> {
  const memberships = await db
    .select({ userId: userOrgMembershipsTable.userId })
    .from(userOrgMembershipsTable)
    .innerJoin(usersTable, eq(usersTable.id, userOrgMembershipsTable.userId))
    .where(
      and(
        eq(userOrgMembershipsTable.orgType, owner.type),
        owner.type === "vendor"
          ? eq(userOrgMembershipsTable.vendorId, owner.id)
          : eq(userOrgMembershipsTable.partnerId, owner.id),
        eq(userOrgMembershipsTable.role, "admin"),
        isNull(usersTable.suspendedAt),
      ),
    );
  return [...new Set(memberships.map((row) => row.userId))];
}

function assertEventAccess(
  actor: ReturnType<typeof context>,
  event: { vendorId: number | null; partnerId: number; reportedByUserId: number },
): void {
  if (actor.session.role === "admin") return;
  if ((actor.session.role === "field_employee" && event.reportedByUserId !== actor.userId) || !isSafetyIncidentInScope(actor.owner, event)) {
    throw Object.assign(new Error("Incident response not found"), {
      status: 404,
      code: "safety.response_not_found",
    });
  }
}

async function loadResponse(
  eventId: number,
  actor: ReturnType<typeof context>,
) {
  const [[response], [event]] = await Promise.all([
    db
      .select()
      .from(safetyIncidentResponsesTable)
      .where(eq(safetyIncidentResponsesTable.eventId, eventId))
      .limit(1),
    db
      .select({
        partnerId: safetyEventsTable.partnerId,
        vendorId: safetyEventsTable.vendorId,
        reportedByUserId: safetyEventsTable.reportedByUserId,
      })
      .from(safetyEventsTable)
      .where(eq(safetyEventsTable.id, eventId))
      .limit(1),
  ]);
  if (!response || !event) {
    throw Object.assign(new Error("Incident response not found"), {
      status: 404,
      code: "safety.response_not_found",
    });
  }
  assertEventAccess(actor, event);
  return response;
}

router.get("/implementation-a/safety/incidents/:eventId/detail", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const actor = context(req);
    const eventId = EventIdSchema.parse(req.params.eventId);
    const response = await loadResponse(eventId, actor);
    const [event] = await db.select({ number: safetyEventsTable.eventNumber, description: safetyEventsTable.description,
      createdAt: safetyEventsTable.createdAt, anonymous: safetyEventsTable.isAnonymous,
      reporter: usersTable.displayName, location: siteLocationsTable.name,
    }).from(safetyEventsTable).leftJoin(usersTable, eq(usersTable.id, safetyEventsTable.reportedByUserId))
      .leftJoin(siteLocationsTable, eq(siteLocationsTable.id, safetyEventsTable.siteLocationId))
      .where(eq(safetyEventsTable.id, eventId)).limit(1);
    const notes = await db.select({ id: safetyIncidentEvidenceTable.id, body: safetyIncidentEvidenceTable.value,
      author: usersTable.displayName, createdAt: safetyIncidentEvidenceTable.createdAt, metadata: safetyIncidentEvidenceTable.metadata,
    }).from(safetyIncidentEvidenceTable).leftJoin(usersTable, eq(usersTable.id, safetyIncidentEvidenceTable.actorUserId))
      .where(and(eq(safetyIncidentEvidenceTable.responseId, response.id), eq(safetyIncidentEvidenceTable.kind, "note")))
      .orderBy(desc(safetyIncidentEvidenceTable.createdAt));
    const [clearer] = response.closedByUserId ? await db.select({ name: usersTable.displayName }).from(usersTable)
      .where(eq(usersTable.id, response.closedByUserId)).limit(1) : [];
    return res.json({ number: event?.number, location: event?.location, reportedAt: event?.createdAt,
      reporter: event?.anonymous ? "Anonymous reporter" : event?.reporter,
      description: event?.description || response.originalReport, status: response.responseStatus,
      clearedAt: response.closedAt, clearedBy: clearer?.name ?? null, notes,
      canClear: actor.session.role === "admin" || actor.session.membershipRole === "admin" ||
        actor.session.vendorRole === "safety_manager" || response.assignedResponderUserId === actor.userId,
    });
  } catch (error) { return sendError(res, error); }
});

/** Match the existing safety-event read scope and omit reports/evidence/recipients. */
router.get(["/implementation-a/safety/incidents", "/implementation-a/safety/incidents/:eventId"], async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const actor = context(req);
    const scope = actor.session.role === "admin" ? []
      : actor.session.role === "field_employee" ? [eq(safetyEventsTable.reportedByUserId, actor.userId)]
      : actor.owner ? [actor.owner.type === "vendor" ? eq(safetyEventsTable.vendorId, actor.owner.id) : eq(safetyEventsTable.partnerId, actor.owner.id)] : null;
    if (scope === null) return res.status(403).json({ code: "safety.owner_required" });
    const eventId = req.params.eventId === undefined ? undefined : EventIdSchema.parse(req.params.eventId);
    const incidents = await db.select({ eventId: safetyIncidentResponsesTable.eventId,
      eventNumber: safetyEventsTable.eventNumber, siteLocationId: safetyEventsTable.siteLocationId,
      severity: safetyIncidentResponsesTable.severity, responseStatus: safetyIncidentResponsesTable.responseStatus,
      responseDeadlineAt: safetyIncidentResponsesTable.responseDeadlineAt,
      acknowledgedAt: safetyIncidentResponsesTable.acknowledgedAt, closedAt: safetyIncidentResponsesTable.closedAt,
      degradedCapabilities: safetyIncidentResponsesTable.degradedCapabilities, updatedAt: safetyIncidentResponsesTable.updatedAt,
    }).from(safetyIncidentResponsesTable).innerJoin(safetyEventsTable, eq(safetyEventsTable.id, safetyIncidentResponsesTable.eventId))
      .where(and(...scope, ...(eventId === undefined ? [] : [eq(safetyEventsTable.id, eventId)])))
      .orderBy(desc(safetyIncidentResponsesTable.updatedAt)).limit(100);
    if (eventId !== undefined && !incidents.length) return res.status(404).json({ code: "safety.response_not_found" });
    return res.json({ incidents });
  } catch (error) { return sendError(res, error); }
});

router.post("/implementation-a/safety/incidents", async (req, res) => {
  try {
    const actor = context(req);
    if (!actor.owner)
      throw Object.assign(new Error("Organization context required"), {
        status: 403,
        code: "safety.owner_required",
      });
    const input = CreateSafetyIncidentInputSchema.parse(req.body);
    if (
      input.organizationId !== actor.owner.id &&
      actor.session.role !== "admin"
    ) {
      throw Object.assign(
        new Error("Incident is outside the active organization"),
        { status: 403, code: "safety.out_of_scope" },
      );
    }
    const [event] = await db
      .select({
        id: safetyEventsTable.id,
        partnerId: safetyEventsTable.partnerId,
        vendorId: safetyEventsTable.vendorId,
        reportedByUserId: safetyEventsTable.reportedByUserId,
      })
      .from(safetyEventsTable)
      .where(eq(safetyEventsTable.id, input.safetyEventId))
      .limit(1);
    if (!event)
      throw Object.assign(new Error("Safety event not found"), {
        status: 404,
        code: "safety.not_found",
      });
    assertEventAccess(actor, event);
    const [chain] = await db
      .select()
      .from(safetyEscalationChainsTable)
      .where(
        and(
          eq(safetyEscalationChainsTable.ownerType, actor.owner.type),
          eq(safetyEscalationChainsTable.ownerId, actor.owner.id),
          eq(safetyEscalationChainsTable.isActive, true),
        ),
      )
      .limit(1);
    const recipients = chain?.responderUserIds.length
      ? chain.responderUserIds
      : await fallbackAdmins(actor.owner);
    const warning = chain?.responderUserIds.length
      ? null
      : "missing_safety_chain";
    const startedAt = input.startedAt ?? new Date();
    const [created] = await db
      .insert(safetyIncidentResponsesTable)
      .values({
        eventId: input.safetyEventId,
        source: input.source,
        severity: input.severity,
        responseStatus:
          input.source === "possible_crash" ? "awaiting_response" : "open",
        originalReport: input.originalReport,
        responseDeadlineAt:
          input.source === "possible_crash"
            ? new Date(startedAt.getTime() + 60_000)
            : null,
        degradedCapabilities: input.degradedCapabilities,
        safetyChainSnapshot: recipients,
        configurationWarning: warning,
      })
      .returning();
    if (
      input.source !== "possible_crash" &&
      recipients.length > 0 &&
      !input.degradedCapabilities.includes("push")
    ) {
      await notifyUsers(recipients, {
        type: "safety_incident",
        title: "Safety incident reported",
        body: input.originalReport.slice(0, 240),
        link: `/safety/${input.safetyEventId}`,
        category: "safety",
        dedupeKey: `safety_response:${created.id}`,
      });
    }
    return res.status(201).json({ ...created, persisted: true });
  } catch (error) {
    return sendError(res, error);
  }
});

router.post(
  "/implementation-a/safety/incidents/:eventId/escalate",
  async (req, res) => {
    try {
      const actor = context(req);
      const response = await loadResponse(
        EventIdSchema.parse(req.params.eventId),
        actor,
      );
      if (response.acknowledgedAt || response.closedAt)
        return res.json(response);
      if (
        response.responseDeadlineAt &&
        new Date() < response.responseDeadlineAt
      ) {
        throw Object.assign(new Error("Response window is still active"), {
          status: 409,
          code: "safety.response_window_active",
        });
      }
      const [updated] = await db
        .update(safetyIncidentResponsesTable)
        .set({ responseStatus: "escalated", updatedAt: new Date() })
        .where(eq(safetyIncidentResponsesTable.id, response.id))
        .returning();
      if (updated.safetyChainSnapshot.length > 0) {
        await notifyUsers(updated.safetyChainSnapshot, {
          type: "safety_escalation",
          title: "Safety response required",
          body: "A possible crash received no response.",
          link: `/safety/${updated.eventId}`,
          category: "safety",
          dedupeKey: `safety_escalated:${updated.id}`,
        });
        await db.insert(safetyIncidentDeliveriesTable).values(
          updated.safetyChainSnapshot.map((recipientUserId) => ({
            responseId: updated.id,
            recipientUserId,
            channel: "push",
            status: "sent",
          })),
        );
      }
      return res.json(updated);
    } catch (error) {
      return sendError(res, error);
    }
  },
);

router.post(
  "/implementation-a/safety/incidents/:eventId/acknowledge",
  async (req, res) => {
    try {
      const actor = context(req);
      const response = await loadResponse(
        EventIdSchema.parse(req.params.eventId),
        actor,
      );
      if (response.closedAt || response.responseStatus === "closed")
        throw Object.assign(new Error("This incident is already closed"), { status: 409 });
      const authorized =
        actor.session.role === "admin" ||
        actor.session.membershipRole === "admin" ||
        actor.session.vendorRole === "safety_manager" ||
        response.assignedResponderUserId === actor.userId ||
        response.safetyChainSnapshot.includes(actor.userId);
      if (!authorized)
        throw Object.assign(new Error("Only a designated responder or safety administrator may acknowledge this incident"), { status: 403 });
      const now = new Date();
      const [updated] = await db
        .update(safetyIncidentResponsesTable)
        .set({
          responseStatus: "acknowledged",
          assignedResponderUserId: actor.userId,
          acknowledgedByUserId: actor.userId,
          acknowledgedAt: now,
          updatedAt: now,
        })
        .where(and(eq(safetyIncidentResponsesTable.id, response.id), isNull(safetyIncidentResponsesTable.closedAt)))
        .returning();
      if (!updated)
        throw Object.assign(new Error("This incident is already closed"), { status: 409 });
      return res.json(updated);
    } catch (error) {
      return sendError(res, error);
    }
  },
);

router.post(
  "/implementation-a/safety/incidents/:eventId/evidence",
  async (req, res) => {
    try {
      const actor = context(req);
      const response = await loadResponse(
        EventIdSchema.parse(req.params.eventId),
        actor,
      );
      const input = IncidentEvidenceInputSchema.parse(req.body);
      const [evidence] = await db
        .insert(safetyIncidentEvidenceTable)
        .values({
          responseId: response.id,
          actorUserId: actor.userId,
          ...input,
        })
        .returning();
      return res.status(201).json(evidence);
    } catch (error) {
      return sendError(res, error);
    }
  },
);

router.post(
  "/implementation-a/safety/incidents/:eventId/hold",
  async (req, res) => {
    try {
      const actor = context(req);
      const response = await loadResponse(
        EventIdSchema.parse(req.params.eventId),
        actor,
      );
      const { reason } = EvidenceHoldInputSchema.parse(req.body);
      const [hold] = await db
        .insert(safetyEvidenceHoldsTable)
        .values({
          responseId: response.id,
          reason,
          placedByUserId: actor.userId,
        })
        .returning();
      return res.status(201).json(hold);
    } catch (error) {
      return sendError(res, error);
    }
  },
);

router.post(
  "/implementation-a/safety/incidents/:eventId/close",
  async (req, res) => {
    try {
      const actor = context(req);
      const response = await loadResponse(
        EventIdSchema.parse(req.params.eventId),
        actor,
      );
      const { resolution } = CloseSafetyIncidentInputSchema.parse(req.body);
      const assigned = response.assignedResponderUserId === actor.userId;
      const authorized =
        actor.session.role === "admin" ||
        actor.session.membershipRole === "admin" ||
        actor.session.vendorRole === "safety_manager" ||
        assigned;
      if (!authorized)
        throw Object.assign(
          new Error(
            "Only the assigned responder, Safety Manager, or company admin may close this incident",
          ),
          { status: 403, code: "safety.close_forbidden" },
        );
      const now = new Date();
      await db.insert(safetyIncidentEvidenceTable).values({
        responseId: response.id,
        actorUserId: actor.userId,
        kind: "note",
        value: resolution,
        metadata: { type: "closure" },
      });
      const [updated] = await db
        .update(safetyIncidentResponsesTable)
        .set({
          responseStatus: "closed",
          closedAt: now,
          closedByUserId: actor.userId,
          updatedAt: now,
        })
        .where(eq(safetyIncidentResponsesTable.id, response.id))
        .returning();
      return res.json(updated);
    } catch (error) {
      return sendError(res, error);
    }
  },
);

export default router;
