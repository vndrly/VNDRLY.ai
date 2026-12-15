import { ChangeOverError, requireGateOperatingContext } from "../services/gate-change-over";
import { captureRecordedCrossing } from "../cameras/crossing-capture";
import { gateCaptureInput } from "../lib/gate-capture";
import { createGateArrivalsService } from "../services/gate-arrivals";
import { readWithFastAlpr } from "../lib/fastalpr";
import { readWithPlateRecognizer } from "../lib/plate-recognizer";
import { logger } from "../lib/logger";
import { recordGateMovement, resolveGateDestination, gateDestinations, confirmedSecureArea, operativeGateMovements, siteDepartureMovements, type GateMovement } from '../services/gate-topology';
import { linkedGateScope,gateTrafficScope } from "../services/gate-links";
import {notifyGateCrossingException} from '../services/gate-notification-events';
import {offlineGateObservationService,OfflineGateError} from "../services/gate-offline-observation";
import { gateVisitGpsEvidence } from "../lib/gate-visit-gps";
import { listChangeOverStations } from "../services/gate-change-over";
import { loadTemporaryOfficeGateWatches } from "../services/gate-temporary-office-coverage";
import { managedWorkerSessionIsCurrent } from "../lib/managed-worker-session";
import { hasGateSupervisorAuthority } from "../lib/gate-supervisor-authority";
import { managedWorkerSiteIds, managedWorkerSiteRole } from "../lib/managed-worker-access";
import { Router, type IRouter } from "express";
import {
  eq,
  and,
  desc,
  isNull,
  sql,
  lt,
  gte,
  isNotNull,
  inArray,
} from "drizzle-orm";
import crypto from "crypto";
import { z } from "zod/v4";
import {
  db,
  pool,
  siteVisitsTable,
  guestSessionsTable,
  siteLocationsTable,
  partnersTable,
  vendorsTable,
  siteWorkAssignmentsTable,
  vendorPeopleTable,
  ticketCheckInsTable,
  ticketsTable,
  gateStationsTable,
} from "@workspace/db";
import {
  notifyUsers,
  findPartnerUserIds,
  findVendorUserIds,
  findPartnerVisitNotifierUserIds,
  findVendorVisitNotifierUserIds,
} from "./notifications";
import {
  getCurrentVisitEventSeq,
  publishVisitEvent,
  subscribeVisitEvents,
  type PublishedVisitEvent,
} from "../lib/visit-events";
import {
  visitEventSiteId,
  visitEventVisibleToSession,
} from "../lib/visit-event-visibility";
import { createScopedEventBuffer } from "../lib/scoped-event-buffer";
import {
  assembleAssignedGateSites,
  pickDefaultAssignedSite,
} from "../lib/gate-assigned-sites";
import {
  PlateOcrFailedError,
  PlateOcrUnavailableError,
  readPlateFromImage,
} from "../lib/plate-ocr";
import {
  rankPreferredPlateStates,
  type PlateStateVisitCount,
} from "../lib/plate-state-ranking";
import {
  NATIONAL_PLATE_STATE_FALLBACK,
  normalizePlateState,
  type PlateStateCode,
} from "@workspace/plate-state";

import { SESSION_SECRET } from "../lib/session";
import { enforceVisitsRateLimit } from "../lib/visits-rate-limit";
import { enforcePreferredPlateStatesRateLimit } from "../lib/preferred-plate-states-rate-limit";
import { enforceGateOcrRateLimit } from "../lib/gate-ocr-rate-limit";
import { ObjectStorageService } from "../lib/objectStorage";
import {
  officeMayAccessGateOps,
  sessionHasGateOpsScope,
} from "../lib/gate-ops-access";
import { resolveVendorPersonAccess } from "../lib/vendor-person-access";
import { isGeofenceBypassActive } from "../lib/geo";
import { formatTooFarFromSiteMessage } from "@workspace/map-utils";
import {
  AUTH_GUEST_REQUIRED,
  AUTH_GUEST_EXPIRED,
  AUTH_REQUIRED,
  GUEST_NAME_REQUIRED,
  GUEST_SAFETY_REQUIRED,
  SITE_NOT_FOUND,
  VISIT_INVALID_INPUT,
  VISIT_PARTNER_HOST_MISMATCH,
  VISIT_HOST_VENDOR_REQUIRED,
  VISIT_VENDOR_NOT_ASSIGNED,
  VISIT_LOCATION_REQUIRED,
  VISIT_INVALID_ID,
  VISIT_NOT_FOUND,
  VISIT_NO_ACCESS,
  VISIT_PLATE_OCR_UNAVAILABLE,
  OFF_GEOFENCE,
} from "@workspace/visit-error-codes";
import { trimVisitNotes } from "@workspace/gate-booth";
import { parseVisitEntryCategory } from "../lib/visit-entry-category";
import { databaseAssetRepository } from "../services/asset-database-repository";
import { createAssetService } from "../services/assets";
import {
  completeRetrospectiveVisit,
  GateVisitReconciliationError,
  listVisitsNeedingReview,
  observeGateCrossing,
  reconcileStaleVisit,
  reverseVisitReconciliation,
} from "../services/gate-reconciliation";

const COOKIE_NAME = "vndrly_session";
const GUEST_COOKIE_NAME = "vndrly_guest";
const GUEST_SESSION_HOURS = 24;
const MAX_GATE_EVIDENCE_BYTES = 8 * 1024 * 1024;
const evidenceStorage = new ObjectStorageService();

type ValidatedPlateInput =
  | { ok: true; vehiclePlate: string | null; plateState: PlateStateCode | null }
  | { ok: false; code: "missing-state" | "invalid-state"; message: string };

function validatePlateInput(
  vehiclePlateInput: unknown,
  plateStateInput: unknown,
): ValidatedPlateInput {
  const vehiclePlate =
    typeof vehiclePlateInput === "string"
      ? vehiclePlateInput.trim() || null
      : null;
  if (!vehiclePlate) return { ok: true, vehiclePlate: null, plateState: null };

  if (
    plateStateInput == null ||
    (typeof plateStateInput === "string" && !plateStateInput.trim())
  ) {
    if (process.env.VNDRLY_REQUIRE_PLATE_STATE !== "1") {
      return { ok: true, vehiclePlate, plateState: null };
    }
    return {
      ok: false,
      code: "missing-state",
      message: "Vehicle state is required when a plate is provided",
    };
  }
  if (typeof plateStateInput !== "string") {
    return {
      ok: false,
      code: "invalid-state",
      message: "Vehicle state must be a valid USPS state code",
    };
  }
  const rawState = plateStateInput.trim();
  const plateState = normalizePlateState(rawState);
  if (!plateState) {
    return {
      ok: false,
      code: "invalid-state",
      message: "Vehicle state must be a valid USPS state code",
    };
  }
  return { ok: true, vehiclePlate, plateState };
}

/** At the gate a tag is recorded as given: a state that is missing or is not a state is left blank and noted, never refused. */
function gatePlateInput(vehiclePlateInput: unknown, plateStateInput: unknown): { vehiclePlate: string | null; plateState: PlateStateCode | null; note: string | null } {
  const plate = validatePlateInput(vehiclePlateInput, plateStateInput);
  if (plate.ok) return { vehiclePlate: plate.vehiclePlate, plateState: plate.plateState, note: null };
  const given = typeof plateStateInput === "string" ? plateStateInput.trim().slice(0, 40) : "";
  return { vehiclePlate: String(vehiclePlateInput).trim(), plateState: null, note: given ? `State given was ${given}, not a state code` : null };
}

function admissionStatusOf(value: string | null | undefined): "pending" | "admitted" {
  return value === "pending" ? "pending" : "admitted";
}

/** Gate-managed series visits close only through an explicit outer-gate checkout. */
async function isSeriesGateVisit(visit:{siteLocationId:number;gateStationId?:string|null}) {
  if(!visit.gateStationId)return false;
  const result=await pool.query(`SELECT EXISTS(SELECT 1 FROM gate_stations WHERE site_id=$1 AND topology->>'kind'='series') AS configured`,[visit.siteLocationId]);
  return result.rows[0]?.configured===true;
}

async function validateGateEvidencePath(
  raw: unknown,
  userId: number,
  hashes?: Map<string,string>,
): Promise<string | null> {
  if (raw == null || raw === "") return null;
  const path = String(raw).trim();
  if (!/^\/objects\/uploads\/[0-9a-f-]{36}$/i.test(path)) {
    throw new Error("Gate evidence has an invalid storage path.");
  }
  const object = await evidenceStorage.getStoredObject(path);
  const contentType = object.contentType.toLowerCase().split(";")[0].trim();
  const allowedTypes = new Set([
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/heif",
  ]);
  if (
    object.acl?.owner !== String(userId) ||
    !allowedTypes.has(contentType) ||
    object.size > MAX_GATE_EVIDENCE_BYTES
  ) {
    throw new Error(
      "Gate evidence is unavailable or is not owned by this session.",
    );
  }
  hashes?.set(path, crypto.createHash("sha256").update(object.body).digest("hex"));
  return path;
}

const COOKIE_OPTIONS_GUEST = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: GUEST_SESSION_HOURS * 60 * 60 * 1000,
};

function signPayload(payload: string): string {
  const sig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

function verifyPayload(signed: string): string | null {
  const lastDot = signed.lastIndexOf(".");
  if (lastDot === -1) return null;
  const payload = signed.slice(0, lastDot);
  const sig = signed.slice(lastDot + 1);
  const expected = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(payload)
    .digest("hex");
  try {
    if (
      !crypto.timingSafeEqual(
        Buffer.from(sig, "hex"),
        Buffer.from(expected, "hex"),
      )
    )
      return null;
  } catch {
    return null;
  }
  return payload;
}

export type GuestSessionPayload = {
  jti: string;
  guestSessionId: number;
  role: "guest";
  exp: number;
};

function readGuestToken(req: any): string | null {
  // Bearer token first (mobile), then cookie (web).
  const auth = req.headers?.authorization;
  if (typeof auth === "string" && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  const cookie = req.cookies?.[GUEST_COOKIE_NAME];
  return cookie || null;
}

export function getGuestSessionPayload(req: any): GuestSessionPayload | null {
  const token = readGuestToken(req);
  if (!token) return null;
  const payload = verifyPayload(token);
  if (!payload) return null;
  try {
    const decoded = JSON.parse(
      Buffer.from(payload, "base64").toString("utf-8"),
    ) as GuestSessionPayload;
    if (decoded.role !== "guest") return null;
    if (typeof decoded.exp !== "number" || decoded.exp < Date.now())
      return null;
    return decoded;
  } catch {
    return null;
  }
}

async function requireGuest(req: any, res: any) {
  const payload = getGuestSessionPayload(req);
  if (!payload) {
    res
      .status(401)
      .json({ message: "Guest session required", code: AUTH_GUEST_REQUIRED });
    return null;
  }
  const [g] = await db
    .select()
    .from(guestSessionsTable)
    .where(eq(guestSessionsTable.id, payload.guestSessionId));
  if (!g || g.revokedAt || g.expiresAt.getTime() < Date.now()) {
    res
      .status(401)
      .json({ message: "Guest session expired", code: AUTH_GUEST_EXPIRED });
    return null;
  }
  return { payload, guest: g };
}

// ---------- Standard (non-guest) session helper for /visits listing endpoints
type Session = {
  userId: number;
  role: string;
  vendorId: number | null;
  partnerId: number | null;
  sv?: number;
  exp?: number;
  vendorRole?: string | null;
  membershipRole?: string | null;
  vendorPeopleId?: number | null;
  activeMembershipId?: number | null;
  temporaryGateStationIds?: string[];
  gateAccessSiteIds?: number[];
  gateSupervisorAccess?: boolean;
  managedSubcontractor?: import("../lib/session").SessionPayload["managedSubcontractor"];
};
function getStaffSession(req: any): Session | null {
  const cookie = req.cookies?.[COOKIE_NAME];
  if (!cookie) return null;
  const payload = verifyPayload(cookie);
  if (!payload) return null;
  try {
    const obj = JSON.parse(Buffer.from(payload, "base64").toString("utf-8"));
    const now = Math.floor(Date.now() / 1000);
    if (!obj || typeof obj.exp !== "number" || obj.exp < now) return null;
    return obj;
  } catch {
    return null;
  }
}

function isGatekeeperSession(session: Session | null): boolean {
  if (!session || (session.role !== "vendor" && !(session.role === "field_employee" && session.managedSubcontractor)) || !session.vendorId) return false;
  if (session.role === "vendor" && session.membershipRole === "admin") return true;
  return session.vendorRole === "gatekeeper" || session.vendorRole === "gate_supervisor";
}

function gateSiteAssignmentScope(session: Session) {
  const siteIds = session.gateAccessSiteIds ??
    (session.managedSubcontractor ? managedWorkerSiteIds(session) : null);
  return siteIds == null
    ? undefined
    : inArray(siteWorkAssignmentsTable.siteLocationId, siteIds.length > 0 ? siteIds : [-1]);
}

function temporaryGateVisitAllowed(session:Session,visit:{gateStationId?:string|null;checkInGpsEvidence?:unknown}) {
  if(!session.temporaryGateStationIds)return true;
  const evidence=visit.checkInGpsEvidence as {gateStationId?:unknown}|null;
  const gate=visit.gateStationId??evidence?.gateStationId;
  return typeof gate==="string" && session.temporaryGateStationIds.includes(gate);
}

async function requireGatekeeperSession(
  req: any,
  res: any,
): Promise<Session | null> {
  const session = getStaffSession(req);
  if (!session) {
    res.status(401).json({ message: "Login required", code: AUTH_REQUIRED });
    return null;
  }
  // Preserve signed sessions issued before normalized person access existed.
  // Current sessions carry vendorPeopleId and are always checked through the
  // normalized role/site resolver below.
  if (isGatekeeperSession(session) && !session.vendorPeopleId) {
    const assignments = await db
      .select({ siteLocationId: siteWorkAssignmentsTable.siteLocationId })
      .from(siteWorkAssignmentsTable)
      .where(
        and(
          eq(siteWorkAssignmentsTable.vendorId, session.vendorId!),
          eq(siteWorkAssignmentsTable.isGateContractor, true),
          session.managedSubcontractor
            ? inArray(
                siteWorkAssignmentsTable.siteLocationId,
                managedWorkerSiteIds(session),
              )
            : undefined,
        ),
      );
    session.gateAccessSiteIds = [...new Set(assignments.map((row) => row.siteLocationId))];
    session.gateSupervisorAccess =
      session.membershipRole === "admin" ||
      session.vendorRole === "gate_supervisor" ||
      Boolean(
        session.managedSubcontractor &&
          session.managedSubcontractor.siteGrants.some(
            (grant) => grant.role === "gate_supervisor",
          ),
      );
    return session;
  }
  if (!session.vendorPeopleId) {
    res
      .status(403)
      .json({ message: "Gatekeeper access required", code: VISIT_NO_ACCESS });
    return null;
  }
  const [access, assignedSiteIds] = await Promise.all([
    resolveVendorPersonAccess(session),
    loadAssignedSiteIds(session.vendorId ?? 0),
  ]);
  if (
    !access ||
    (!access.isVendorAdmin &&
      !access.operationalRoles.some((role) =>
        role === "gatekeeper" || role === "gate_supervisor"))
  ) {
    const temporary=await loadTemporaryOfficeGateWatches(pool,session);
    if(temporary.length) {
      session.gateAccessSiteIds=[...new Set(temporary.map(watch=>watch.siteId))];
      session.temporaryGateStationIds=temporary.map(watch=>watch.stationId);
      session.gateSupervisorAccess=false;
      return session;
    }
    res
      .status(403)
      .json({ message: "Gatekeeper access required", code: VISIT_NO_ACCESS });
    return null;
  }
  const contractedSites = new Set(assignedSiteIds);
  session.gateAccessSiteIds = access.siteIds.filter(siteId => contractedSites.has(siteId));
  session.gateSupervisorAccess =
    access.isVendorAdmin || access.operationalRoles.includes("gate_supervisor");
  return session;
}

async function requireGateReconciliationSession(req: any, res: any): Promise<Session | null> {
  return requireGatekeeperSession(req, res);
}

async function requireGateReviewSession(req: any, res: any): Promise<Session | null> {
  const session = getStaffSession(req);
  if (!session) {
    res.status(401).json({ message: "Login required", code: AUTH_REQUIRED });
    return null;
  }
  if (session.vendorPeopleId) {
    const access = await resolveVendorPersonAccess(session);
    const gateRole = access?.operationalRoles.some(role => role === "gatekeeper" || role === "gate_supervisor");
    const officeRole = access?.operationalRoles.includes("office") && officeMayAccessGateOps(session) && sessionHasGateOpsScope(session);
    if (!access || (!access.isVendorAdmin && !gateRole && !officeRole)) {
      res.status(403).json({ message: "Gate access required", code: VISIT_NO_ACCESS });
      return null;
    }
    const contracted = new Set(await loadAssignedSiteIds(session.vendorId ?? 0));
    session.gateAccessSiteIds = access.siteIds.filter(siteId => contracted.has(siteId));
    session.gateSupervisorAccess = access.isVendorAdmin || access.operationalRoles.includes("gate_supervisor");
    return session;
  }
  if (
    !isGatekeeperSession(session) &&
    (!officeMayAccessGateOps(session) || !sessionHasGateOpsScope(session))
  ) {
    res.status(403).json({ message: "Gate access required", code: VISIT_NO_ACCESS });
    return null;
  }
  return session;
}

const gateAssetService = createAssetService(databaseAssetRepository);
const router: IRouter = Router();
// Identity images and reviewed fields use a stricter dedicated Gate boundary.
router.use((_req,res,next)=>{
  const send=res.json.bind(res);
  function strip(value:any):any {
    if(Array.isArray(value))return value.map(strip);
    if(value&&typeof value==="object"&&!(value instanceof Date))return Object.fromEntries(Object.entries(value).filter(([key])=>key!=="gateIdentityDocument"&&key!=="gate_identity_document").map(([key,item])=>[key,strip(item)]));
    return value;
  }
  res.json=((value:any)=>send(strip(value))) as typeof res.json;next();
});
const visitPollBuffer = createScopedEventBuffer<PublishedVisitEvent>(500);
subscribeVisitEvents((event) => visitPollBuffer.push(event));

// ---------- POST /api/auth/guest — create a guest session ----------
router.post("/auth/guest", async (req, res): Promise<void> => {
  const b = (req.body ?? {}) as {
    firstName?: string;
    lastName?: string;
    phone?: string;
    email?: string;
    company?: string;
    vehiclePlate?: string;
    plateState?: string;
    purpose?: string;
    safetyAcknowledged?: boolean;
  };
  const firstName = (b.firstName ?? "").trim();
  const lastName = (b.lastName ?? "").trim();
  if (!firstName || !lastName) {
    res
      .status(400)
      .json({
        message: "First name and last name are required",
        code: GUEST_NAME_REQUIRED,
      });
    return;
  }
  if (!b.safetyAcknowledged) {
    res
      .status(400)
      .json({
        message: "Safety acknowledgement is required",
        code: GUEST_SAFETY_REQUIRED,
      });
    return;
  }
  const plate = validatePlateInput(b.vehiclePlate, b.plateState);
  if (!plate.ok) {
    res.status(400).json({ message: plate.message, code: plate.code });
    return;
  }
  const jti = crypto.randomBytes(16).toString("hex");
  const expiresAt = new Date(Date.now() + GUEST_SESSION_HOURS * 60 * 60 * 1000);
  const [row] = await db
    .insert(guestSessionsTable)
    .values({
      tokenJti: jti,
      firstName,
      lastName,
      phone: b.phone?.trim() || null,
      email: b.email?.trim() || null,
      company: b.company?.trim() || null,
      vehiclePlate: plate.vehiclePlate,
      plateState: plate.plateState,
      lastPurpose: b.purpose?.trim() || null,
      expiresAt,
    })
    .returning();

  const payload: GuestSessionPayload = {
    jti,
    guestSessionId: row.id,
    role: "guest",
    exp: expiresAt.getTime(),
  };
  const signed = signPayload(
    Buffer.from(JSON.stringify(payload)).toString("base64"),
  );
  res.cookie(GUEST_COOKIE_NAME, signed, COOKIE_OPTIONS_GUEST);
  res.json({
    token: signed,
    guestSessionId: row.id,
    role: "guest",
    expiresAt: expiresAt.toISOString(),
    profile: {
      firstName: row.firstName,
      lastName: row.lastName,
      phone: row.phone,
      email: row.email,
      company: row.company,
      vehiclePlate: row.vehiclePlate,
      plateState: normalizePlateState(row.plateState),
      lastPurpose: row.lastPurpose,
    },
  });
});

// ---------- GET /api/auth/guest/me ----------
router.get("/auth/guest/me", async (req, res): Promise<void> => {
  const ctx = await requireGuest(req, res);
  if (!ctx) return;
  res.json({
    guestSessionId: ctx.guest.id,
    role: "guest",
    expiresAt: ctx.guest.expiresAt.toISOString(),
    profile: {
      firstName: ctx.guest.firstName,
      lastName: ctx.guest.lastName,
      phone: ctx.guest.phone,
      email: ctx.guest.email,
      company: ctx.guest.company,
      vehiclePlate: ctx.guest.vehiclePlate,
      plateState: normalizePlateState(ctx.guest.plateState),
      lastPurpose: ctx.guest.lastPurpose,
    },
  });
});

// ---------- POST /api/auth/guest/logout ----------
router.post("/auth/guest/logout", async (req, res): Promise<void> => {
  const ctx = await requireGuest(req, res);
  if (ctx) {
    await db
      .update(guestSessionsTable)
      .set({ revokedAt: new Date() })
      .where(eq(guestSessionsTable.id, ctx.guest.id));
  }
  res.clearCookie(GUEST_COOKIE_NAME, { path: "/" });
  res.status(204).send();
});

// ---------- GET /api/visits/site-context/:siteCode (public; no auth required) ----------
router.get(
  "/visits/site-context/:siteCode",
  async (req, res): Promise<void> => {
    const code = req.params.siteCode;
    const [site] = await db
      .select({
        id: siteLocationsTable.id,
        name: siteLocationsTable.name,
        address: siteLocationsTable.address,
        latitude: siteLocationsTable.latitude,
        longitude: siteLocationsTable.longitude,
        siteRadiusMeters: siteLocationsTable.siteRadiusMeters,
        partnerId: siteLocationsTable.partnerId,
        partnerName: partnersTable.name,
        partnerLogoUrl: partnersTable.logoUrl,
        // Surface partner brand colors + square logo so the public visitor
        // page can paint the partner's brand on header accents and primary
        // buttons (Task #158). The visitor route is unauthenticated, so
        // there is no `useBrand` context to lean on — the brand has to come
        // straight from the site row.
        partnerLogoSquareUrl: partnersTable.logoSquareUrl,
        partnerBrandPrimaryColor: partnersTable.brandPrimaryColor,
        partnerBrandAccentColor: partnersTable.brandAccentColor,
      })
      .from(siteLocationsTable)
      .leftJoin(
        partnersTable,
        eq(siteLocationsTable.partnerId, partnersTable.id),
      )
      .where(eq(siteLocationsTable.siteCode, code));
    if (!site) {
      res.status(404).json({ message: "Site not found", code: SITE_NOT_FOUND });
      return;
    }
    const vendors = await db
      .selectDistinct({
        id: vendorsTable.id,
        name: vendorsTable.name,
      })
      .from(siteWorkAssignmentsTable)
      .innerJoin(
        vendorsTable,
        eq(siteWorkAssignmentsTable.vendorId, vendorsTable.id),
      )
      .where(eq(siteWorkAssignmentsTable.siteLocationId, site.id))
      .orderBy(vendorsTable.name);

    res.json({
      site: {
        id: site.id,
        name: site.name,
        address: site.address,
        latitude: site.latitude,
        longitude: site.longitude,
        siteRadiusMeters: site.siteRadiusMeters ?? 805,
        siteCode: code,
      },
      partner: site.partnerId
        ? {
            id: site.partnerId,
            name: site.partnerName,
            logoUrl: site.partnerLogoUrl ?? null,
            logoSquareUrl: site.partnerLogoSquareUrl ?? null,
            brandPrimaryColor: site.partnerBrandPrimaryColor ?? null,
            brandAccentColor: site.partnerBrandAccentColor ?? null,
          }
        : null,
      vendors,
    });
  },
);

function roundPublicCoordinate(value: number): number {
  return Math.round(value * 100) / 100;
}

// ---------- GET /api/visits/public-sites (public; no auth required) ----------
router.get("/visits/public-sites", async (req, res): Promise<void> => {
  const siteCode = typeof req.query.siteCode === "string" ? req.query.siteCode.trim() : "";
  if (!siteCode || siteCode.length > 64) {
    res.json([]);
    return;
  }
  const rows = await db
    .select({
      id: siteLocationsTable.id,
      name: siteLocationsTable.name,
      address: siteLocationsTable.address,
      latitude: siteLocationsTable.latitude,
      longitude: siteLocationsTable.longitude,
      state: siteLocationsTable.state,
      siteCode: siteLocationsTable.siteCode,
      partnerName: partnersTable.name,
    })
    .from(siteLocationsTable)
    .leftJoin(partnersTable, eq(siteLocationsTable.partnerId, partnersTable.id))
    .where(
      and(eq(siteLocationsTable.siteCode, siteCode),
        sql`${siteLocationsTable.isActive} = true AND ${siteLocationsTable.hidden} = false`),
    )
    .orderBy(siteLocationsTable.name)
    .limit(1);
  res.json(
    rows.map((site) => ({
      ...site,
      latitude: roundPublicCoordinate(site.latitude),
      longitude: roundPublicCoordinate(site.longitude),
    })),
  );
});

function distanceMeters(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

async function requireOfficeGateOpsSession(
  req: any,
  res: any,
): Promise<Session | null> {
  const session = getStaffSession(req);
  if (!session) {
    res.status(401).json({ message: "Login required", code: AUTH_REQUIRED });
    return null;
  }
  if (!officeMayAccessGateOps(session) || !sessionHasGateOpsScope(session)) {
    res
      .status(403)
      .json({
        message: "Office gate log access required",
        code: VISIT_NO_ACCESS,
      });
    return null;
  }
  return session;
}

const GATE_OPS_DAYS = 30;

async function loadAssignedSiteIds(vendorId: number): Promise<number[]> {
  const assignments = await db
    .select({ siteLocationId: siteWorkAssignmentsTable.siteLocationId })
    .from(siteWorkAssignmentsTable)
    .where(and(eq(siteWorkAssignmentsTable.vendorId, vendorId), eq(siteWorkAssignmentsTable.isGateContractor, true)));
  return [...new Set(assignments.map((row) => row.siteLocationId))];
}

async function loadPartnerSiteIds(partnerId: number): Promise<number[]> {
  const sites = await db
    .select({ id: siteLocationsTable.id })
    .from(siteLocationsTable)
    .where(eq(siteLocationsTable.partnerId, partnerId));
  return sites.map((row) => row.id);
}

async function gateReviewSiteIds(session: Session): Promise<number[]> {
  if (session.role === "admin") {
    const sites = await db.select({ id: siteLocationsTable.id }).from(siteLocationsTable);
    return sites.map((site) => site.id);
  }
  if (session.role === "partner" && session.partnerId)
    return loadPartnerSiteIds(session.partnerId);
  if (session.vendorId) {
    const assigned = await loadAssignedSiteIds(session.vendorId);
    if (session.gateAccessSiteIds != null) {
      const allowed = new Set(session.gateAccessSiteIds);
      return assigned.filter((siteId) => allowed.has(siteId));
    }
    if (session.managedSubcontractor) {
      const allowed = new Set(managedWorkerSiteIds(session));
      return assigned.filter((siteId) => allowed.has(siteId));
    }
    return assigned;
  }
  return [];
}

const visitListProjection = {
  id: siteVisitsTable.id,
  firstName: siteVisitsTable.firstName,
  lastName: siteVisitsTable.lastName,
  company: siteVisitsTable.company,
  phone: siteVisitsTable.phone,
  email: siteVisitsTable.email,
  vehiclePlate: siteVisitsTable.vehiclePlate,
  plateState: siteVisitsTable.plateState,
  platePhotoUrl: siteVisitsTable.platePhotoUrl,
  vehiclePhotoUrl: siteVisitsTable.vehiclePhotoUrl,
  gateCapture: siteVisitsTable.gateCapture,
  purpose: siteVisitsTable.purpose,
  entryCategory: siteVisitsTable.entryCategory,
  notes: siteVisitsTable.notes,
  checkOutNotes: siteVisitsTable.checkOutNotes,
  admissionStatus: siteVisitsTable.admissionStatus,
  expectedDurationMinutes: siteVisitsTable.expectedDurationMinutes,
  hostType: siteVisitsTable.hostType,
  hostPartnerId: siteVisitsTable.hostPartnerId,
  hostVendorId: siteVisitsTable.hostVendorId,
  hostPartnerName: partnersTable.name,
  hostVendorName: vendorsTable.name,
  siteLocationId: siteVisitsTable.siteLocationId,
  siteName: siteLocationsTable.name,
  siteCode: siteLocationsTable.siteCode,
  checkInTime: siteVisitsTable.checkInTime,
  checkOutTime: siteVisitsTable.checkOutTime,
  autoCheckedOut: siteVisitsTable.autoCheckedOut,
  checkInLatitude: siteVisitsTable.checkInLatitude,
  checkInLongitude: siteVisitsTable.checkInLongitude,
  recordedByUserId: siteVisitsTable.recordedByUserId,
  observedArrivalAt: siteVisitsTable.observedArrivalAt,
  observedDepartureAt: siteVisitsTable.observedDepartureAt,
  observationSource: siteVisitsTable.observationSource,
  reconciliationState: siteVisitsTable.reconciliationState,
  reconciliationFacts: siteVisitsTable.reconciliationFacts,
  conflictReason: siteVisitsTable.conflictReason,
  reconciledAt: siteVisitsTable.reconciledAt,
};

async function loadGateOpsBundle(session: Session) {
  const since = new Date(Date.now() - GATE_OPS_DAYS * 24 * 60 * 60 * 1000);
  let siteIds: number[] | null = null;
  const staffConds = [
    eq(vendorPeopleTable.vendorRole, "gatekeeper"),
    isNull(vendorPeopleTable.deletedAt),
  ];
  if (session.role === "vendor" && session.vendorId) {
    siteIds = await loadAssignedSiteIds(session.vendorId);
    staffConds.push(eq(vendorPeopleTable.vendorId, session.vendorId));
  } else if (session.role === "partner" && session.partnerId) {
    siteIds = await loadPartnerSiteIds(session.partnerId);
    const assignedVendorIds = siteIds.length
      ? [
          ...new Set(
            (
              await db
                .select({ vendorId: siteWorkAssignmentsTable.vendorId })
                .from(siteWorkAssignmentsTable)
                .where(
                  inArray(siteWorkAssignmentsTable.siteLocationId, siteIds),
                )
            ).map((row) => row.vendorId),
          ),
        ]
      : [];
    if (assignedVendorIds.length === 0) {
      staffConds.push(sql`false`);
    } else {
      staffConds.push(inArray(vendorPeopleTable.vendorId, assignedVendorIds));
    }
  }

  const staffRows = await db
    .select({
      employeeId: vendorPeopleTable.id,
      userId: vendorPeopleTable.userId,
      firstName: vendorPeopleTable.firstName,
      lastName: vendorPeopleTable.lastName,
      vendorName: vendorsTable.name,
    })
    .from(vendorPeopleTable)
    .innerJoin(vendorsTable, eq(vendorsTable.id, vendorPeopleTable.vendorId))
    .where(and(...staffConds));

  const visitConds = [sql`(${siteVisitsTable.checkInTime} >= ${since} OR ${siteVisitsTable.checkOutTime} IS NULL)`];
  if (session.role === "vendor" && session.vendorId) {
    visitConds.push(eq(siteVisitsTable.hostVendorId, session.vendorId));
  }
  if (siteIds) {
    if (siteIds.length === 0) {
      return {
        enabled: true,
        visits: [],
        staff: staffRows,
        recordedVisits: [],
        checkIns: [],
      };
    }
    visitConds.push(inArray(siteVisitsTable.siteLocationId, siteIds));
  }

  const visits = await db
    .select(visitListProjection)
    .from(siteVisitsTable)
    .leftJoin(
      siteLocationsTable,
      eq(siteLocationsTable.id, siteVisitsTable.siteLocationId),
    )
    .leftJoin(
      partnersTable,
      eq(partnersTable.id, siteVisitsTable.hostPartnerId),
    )
    .leftJoin(vendorsTable, eq(vendorsTable.id, siteVisitsTable.hostVendorId))
    .where(and(...visitConds))
    .orderBy(desc(siteVisitsTable.checkInTime))
    .limit(2000);

  const employeeIds = staffRows.map((row) => row.employeeId);
  const checkIns = employeeIds.length
    ? await db
        .select({
          employeeId: ticketCheckInsTable.employeeId,
          checkInAt: ticketCheckInsTable.checkInAt,
          checkOutAt: ticketCheckInsTable.checkOutAt,
        })
        .from(ticketCheckInsTable)
        .innerJoin(ticketsTable, eq(ticketsTable.id, ticketCheckInsTable.ticketId))
        .where(
          and(
            inArray(ticketCheckInsTable.employeeId, employeeIds),
            sql`${ticketCheckInsTable.checkInAt} >= ${since}`,
            ...(siteIds ? [inArray(ticketsTable.siteLocationId, siteIds)] : []),
          ),
        )
    : [];

  const enabled = true;
  return {
    enabled,
    visits,
    staff: staffRows.filter((person) => session.role !== "partner" ||
      checkIns.some((clock) => clock.employeeId === person.employeeId) ||
      visits.some((visit) => visit.recordedByUserId != null && visit.recordedByUserId === person.userId)),
    recordedVisits: visits.map((visit) => ({
      recordedByUserId: visit.recordedByUserId ?? null,
      checkInTime: visit.checkInTime,
      checkOutTime: visit.checkOutTime,
    })),
    checkIns,
  };
}

// ---------- GET /api/visits/gate/ops (office live log + staff hours) ----------
router.get("/visits/gate/enabled", async (req, res): Promise<void> => {
  const session = await requireOfficeGateOpsSession(req, res);
  if (!session) return;
  const bundle = await loadGateOpsBundle(session);
  res.json({ enabled: bundle.enabled });
});

router.get("/visits/gate/ops", async (req, res): Promise<void> => {
  const session = await requireOfficeGateOpsSession(req, res);
  if (!session) return;
  const bundle = await loadGateOpsBundle(session);
  res.json({
    enabled: bundle.enabled,
    visits: bundle.visits.map(
      ({ recordedByUserId: _recordedByUserId, ...visit }) => ({
        ...visit,
        plateState: normalizePlateState(visit.plateState),
        checkInTime:
          visit.checkInTime instanceof Date
            ? visit.checkInTime.toISOString()
            : visit.checkInTime,
        checkOutTime:
          visit.checkOutTime instanceof Date
            ? visit.checkOutTime.toISOString()
            : visit.checkOutTime,
      }),
    ),
    staff: bundle.staff,
    recordedVisits: bundle.recordedVisits.map((row) => ({
      recordedByUserId: row.recordedByUserId,
      checkInTime:
        row.checkInTime instanceof Date
          ? row.checkInTime.toISOString()
          : row.checkInTime,
      checkOutTime:
        row.checkOutTime instanceof Date
          ? row.checkOutTime.toISOString()
          : row.checkOutTime,
    })),
    checkIns: bundle.checkIns.map((row) => ({
      employeeId: row.employeeId,
      checkInAt:
        row.checkInAt instanceof Date
          ? row.checkInAt.toISOString()
          : row.checkInAt,
      checkOutAt:
        row.checkOutAt instanceof Date
          ? row.checkOutAt.toISOString()
          : row.checkOutAt,
    })),
  });
});

// ---------- GET /api/visits/gate/assigned-sites (gatekeeper current location) ----------
router.get("/visits/gate/assigned-sites", async (req, res): Promise<void> => {
  const session = await requireGatekeeperSession(req, res);
  if (!session) return;
  const permittedSiteIds = session.gateAccessSiteIds ?? [];
  if (permittedSiteIds.length === 0) {
    res.json({ sites: [], defaultSite: null });
    return;
  }
  const assignments = await db
    .select({
      id: siteWorkAssignmentsTable.id,
      siteLocationId: siteWorkAssignmentsTable.siteLocationId,
    })
    .from(siteWorkAssignmentsTable)
    .where(
      and(
        eq(siteWorkAssignmentsTable.vendorId, session.vendorId!),
        inArray(siteWorkAssignmentsTable.siteLocationId, permittedSiteIds),
      ),
    );
  const siteIds = [...new Set(assignments.map((row) => row.siteLocationId))];
  if (siteIds.length === 0) {
    res.json({ sites: [], defaultSite: null });
    return;
  }
  const sites = await db
    .select({
      id: siteLocationsTable.id,
      name: siteLocationsTable.name,
      address: siteLocationsTable.address,
      siteCode: siteLocationsTable.siteCode,
      latitude: siteLocationsTable.latitude,
      longitude: siteLocationsTable.longitude,
      siteRadiusMeters: siteLocationsTable.siteRadiusMeters,
      partnerId: siteLocationsTable.partnerId,
      partnerName: partnersTable.name,
      hidden: siteLocationsTable.hidden,
      isActive: siteLocationsTable.isActive,
    })
    .from(siteLocationsTable)
    .innerJoin(partnersTable, eq(partnersTable.id, siteLocationsTable.partnerId))
    .where(inArray(siteLocationsTable.id, siteIds));
  const assembled = assembleAssignedGateSites(assignments, sites);
  res.json({
    sites: assembled,
    defaultSite: pickDefaultAssignedSite(assembled),
  });
});

// ---------- POST /api/visits/gate/read-plate (gatekeeper plate OCR) ----------
router.post("/visits/gate/read-plate", async (req, res): Promise<void> => {
  const session = await requireGatekeeperSession(req, res);
  if (!session) return;
  if (!session.gateAccessSiteIds?.length) {
    res.status(403).json({ message: "Gate contractor access required", code: VISIT_NO_ACCESS });
    return;
  }
  if (!(await enforceGateOcrRateLimit(req, res, session))) return;
  const b = (req.body ?? {}) as { objectPath?: string; mode?: string; imageBase64?: string; mimeType?: string };
  if (b.mode !== undefined && b.mode !== "plate" && b.mode !== "vehicle") {
    res.status(400).json({ message: "Invalid recognition mode", code: VISIT_INVALID_INPUT });
    return;
  }
  if (!b.objectPath && !b.imageBase64) {
    res
      .status(400)
      .json({ message: "Plate photo is required", code: VISIT_INVALID_INPUT });
    return;
  }
  let imageBase64: string;
  let mimeType: string;
  try {
    if (b.imageBase64 !== undefined) {
      if (typeof b.imageBase64 !== "string" || b.imageBase64.length > 11_184_812 || typeof b.mimeType !== "string") throw new Error("Invalid plate image");
      imageBase64 = b.imageBase64; mimeType = b.mimeType;
    } else {
      const path = await validateGateEvidencePath(b.objectPath!, session.userId!);
      const object = await evidenceStorage.getStoredObject(path!);
      imageBase64 = object.body.toString("base64");
      mimeType = object.contentType;
    }
  } catch (reason) {
    res
      .status(400)
      .json({
        message:
          reason instanceof Error
            ? reason.message
            : "Plate photo could not be read",
        code: VISIT_INVALID_INPUT,
      });
    return;
  }
  try {
    const candidate = !process.env.GATE_PLATE_OCR_PROVIDER || process.env.GATE_PLATE_OCR_PROVIDER === "fastalpr"
      ? await readWithFastAlpr({ imageBase64, mimeType })
      : b.mode !== "vehicle" && process.env.GATE_PLATE_OCR_PROVIDER === "plate-recognizer"
      ? await readWithPlateRecognizer({ imageBase64, mimeType })
      : await readPlateFromImage({ imageBase64, mimeType, ...(b.mode === "vehicle" ? { mode: "vehicle" as const } : {}) });
    logger.info({ event: "gate.recognition", mode: b.mode ?? "plate", provider: candidate.provider,
      model: candidate.modelVersion, elapsedMs: candidate.elapsedMs, quality: candidate.quality,
      plateDetected: Boolean(candidate.plate) }, "Gate recognition completed");
    res.json(candidate);
  } catch (reason) {
    if (reason instanceof PlateOcrUnavailableError) {
      res
        .status(503)
        .json({ message: reason.message, code: VISIT_PLATE_OCR_UNAVAILABLE });
      return;
    }
    const message =
      reason instanceof PlateOcrFailedError
        ? reason.message
        : "Plate reading failed.";
    res.status(400).json({ message, code: VISIT_INVALID_INPUT });
  }
});

// ---------- Gate observations and retrospective reconciliation ----------
router.post("/visits/gate/observations", async (req, res): Promise<void> => {
  if (req.body?.operationId !== undefined) {
    const staff=getStaffSession(req);
    if(!staff){res.status(401).json({message:"Login required",code:AUTH_REQUIRED});return;}
    try { const saved=await offlineGateObservationService.execute(staff as import("../lib/session").SessionPayload,req.body);res.status(201).json(saved); }
    catch(error){if(error instanceof z.ZodError){res.status(400).json({message:"Invalid offline gate observation",code:VISIT_INVALID_INPUT,details:error.issues});return;}if(error instanceof OfflineGateError){res.status(error.status).json({message:error.message,code:error.code});return;}throw error;}
    return;
  }
  const session = await requireGateReconciliationSession(req, res);
  if (!session) return;
  try {
    const input = z.object({
      siteLocationId: z.number().int().positive(),
      direction: z.enum(["entry", "exit"]),
      source: z.enum(["camera", "gatekeeper", "geofence", "driver"]),
      observedAt: z.iso.datetime(),
      gateStationId:z.uuid().optional(),
      plate: z.string().trim().min(1).max(32).optional(),
      plateState: z.string().trim().min(2).max(8).optional(),
    }).parse(req.body);
    if(session.temporaryGateStationIds && (!input.gateStationId || !session.temporaryGateStationIds.includes(input.gateStationId))) {
      res.status(403).json({message:"Use the Gate where your saved personal watch is active",code:VISIT_NO_ACCESS});return;
    }
    const [site] = await db.select().from(siteLocationsTable).where(eq(siteLocationsTable.id, input.siteLocationId)).limit(1);
    if (!site) {
      res.status(404).json({ message: "Site not found", code: SITE_NOT_FOUND });
      return;
    }
    const [assignment] = await db.select({ id: siteWorkAssignmentsTable.id })
      .from(siteWorkAssignmentsTable)
      .where(and(
        eq(siteWorkAssignmentsTable.siteLocationId, site.id),
        and(eq(siteWorkAssignmentsTable.vendorId, session.vendorId!), gateSiteAssignmentScope(session)),
      ))
      .limit(1);
    if (!assignment) {
      res.status(403).json({ message: "Gate staff is not assigned to this site", code: VISIT_NO_ACCESS });
      return;
    }
    if(input.gateStationId && !(await listChangeOverStations(session,site.id)).some(gate=>gate.id===input.gateStationId)) {
      res.status(403).json({message:"Gate location is not available to this operator",code:VISIT_NO_ACCESS});return;
    }

    const observation = observeGateCrossing({
      direction: input.direction,
      source: input.source,
      at: new Date(input.observedAt),
      plate: input.plate,
      plateState: input.plateState,
    });
    const vehicle = input.plate && input.plateState
      ? await gateAssetService.findOrCreateProvisional({
          identifier: { kind: "plate", value: input.plate, jurisdiction: input.plateState },
          responsibleOwner: { type: "vendor", id: session.vendorId! },
        })
      : null;

    let visit;
    if (input.plate) {
      const normalized = input.plate.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      const candidates = await db.select().from(siteVisitsTable).where(and(
        eq(siteVisitsTable.siteLocationId, site.id),
        isNull(siteVisitsTable.checkOutTime),
      )).orderBy(desc(siteVisitsTable.checkInTime)).limit(100);
      const matching = candidates.filter((candidate) =>
        temporaryGateVisitAllowed(session,candidate) &&
        (candidate.vehiclePlate ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "") === normalized &&
        (!input.plateState || !candidate.plateState || normalizePlateState(candidate.plateState) === normalizePlateState(input.plateState))
      );
      if (input.direction === "exit") visit = matching[0];
      else {
        const cleared = matching.filter(candidate => candidate.admissionStatus === "pending" && candidate.reconciliationFacts?.entryClearanceAt?.value && candidate.reconciliationState !== "confirmed_off_site");
        // Ambiguous plates still need reconciliation; never guess a driver.
        if (cleared.length === 1) visit = cleared[0];
      }
    }
    if (visit && input.direction === "entry") {
      const duration = visit.expectedDurationMinutes;
      const [updated] = await db.update(siteVisitsTable).set({
        admissionStatus: "admitted", checkInTime: observation.observedAt,
        observedArrivalAt: observation.observedArrivalAt, observedDirection: "entry", observationSource: input.source,
        provisionalVehicleAssetId: vehicle?.id ?? visit.provisionalVehicleAssetId,
        reconciliationFacts: { ...(visit.reconciliationFacts ?? {}), ...observation.facts },
        expiresAt: duration ? new Date(observation.observedAt.getTime() + duration * 60000) : null,
      }).where(and(eq(siteVisitsTable.id, visit.id), eq(siteVisitsTable.admissionStatus, "pending"), isNull(siteVisitsTable.checkOutTime))).returning();
      if (!updated) { res.status(409).json({ message: "The visit changed; refresh before recording entry", code: VISIT_INVALID_INPUT }); return; }
      res.status(201).json(updated);
      return;
    }
    if (visit) {
      const seriesVisit=await isSeriesGateVisit(visit);
      const [updated] = await db.update(siteVisitsTable).set({
        observedDepartureAt: observation.observedDepartureAt,
        observedDirection: input.direction,
        observationSource: input.source,
        provisionalVehicleAssetId: vehicle?.id ?? visit.provisionalVehicleAssetId,
        reconciliationState: seriesVisit?"needs_review":visit.reconciliationState === "not_required" ? "observed" : visit.reconciliationState,
        reconciliationFacts: { ...(visit.reconciliationFacts ?? {}), ...observation.facts },
        ...(!seriesVisit?{checkOutTime:observation.observedDepartureAt,autoCheckedOut:input.source === "geofence"}:{}),
      }).where(eq(siteVisitsTable.id, visit.id)).returning();
      res.status(201).json(updated);
      return;
    }

    const [created] = await db.insert(siteVisitsTable).values({
      siteLocationId: site.id,
      gateStationId:input.gateStationId??null,
      firstName: "Unknown",
      lastName: "Visitor",
      company: null,
      vehiclePlate: input.plate ?? null,
      plateState: normalizePlateState(input.plateState) ?? null,
      hostType: "partner",
      hostPartnerId: site.partnerId,
      hostVendorId: null,
      checkInTime: observation.observedArrivalAt ?? observation.observedAt,
      checkOutTime: observation.observedDepartureAt,
      observedArrivalAt: observation.observedArrivalAt,
      observedDepartureAt: observation.observedDepartureAt,
      observedDirection: input.direction,
      observationSource: input.source,
      provisionalVehicleAssetId: vehicle?.id ?? null,
      reconciliationState: "observed",
      reconciliationFacts: observation.facts,
      admissionStatus: "pending",
      recordedByUserId: session.userId,
    }).returning();
    res.status(201).json(created);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ message: "Invalid gate observation", code: VISIT_INVALID_INPUT, details: error.issues });
      return;
    }
    console.error("Gate observation failed", error);
    res.status(500).json({ message: "Gate observation failed", code: VISIT_INVALID_INPUT });
  }
});

router.get("/visits/gate/review", async (req, res): Promise<void> => {
  const session = await requireGateReviewSession(req, res);
  if (!session) return;
  try {
    const siteIds = await gateReviewSiteIds(session);
    res.json(await listVisitsNeedingReview({ siteIds }));
  } catch (error) {
    console.error("Gate review list failed", error);
    res.status(500).json({ message: "Gate review list failed", code: VISIT_INVALID_INPUT });
  }
});

router.post("/visits/gate/:id/resolve-stale", async (req, res): Promise<void> => {
  const session = await requireGateReviewSession(req, res);
  if (!session) return;
  try {
    const visitId = z.coerce.number().int().positive().parse(req.params.id);
    const input = z.object({
      reason: z.string().max(2_000),
      idempotencyKey: z.string().trim().min(1).max(200),
    }).parse(req.body);
    const result = await reconcileStaleVisit({
      visitId,
      actorUserId: session.userId,
      allowedSiteIds: await gateReviewSiteIds(session),
      ...input,
    });
    res.status(201).json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ message: "Invalid reconciliation", code: VISIT_INVALID_INPUT, details: error.issues });
      return;
    }
    if (error instanceof GateVisitReconciliationError) {
      res.status(error.status).json({ message: error.message, code: error.code });
      return;
    }
    console.error("Stale visit reconciliation failed", error);
    res.status(500).json({ message: "Stale visit reconciliation failed", code: VISIT_INVALID_INPUT });
  }
});

router.post("/visits/gate/:id/reconciliations/:reconciliationId/reverse", async (req, res): Promise<void> => {
  const session = await requireGateReviewSession(req, res);
  if (!session) return;
  try {
    const visitId = z.coerce.number().int().positive().parse(req.params.id);
    const reconciliationId = z.string().uuid().parse(req.params.reconciliationId);
    const input = z.object({
      reason: z.string().max(2_000),
      idempotencyKey: z.string().trim().min(1).max(200),
    }).parse(req.body);
    const allowedSiteIds = await gateReviewSiteIds(session);
    const [visitScope] = await db
      .select({ siteId: siteVisitsTable.siteLocationId })
      .from(siteVisitsTable)
      .where(eq(siteVisitsTable.id, visitId))
      .limit(1);
    const supervisor = Boolean(visitScope && hasGateSupervisorAuthority(session, visitScope.siteId));
    const result = await reverseVisitReconciliation({
      visitId,
      reconciliationId,
      actorUserId: session.userId,
      allowedSiteIds,
      supervisor,
      ...input,
    });
    res.status(201).json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ message: "Invalid reversal", code: VISIT_INVALID_INPUT, details: error.issues });
      return;
    }
    if (error instanceof GateVisitReconciliationError) {
      res.status(error.status).json({ message: error.message, code: error.code });
      return;
    }
    console.error("Stale visit reversal failed", error);
    res.status(500).json({ message: "Stale visit reversal failed", code: VISIT_INVALID_INPUT });
  }
});

router.post("/visits/gate/:id/reconcile", async (req, res): Promise<void> => {
  const session = await requireGateReconciliationSession(req, res);
  if (!session) return;
  try {
    const visitId = z.coerce.number().int().positive().parse(req.params.id);
    const input = z.object({
      firstName: z.string().trim().min(1).max(120),
      lastName: z.string().trim().min(1).max(120),
      company: z.string().trim().min(1).max(200),
      plate: z.string().trim().min(1).max(32).optional(),
      plateState: z.string().trim().min(2).max(8).optional(),
      completedAt: z.iso.datetime().optional(),
      overrideReason: z.string().trim().min(1).max(2_000).optional(),
    }).parse(req.body);
    const [visit] = await db.select().from(siteVisitsTable).where(eq(siteVisitsTable.id, visitId)).limit(1);
    if (!visit) {
      res.status(404).json({ message: "Visit not found", code: VISIT_NOT_FOUND });
      return;
    }
    if(!temporaryGateVisitAllowed(session,visit)) {res.status(404).json({message:"Visit not found",code:VISIT_NOT_FOUND});return;}
    const [assignment] = await db.select({ id: siteWorkAssignmentsTable.id })
      .from(siteWorkAssignmentsTable)
      .where(and(
        eq(siteWorkAssignmentsTable.siteLocationId, visit.siteLocationId),
        and(eq(siteWorkAssignmentsTable.vendorId, session.vendorId!), gateSiteAssignmentScope(session)),
      ))
      .limit(1);
    if (!assignment) {
      res.status(404).json({ message: "Visit not found", code: VISIT_NOT_FOUND });
      return;
    }

    const observation = observeGateCrossing({
      direction: (visit.observedDirection === "exit" ? "exit" : "entry"),
      source: (visit.observationSource as "camera" | "gatekeeper" | "geofence" | "driver") ?? "gatekeeper",
      at: visit.observedArrivalAt ?? visit.observedDepartureAt ?? visit.checkInTime,
      plate: visit.vehiclePlate ?? undefined,
      plateState: visit.plateState ?? undefined,
    });
    observation.observedArrivalAt = visit.observedArrivalAt;
    observation.observedDepartureAt = visit.observedDepartureAt;
    observation.facts = visit.reconciliationFacts ?? observation.facts;
    const reconciled = completeRetrospectiveVisit(observation, {
      plate: input.plate,
      plateState: input.plateState,
      driverName: input.firstName + " " + input.lastName,
      company: input.company,
    }, {
      at: input.completedAt ? new Date(input.completedAt) : new Date(),
      gatekeeperUserId: session.userId,
    });
    const supervisorOverride = hasGateSupervisorAuthority(session, visit.siteLocationId) && Boolean(input.overrideReason);
    const state = reconciled.state === "reconciled" || supervisorOverride ? "reconciled" : "needs_supervisor_review";
    const [updated] = await db.update(siteVisitsTable).set({
      firstName: input.firstName,
      lastName: input.lastName,
      company: input.company,
      vehiclePlate: input.plate ?? visit.vehiclePlate,
      plateState: normalizePlateState(input.plateState) ?? normalizePlateState(visit.plateState),
      reconciliationState: state,
      reconciliationFacts: reconciled.facts,
      conflictReason: state === "reconciled" ? null : reconciled.conflictReason ?? "gate.unresolved_identity",
      reconciledByUserId: state === "reconciled" ? session.userId : null,
      reconciledAt: state === "reconciled" ? (reconciled.completedAt ?? new Date()) : null,
      admissionStatus: state === "reconciled" ? "admitted" : visit.admissionStatus,
      notes: supervisorOverride
        ? trimVisitNotes([visit.notes, "Supervisor reconciliation: " + input.overrideReason].filter(Boolean).join("\n"))
        : visit.notes,
    }).where(eq(siteVisitsTable.id, visit.id)).returning();
    res.status(state === "reconciled" ? 200 : 409).json(updated);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ message: "Invalid reconciliation", code: VISIT_INVALID_INPUT, details: error.issues });
      return;
    }
    console.error("Gate reconciliation failed", error);
    res.status(500).json({ message: "Gate reconciliation failed", code: VISIT_INVALID_INPUT });
  }
});
// ---------- POST /api/visits/gate/check-in (authenticated gatekeeper) ----------
router.post("/visits/gate/check-in", async (req, res): Promise<void> => {
  const b = (req.body ?? {}) as {
    firstName?: string;
    lastName?: string;
    company?: string;
    phone?: string;
    email?: string;
    siteLocationId?: number;
    hostType?: "partner" | "vendor";
    hostPartnerId?: number;
    hostVendorId?: number;
    purpose?: string;
    entryCategory?: unknown;
    expectedDurationMinutes?: number;
    vehiclePlate?: string;
    plateState?: string;
    platePhotoUrl?: string;
    vehiclePhotoUrl?: string;
    notes?: string;
    latitude?: number;
    longitude?: number;
    gateStationId?: string;
    destinationGateId?: string;
    destinationId?: string;
    gateCapture?: unknown;
  };
  let entryCategory;
  try { entryCategory = parseVisitEntryCategory(b.entryCategory); }
  catch { res.status(400).json({ message: "Invalid entry category", code: VISIT_INVALID_INPUT }); return; }
  const session = await requireGatekeeperSession(req, res);
  if (!session) return;
  // A gate crossing is recorded with whatever is known. Missing details are flagged in the Gate log, never refused.
  const firstName = String(b.firstName ?? "").trim();
  const lastName = String(b.lastName ?? "").trim();
  if (!b.siteLocationId) {
    res
      .status(400)
      .json({
        message: "siteLocationId is required",
        code: VISIT_INVALID_INPUT,
      });
    return;
  }
  if(session.temporaryGateStationIds && (!b.gateStationId || !session.temporaryGateStationIds.includes(b.gateStationId))) {
    res.status(403).json({message:"Use the Gate where your saved personal watch is active",code:VISIT_NO_ACCESS});return;
  }
  const plate = gatePlateInput(b.vehiclePlate, b.plateState);
  const [site] = await db
    .select()
    .from(siteLocationsTable)
    .where(eq(siteLocationsTable.id, b.siteLocationId));
  if (!site) {
    res.status(404).json({ message: "Site not found", code: SITE_NOT_FOUND });
    return;
  }
  const [gateAssignment] = await db
    .select({ id: siteWorkAssignmentsTable.id })
    .from(siteWorkAssignmentsTable)
    .where(
      and(
        eq(siteWorkAssignmentsTable.siteLocationId, site.id),
        and(eq(siteWorkAssignmentsTable.vendorId, session.vendorId!), gateSiteAssignmentScope(session)),
      ),
    )
    .limit(1);
  if (!gateAssignment) {
    res
      .status(403)
      .json({
        message: "Gatekeeper vendor is not assigned to this site",
        code: VISIT_NO_ACCESS,
      });
    return;
  }

  const [leasePartner] = await db
    .select({ name: partnersTable.name })
    .from(partnersTable)
    .where(eq(partnersTable.id, site.partnerId));
  const hostName = leasePartner?.name || "the partner";

  let selectedGate = null;
  if (b.gateStationId) {
    if (!z.string().uuid().safeParse(b.gateStationId).success) { res.status(400).json({ message: "Invalid gate location", code: VISIT_INVALID_INPUT }); return; }
    const allowed = await listChangeOverStations(session, site.id);
    if (!allowed.some(gate => gate.id === b.gateStationId)) { res.status(403).json({ message: "Gate location is not available to this operator", code: VISIT_NO_ACCESS }); return; }
    [selectedGate] = await db.select().from(gateStationsTable).where(and(eq(gateStationsTable.id, b.gateStationId), eq(gateStationsTable.siteId, site.id)));
  }
  try { const operating=await requireGateOperatingContext(session,site.id,b.gateStationId); b.gateStationId=operating.stationId;
    if(!selectedGate) [selectedGate]=await db.select().from(gateStationsTable).where(eq(gateStationsTable.id,operating.stationId));
  } catch(error) {if (!(error instanceof ChangeOverError)) throw error; res.status(403).json({message:error instanceof Error?error.message:"Operating gate required",code:VISIT_NO_ACCESS});return;}
  const gpsEvidence = gateVisitGpsEvidence(b, selectedGate, session.userId);
  // Saved either way; a crossing recorded with no GPS, or from outside the gate's geofence, is listed under Needs review in the Gate log.
  const noGps = gpsEvidence.status === "unavailable" ? "No GPS at check-in" : gpsEvidence.status === "mismatch" && "Outside geofence at check-in";

  const expectedDuration =
    typeof b.expectedDurationMinutes === "number" &&
    b.expectedDurationMinutes > 0
      ? Math.min(b.expectedDurationMinutes, 24 * 60)
      : null;
  const expiresAt = expectedDuration
    ? new Date(Date.now() + expectedDuration * 60 * 1000)
    : null;
  let platePhotoUrl: string | null;
  let vehiclePhotoUrl: string | null;
  let gateCapture: typeof siteVisitsTable.$inferInsert.gateCapture = null;
  try {
    if (b.gateCapture != null) {
      const capture = gateCaptureInput.parse(b.gateCapture);
      const hashes = new Map<string,string>();
      const paths = new Set(capture.images.flatMap(image => [image.objectPath, image.originalPath]));
      await Promise.all([...paths].map(path => validateGateEvidencePath(path, session.userId!, hashes)));
      let ticketId: number | undefined;
      if (capture.arrivalRunId) {
        const arrival = await createGateArrivalsService().detail(session, site.id, capture.arrivalRunId);
        ticketId=arrival.ticketId;
        if (arrival.runComplete || arrival.status === "cancelled") throw new Error("This arrival is no longer available for check-in.");
      }
      gateCapture = { ...capture, images:capture.images.map(image=>({...image,phase:"entry" as const,sha256:hashes.get(image.objectPath),originalSha256:hashes.get(image.originalPath),receivedAt:new Date().toISOString(),recordedByUserId:session.userId!})), ticketId, receivedAt: new Date().toISOString(), recordedByUserId: session.userId! };
    }
    [platePhotoUrl, vehiclePhotoUrl] = await Promise.all([
      validateGateEvidencePath(b.platePhotoUrl, session.userId!),
      validateGateEvidencePath(b.vehiclePhotoUrl, session.userId!),
    ]);
  } catch (reason) {
    res
      .status(400)
      .json({
        message:
          reason instanceof Error ? reason.message : "Gate evidence is invalid",
        code: VISIT_INVALID_INPUT,
      });
    return;
  }

  let destinationGate: typeof selectedGate | null = null;
  let destinationName: string | null = null;
  if (selectedGate && (b.destinationId || b.destinationGateId)) {
    const gates=await db.select().from(gateStationsTable).where(eq(gateStationsTable.siteId,site.id));
    try {
      const target=b.destinationGateId&&!b.destinationId&&!gateDestinations(gates as any,selectedGate.id).length?null:resolveGateDestination(gates as any,selectedGate.id,b.destinationId??b.destinationGateId);
      if(b.destinationId&&!target)throw new Error('Choose a configured destination at this gate.');
      if(target){destinationName=target.name;destinationGate=target.gateId?gates.find(g=>g.id===target.gateId)??null:null;}
      // Retain explicit routing for independent/parallel installations with no destination list.
      else if(b.destinationGateId){
        destinationGate=gates.find(g=>g.id===b.destinationGateId&&g.active)??null;
        if(!destinationGate)throw new Error('Destination gate unavailable at this site.');
        destinationName=destinationGate.name;
      }
    } catch(error) {res.status(400).json({message:error instanceof Error?error.message:'Choose a configured destination.'});return;}
  }
  const selectedArea=(selectedGate?.topology as {area?:string}|null)?.area??'';
  const arrivalMovement=selectedGate?{operationId:crypto.randomUUID(),kind:'enter',gateId:selectedGate.id,gateName:selectedGate.name,area:selectedArea,destinationGateId:null,destination:'remain',at:new Date().toISOString(),actorId:session.userId}:null;
  const routeMovement=selectedGate&&destinationName?{...arrivalMovement,operationId:crypto.randomUUID(),kind:'route',destinationGateId:destinationGate?.id??null,destination:destinationName}:null;
  const initialMovements=[arrivalMovement,routeMovement].filter(Boolean);
  const linkedVisitScope = await linkedGateScope(pool, session, site.id);
  const stationScope=selectedGate?await gateTrafficScope(pool,session,site.id,selectedGate.id,true):null;
  // Serialize this plate across parallel gates, retaining one active site visit.
  const saved = await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'gate:' + (linkedVisitScope.groupId ?? stationScope?.stationIds.slice().sort()[0] ?? site.id) + ':' + (plate.plateState ?? '') + ':' + plate.vehiclePlate}))`);
    const sameVisitor = (visit: { firstName: string; lastName: string; company: string | null }) =>
      visit.firstName.trim().toLowerCase() === firstName.toLowerCase()
      && visit.lastName.trim().toLowerCase() === lastName.toLowerCase()
      && (visit.company ?? '').trim().toLowerCase() === String(b.company ?? '').trim().toLowerCase();
    // Without a tag only the same named person can already be on site: two walk-ins, named or not, are two visits.
    const candidates = !plate.vehiclePlate && !firstName && !lastName ? [] : await tx.select().from(siteVisitsTable).where(and(
      inArray(siteVisitsTable.siteLocationId, linkedVisitScope.siteIds),
      ...(stationScope?[sql`(coalesce(${siteVisitsTable.gateStationId}::text,${siteVisitsTable.checkInGpsEvidence}->>'gateStationId')=ANY(string_to_array(${stationScope.stationIds.join(',')},',')) OR EXISTS(SELECT 1 FROM jsonb_array_elements(${siteVisitsTable.gateMovements}) m WHERE m->>'gateId'=ANY(string_to_array(${stationScope.stationIds.join(',')},','))) OR (${stationScope.includeUnassigned} AND ${siteVisitsTable.gateStationId} IS NULL AND ${siteVisitsTable.checkInGpsEvidence}->>'gateStationId' IS NULL AND ${siteVisitsTable.gateMovements}='[]'::jsonb))`]:[]),
      plate.vehiclePlate ? eq(siteVisitsTable.vehiclePlate, plate.vehiclePlate) : isNull(siteVisitsTable.vehiclePlate),
      plate.plateState ? eq(siteVisitsTable.plateState, plate.plateState) : isNull(siteVisitsTable.plateState),
      isNull(siteVisitsTable.checkOutTime),
      sql`${siteVisitsTable.reconciliationState} IS DISTINCT FROM 'confirmed_off_site'`,
    )).limit(200).for("update");
    const active = candidates.find(sameVisitor);
    // The same tag under another driver is recorded and flagged for review: the entry in front of the gate is not turned away over a typing mistake.
    const sameTag = plate.vehiclePlate && !active ? candidates[0] : undefined;
    if (active) {
      const same = sameVisitor(active);
      // Do not acknowledge evidence/run linkage that cannot belong to this visit.
      if (same && gateCapture && (gateCapture.images.length > 0 || gateCapture.arrivalRunId)
        && active.siteLocationId !== site.id) return { visit: null, reused: true };
      if (same && selectedArea && arrivalMovement) {
        const currentArea = confirmedSecureArea((active.gateMovements ?? []) as GateMovement[]);
        if (currentArea && currentArea !== selectedArea) return { visit: null, reused: true };
      }
      if (same && gateCapture && active.siteLocationId === site.id) {
        const images = [...new Map([...gateCapture.images, ...(active.gateCapture?.images ?? [])].map(image => [image.objectPath,image])).values()];
        if(images.filter(image=>image.phase!=="exit").length>12) return {visit:null,reused:true};
        const combined = { ...gateCapture, ...(active.gateCapture??{}), ticketId: active.gateCapture?.ticketId ?? gateCapture.ticketId, arrivalRunId: active.gateCapture?.arrivalRunId ?? gateCapture.arrivalRunId, images };
        if (active.gateCapture?.arrivalRunId && gateCapture.arrivalRunId && active.gateCapture.arrivalRunId !== gateCapture.arrivalRunId) return {visit:null,reused:true};
        await tx.update(siteVisitsTable).set({gateCapture:combined}).where(eq(siteVisitsTable.id,active.id));
        active.gateCapture=combined;
      }
      if (same && active.admissionStatus === "pending") {
        // This form records an actual entry. Reuse the waiting record rather
        // than treating prior drive-through clearance as the arrival itself.
        const arrivedAt = new Date();
        const duration = expectedDuration ?? active.expectedDurationMinutes;
        const [arrived] = await tx.update(siteVisitsTable).set({
          admissionStatus: "admitted", checkInTime: arrivedAt, observedArrivalAt: arrivedAt,
          ...(selectedArea||noGps?{reconciliationState:'needs_review',conflictReason:[active.conflictReason,selectedArea&&'Outer perimeter check-in missed; first observed at inner gate; actual outer entry time unknown',noGps].filter(Boolean).join('\n')}:{}),
          gateMovements: sql`${siteVisitsTable.gateMovements} || ${JSON.stringify(initialMovements)}::jsonb`,
          observedDirection: "entry", observationSource: "gatekeeper",
          checkInLatitude: gpsEvidence.latitude, checkInLongitude: gpsEvidence.longitude,
          checkInGpsEvidence: gpsEvidence,
          ...(selectedGate ? {gateStationId:selectedGate.id,gateAssociationProvenance:null} : {}),
          expiresAt: duration ? new Date(arrivedAt.getTime() + duration * 60000) : null,
          expectedDurationMinutes: duration,
        }).where(and(eq(siteVisitsTable.id, active.id), eq(siteVisitsTable.admissionStatus, "pending"), isNull(siteVisitsTable.checkOutTime))).returning();
        return { visit: arrived ?? null, reused: false };
      }
      if(same && selectedArea && arrivalMovement){
        const currentArea=confirmedSecureArea((active.gateMovements??[]) as GateMovement[]);
        if(currentArea)return {visit:currentArea===selectedArea?active:null,reused:true};
        const [entered]=await tx.update(siteVisitsTable).set({gateMovements:sql`${siteVisitsTable.gateMovements} || ${JSON.stringify([arrivalMovement])}::jsonb`}).where(eq(siteVisitsTable.id,active.id)).returning();
        return {visit:entered,reused:true};
      }
      return { visit: same ? active : null, reused: true };
    }
    const recordedMovements = selectedArea && arrivalMovement
      ? [{...arrivalMovement, note: "Outer perimeter check-in missed"}]
      : initialMovements;
    // What this entry is flagged for. It is saved either way, and listed under Needs review in the Gate log.
    const company = typeof b.company === "string" ? b.company.trim() : "";
    const missing = [!firstName && "first name", !lastName && "last name", !company && "company", !plate.vehiclePlate && "tag", !plate.plateState && "state"].filter(Boolean);
    const flags = [
      selectedArea && 'Outer perimeter check-in missed; first observed at inner gate; actual outer entry time unknown',
      missing.length > 0 && `Missing ${missing.join(", ")}`,
      plate.note,
      sameTag && `Tag already on site with an open visit for ${`${sameTag.firstName} ${sameTag.lastName}`.trim() || "an unnamed visitor"}`,
      noGps,
    ].filter(Boolean);
    const [created] = await tx
    .insert(siteVisitsTable)
    .values({
      siteLocationId: site.id,
      gateStationId: selectedGate?.id ?? null,
      gateMovements: recordedMovements,
      ...(flags.length?{reconciliationState:'needs_review',conflictReason:flags.join('\n')}:{}),
      guestSessionId: null,
      firstName,
      lastName,
      phone:
        typeof b.phone === "string" && b.phone.trim() ? b.phone.trim() : null,
      email:
        typeof b.email === "string" && b.email.trim() ? b.email.trim() : null,
      company:
        typeof b.company === "string" && b.company.trim()
          ? b.company.trim()
          : null,
      vehiclePlate: plate.vehiclePlate,
      plateState: plate.plateState,
      platePhotoUrl,
      vehiclePhotoUrl,
      gateCapture,
      purpose:
        typeof b.purpose === "string" && b.purpose.trim()
          ? b.purpose.trim()
          : null,
      notes: trimVisitNotes(b.notes),
      admissionStatus: "admitted",
      entryCategory,
      expectedDurationMinutes: expectedDuration,
      hostType: "partner",
      hostPartnerId: site.partnerId,
      hostVendorId: null,
      checkInLatitude: gpsEvidence.latitude,
      checkInLongitude: gpsEvidence.longitude,
      checkInGpsEvidence: gpsEvidence,
      safetyAcknowledgedAt: new Date(),
      expiresAt,
      recordedByUserId: session.userId ?? null,
    })
    .returning();
    return { visit: created, reused: false };
  });
  const visit = saved.visit;
  if (!visit) {
    res.status(409).json({ message: 'This vehicle already has an active visit. Resolve or check out that visit before checking in another driver.', code: VISIT_INVALID_INPUT });
    return;
  }
  if(!saved.reused&&selectedArea&&selectedGate)void notifyGateCrossingException(site.id,selectedGate.id,visit.id,arrivalMovement!.operationId,visit.conflictReason??'Outer perimeter check-in missed');
  if (saved.reused) {
    res.status(200).json({ ...visit, hostName, siteName: site.name });
    return;
  }
  // A committed crossing triggers the real-camera socket. No provider is an
  // explicit evidence gap; capture failure never undoes the physical visit.
  if(selectedGate&&!selectedArea)void captureRecordedCrossing(session,{visitId:visit.id,stationId:selectedGate.id,direction:"entry"}).catch(err=>logger.warn({err,visitId:visit.id},"Automatic entry capture unavailable"));

  const visitorName = `${visit.firstName} ${visit.lastName}`.trim() || "An unnamed visitor";
  const companyPart = visit.company ? ` from ${visit.company}` : "";
  const purposePart = visit.purpose ? ` for ${visit.purpose}` : "";
  void findPartnerVisitNotifierUserIds(site.partnerId).then(recipients => notifyUsers(recipients, {
    type: "visitor_checked_in",
    category: "visitor",
    title: "Visitor checked in",
    body: `${visitorName}${companyPart} just checked in at ${site.name}${purposePart}.`,
    link: `/visits/${visit.id}`,
    dedupeKey: `visitor_checked_in:${visit.id}`,
  })).catch(err => logger.warn({err, visitId: visit.id}, "Gate check-in notification failed after save"));

  publishVisitEvent({
    type: "visit.checked_in",
    visit: {
      id: visit.id,
      firstName: visit.firstName,
      lastName: visit.lastName,
      company: visit.company,
      vehiclePlate: visit.vehiclePlate,
      plateState: plate.plateState,
      platePhotoUrl: visit.platePhotoUrl,
      vehiclePhotoUrl: visit.vehiclePhotoUrl,
      purpose: visit.purpose,
      hostType: visit.hostType as "partner" | "vendor",
      hostPartnerId: visit.hostPartnerId,
      hostVendorId: visit.hostVendorId,
      hostPartnerName: hostName,
      hostVendorName: null,
      siteLocationId: site.id,
      sitePartnerId: site.partnerId,
      siteName: site.name,
      checkInTime: visit.checkInTime.toISOString(),
      checkInLatitude: visit.checkInLatitude,
      checkInLongitude: visit.checkInLongitude,
    },
  });

  res
    .status(201)
    .json({
      ...visit,
      plateState: plate.plateState,
      hostName,
      siteName: site.name,
    });
});

// ---------- POST /api/visits/gate/:id/check-out (authenticated gatekeeper) ----------
router.post("/visits/gate/:id/check-out", async (req, res): Promise<void> => {
  const session = await requireGatekeeperSession(req, res);
  if (!session) return;
  const id = parseInt(req.params.id);
  if (Number.isNaN(id)) {
    res.status(400).json({ message: "Invalid id", code: VISIT_INVALID_ID });
    return;
  }
  const b = (req.body ?? {}) as { latitude?: number; longitude?: number; notes?: string; gateStationId?: string; gateCapture?: unknown };
  const [visit] = await db
    .select()
    .from(siteVisitsTable)
    .where(eq(siteVisitsTable.id, id));
  if (!visit) {
    res.status(404).json({ message: "Visit not found", code: VISIT_NOT_FOUND });
    return;
  }
  const [gateAssignment] = await db
    .select({ id: siteWorkAssignmentsTable.id })
    .from(siteWorkAssignmentsTable)
    .where(
      and(
        eq(siteWorkAssignmentsTable.siteLocationId, visit.siteLocationId),
        and(eq(siteWorkAssignmentsTable.vendorId, session.vendorId!), gateSiteAssignmentScope(session)),
      ),
    )
    .limit(1);
  if (!gateAssignment) {
    res.status(404).json({ message: "Visit not found", code: VISIT_NOT_FOUND });
    return;
  }
  if (visit.checkOutTime) {
    res.json({ ...visit, plateState: normalizePlateState(visit.plateState) });
    return;
  }
  const gateId = b.gateStationId ?? (typeof visit.checkInGpsEvidence?.gateStationId === "string" ? visit.checkInGpsEvidence.gateStationId : undefined);
  if(session.temporaryGateStationIds && (!gateId || !session.temporaryGateStationIds.includes(gateId))) {
    res.status(403).json({message:"Use the Gate where your saved personal watch is active",code:VISIT_NO_ACCESS});return;
  }
  let selectedGate = null;
  if (gateId) {
    if (!z.string().uuid().safeParse(gateId).success) { res.status(400).json({ message: "Invalid gate location", code: VISIT_INVALID_INPUT }); return; }
    const [gateRows, link] = await Promise.all([
      db.select().from(gateStationsTable).where(eq(gateStationsTable.id, gateId)),
      // requireGatekeeperSession and gateAssignment already authorized this
      // source site. Reuse the existing authorized-source lookup path.
      linkedGateScope(pool, session, visit.siteLocationId, true),
    ]);
    [selectedGate] = gateRows;
    if (!selectedGate || !link.siteIds.includes(selectedGate.siteId)) { res.status(403).json({ message: "Exit gate must be at this site or an authorized parallel linked site", code: VISIT_NO_ACCESS }); return; }
    const allowed = await listChangeOverStations(session, selectedGate.siteId);
    if (!allowed.some(gate => gate.id === gateId)) { res.status(403).json({ message: "Gate location is not available to this operator", code: VISIT_NO_ACCESS }); return; }
  }
  try { const operating=await requireGateOperatingContext(session,selectedGate?.siteId??visit.siteLocationId,gateId);
    if(!selectedGate) [selectedGate]=await db.select().from(gateStationsTable).where(eq(gateStationsTable.id,operating.stationId));
  } catch(error) {if (!(error instanceof ChangeOverError)) throw error; res.status(403).json({message:error instanceof Error?error.message:"Operating gate required",code:VISIT_NO_ACCESS});return;}
  if(selectedGate){
    const scope=await gateTrafficScope(pool,session,selectedGate.siteId,selectedGate.id,true);
    const associated=[visit.gateStationId,visit.checkInGpsEvidence?.gateStationId,visit.checkOutGpsEvidence?.gateStationId,...((visit.gateMovements??[]) as GateMovement[]).map(m=>m.gateId)];
    if(!associated.some(id=>id&&scope.stationIds.includes(id))&&!(scope.includeUnassigned&&!associated.some(Boolean))){res.status(404).json({message:'Visit not found at this gate',code:VISIT_NOT_FOUND});return;}
  }
  if(selectedGate && (selectedGate.topology as {area?:string}|null)?.area){
    if(b.gateCapture!=null){res.status(400).json({message:"Capture site-exit proof at the outer gate; use area movement controls for internal departure.",code:VISIT_INVALID_INPUT});return;}
    await recordGateMovement(session,{siteId:selectedGate.siteId,gateId:selectedGate.id,visitId:id,operationId:crypto.randomUUID(),kind:'leave',destination:'site_exit'});
    const [current]=await db.select().from(siteVisitsTable).where(eq(siteVisitsTable.id,id));res.json(current);return;
  }
  // The update below compares this saved history under the row lock. If an inner
  // arrival wins the race, checkout must refresh rather than erase that arrival.
  const savedMovements=(visit.gateMovements??[]) as GateMovement[];
  const departure=selectedGate?siteDepartureMovements(savedMovements,selectedGate,session.userId!):{movements:[],exception:null};
  const earlyTurnaround=operativeGateMovements(savedMovements).at(-1)?.destinationGateId!=null;
  const gpsEvidence = gateVisitGpsEvidence(b, selectedGate, session.userId);
  const review = [departure.exception, gpsEvidence.status === "unavailable" ? "No GPS at check-out" : gpsEvidence.status === "mismatch" && "Outside geofence at check-out"].filter(Boolean);
  let exitCapture=visit.gateCapture;
  if(b.gateCapture!=null){try{
    const capture=gateCaptureInput.parse(b.gateCapture);
    if(capture.arrivalRunId)throw new Error("An exit cannot change the arrival link.");
    const hashes=new Map<string,string>();
    await Promise.all([...new Set(capture.images.flatMap(image=>[image.objectPath,image.originalPath]))].map(path=>validateGateEvidencePath(path,session.userId!,hashes)));
    if((visit.gateCapture?.images.filter(image=>image.phase==="exit").length??0)+capture.images.filter(image=>!visit.gateCapture?.images.some(saved=>saved.objectPath===image.objectPath)).length>12)throw new Error("At most twelve exit photos may be attached.");
    const now=new Date().toISOString();
    exitCapture={...(visit.gateCapture??{receivedAt:now,recordedByUserId:session.userId!}),images:[...(visit.gateCapture?.images??[]),...capture.images.filter(image=>!visit.gateCapture?.images.some(saved=>saved.objectPath===image.objectPath)).map(image=>({...image,phase:"exit" as const,sha256:hashes.get(image.objectPath),originalSha256:hashes.get(image.originalPath),receivedAt:now,recordedByUserId:session.userId!}))]};
  }catch(error){res.status(400).json({message:error instanceof Error?error.message:"Invalid exit evidence",code:VISIT_INVALID_INPUT});return;}}
  const [updated] = await db
    .update(siteVisitsTable)
    .set({
      checkOutTime: new Date(),
      gateCapture: exitCapture,
      ...(selectedGate ? {gateMovements: sql`${siteVisitsTable.gateMovements} || ${JSON.stringify(departure.movements)}::jsonb`} : {}),
      ...(review.length?{reconciliationState:'needs_review',conflictReason:[visit.conflictReason,...review].filter(Boolean).join('\n')}:{}),
      checkOutLatitude: gpsEvidence.latitude,
      checkOutLongitude: gpsEvidence.longitude,
      checkOutGpsEvidence: gpsEvidence,
      checkOutNotes: [trimVisitNotes(b.notes) ?? visit.checkOutNotes,departure.exception,earlyTurnaround&&!departure.exception?'Exited before inner arrival':null].filter(Boolean).join('\n') || null,
    })
    .where(and(eq(siteVisitsTable.id, id), isNull(siteVisitsTable.checkOutTime), sql`${siteVisitsTable.gateMovements} = ${JSON.stringify(savedMovements)}::jsonb`, sql`coalesce(${siteVisitsTable.gateCapture}, 'null'::jsonb) = ${JSON.stringify(visit.gateCapture??null)}::jsonb`))
    .returning();
  if (!updated) {
    const [current] = await db.select().from(siteVisitsTable).where(eq(siteVisitsTable.id,id));
    if(current?.checkOutTime){res.json(current);return;}
    res.status(409).json({message:"This visit changed. Refresh the saved state before checkout.",code:"visit.movement_changed"});return;
  }
  if(departure.exception)void notifyGateCrossingException(selectedGate!.siteId,selectedGate!.id,id,departure.movements.at(-1)!.operationId,departure.exception);
  if(selectedGate)void captureRecordedCrossing(session,{visitId:updated.id,stationId:selectedGate.id,direction:"exit"}).catch(err=>logger.warn({err,visitId:updated.id},"Automatic exit capture unavailable"));

  const [siteRow] = await db
    .select({
      partnerId: siteLocationsTable.partnerId,
      name: siteLocationsTable.name,
    })
    .from(siteLocationsTable)
    .where(eq(siteLocationsTable.id, updated.siteLocationId));
  publishVisitEvent({
    type: "visit.checked_out",
    visitId: updated.id,
    siteLocationId: updated.siteLocationId,
    sitePartnerId: siteRow?.partnerId ?? null,
    hostVendorId: updated.hostVendorId,
    checkOutTime: (updated.checkOutTime ?? new Date()).toISOString(),
    autoCheckedOut: false,
    firstName: updated.firstName,
    lastName: updated.lastName,
    company: updated.company,
    vehiclePlate: updated.vehiclePlate,
    plateState: normalizePlateState(updated.plateState),
    platePhotoUrl: updated.platePhotoUrl,
    siteName: siteRow?.name ?? null,
  });

  res.json({
    ...updated,
    plateState: normalizePlateState(updated.plateState),
    admissionStatus: admissionStatusOf(updated.admissionStatus),
  });
});

// ---------- POST /api/visits/gate/:id/admit (authenticated gatekeeper) ----------
router.post("/visits/gate/:id/admit", async (req, res): Promise<void> => {
  const session = await requireGatekeeperSession(req, res);
  if (!session) return;
  const id = parseInt(req.params.id);
  if (Number.isNaN(id)) {
    res.status(400).json({ message: "Invalid id", code: VISIT_INVALID_ID });
    return;
  }
  const [visit] = await db
    .select()
    .from(siteVisitsTable)
    .where(eq(siteVisitsTable.id, id));
  if (!visit) {
    res.status(404).json({ message: "Visit not found", code: VISIT_NOT_FOUND });
    return;
  }
  if(!temporaryGateVisitAllowed(session,visit)) {res.status(404).json({message:"Visit not found",code:VISIT_NOT_FOUND});return;}
  const [gateAssignment] = await db
    .select({ id: siteWorkAssignmentsTable.id })
    .from(siteWorkAssignmentsTable)
    .where(
      and(
        eq(siteWorkAssignmentsTable.siteLocationId, visit.siteLocationId),
        and(eq(siteWorkAssignmentsTable.vendorId, session.vendorId!), gateSiteAssignmentScope(session)),
      ),
    )
    .limit(1);
  if (!gateAssignment) {
    res.status(404).json({ message: "Visit not found", code: VISIT_NOT_FOUND });
    return;
  }
  try {await requireGateOperatingContext(session,visit.siteLocationId,visit.gateStationId??undefined);}
  catch(error){if (!(error instanceof ChangeOverError)) throw error; res.status(403).json({message:error instanceof Error?error.message:"Operating gate required",code:VISIT_NO_ACCESS});return;}
  if (visit.checkOutTime || visit.admissionStatus !== "pending") {
    res.json({
      ...visit,
      plateState: normalizePlateState(visit.plateState),
      admissionStatus: admissionStatusOf(visit.admissionStatus),
    });
    return;
  }
  const [updated] = await db
    .update(siteVisitsTable)
    .set({ reconciliationFacts: sql`${JSON.stringify({
      entryClearanceAt: { value: new Date().toISOString(), source: "supplied_later" },
      entryClearanceByUserId: { value: String(session.userId), source: "supplied_later" },
    })}::jsonb || coalesce(${siteVisitsTable.reconciliationFacts}, '{}'::jsonb)` })
    .where(and(eq(siteVisitsTable.id, id), eq(siteVisitsTable.admissionStatus, "pending"), isNull(siteVisitsTable.checkOutTime)))
    .returning();
  // A concurrent actual entry or checkout wins over this clearance request.
  if (!updated) {
    const [current] = await db.select().from(siteVisitsTable).where(eq(siteVisitsTable.id, id));
    res.json({ ...current, plateState: normalizePlateState(current?.plateState), admissionStatus: admissionStatusOf(current?.admissionStatus) });
    return;
  }
  res.json({
    ...updated,
    plateState: normalizePlateState(updated.plateState),
    admissionStatus: "pending",
  });
});

// ---------- POST /api/visits/check-in (guest) ----------
router.post("/visits/check-in", async (req, res): Promise<void> => {
  if (req.body?.entryCategory != null) {
    res.status(403).json({ message: "Entry categories can only be recorded by authorized staff", code: VISIT_NO_ACCESS });
    return;
  }
  const ctx = await requireGuest(req, res);
  if (!ctx) return;
  const b = (req.body ?? {}) as {
    siteLocationId?: number;
    hostType?: "partner" | "vendor";
    hostPartnerId?: number;
    hostVendorId?: number;
    purpose?: string;
    expectedDurationMinutes?: number;
    vehiclePlate?: string;
    plateState?: string;
    platePhotoUrl?: string;
    vehiclePhotoUrl?: string;
    notes?: string;
    latitude?: number;
    longitude?: number;
  };
  if (
    !b.siteLocationId ||
    !b.hostType ||
    !["partner", "vendor"].includes(b.hostType)
  ) {
    res
      .status(400)
      .json({
        message: "siteLocationId and hostType are required",
        code: VISIT_INVALID_INPUT,
      });
    return;
  }
  const bodySuppliesPlate = b.vehiclePlate !== undefined;
  const plate = validatePlateInput(
    bodySuppliesPlate ? b.vehiclePlate : ctx.guest.vehiclePlate,
    bodySuppliesPlate ? b.plateState : (b.plateState ?? ctx.guest.plateState),
  );
  if (!plate.ok) {
    res.status(400).json({ message: plate.message, code: plate.code });
    return;
  }
  const [site] = await db
    .select()
    .from(siteLocationsTable)
    .where(eq(siteLocationsTable.id, b.siteLocationId));
  if (!site) {
    res.status(404).json({ message: "Site not found", code: SITE_NOT_FOUND });
    return;
  }

  // Validate host actually belongs to this site.
  let hostName = "";
  if (b.hostType === "partner") {
    if (!b.hostPartnerId || b.hostPartnerId !== site.partnerId) {
      res
        .status(400)
        .json({
          message: "Partner host does not match this site",
          code: VISIT_PARTNER_HOST_MISMATCH,
        });
      return;
    }
    const [p] = await db
      .select({ name: partnersTable.name })
      .from(partnersTable)
      .where(eq(partnersTable.id, b.hostPartnerId));
    hostName = p?.name || "the partner";
  } else {
    if (!b.hostVendorId) {
      res
        .status(400)
        .json({
          message: "hostVendorId is required",
          code: VISIT_HOST_VENDOR_REQUIRED,
        });
      return;
    }
    const [assign] = await db
      .select({ id: siteWorkAssignmentsTable.id })
      .from(siteWorkAssignmentsTable)
      .where(
        and(
          eq(siteWorkAssignmentsTable.siteLocationId, site.id),
          eq(siteWorkAssignmentsTable.vendorId, b.hostVendorId),
        ),
      )
      .limit(1);
    if (!assign) {
      res
        .status(400)
        .json({
          message: "Vendor is not assigned to this site",
          code: VISIT_VENDOR_NOT_ASSIGNED,
        });
      return;
    }
    const [v] = await db
      .select({ name: vendorsTable.name })
      .from(vendorsTable)
      .where(eq(vendorsTable.id, b.hostVendorId));
    hostName = v?.name || "the vendor";
  }

  // Geofence check.
  const radius = site.siteRadiusMeters ?? 805;
  if (typeof b.latitude !== "number" || typeof b.longitude !== "number") {
    res
      .status(400)
      .json({
        message: "Location is required to check in",
        code: VISIT_LOCATION_REQUIRED,
      });
    return;
  }
  const meters = distanceMeters(
    b.latitude,
    b.longitude,
    site.latitude,
    site.longitude,
  );
  // Demo bypass: while the geofence-bypass window is active (see lib/geo.ts)
  // visitor self-check-in is accepted from anywhere so the demo can drive
  // every flow without being physically at a Mach/Exxon site.
  if (meters > radius && !isGeofenceBypassActive()) {
    res.status(400).json({
      message: formatTooFarFromSiteMessage(meters, radius),
      code: OFF_GEOFENCE,
      distanceMeters: Math.round(meters),
      radiusMeters: radius,
    });
    return;
  }

  const priorGuestVisits=await db.select().from(siteVisitsTable).where(and(eq(siteVisitsTable.guestSessionId,ctx.guest.id),isNull(siteVisitsTable.checkOutTime)));
  for(const prior of priorGuestVisits){
    if(await isSeriesGateVisit(prior)){
      res.status(409).json({message:'Your property visit is still open. Ask the outer gatekeeper to record checkout.',code:'visit.outer_checkout_required'});return;
    }
  }

  // Auto-checkout any prior open visit for this guest.
  const autoClosed = await db
    .update(siteVisitsTable)
    .set({ checkOutTime: new Date(), autoCheckedOut: true })
    .where(
      and(
        eq(siteVisitsTable.guestSessionId, ctx.guest.id),
        isNull(siteVisitsTable.checkOutTime),
      ),
    )
    .returning({
      id: siteVisitsTable.id,
      siteLocationId: siteVisitsTable.siteLocationId,
      hostVendorId: siteVisitsTable.hostVendorId,
      checkOutTime: siteVisitsTable.checkOutTime,
    });
  if (autoClosed.length > 0) {
    const sids = Array.from(new Set(autoClosed.map((r) => r.siteLocationId)));
    const partnerRows = await db
      .select({
        id: siteLocationsTable.id,
        partnerId: siteLocationsTable.partnerId,
      })
      .from(siteLocationsTable)
      .where(sql`${siteLocationsTable.id} = ANY(${sids})`);
    const partnerBySite = new Map(partnerRows.map((r) => [r.id, r.partnerId]));
    for (const r of autoClosed) {
      publishVisitEvent({
        type: "visit.checked_out",
        visitId: r.id,
        siteLocationId: r.siteLocationId,
        sitePartnerId: partnerBySite.get(r.siteLocationId) ?? null,
        hostVendorId: r.hostVendorId,
        checkOutTime: (r.checkOutTime ?? new Date()).toISOString(),
        autoCheckedOut: true,
      });
    }
  }

  const expectedDuration =
    typeof b.expectedDurationMinutes === "number" &&
    b.expectedDurationMinutes > 0
      ? Math.min(b.expectedDurationMinutes, 24 * 60)
      : null;
  const expiresAt = expectedDuration
    ? new Date(Date.now() + expectedDuration * 60 * 1000)
    : null;
  const platePhotoUrl =
    typeof b.platePhotoUrl === "string" && b.platePhotoUrl.trim()
      ? b.platePhotoUrl.trim()
      : null;
  const vehiclePhotoUrl =
    typeof b.vehiclePhotoUrl === "string" && b.vehiclePhotoUrl.trim()
      ? b.vehiclePhotoUrl.trim()
      : null;

  // Persist updated profile fields onto guest_session for future re-use.
  if (b.purpose || b.vehiclePlate !== undefined || b.plateState !== undefined) {
    await db
      .update(guestSessionsTable)
      .set({
        lastPurpose: b.purpose ?? ctx.guest.lastPurpose,
        vehiclePlate: plate.vehiclePlate,
        plateState: plate.plateState,
      })
      .where(eq(guestSessionsTable.id, ctx.guest.id));
  }

  const [visit] = await db
    .insert(siteVisitsTable)
    .values({
      siteLocationId: site.id,
      guestSessionId: ctx.guest.id,
      firstName: ctx.guest.firstName,
      lastName: ctx.guest.lastName,
      phone: ctx.guest.phone,
      email: ctx.guest.email,
      company: ctx.guest.company,
      vehiclePlate: plate.vehiclePlate,
      plateState: plate.plateState,
      platePhotoUrl,
      vehiclePhotoUrl,
      purpose: b.purpose ?? ctx.guest.lastPurpose ?? null,
      notes: trimVisitNotes(b.notes),
      admissionStatus: "pending",
      expectedDurationMinutes: expectedDuration,
      hostType: b.hostType,
      hostPartnerId: b.hostType === "partner" ? b.hostPartnerId! : null,
      hostVendorId: b.hostType === "vendor" ? b.hostVendorId! : null,
      checkInLatitude: b.latitude,
      checkInLongitude: b.longitude,
      safetyAcknowledgedAt: new Date(),
      expiresAt,
    })
    .returning();

  // Notify host org users tagged with the "Visitor Notifications" role.
  // Falls back to all org users if no one is tagged.
  const recipients =
    b.hostType === "partner"
      ? await findPartnerVisitNotifierUserIds(b.hostPartnerId!)
      : await findVendorVisitNotifierUserIds(b.hostVendorId!);
  const visitorName = `${ctx.guest.firstName} ${ctx.guest.lastName}`.trim();
  const companyPart = ctx.guest.company ? ` from ${ctx.guest.company}` : "";
  const purposePart = visit.purpose ? ` for ${visit.purpose}` : "";
  void notifyUsers(recipients, {
    type: "visitor_checked_in",
    category: "visitor",
    title: "Visitor checked in",
    body: `${visitorName}${companyPart} just checked in at ${site.name}${purposePart}.`,
    link: `/visits/${visit.id}`,
    dedupeKey: `visitor_checked_in:${visit.id}`,
  });

  publishVisitEvent({
    type: "visit.checked_in",
    visit: {
      id: visit.id,
      firstName: visit.firstName,
      lastName: visit.lastName,
      company: visit.company,
      vehiclePlate: visit.vehiclePlate,
      plateState: plate.plateState,
      platePhotoUrl: visit.platePhotoUrl,
      vehiclePhotoUrl: visit.vehiclePhotoUrl,
      purpose: visit.purpose,
      hostType: visit.hostType as "partner" | "vendor",
      hostPartnerId: visit.hostPartnerId,
      hostVendorId: visit.hostVendorId,
      hostPartnerName: b.hostType === "partner" ? hostName : null,
      hostVendorName: b.hostType === "vendor" ? hostName : null,
      siteLocationId: site.id,
      sitePartnerId: site.partnerId,
      siteName: site.name,
      checkInTime: visit.checkInTime.toISOString(),
      checkInLatitude: visit.checkInLatitude,
      checkInLongitude: visit.checkInLongitude,
    },
  });

  res
    .status(201)
    .json({
      ...visit,
      plateState: plate.plateState,
      hostName,
      siteName: site.name,
    });
});

// ---------- POST /api/visits/:id/check-out (guest) ----------
router.post("/visits/:id/check-out", async (req, res): Promise<void> => {
  const ctx = await requireGuest(req, res);
  if (!ctx) return;
  const id = parseInt(req.params.id);
  if (Number.isNaN(id)) {
    res.status(400).json({ message: "Invalid id", code: VISIT_INVALID_ID });
    return;
  }
  const b = (req.body ?? {}) as { latitude?: number; longitude?: number; notes?: string };
  const [visit] = await db
    .select()
    .from(siteVisitsTable)
    .where(eq(siteVisitsTable.id, id));
  if (!visit || visit.guestSessionId !== ctx.guest.id) {
    res.status(404).json({ message: "Visit not found", code: VISIT_NOT_FOUND });
    return;
  }
  if (visit.checkOutTime) {
    res.json({ ...visit, plateState: normalizePlateState(visit.plateState) });
    return;
  }
  if(await isSeriesGateVisit(visit)){
    res.status(409).json({message:'Ask the outer gatekeeper to record checkout for this property visit.',code:'visit.outer_checkout_required'});return;
  }
  const [updated] = await db
    .update(siteVisitsTable)
    .set({
      checkOutTime: new Date(),
      checkOutLatitude: typeof b.latitude === "number" ? b.latitude : null,
      checkOutLongitude: typeof b.longitude === "number" ? b.longitude : null,
      checkOutNotes: trimVisitNotes(b.notes) ?? visit.checkOutNotes,
    })
    .where(eq(siteVisitsTable.id, id))
    .returning();

  const [siteRow] = await db
    .select({ partnerId: siteLocationsTable.partnerId })
    .from(siteLocationsTable)
    .where(eq(siteLocationsTable.id, updated.siteLocationId));
  publishVisitEvent({
    type: "visit.checked_out",
    visitId: updated.id,
    siteLocationId: updated.siteLocationId,
    sitePartnerId: siteRow?.partnerId ?? null,
    hostVendorId: updated.hostVendorId,
    checkOutTime: (updated.checkOutTime ?? new Date()).toISOString(),
    autoCheckedOut: false,
  });

  res.json({ ...updated, plateState: normalizePlateState(updated.plateState) });
});

// ---------- GET /api/visits/events — server-sent events for visit changes ----------
router.get("/visits/events", async (req, res): Promise<void> => {
  const session = getStaffSession(req);
  if (!session || session.role === "guest") {
    res.status(401).json({ message: "Login required", code: AUTH_REQUIRED });
    return;
  }
  // Task #698: per-session, role-aware rate limit on the SSE
  // visit-events stream. Enforced once per (re)connect — long-lived
  // SSE traffic on an open connection isn't counted, but a tight
  // reconnect loop will trip the limiter just like the polling
  // fallback does.
  if (!(await enforceVisitsRateLimit(req, res, session))) return;

  const loadAssignedSites = async (): Promise<Set<number> | null> => {
    if (!isGatekeeperSession(session) || !session.vendorId) return null;
    const assignments = await db
      .select({ siteLocationId: siteWorkAssignmentsTable.siteLocationId })
      .from(siteWorkAssignmentsTable)
      .where(and(eq(siteWorkAssignmentsTable.vendorId, session.vendorId), gateSiteAssignmentScope(session)));
    return new Set(assignments.map((row) => row.siteLocationId));
  };
  let assignedSiteIds = await loadAssignedSites();
  let eventGateScope:Awaited<ReturnType<typeof gateTrafficScope>>|null=null;
  if(req.query.gateStationId){
    const gateId=z.string().uuid().parse(req.query.gateStationId);
    const [gate]=await db.select().from(gateStationsTable).where(eq(gateStationsTable.id,gateId));
    if(!gate){res.status(404).json({message:'Gate not found',code:VISIT_NOT_FOUND});return;}
    eventGateScope=await gateTrafficScope(pool,session,gate.siteId,gateId);
  }
  const refreshAssignedSites = async (): Promise<void> => {
    assignedSiteIds = await loadAssignedSites();
  };

  const visible = (ev: PublishedVisitEvent): boolean =>
    visitEventVisibleToSession(session, ev, assignedSiteIds);

  if (req.query.transport === "poll") {
    const afterRaw = Number(req.query.after ?? 0);
    const after = Number.isFinite(afterRaw) && afterRaw >= 0 ? afterRaw : 0;
    const requestedSiteRaw = req.query.siteLocationId == null ? null : Number(req.query.siteLocationId);
    const requestedSiteId = requestedSiteRaw != null && Number.isInteger(requestedSiteRaw) && requestedSiteRaw > 0 ? requestedSiteRaw : null;
    if (req.query.siteLocationId != null && requestedSiteId == null) {
      res.status(400).json({ code: VISIT_INVALID_INPUT, message: "Invalid site location" });
      return;
    }
    if (requestedSiteId != null && assignedSiteIds && !assignedSiteIds.has(requestedSiteId)) {
      res.status(404).json({ code: SITE_NOT_FOUND, message: "Site not found" });
      return;
    }
    const currentSeq = await getCurrentVisitEventSeq();
    res.json(
      visitPollBuffer.poll(
        after,
        currentSeq,
        (event) =>
          visible(event) &&
          (requestedSiteId == null ||
            visitEventSiteId(event) === requestedSiteId),
      ),
    );
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof res.flushHeaders === "function") res.flushHeaders();
  res.write(`: connected\n\n`);

  // EventSource auto-includes Last-Event-ID on reconnect when prior events
  // wrote `id:` lines. Compare the client's last seen seq against the current
  // global seq so we can warn the client they may have missed events while
  // disconnected. (Only set the gap flag when we actually have a prior id —
  // an initial connection with no history isn't a gap.)
  const lastEventIdHeader = req.header("Last-Event-ID");
  const lastSeenSeqRaw =
    lastEventIdHeader != null ? Number(lastEventIdHeader) : NaN;
  const lastSeenSeq = Number.isFinite(lastSeenSeqRaw) ? lastSeenSeqRaw : null;
  void getCurrentVisitEventSeq()
    .then((currentSeq) => {
      const gap = lastSeenSeq != null && currentSeq > lastSeenSeq;
      const hello = {
        type: "visit.hello" as const,
        currentSeq,
        lastSeenSeq,
        gap,
      };
      try {
        res.write(`event: visit.hello\n`);
        res.write(`data: ${JSON.stringify(hello)}\n\n`);
      } catch {
        /* client gone */
      }
    })
    .catch(() => {
      /* swallow — clients still get live events */
    });

  const heartbeat = setInterval(() => {
    void refreshAssignedSites().catch(() => undefined);
    try {
      res.write(`: ping\n\n`);
    } catch {
      /* ignore */
    }
  }, 25000);

  const unsubscribe = subscribeVisitEvents(async (ev) => {
    if (session.managedSubcontractor) {
      if (!(await managedWorkerSessionIsCurrent(session))) { res.end(); return; }
      try { await refreshAssignedSites(); } catch { res.end(); return; }
    }
    if (!visible(ev)) return;
    if(eventGateScope){
      try {
      const visitId='visit' in ev?ev.visit.id:ev.visitId;
      const scope=eventGateScope;
      const saved=await pool.query(`SELECT id FROM site_visits WHERE id=$1 AND site_location_id=ANY($2::int[]) AND
        (coalesce(gate_station_id::text,check_in_gps_evidence->>'gateStationId')=ANY($3::text[]) OR check_out_gps_evidence->>'gateStationId'=ANY($3::text[]) OR EXISTS(SELECT 1 FROM jsonb_array_elements(gate_movements) m WHERE m->>'gateId'=ANY($3::text[])) OR ($4::boolean AND gate_station_id IS NULL AND check_in_gps_evidence->>'gateStationId' IS NULL AND gate_movements='[]'::jsonb))`,[visitId,scope.siteIds,scope.stationIds,scope.includeUnassigned]);
      if(!saved.rows.length)return;
      }catch{res.end();return;}
    }
    try {
      // Always advance Last-Event-ID for visible events so reconnect-time
      // gap detection can compare against this client's actual progress.
      if (typeof ev.seq === "number") {
        res.write(`id: ${ev.seq}\n`);
      }
      res.write(`event: ${ev.type}\n`);
      res.write(`data: ${JSON.stringify(ev)}\n\n`);
    } catch {
      /* client gone — cleanup happens on close */
    }
  });

  req.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
    try {
      res.end();
    } catch {
      /* already ended */
    }
  });
});

// ---------- GET /api/visits/me/active (guest) ----------
router.get("/visits/me/active", async (req, res): Promise<void> => {
  const ctx = await requireGuest(req, res);
  if (!ctx) return;
  const [active] = await db
    .select({
      id: siteVisitsTable.id,
      siteLocationId: siteVisitsTable.siteLocationId,
      siteName: siteLocationsTable.name,
      siteCode: siteLocationsTable.siteCode,
      siteAddress: siteLocationsTable.address,
      hostType: siteVisitsTable.hostType,
      hostPartnerId: siteVisitsTable.hostPartnerId,
      hostVendorId: siteVisitsTable.hostVendorId,
      hostPartnerName: partnersTable.name,
      hostVendorName: vendorsTable.name,
      purpose: siteVisitsTable.purpose,
      entryCategory: siteVisitsTable.entryCategory,
      vehiclePlate: siteVisitsTable.vehiclePlate,
      plateState: siteVisitsTable.plateState,
      platePhotoUrl: siteVisitsTable.platePhotoUrl,
      vehiclePhotoUrl: siteVisitsTable.vehiclePhotoUrl,
      expectedDurationMinutes: siteVisitsTable.expectedDurationMinutes,
      checkInTime: siteVisitsTable.checkInTime,
      expiresAt: siteVisitsTable.expiresAt,
    })
    .from(siteVisitsTable)
    .leftJoin(
      siteLocationsTable,
      eq(siteLocationsTable.id, siteVisitsTable.siteLocationId),
    )
    .leftJoin(
      partnersTable,
      eq(partnersTable.id, siteVisitsTable.hostPartnerId),
    )
    .leftJoin(vendorsTable, eq(vendorsTable.id, siteVisitsTable.hostVendorId))
    .where(
      and(
        eq(siteVisitsTable.guestSessionId, ctx.guest.id),
        isNull(siteVisitsTable.checkOutTime),
      ),
    )
    .orderBy(desc(siteVisitsTable.checkInTime))
    .limit(1);
  res.json(
    active
      ? { ...active, plateState: normalizePlateState(active.plateState) }
      : null,
  );
});

// ---------- GET /api/visits — list with role-aware filtering (staff only) ----------
router.get("/visits", async (req, res): Promise<void> => {
  const session = getStaffSession(req);
  if (!session || session.role === "guest") {
    res.status(401).json({ message: "Login required", code: AUTH_REQUIRED });
    return;
  }
  // Task #698: per-session, role-aware rate limit on the polled
  // visitor list. Applied BEFORE building the joined query so an
  // attacker sweeping site/date filters also gets throttled rather
  // than triggering the joined read on every probe.
  if (!(await enforceVisitsRateLimit(req, res, session))) return;
  const siteParam = req.query.siteLocationId
    ? Number(req.query.siteLocationId)
    : null;
  const fromParam =
    typeof req.query.from === "string" ? new Date(req.query.from) : null;
  const toParam =
    typeof req.query.to === "string" ? new Date(req.query.to) : null;
  const activeOnly = req.query.activeOnly === "true";
  const overlap = req.query.overlap === "true";
  const vehiclePlateParam =
    typeof req.query.vehiclePlate === "string"
      ? req.query.vehiclePlate.toUpperCase().replace(/[^A-Z0-9]/g, "")
      : "";
  const plateStateParam =
    typeof req.query.plateState === "string"
      ? normalizePlateState(req.query.plateState)
      : null;
  if ((fromParam && Number.isNaN(fromParam.getTime())) ||
      (toParam && Number.isNaN(toParam.getTime())) ||
      (fromParam && toParam && fromParam >= toParam) ||
      (req.query.siteLocationId && (!Number.isSafeInteger(siteParam) || Number(siteParam) <= 0))) {
    res.status(400).json({ message: "Invalid report filters", code: VISIT_INVALID_INPUT });
    return;
  }
  const requestedLimit = Number(req.query.limit);
  const requestedOffset = Number(req.query.offset);
  const limit = Number.isSafeInteger(requestedLimit)
    ? Math.min(Math.max(requestedLimit, 1), 1000)
    : 500;
  const offset = Number.isSafeInteger(requestedOffset)
    ? Math.max(requestedOffset, 0)
    : 0;
  const conds: any[] = [];
  if(req.query.gateStationId){
    const stationId=z.string().uuid().parse(req.query.gateStationId);
    const [station]=await db.select().from(gateStationsTable).where(eq(gateStationsTable.id,stationId));
    if(!station){res.status(404).json({message:'Gate not found',code:VISIT_NOT_FOUND});return;}
    const scope=await gateTrafficScope(pool,session,station.siteId,stationId);
    conds.push(inArray(siteVisitsTable.siteLocationId,scope.siteIds));
    conds.push(sql`(coalesce(${siteVisitsTable.gateStationId}::text,${siteVisitsTable.checkInGpsEvidence}->>'gateStationId') = ANY(string_to_array(${scope.stationIds.join(',')},',')) OR ${siteVisitsTable.checkOutGpsEvidence}->>'gateStationId' = ANY(string_to_array(${scope.stationIds.join(',')},',')) OR EXISTS(SELECT 1 FROM jsonb_array_elements(${siteVisitsTable.gateMovements}) m WHERE m->>'gateId'=ANY(string_to_array(${scope.stationIds.join(',')},','))) OR (${scope.includeUnassigned} AND ${siteVisitsTable.gateStationId} IS NULL AND ${siteVisitsTable.checkInGpsEvidence}->>'gateStationId' IS NULL AND ${siteVisitsTable.gateMovements}='[]'::jsonb))`);
  }
  if (activeOnly) conds.push(isNull(siteVisitsTable.checkOutTime));
  if (vehiclePlateParam) {
    conds.push(sql`regexp_replace(upper(coalesce(${siteVisitsTable.vehiclePlate}, '')), '[^A-Z0-9]', '', 'g') = ${vehiclePlateParam}`);
  }
  if (plateStateParam) conds.push(eq(siteVisitsTable.plateState, plateStateParam));
  if (siteParam && Number.isFinite(siteParam)) {
    conds.push(eq(siteVisitsTable.siteLocationId, siteParam));
  }
  if (fromParam && !Number.isNaN(fromParam.getTime())) {
    conds.push(overlap
      ? sql`(${siteVisitsTable.checkOutTime} IS NULL OR ${siteVisitsTable.checkOutTime} > ${fromParam})`
      : sql`${siteVisitsTable.checkInTime} >= ${fromParam}`);
  }
  if (toParam && !Number.isNaN(toParam.getTime())) {
    conds.push(overlap
      ? sql`${siteVisitsTable.checkInTime} < ${toParam}`
      : sql`${siteVisitsTable.checkInTime} <= ${toParam}`);
  }
  if (isGatekeeperSession(session)) {
    const assignments = await db
      .select({ siteLocationId: siteWorkAssignmentsTable.siteLocationId })
      .from(siteWorkAssignmentsTable)
      .where(and(eq(siteWorkAssignmentsTable.vendorId, session.vendorId!), gateSiteAssignmentScope(session)));
    const assignedSiteIds = [
      ...new Set(assignments.map((row) => row.siteLocationId)),
    ];
    if (assignedSiteIds.length === 0) {
      res.json([]);
      return;
    }
    conds.push(inArray(siteVisitsTable.siteLocationId, assignedSiteIds));
  } else if (session.role === "vendor" && session.vendorId) {
    conds.push(eq(siteVisitsTable.hostVendorId, session.vendorId));
  } else if (session.role === "partner" && session.partnerId) {
    // Partners see all visits at their sites.
    conds.push(eq(siteLocationsTable.partnerId, session.partnerId));
  } else if (session.role !== "admin") {
    res.json([]);
    return;
  }

  const rows = await db
    .select({
      id: siteVisitsTable.id,
      firstName: siteVisitsTable.firstName,
      lastName: siteVisitsTable.lastName,
      company: siteVisitsTable.company,
      phone: siteVisitsTable.phone,
      email: siteVisitsTable.email,
      vehiclePlate: siteVisitsTable.vehiclePlate,
      plateState: siteVisitsTable.plateState,
      platePhotoUrl: siteVisitsTable.platePhotoUrl,
      vehiclePhotoUrl: siteVisitsTable.vehiclePhotoUrl,
      purpose: siteVisitsTable.purpose,
      entryCategory: siteVisitsTable.entryCategory,
      admissionStatus: siteVisitsTable.admissionStatus,
      entryClearanceAt: sql<string | null>`${siteVisitsTable.reconciliationFacts}->'entryClearanceAt'->>'value'`,
      expectedDurationMinutes: siteVisitsTable.expectedDurationMinutes,
      hostType: siteVisitsTable.hostType,
      hostPartnerId: siteVisitsTable.hostPartnerId,
      hostVendorId: siteVisitsTable.hostVendorId,
      hostPartnerName: partnersTable.name,
      hostVendorName: vendorsTable.name,
      siteLocationId: siteVisitsTable.siteLocationId,
      siteName: siteLocationsTable.name,
      siteCode: siteLocationsTable.siteCode,
      checkInTime: siteVisitsTable.checkInTime,
      checkOutTime: siteVisitsTable.checkOutTime,
      autoCheckedOut: siteVisitsTable.autoCheckedOut,
      checkInLatitude: siteVisitsTable.checkInLatitude,
      checkInLongitude: siteVisitsTable.checkInLongitude,
      checkInGpsEvidence: siteVisitsTable.checkInGpsEvidence,
      checkOutGpsEvidence: siteVisitsTable.checkOutGpsEvidence,
      reconciliationState:siteVisitsTable.reconciliationState,
      conflictReason:siteVisitsTable.conflictReason,
    })
    .from(siteVisitsTable)
    .leftJoin(
      siteLocationsTable,
      eq(siteLocationsTable.id, siteVisitsTable.siteLocationId),
    )
    .leftJoin(
      partnersTable,
      eq(partnersTable.id, siteVisitsTable.hostPartnerId),
    )
    .leftJoin(vendorsTable, eq(vendorsTable.id, siteVisitsTable.hostVendorId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(siteVisitsTable.checkInTime), desc(siteVisitsTable.id))
    .limit(limit)
    .offset(offset);
  res.json(
    rows.map((row) => ({
      ...row,
      plateState: normalizePlateState(row.plateState),
    })),
  );
});

function parsePlateStateCounts(
  rows: readonly { state: string | null; count: string | number }[],
): PlateStateVisitCount[] {
  return rows.flatMap(({ state, count }) => {
    const parsed = Number(count);
    return Number.isSafeInteger(parsed) && parsed > 0
      ? [{ state, count: parsed }]
      : [];
  });
}

const PREFERRED_PLATE_STATES_CACHE_TTL_MS = 30_000;
const PREFERRED_PLATE_STATES_CACHE_MAX_ENTRIES = 256;
const preferredPlateStatesCache = new Map<
  number,
  { expiresAt: number; preferred: PlateStateCode[] }
>();

function readPreferredPlateStatesCache(
  siteId: number,
): PlateStateCode[] | null {
  const cached = preferredPlateStatesCache.get(siteId);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    preferredPlateStatesCache.delete(siteId);
    return null;
  }
  return [...cached.preferred];
}

function writePreferredPlateStatesCache(
  siteId: number,
  preferred: readonly PlateStateCode[],
): void {
  if (
    !preferredPlateStatesCache.has(siteId) &&
    preferredPlateStatesCache.size >= PREFERRED_PLATE_STATES_CACHE_MAX_ENTRIES
  ) {
    const oldestKey = preferredPlateStatesCache.keys().next().value;
    if (typeof oldestKey === "number")
      preferredPlateStatesCache.delete(oldestKey);
  }
  preferredPlateStatesCache.set(siteId, {
    expiresAt: Date.now() + PREFERRED_PLATE_STATES_CACHE_TTL_MS,
    preferred: [...preferred],
  });
}

// ---------- GET /api/visits/sites/:siteId/preferred-plate-states ----------
router.get(
  "/visits/sites/:siteId/preferred-plate-states",
  async (req, res): Promise<void> => {
    const staffSession = getStaffSession(req);
    const session = staffSession?.role === "guest" ? null : staffSession;
    const guestPayload = getGuestSessionPayload(req);
    // This one read is intentionally available to the public QR flow and to
    // authenticated guests. Its response is a fixed-size aggregate of state
    // codes only: no visit counts, identities, timestamps, or visit details.
    const rateLimitSession =
      session ??
      (guestPayload
        ? { userId: -guestPayload.guestSessionId, role: guestPayload.role }
        : null);
    if (
      !(await enforcePreferredPlateStatesRateLimit(req, res, rateLimitSession))
    )
      return;

    const siteId = Number(req.params.siteId);
    if (!Number.isSafeInteger(siteId) || siteId <= 0) {
      res.status(400).json({ message: "Invalid id", code: VISIT_INVALID_ID });
      return;
    }

    const [site] = await db
      .select({
        id: siteLocationsTable.id,
        partnerId: siteLocationsTable.partnerId,
        siteCode: siteLocationsTable.siteCode,
        isActive: siteLocationsTable.isActive,
        status: siteLocationsTable.status,
        hidden: siteLocationsTable.hidden,
      })
      .from(siteLocationsTable)
      .where(eq(siteLocationsTable.id, siteId));
    if (!site) {
      res.status(404).json({ message: "Site not found", code: SITE_NOT_FOUND });
      return;
    }

    if (!session) {
      const siteProof =
        typeof req.query.siteCode === "string" ? req.query.siteCode.trim() : "";
      if (
        !siteProof ||
        siteProof !== site.siteCode ||
        !site.isActive ||
        site.status !== "active" ||
        site.hidden
      ) {
        res
          .status(404)
          .json({ message: "Site not found", code: SITE_NOT_FOUND });
        return;
      }

      if (guestPayload) {
        const guestContext = await requireGuest(req, res);
        if (!guestContext) return;
        const [activeVisit] = await db
          .select({ siteLocationId: siteVisitsTable.siteLocationId })
          .from(siteVisitsTable)
          .where(
            and(
              eq(siteVisitsTable.guestSessionId, guestContext.guest.id),
              isNull(siteVisitsTable.checkOutTime),
            ),
          )
          .orderBy(desc(siteVisitsTable.checkInTime))
          .limit(1);
        if (activeVisit && activeVisit.siteLocationId !== siteId) {
          res.status(403).json({ message: "Forbidden", code: VISIT_NO_ACCESS });
          return;
        }
      }
    }

    if (
      session &&
      (isGatekeeperSession(session) || session.role === "vendor")
    ) {
      if (!session.vendorId) {
        res.status(403).json({ message: "Forbidden", code: VISIT_NO_ACCESS });
        return;
      }
      const [assignment] = await db
        .select({ id: siteWorkAssignmentsTable.id })
        .from(siteWorkAssignmentsTable)
        .where(
          and(
            and(eq(siteWorkAssignmentsTable.vendorId, session.vendorId), gateSiteAssignmentScope(session)),
            eq(siteWorkAssignmentsTable.siteLocationId, siteId),
          ),
        )
        .limit(1);
      if (!assignment) {
        res.status(403).json({ message: "Forbidden", code: VISIT_NO_ACCESS });
        return;
      }
    } else if (session?.role === "partner") {
      if (site.partnerId !== session.partnerId) {
        res.status(403).json({ message: "Forbidden", code: VISIT_NO_ACCESS });
        return;
      }
    } else if (session && session.role !== "admin") {
      res.status(403).json({ message: "Forbidden", code: VISIT_NO_ACCESS });
      return;
    }

    const cached = readPreferredPlateStatesCache(siteId);
    if (cached) {
      res.json({ preferred: cached });
      return;
    }

    const recentCutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const [recentRows, historicalRows] = await Promise.all([
      db
        .select({
          state: siteVisitsTable.plateState,
          count: sql<string | number>`count(*)::int`,
        })
        .from(siteVisitsTable)
        .where(
          and(
            eq(siteVisitsTable.siteLocationId, siteId),
            isNotNull(siteVisitsTable.plateState),
            gte(siteVisitsTable.checkInTime, recentCutoff),
          ),
        )
        .groupBy(siteVisitsTable.plateState),
      db
        .select({
          state: siteVisitsTable.plateState,
          count: sql<string | number>`count(*)::int`,
        })
        .from(siteVisitsTable)
        .where(
          and(
            eq(siteVisitsTable.siteLocationId, siteId),
            isNotNull(siteVisitsTable.plateState),
            lt(siteVisitsTable.checkInTime, recentCutoff),
          ),
        )
        .groupBy(siteVisitsTable.plateState),
    ]);

    const preferred = rankPreferredPlateStates(
      parsePlateStateCounts(recentRows),
      parsePlateStateCounts(historicalRows),
      NATIONAL_PLATE_STATE_FALLBACK,
    );
    writePreferredPlateStatesCache(siteId, preferred);
    res.json({ preferred });
  },
);

// ---------- GET /api/visits/:id — staff detail with role-aware access ----------
// Gate save verification must use the same current role/site scope as the write.
// The general visit detail endpoint also serves hosts and legacy portal roles.
router.get("/visits/gate/:id/receipt", async (req, res): Promise<void> => {
  const session = await requireGatekeeperSession(req, res);
  if (!session) return;
  if (!(await enforceVisitsRateLimit(req, res, session))) return;
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    res.status(400).json({ message: "Invalid id", code: VISIT_INVALID_ID }); return;
  }
  const [visit] = await db.select({
    id: siteVisitsTable.id, firstName: siteVisitsTable.firstName, lastName: siteVisitsTable.lastName,
    siteLocationId: siteVisitsTable.siteLocationId, gateStationId: siteVisitsTable.gateStationId,
    vehiclePlate: siteVisitsTable.vehiclePlate, plateState: siteVisitsTable.plateState,
    checkInTime: siteVisitsTable.checkInTime, checkOutTime: siteVisitsTable.checkOutTime,
    checkInGpsEvidence: siteVisitsTable.checkInGpsEvidence,
  }).from(siteVisitsTable).where(eq(siteVisitsTable.id, id)).limit(1);
  if (!visit || !session.gateAccessSiteIds?.includes(visit.siteLocationId) || !temporaryGateVisitAllowed(session, visit)) {
    res.status(404).json({ message: "Visit not found", code: VISIT_NOT_FOUND }); return;
  }
  const { checkInGpsEvidence: _evidence, ...receipt } = visit;
  res.json({ ...receipt, plateState: normalizePlateState(visit.plateState) });
});

router.get("/visits/:id", async (req, res): Promise<void> => {
  const session = getStaffSession(req);
  if (!session || session.role === "guest") {
    res.status(401).json({ message: "Login required", code: AUTH_REQUIRED });
    return;
  }
  if (session.role !== "admin" &&
      !(session.role === "partner" && session.partnerId) &&
      !(session.role === "vendor" && session.vendorId) && !isGatekeeperSession(session)) {
    res.status(403).json({ message: "Forbidden", code: VISIT_NO_ACCESS });
    return;
  }
  // Task #698: per-session, role-aware rate limit on the visit
  // detail endpoint. Shares the visits-resource budget with the
  // list/SSE so an attacker sweeping visit ids burns down the same
  // window as one polling the list.
  if (!(await enforceVisitsRateLimit(req, res, session))) return;
  const id = parseInt(req.params.id);
  if (Number.isNaN(id)) {
    res.status(400).json({ message: "Invalid id", code: VISIT_INVALID_ID });
    return;
  }
  const [v] = await db
    .select({
      id: siteVisitsTable.id,
      firstName: siteVisitsTable.firstName,
      lastName: siteVisitsTable.lastName,
      company: siteVisitsTable.company,
      phone: siteVisitsTable.phone,
      email: siteVisitsTable.email,
      vehiclePlate: siteVisitsTable.vehiclePlate,
      plateState: siteVisitsTable.plateState,
      platePhotoUrl: siteVisitsTable.platePhotoUrl,
      vehiclePhotoUrl: siteVisitsTable.vehiclePhotoUrl,
      gateCapture: siteVisitsTable.gateCapture,
      purpose: siteVisitsTable.purpose,
      entryCategory: siteVisitsTable.entryCategory,
      expectedDurationMinutes: siteVisitsTable.expectedDurationMinutes,
      hostType: siteVisitsTable.hostType,
      hostPartnerId: siteVisitsTable.hostPartnerId,
      hostVendorId: siteVisitsTable.hostVendorId,
      hostPartnerName: partnersTable.name,
      hostVendorName: vendorsTable.name,
      siteLocationId: siteVisitsTable.siteLocationId,
      siteName: siteLocationsTable.name,
      sitePartnerId: siteLocationsTable.partnerId,
      checkInTime: siteVisitsTable.checkInTime,
      checkOutTime: siteVisitsTable.checkOutTime,
      gateStationId: siteVisitsTable.gateStationId,
      checkInGpsEvidence: siteVisitsTable.checkInGpsEvidence,
      checkOutGpsEvidence: siteVisitsTable.checkOutGpsEvidence,
      autoCheckedOut: siteVisitsTable.autoCheckedOut,
      checkInLatitude: siteVisitsTable.checkInLatitude,
      checkInLongitude: siteVisitsTable.checkInLongitude,
      checkOutLatitude: siteVisitsTable.checkOutLatitude,
      observedArrivalAt: siteVisitsTable.observedArrivalAt,
      observedDepartureAt: siteVisitsTable.observedDepartureAt,
      observationSource: siteVisitsTable.observationSource,
      reconciliationState: siteVisitsTable.reconciliationState,
      reconciliationFacts: siteVisitsTable.reconciliationFacts,
      conflictReason: siteVisitsTable.conflictReason,
      reconciledAt: siteVisitsTable.reconciledAt,
      checkOutLongitude: siteVisitsTable.checkOutLongitude,
    })
    .from(siteVisitsTable)
    .leftJoin(
      siteLocationsTable,
      eq(siteLocationsTable.id, siteVisitsTable.siteLocationId),
    )
    .leftJoin(
      partnersTable,
      eq(partnersTable.id, siteVisitsTable.hostPartnerId),
    )
    .leftJoin(vendorsTable, eq(vendorsTable.id, siteVisitsTable.hostVendorId))
    .where(eq(siteVisitsTable.id, id));
  if (!v) {
    res.status(404).json({ message: "Visit not found", code: VISIT_NOT_FOUND });
    return;
  }
  if (isGatekeeperSession(session)) {
    const [assignment] = await db
      .select({ id: siteWorkAssignmentsTable.id })
      .from(siteWorkAssignmentsTable)
      .where(
        and(
          and(eq(siteWorkAssignmentsTable.vendorId, session.vendorId!), gateSiteAssignmentScope(session)),
          eq(siteWorkAssignmentsTable.siteLocationId, v.siteLocationId),
        ),
      )
      .limit(1);
    if (!assignment) {
      res.status(403).json({ message: "Forbidden", code: VISIT_NO_ACCESS });
      return;
    }
  } else if (session.role === "vendor" && v.hostVendorId !== session.vendorId) {
    res.status(403).json({ message: "Forbidden", code: VISIT_NO_ACCESS });
    return;
  }
  if (session.role === "partner" && v.sitePartnerId !== session.partnerId) {
    res.status(403).json({ message: "Forbidden", code: VISIT_NO_ACCESS });
    return;
  }
  const { gateStationId, checkInGpsEvidence, checkOutGpsEvidence, ...detail } = v;
  const checkInGate = gateStationId ?? checkInGpsEvidence?.gateStationId;
  const checkOutGate = checkOutGpsEvidence?.gateStationId;
  const inGate = typeof checkInGate === "string" ? checkInGate : null;
  const outGate = typeof checkOutGate === "string" ? checkOutGate : null;
  const result = inGate || outGate ? await db.execute<{
    phase: string;
    gateName: string;
    watchName: string | null;
  }>(sql`
    WITH crossings(phase, gate_id, crossed_at) AS (
      VALUES ('entry', ${inGate}::text, ${v.checkInTime.toISOString()}::timestamptz),
             ('exit', ${outGate}::text, ${v.checkOutTime?.toISOString() ?? null}::timestamptz)
    )
    SELECT crossing.phase, gate.name AS "gateName", on_watch.name AS "watchName"
    FROM crossings crossing
    JOIN gate_stations gate ON gate.id::text = crossing.gate_id AND gate.site_id = ${v.siteLocationId}
    LEFT JOIN LATERAL (
      SELECT watch_user.display_name AS name
      FROM gate_shifts watch
      JOIN users watch_user ON watch_user.id = watch.operator_id
      WHERE watch.station_id = gate.id AND watch.started_at <= crossing.crossed_at
        AND (watch.ended_at IS NULL OR watch.ended_at > crossing.crossed_at)
      ORDER BY watch.started_at DESC LIMIT 1
    ) on_watch ON true
  `) : null;
  const entry = result?.rows.find(row => row.phase === "entry");
  const exit = result?.rows.find(row => row.phase === "exit");
  res.json({
    ...detail,
    plateState: normalizePlateState(detail.plateState),
    checkInGateName: entry?.gateName ?? null,
    checkInGateStationId: inGate,
    checkOutGateName: exit?.gateName ?? null,
    checkInWatchName: entry?.watchName ?? null,
    checkOutWatchName: exit?.watchName ?? null,
  });
});

// ---------- Auto-checkout sweep (called by rules engine) ----------
export async function sweepStaleVisits(): Promise<number> {
  // expires_at + 30min < now and still open.
  const cutoffSql = sql`${siteVisitsTable.expiresAt} + interval '30 minutes' < now()`;
  const result = await db
    .update(siteVisitsTable)
    .set({ reconciliationState: "needs_review" })
    .where(
      and(
        isNull(siteVisitsTable.checkOutTime),
        isNotNull(siteVisitsTable.expiresAt),
        cutoffSql,
        sql`${siteVisitsTable.reconciliationState} NOT IN ('needs_review','confirmed_off_site')`,
      ),
    )
    .returning({
      id: siteVisitsTable.id,
    });
  return result.length;
}

export default router;
