import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq, gte, count } from "drizzle-orm";
import {
  db,
  assistantReviewItemsTable,
  usersTable,
} from "@workspace/db";
import { getSessionFromRequest as getSession, requireSession } from "../lib/session";
import { submitUserReviewReport } from "../assistant/quality-review";
import {
  isReviewCategory,
  isReviewStatus,
  REVIEW_CATEGORY_META,
  REVIEW_CATEGORIES,
  REVIEW_STATUSES,
} from "../assistant/quality-rubric";

const router: IRouter = Router();

router.post("/assistant/messages/:messageId/review", async (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;
  const messageId = Number(req.params.messageId);
  if (!Number.isFinite(messageId)) {
    res.status(400).json({ error: "Invalid id", code: "validation.invalid_id" });
    return;
  }
  const category = req.body?.category;
  if (!isReviewCategory(category)) {
    res.status(400).json({
      error: "Invalid category",
      code: "assistant.review.invalid_category",
      categories: REVIEW_CATEGORIES,
    });
    return;
  }
  const userComment =
    typeof req.body?.comment === "string" ? req.body.comment.trim().slice(0, 2000) : null;
  const result = await submitUserReviewReport({
    session,
    assistantMessageId: messageId,
    category,
    userComment: userComment || null,
  });
  if (!result.ok) {
    res.status(result.error.includes("Already") ? 409 : 403).json({
      error: result.error,
      code: "assistant.review.failed",
    });
    return;
  }
  res.status(201).json({ id: result.id, category });
});

router.get("/admin/assistant-reviews/summary", async (req: Request, res: Response) => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Unauthorized", code: "auth.not_authenticated" });
    return;
  }
  if (session.role !== "admin") {
    res.status(403).json({ error: "Admin role required", code: "auth.admin_required" });
    return;
  }
  const rawDays = parseInt(String(req.query.days ?? "30"));
  const days = Number.isFinite(rawDays) && rawDays > 0 ? Math.min(rawDays, 365) : 30;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const [openRow] = await db
    .select({ n: count() })
    .from(assistantReviewItemsTable)
    .where(
      and(
        eq(assistantReviewItemsTable.status, "open"),
        gte(assistantReviewItemsTable.createdAt, since),
      ),
    );

  const byCategory = await db
    .select({
      category: assistantReviewItemsTable.category,
      n: count(),
    })
    .from(assistantReviewItemsTable)
    .where(
      and(
        eq(assistantReviewItemsTable.status, "open"),
        gte(assistantReviewItemsTable.createdAt, since),
      ),
    )
    .groupBy(assistantReviewItemsTable.category)
    .orderBy(desc(count()));

  const recent = await db
    .select({
      id: assistantReviewItemsTable.id,
      category: assistantReviewItemsTable.category,
      source: assistantReviewItemsTable.source,
      userPrompt: assistantReviewItemsTable.userPrompt,
      userRole: assistantReviewItemsTable.userRole,
      createdAt: assistantReviewItemsTable.createdAt,
      autoRule: assistantReviewItemsTable.autoRule,
    })
    .from(assistantReviewItemsTable)
    .where(
      and(
        eq(assistantReviewItemsTable.status, "open"),
        gte(assistantReviewItemsTable.createdAt, since),
      ),
    )
    .orderBy(desc(assistantReviewItemsTable.createdAt))
    .limit(5);

  res.json({
    days,
    since: since.toISOString(),
    openCount: Number(openRow?.n ?? 0),
    byCategory: byCategory.map((r) => ({
      category: r.category,
      label: REVIEW_CATEGORY_META[r.category as keyof typeof REVIEW_CATEGORY_META]?.label ?? r.category,
      count: Number(r.n),
    })),
    recent,
    rubric: REVIEW_CATEGORIES.map((c) => ({
      id: c,
      ...REVIEW_CATEGORY_META[c],
    })),
  });
});

router.get("/admin/assistant-reviews", async (req: Request, res: Response) => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Unauthorized", code: "auth.not_authenticated" });
    return;
  }
  if (session.role !== "admin") {
    res.status(403).json({ error: "Admin role required", code: "auth.admin_required" });
    return;
  }

  const rawDays = parseInt(String(req.query.days ?? "30"));
  const days = Number.isFinite(rawDays) && rawDays > 0 ? Math.min(rawDays, 365) : 30;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const status =
    typeof req.query.status === "string" && isReviewStatus(req.query.status)
      ? req.query.status
      : "open";
  const limitRaw = parseInt(String(req.query.limit ?? "50"));
  const limit = Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, limitRaw)) : 50;

  const items = await db
    .select({
      id: assistantReviewItemsTable.id,
      assistantMessageId: assistantReviewItemsTable.assistantMessageId,
      conversationId: assistantReviewItemsTable.conversationId,
      source: assistantReviewItemsTable.source,
      category: assistantReviewItemsTable.category,
      autoRule: assistantReviewItemsTable.autoRule,
      status: assistantReviewItemsTable.status,
      userComment: assistantReviewItemsTable.userComment,
      adminNotes: assistantReviewItemsTable.adminNotes,
      userPrompt: assistantReviewItemsTable.userPrompt,
      assistantReply: assistantReviewItemsTable.assistantReply,
      userRole: assistantReviewItemsTable.userRole,
      detailJson: assistantReviewItemsTable.detailJson,
      reportedByName: usersTable.displayName,
      createdAt: assistantReviewItemsTable.createdAt,
      reviewedAt: assistantReviewItemsTable.reviewedAt,
    })
    .from(assistantReviewItemsTable)
    .leftJoin(usersTable, eq(assistantReviewItemsTable.reportedByUserId, usersTable.id))
    .where(
      and(
        eq(assistantReviewItemsTable.status, status),
        gte(assistantReviewItemsTable.createdAt, since),
      ),
    )
    .orderBy(desc(assistantReviewItemsTable.createdAt))
    .limit(limit);

  res.json({
    days,
    since: since.toISOString(),
    status,
    items: items.map((row) => ({
      ...row,
      categoryLabel:
        REVIEW_CATEGORY_META[row.category as keyof typeof REVIEW_CATEGORY_META]?.label ??
        row.category,
    })),
    statuses: REVIEW_STATUSES,
  });
});

router.patch("/admin/assistant-reviews/:id", async (req: Request, res: Response) => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Unauthorized", code: "auth.not_authenticated" });
    return;
  }
  if (session.role !== "admin") {
    res.status(403).json({ error: "Admin role required", code: "auth.admin_required" });
    return;
  }
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid id", code: "validation.invalid_id" });
    return;
  }
  const status = req.body?.status;
  const adminNotes =
    typeof req.body?.adminNotes === "string" ? req.body.adminNotes.trim().slice(0, 4000) : undefined;

  const patch: Record<string, unknown> = {};
  if (status !== undefined) {
    if (!isReviewStatus(status)) {
      res.status(400).json({ error: "Invalid status", code: "assistant.review.invalid_status" });
      return;
    }
    patch.status = status;
    if (status !== "open") {
      patch.reviewedByUserId = session.userId;
      patch.reviewedAt = new Date();
    }
  }
  if (adminNotes !== undefined) patch.adminNotes = adminNotes;

  if (Object.keys(patch).length === 0) {
    res.status(400).json({ error: "Nothing to update", code: "validation.empty_patch" });
    return;
  }

  const [row] = await db
    .update(assistantReviewItemsTable)
    .set(patch)
    .where(eq(assistantReviewItemsTable.id, id))
    .returning();

  if (!row) {
    res.status(404).json({ error: "Not found", code: "common.not_found" });
    return;
  }
  res.json(row);
});

export default router;
