import { withDatabaseTimings } from "@workspace/db";
import { Router } from "express";
import { getSessionFromRequest } from "../lib/session";
import { GateReportError, getGateReport } from "../lib/gate-report";
import { enforceVisitsRateLimit } from "../lib/visits-rate-limit";
import { z } from "zod/v4";
import { queryGateHistoryForSession } from '../services/gate-history-query';
import { gateWindowCrossings } from "../services/gate-report-filters";
import {
  deliverGateReports,
  emailGateReportAttachments,
  generateGateReport,
  GateReportsError,
  listGateReportRecipients,
  openGateReport,
  parseGateReportFilters,
} from "../services/gate-reports";

const router = Router();
router.get("/gate-report", async (req, res) => {
  const session = getSessionFromRequest(req);
  if (!session?.userId) { res.status(401).json({ code: "auth.required", message: "Login required" }); return; }
  if (!(await enforceVisitsRateLimit(req, res, { ...session, userId: session.userId }))) return;
  try {
    res.setHeader("Cache-Control", "private, no-store");
    res.json(await getGateReport(session, req.query));
  } catch (error) {
    if (error instanceof GateReportError) { res.status(error.status).json({ code: error.code, message: error.message }); return; }
    throw error;
  }
});

router.post("/gate-report/deliver", async (req, res) => {
  const session = getSessionFromRequest(req);
  if (!session?.userId) { res.status(401).json({ code: "auth.required", message: "Login required" }); return; }
  try {
    const body = z.object({
      recipientUserIds: z.array(z.number().int().positive()).min(1).max(50),
      reportKind: z.enum(["history", "shift_notes"]),
      format: z.enum(["pdf", "excel", "word"]),
      filters: z.object({
        siteId: z.number().int().positive(), siteIds: z.array(z.number().int().positive()).min(1).max(100).optional(),
        stationId: z.string().uuid().optional(),
        range: z.enum(["current_shift", "previous_shift", "24h", "7d", "14d", "30d", "90d", "1y", "custom"]),
        from: z.string().max(80).optional(), to: z.string().max(80).optional(),
        recordType: z.enum(["all", "arrivals", "check_ins", "check_outs", "on_site", "visitors_on_site", "employees_on_site", "vehicles_on_site", "pending", "needs_review", "flagged"]),
        search: z.string().max(200).optional(),
        recordId: z.string().max(80).regex(/^(visit|employee):[1-9]\d*$/).optional(),
      }),
    }).strict().parse(req.body);
    const deliveries = await deliverGateReports({
      senderUserId: session.userId,
      ...body,
      filters: parseGateReportFilters(body.filters),
    });
    res.status(201).json({ deliveries });
  } catch (error) {
    if (error instanceof z.ZodError) { res.status(400).json({ code: "gate_report.invalid_request", issues: error.issues }); return; }
    if (error instanceof GateReportsError) { res.status(error.status).json({ code: error.code }); return; }
    throw error;
  }
});

router.post("/gate-report/email", async (req, res) => {
  const session = getSessionFromRequest(req);
  if (!session?.userId) { res.status(401).json({ code: "auth.required", message: "Login required" }); return; }
  try {
    const body = z.object({
      recipientUserIds: z.array(z.number().int().positive()).min(1).max(50),
      reportKind: z.enum(["history", "shift_notes"]),
      format: z.enum(["pdf", "excel", "word"]),
      filters: z.object({
        siteId: z.number().int().positive(), siteIds: z.array(z.number().int().positive()).min(1).max(100).optional(),
        stationId: z.string().uuid().optional(),
        range: z.enum(["current_shift", "previous_shift", "24h", "7d", "14d", "30d", "90d", "1y", "custom"]),
        from: z.string().max(80).optional(), to: z.string().max(80).optional(),
        recordType: z.enum(["all", "arrivals", "check_ins", "check_outs", "on_site", "visitors_on_site", "employees_on_site", "vehicles_on_site", "pending", "needs_review", "flagged"]),
        search: z.string().max(200).optional(),
        recordId: z.string().max(80).regex(/^(visit|employee):[1-9]\d*$/).optional(),
      }),
    }).strict().parse(req.body);
    const result = await emailGateReportAttachments({
      session,
      senderUserId: session.userId,
      ...body,
      filters: parseGateReportFilters(body.filters),
    });
    res.status(201).json(result);
  } catch (error) {
    if (error instanceof z.ZodError) { res.status(400).json({ code: "gate_report.invalid_request", issues: error.issues }); return; }
    if (error instanceof GateReportsError) { res.status(error.status).json({ code: error.code }); return; }
    throw error;
  }
});

router.post("/gate-report/export", async (req, res) => {
  const session = getSessionFromRequest(req);
  if (!session?.userId) { res.status(401).json({ code: "auth.required", message: "Login required" }); return; }
  try {
    const body = z.object({
      reportKind: z.enum(["history", "shift_notes"]),
      format: z.enum(["pdf", "excel", "word"]),
      filters: z.object({
        siteId: z.number().int().positive(), siteIds: z.array(z.number().int().positive()).min(1).max(100).optional(), stationId: z.string().uuid().optional(),
        range: z.enum(["current_shift", "previous_shift", "24h", "7d", "14d", "30d", "90d", "1y", "custom"]),
        from: z.string().max(80).optional(), to: z.string().max(80).optional(),
        recordType: z.enum(["all", "arrivals", "check_ins", "check_outs", "on_site", "visitors_on_site", "employees_on_site", "vehicles_on_site", "pending", "needs_review", "flagged"]),
        search: z.string().max(200).optional(),
        recordId: z.string().max(80).regex(/^(visit|employee):[1-9]\d*$/).optional(),
      }),
    }).strict().parse(req.body);
    const report = await generateGateReport({ session, userId: session.userId, ...body, filters: parseGateReportFilters(body.filters) });
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Type", report.contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${report.filename}"`);
    res.send(report.body);
  } catch (error) {
    if (error instanceof z.ZodError) { res.status(400).json({ code: "gate_report.invalid_request" }); return; }
    if (error instanceof GateReportsError) { res.status(error.status).json({ code: error.code }); return; }
    throw error;
  }
});

router.post("/gate-report/query", async (req, res) => {
  const session = getSessionFromRequest(req);
  if (!session?.userId) { res.status(401).json({ code: "auth.required", message: "Login required" }); return; }
  try {
    const body = z.object({
      reportKind: z.enum(["history", "shift_notes"]),
      page: z.number().int().min(1).max(1000).optional(),
      filters: z.object({
        siteId: z.number().int().positive(), stationId: z.string().uuid().optional(),
        range: z.enum(["current_shift", "previous_shift", "24h", "7d", "14d", "30d", "90d", "1y", "custom"]),
        from: z.string().max(80).optional(), to: z.string().max(80).optional(),
        recordType: z.enum(["all", "arrivals", "check_ins", "check_outs", "on_site", "visitors_on_site", "employees_on_site", "vehicles_on_site", "pending", "needs_review", "flagged"]),
        search: z.string().max(200).optional(),
        recordId: z.string().max(80).regex(/^(visit|employee):[1-9]\d*$/).optional(),
      }),
    }).strict().parse(req.body);
    const query=()=>queryGateHistoryForSession(session,{...body,filters:parseGateReportFilters(body.filters)});
    let rows;
    if(session.role==="admin" && req.header("x-vndrly-performance-profile")==="1"){
      const {value,timings:t,elapsedMs}=await withDatabaseTimings(query);rows=value;
      res.setHeader("Server-Timing",`request;dur=${elapsedMs.toFixed(2)}, db_wait;dur=${t.waitMs.toFixed(2)}, db_sql;dur=${t.sqlMs.toFixed(2)}, db_queries;desc="${t.queries}", db_queue;desc="${t.maxWaiting}"`);
    }else rows=await query();
    res.setHeader("Cache-Control", "private, no-store");
    if (body.page !== undefined) {
      const page = Math.min(body.page, Math.max(1, Math.ceil(rows.length / 25)));
      // Day-length ranges are counted over the same window the rows were read for; shift ranges are resolved from saved watches.
      const days = ({ "24h": 1, "7d": 7, "14d": 14, "30d": 30, "90d": 90, "1y": 366 } as Record<string, number>)[body.filters.range], now = Date.now();
      const window = body.filters.range === "custom" ? { from: body.filters.from, to: body.filters.to }
        : days && body.filters.recordType === "all" ? { from: new Date(now - days * 86_400_000).toISOString(), to: new Date(now).toISOString() } : null;
      res.json({ rows: rows.slice((page - 1) * 25, page * 25), page, total: rows.length, hasMore: page * 25 < rows.length, nextPage: page * 25 < rows.length ? page + 1 : null, ...(window ? { ...window, crossings: gateWindowCrossings(rows, { ...window, stationId: body.filters.stationId }) } : {}), truncated: rows.length >= 25000 });
    } else res.json({ rows });
  } catch (error) {
    if (error instanceof z.ZodError) { res.status(400).json({ code: "gate_report.invalid_request" }); return; }
    if (error instanceof GateReportsError) { res.status(error.status).json({ code: error.code }); return; }
    throw error;
  }
});

router.get("/gate-report/recipients", async (req, res) => {
  const session = getSessionFromRequest(req);
  if (!session?.userId) { res.status(401).json({ code: "auth.required", message: "Login required" }); return; }
  try {
    const reportKind = z.enum(["history", "shift_notes"]).parse(req.query.reportKind ?? "history");
    const filters = parseGateReportFilters(req.query as Record<string, unknown>);
    res.json({ recipients: await listGateReportRecipients({ senderUserId: session.userId, reportKind, filters }) });
  } catch (error) {
    if (error instanceof z.ZodError) { res.status(400).json({ code: "gate_report.invalid_request" }); return; }
    if (error instanceof GateReportsError) { res.status(error.status).json({ code: error.code }); return; }
    throw error;
  }
});

router.get("/gate-report/secure", async (req, res) => {
  const session = getSessionFromRequest(req);
  if (!session?.userId) { res.status(401).json({ code: "auth.required", message: "Login required" }); return; }
  try {
    const token = z.string().min(20).max(200).parse(req.query.token);
    const report = await openGateReport({ token, userId: session.userId, session });
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Type", report.contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${report.filename}"`);
    res.send(report.body);
  } catch (error) {
    if (error instanceof z.ZodError) { res.status(400).json({ code: "gate_report.invalid_token" }); return; }
    if (error instanceof GateReportsError) { res.status(error.status).json({ code: error.code }); return; }
    throw error;
  }
});
export default router;
