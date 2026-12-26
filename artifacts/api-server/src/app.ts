import { applyStaffBearerSession } from "./lib/staff-bearer-session";
import { RequiredWorkError } from "./work-hub/required-work-guard";
import express, {
  type Express,
  type Request,
  type Response,
  type NextFunction,
} from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import { eq, sql } from "drizzle-orm";
import { isStaffSessionRevoked } from "./lib/staff-session-revocation";
import { db, usersTable } from "@workspace/db";
import router from "./routes";
import { logger } from "./lib/logger";
import {
  GUEST_ALLOWLIST,
  PUBLIC_UNAUTHENTICATED_ALLOWLIST,
  ACCOUNT_ACTIVATION_ALLOWLIST,
} from "./lib/publicApiAllowlist";
import {
  decodeRole,
  decodeSession,
  getSessionFromRequest,
  isAllowlistedApiRoute,
} from "./lib/session";
import { requireTenant } from "./lib/requireTenant";
import { isAllowedCorsOrigin } from "./lib/corsOrigins";
import helmet from "helmet";
import assistantConnectionRouter from "./routes/assistantConnection";
import { organizationSubscriptionWebhook } from "./routes/organizationSubscription";
import {demoRequestBoundary} from './lib/demo-request-boundary';
import fleetComplianceDocumentBodyParser from "./lib/fleet-compliance-body-parser";

const app: Express = express();

// Production terminates through a loopback Nginx proxy. Trust only that hop
// when Express resolves `req.ip`; direct clients cannot spoof a new identity
// by supplying their own leftmost X-Forwarded-For value.
app.set("trust proxy", "loopback");

// Paths that must bypass the session-version guard. Only include routes
// that run before a valid session exists (login, anonymous health check).
// /auth/logout is intentionally NOT listed: if the token's sv already
// mismatches (e.g., another device already logged out), the middleware
// still clears the cookie and returns 401, which is functionally
// equivalent to a successful logout from the client's perspective, and
// also prevents stolen tokens from being used to repeatedly increment
// sessionVersion (DoS via forced global logout).
const SESSION_VERSION_SKIP: { method: string; pattern: RegExp }[] = [
  { method: "POST", pattern: /^\/api\/auth\/demo-entry$/ },
  ...ACCOUNT_ACTIVATION_ALLOWLIST,
  { method: "POST", pattern: /^\/api\/auth\/login\/?$/ },
  { method: "GET", pattern: /^\/api\/health\/?$/ },
  { method: "GET", pattern: /^\/api\/healthz\/?$/ },
];

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0]?.replace(/(\/account-invitations\/activate\/)[^/]+/i, "$1[redacted]")?.replace(/(\/assistant-connection\/actions\/)[^/]+/i, "$1[redacted]"),
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
const corsMiddleware = cors({
  credentials: true,
  origin: function (origin, callback) {
    if (isAllowedCorsOrigin(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
});

app.use(corsMiddleware);
// The local HTTP/1 web preview has six browser connections. Keep permanent
// event streams on the existing API origin so document and data reads remain free.
app.use((req, res, next) => {
  const host=req.headers.host;
  if ((host === "localhost:5173" || host === "127.0.0.1:5173") && req.method === "GET" && req.path.startsWith("/api/") && req.headers.accept?.includes("text/event-stream")) {
    res.redirect(307, `http://localhost:8080${req.originalUrl}`);
    return;
  }
  next();
});

app.options(/^\/api\//, corsMiddleware);
app.use(helmet());
app.use(cookieParser());
// Stripe signatures must be verified against the original bytes on this exact
// endpoint, before the shared JSON parser or authenticated application routes.
app.use("/api/organization-subscription/webhook", organizationSubscriptionWebhook);
// Four MiB of native meeting audio expands to roughly 5.34 MiB in base64.
// Keep the larger JSON allowance confined to this authenticated capture route.
app.post(/^\/api\/work-hub\/meetings\/[^/]+\/transcribe-audio\/?$/, express.json({ limit: "6mb" }));
app.use(fleetComplianceDocumentBodyParser);
app.post("/api/visits/gate/read-plate", express.json({ limit: "11mb" }));
app.post(/^\/api\/work-hub\/connectors\/accounts\/[^/]+\/mail\/?$/, express.json({ limit: "6mb" }));
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(demoRequestBoundary);

// Scoped assistant credentials must never become general staff session cookies.
app.use("/api/assistant-connection", assistantConnectionRouter);
app.get("/.well-known/oauth-authorization-server/api/assistant-connection", (_req, res) =>
  res.redirect(307, "/api/assistant-connection/.well-known/oauth-authorization-server"));
app.get("/.well-known/oauth-protected-resource/api/assistant-connection/mcp", (_req, res) =>
  res.redirect(307, "/api/assistant-connection/.well-known/oauth-protected-resource"));

// Bearer-token shim: mobile clients send the signed session as
// `Authorization: Bearer <token>`. Route the token to the appropriate
// cookie based on the embedded role so cookie-based session helpers
// continue to work unchanged for both staff and guests.
app.use(applyStaffBearerSession);

// Deny-by-default for guest-role sessions: a request that carries a
// guest token (and no valid staff session) may only hit the explicit
// visitor allowlist. This prevents guests from reaching any other API.
app.use((req: Request, res: Response, next: NextFunction) => {
  if (!req.path.startsWith("/api/")) return next();

  const cookies = (req as any).cookies ?? {};
  const staffRole = decodeRole(cookies["vndrly_session"]);
  if (staffRole && staffRole !== "guest") return next(); // valid staff session — allow

  const guestRole = decodeRole(cookies["vndrly_guest"]);
  if (guestRole !== "guest") return next(); // not a guest request — let normal auth handle

  const allowed = GUEST_ALLOWLIST.some(
    (rule) => rule.method === req.method && rule.pattern.test(req.path),
  );
  if (allowed) return next();
  return res.status(403).json({ message: "Forbidden for guest session" });
});

// Deny-by-default for unauthenticated staff sessions. Guest-only traffic
// is handled by the guest gate above; authenticated callers pass through
// and route handlers enforce their own role checks.
app.use((req: Request, res: Response, next: NextFunction) => {
  if (!req.path.startsWith("/api/")) return next();
  if (getSessionFromRequest(req)) return next();

  const cookies = (req as any).cookies ?? {};
  if (decodeRole(cookies["vndrly_guest"])) return next();

  if (isAllowlistedApiRoute(req, PUBLIC_UNAUTHENTICATED_ALLOWLIST))
    return next();
  return res.status(401).json({
    error: "Authentication required",
    code: "auth.unauthenticated",
  });
});

// Staff session version guard: on every authenticated staff request,
// validate that the token's embedded session version (sv) matches the
// current value stored in the database, plus this device's durable revocation.
// Device logout and global revocation (membership removal, user disable) take
// effect even for long-lived Bearer tokens that have not yet expired.
app.use(async (req: Request, res: Response, next: NextFunction) => {
  if (!req.path.startsWith("/api/")) return next();

  const cookies = (req as any).cookies ?? {};
  const token = cookies["vndrly_session"];
  if (!token) return next();

  const session = decodeSession(token);
  // If token is invalid/expired decodeSession returns null; route-level
  // auth will issue a 401 in the normal flow.
  if (!session?.userId || typeof session.sv !== "number") return next();

  // Skip the DB round-trip for auth bootstrap paths.
  const skip = SESSION_VERSION_SKIP.some(
    (rule) => rule.method === req.method && rule.pattern.test(req.path),
  );
  if (skip) return next();

  try {
    const [row] = await db
      .select({ sv: usersTable.sessionVersion, revocations: sql`revoked_staff_sessions` })
      .from(usersTable)
      .where(eq(usersTable.id, session.userId))
      .limit(1);

    if (!row) {
      // User no longer exists — reject the token immediately rather than
      // letting claim-trusting route handlers accept it.
      res.clearCookie("vndrly_session", { path: "/" });
      return res.status(401).json({
        message: "Session has been invalidated",
        code: "auth.session_invalidated",
      });
    }

    if (row.sv !== session.sv || isStaffSessionRevoked(row.revocations, token)) {
      res.clearCookie("vndrly_session", { path: "/" });
      return res.status(401).json({
        message: "Session has been invalidated",
        code: "auth.session_invalidated",
      });
    }

    // Reject legacy tokens that predate the membershipRole field. Partner
    // and vendor sessions must carry membershipRole so that the per-org
    // admin/member distinction is enforced on write routes. Without it the
    // server cannot distinguish org admins from ordinary members, so the
    // only safe action is to force re-authentication.
    const orgPortalRoles = ["partner", "vendor", "field_employee"];
    if (
      orgPortalRoles.includes(session.role ?? "") &&
      !("membershipRole" in session)
    ) {
      res.clearCookie("vndrly_session", { path: "/" });
      return res.status(401).json({
        message: "Session has been invalidated",
        code: "auth.session_invalidated",
      });
    }
  } catch (err) {
    // A database outage cannot make a durably revoked token valid again.
    logger.warn({ err }, "Unable to verify staff session revocation");
    return res.status(503).json({ message: "Unable to verify access", code: "auth.access_unavailable" });
  }

  next();
});

// Per-route handlers enforce auth; this layer only applies tenant response
// filtering when a session is present.
app.use(
  "/api",
  (req, res, next) => {
    const session = getSessionFromRequest(req);

    const originalJson = res.json;

    res.json = function (data) {
      try {
        // If no session, don't touch response
        if (!session) return originalJson.call(this, data);

        // Handle arrays
        if (Array.isArray(data)) {
          data = data.filter((item) => {
            if (!item || typeof item !== "object") return true;

            if (session.partnerId && item.partnerId) {
              return item.partnerId === session.partnerId;
            }

            if (session.vendorId && item.vendorId) {
              return item.vendorId === session.vendorId;
            }

            return true; // allow non-tenant objects through (metadata, etc)
          });
        }

        // Handle single object
        else if (data && typeof data === "object") {
          if (
            (session.partnerId &&
              data.partnerId &&
              data.partnerId !== session.partnerId) ||
            (session.vendorId &&
              data.vendorId &&
              data.vendorId !== session.vendorId)
          ) {
            return originalJson.call(this, null); // block it
          }
        }

        return originalJson.call(this, data);
      } catch (err) {
        console.error("Tenant guard error:", err);
        return originalJson.call(this, data);
      }
    };

    next();
  },
  router,
);

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof RequiredWorkError) { res.status(err.status).json({ code: err.code, message: err.message, assignments: err.assignments }); return; }
  console.error(err);

  res.status(500).json({
    message: "Internal server error",
  });
});

export default app;
