import { Router } from "express";
import { z } from "zod";
import { getSessionFromRequest } from "../lib/session";
import { createRateLimiter } from "../lib/rate-limit-factory";
import { emailTicketSummary } from "../services/ticket-summary-email";
import { ticketRoutingReport } from "../services/ticket-routing-report";
import {
  readTicketRouting,
  editTicketRouting,
  transitionTicketRouting,
  TicketRoutingError,
} from "../services/ticket-routing";
const router = Router();
const routingLimit = createRateLimiter({
  resourcePrefix: "TICKET_ROUTING",
  errorCode: "ticket_routing.rate_limited",
  logKind: "ticket_routing.rate_limit",
  defaultMax: 60,
  defaultWindowMs: 60000,
  message: "Please wait before trying again",
});
router.use("/tickets/:id/routing", async (req, res, next) => {
  const session = getSessionFromRequest(req);
  if (!session?.userId) {
    res.status(401).json({ message: "Sign in required" });
    return;
  }
  res.setHeader("Cache-Control", "private, no-store");
  if (
    !(await routingLimit.enforce(req, res, {
      ...session,
      userId: session.userId,
    }))
  )
    return;
  next();
});
const id = z.coerce.number().int().positive();
router.post("/tickets/:id/routing/email-summary", async (req, res) => {
  try {
    res.json(
      await emailTicketSummary(
        getSessionFromRequest(req)!,
        id.parse(req.params.id),
        req.body,
      ),
    );
  } catch (cause) {
    error(res, cause);
  }
});
router.get("/tickets/:id/routing/summary", async (req, res) => {
  try {
    const report = await ticketRoutingReport(
      getSessionFromRequest(req)!,
      id.parse(req.params.id),
    );
    res.setHeader("Content-Type", report.contentType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${report.filename}"`,
    );
    res.send(report.body);
  } catch (cause) {
    error(res, cause);
  }
});
function error(res: any, cause: unknown) {
  if (cause instanceof TicketRoutingError) {
    res.status(cause.status).json({ code: cause.code, message: cause.message });
    return;
  }
  if (cause instanceof z.ZodError) {
    res.status(400).json({
      code: "ticket_routing.invalid_input",
      message: "Review the routing fields.",
      details: cause.issues,
    });
    return;
  }
  throw cause;
}
router.get("/tickets/:id/routing", async (req, res) => {
  try {
    res.json(
      await readTicketRouting(
        getSessionFromRequest(req)!,
        id.parse(req.params.id),
      ),
    );
  } catch (cause) {
    error(res, cause);
  }
});
// Metadata and independently evidenced submission events; these endpoints do not
// change the ticket's financial status or bypass its existing approval guards.
router.put("/tickets/:id/routing", async (req, res) => {
  try {
    res.json(
      await editTicketRouting(
        getSessionFromRequest(req)!,
        id.parse(req.params.id),
        req.body,
      ),
    );
  } catch (cause) {
    error(res, cause);
  }
});
router.post("/tickets/:id/routing/events", async (req, res) => {
  try {
    res.json(
      await transitionTicketRouting(
        getSessionFromRequest(req)!,
        id.parse(req.params.id),
        req.body,
      ),
    );
  } catch (cause) {
    error(res, cause);
  }
});
export default router;
