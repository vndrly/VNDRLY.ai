import { readStaffProfiles, saveStaffProfile, StaffProfileActionError } from "../services/staff-profile-actions";
import type { SessionPayload } from "../lib/session";
import { Router, type IRouter } from "express";
import { eq, and, or, notInArray, isNull, sql, inArray } from "drizzle-orm";
import crypto from "crypto";
import { z } from "zod/v4";
import {
  db,
  vendorsTable,
  vendorContactsTable,
  vendorNotesTable,
  fieldEmployeesTable,
  partnerVendorRelationshipsTable,
  usersTable,
  userOrgMembershipsTable,
  siteLocationsTable,
  partnersTable,
  vendorPersonOperationalRolesTable,
  vendorPersonSiteAccessTable,
} from "@workspace/db";
import { SESSION_SECRET } from "../lib/session";
import { findVendorMatches, normalizeVendorName } from "../lib/vendor-match";
import { updateVendorAddressAndCoverage } from "../services/marketplace/vendor-address";
import {
  assertCanManageVendorPeople,
  isForemanActor,
  validateVendorRoleAssignment,
} from "../lib/vendor-people-management";

const COOKIE_NAME = "vndrly_session";
type Session = {
  userId: number;
  role: string;
  vendorId: number | null;
  partnerId: number | null;
  membershipRole?: string | null;
  vendorRole?: string | null;
  vendorPeopleId?: number | null;
};
function getSession(req: any): Session | null {
  const cookie = req.cookies?.[COOKIE_NAME];
  if (!cookie) return null;
  const lastDot = cookie.lastIndexOf(".");
  if (lastDot === -1) return null;
  const payload = cookie.slice(0, lastDot);
  const sig = cookie.slice(lastDot + 1);
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("hex");
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(expected, "hex"))) return null;
  } catch { return null; }
  try {
    const obj = JSON.parse(Buffer.from(payload, "base64").toString("utf-8"));
    const now = Math.floor(Date.now() / 1000);
    if (!obj || typeof obj.exp !== "number" || obj.exp < now) return null;
    return obj;
  } catch { return null; }
}
import {
  CreateVendorBody,
  GetVendorParams,
  GetVendorResponse,
  UpdateVendorParams,
  UpdateVendorBody,
  UpdateVendorResponse,
  ListVendorsResponse,
  ListVendorContactsParams,
  ListVendorContactsResponse,
  CreateVendorContactParams,
  CreateVendorContactBody,
  UpdateVendorContactParams,
  UpdateVendorContactBody,
  DeleteVendorContactParams,
  ListVendorNotesParams,
  ListVendorNotesResponse,
  CreateVendorNoteParams,
  CreateVendorNoteBody,
  DeleteVendorNoteParams,
} from "@workspace/api-zod";
import { sendResponse, sendResponseStatus } from "../lib/typed-response";
import {
  legacyOperationalRoles,
  loadAuthorizedVendorSiteIds,
  loadPeopleAccess,
  projectLegacyVendorRole,
} from "../lib/vendor-person-access.js";
import { prepareAccessReplacement } from "../lib/vendor-person-access-management.js";

import { sendValidationFailed } from "../lib/validation-error";
const router: IRouter = Router();
for (const method of ["get", "post"] as const) router[method]("/vendors/:vendorId/staff-profile-actions", async (req,res):Promise<void>=>{
 const session=getSession(req) as SessionPayload|null;
 if(!session){res.status(401).json({ok:false,error:"Not authenticated",code:"auth.not_authenticated"});return;}
 if(session.role!=="admin"&&Number(req.params.vendorId)!==session.vendorId){res.status(403).json({ok:false,error:"Current vendor company required",code:"auth.forbidden"});return;}
 try{
  const input=method==="post"?req.body:{...(req.query.profileId!==undefined?{profileId:req.query.profileId==='null'?null:Number(req.query.profileId)}:{}),...(req.query.operationId!==undefined?{operationId:req.query.operationId}:{}),...(req.query.after!==undefined?{after:Number(req.query.after)}:{})};
  res.json(method==="get"?await readStaffProfiles(session,input,Number(req.params.vendorId)):await saveStaffProfile(session,input,Number(req.params.vendorId)));
 }catch(error){
  if(error instanceof StaffProfileActionError){res.status(error.status).json({ok:false,error:error.code,code:"vendor.staff_profile_action_failed"});return;}
  if(error instanceof z.ZodError){res.status(400).json({ok:false,error:"Invalid staff profile action",code:"validation.invalid_request"});return;}
  throw error;
 }
});


const VendorPersonAccessParams = z.object({
  vendorId: z.coerce.number().int().positive(),
  contactId: z.coerce.number().int().positive().optional(),
});

const VendorPersonAccessBody = z.object({
  operationalRoles: z.array(z.string()).max(5),
  siteLocationIds: z.array(z.number().int().positive()).max(500),
});

// A company login may predate its staff profile. Link it on explicit Save,
// retaining the existing membership and credentials. The membership lock
// makes repeated submissions reuse one person instead of creating duplicates.
router.post("/vendors/:vendorId/staff-profile-from-account/:userId", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) { res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" }); return; }
  const params = z.object({ vendorId: z.coerce.number().int().positive(), userId: z.coerce.number().int().positive() }).safeParse(req.params);
  const body = CreateVendorContactBody.safeParse(req.body);
  if (!params.success || !body.success) { res.status(400).json({ error: "Invalid staff profile", code: "validation.invalid_input" }); return; }
  if (!(session.role === "admin" || session.role === "vendor" && session.vendorId === params.data.vendorId && session.membershipRole === "admin")) {
    res.status(403).json({ error: "Company administrator access required", code: "auth.forbidden" }); return;
  }
  const { vendorId, userId } = params.data;
  const result = await db.transaction(async tx => {
    const [membership] = await tx.select().from(userOrgMembershipsTable).where(and(eq(userOrgMembershipsTable.userId, userId), eq(userOrgMembershipsTable.vendorId, vendorId), eq(userOrgMembershipsTable.orgType, "vendor"))).limit(1).for("update");
    if (!membership) return { status: 404, error: "Account does not belong to this company" };
    const [account] = await tx.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    if (!account || ![account.email, account.username].some(value => value?.toLowerCase() === body.data.email.toLowerCase())) return { status: 400, error: "Use the existing account email to link this profile" };
    const [existing] = await tx.select().from(vendorContactsTable).where(and(eq(vendorContactsTable.vendorId, vendorId), or(eq(vendorContactsTable.userId, userId), sql`LOWER(${vendorContactsTable.email}) = LOWER(${body.data.email})`))).limit(1);
    if (existing?.deletedAt) return { status: 409, error: "Restore the existing staff profile before linking this account" };
    if (existing?.userId && existing.userId !== userId) return { status: 409, error: "This staff email belongs to another account" };
    const person = existing ?? (await tx.insert(vendorContactsTable).values({ ...body.data, vendorId, userId, vendorRole: membership.role === "admin" ? "admin" : "office" }).returning())[0];
    if (existing && existing.userId == null) await tx.update(vendorContactsTable).set({ userId }).where(and(eq(vendorContactsTable.id, person.id), eq(vendorContactsTable.vendorId, vendorId), isNull(vendorContactsTable.userId)));
    await tx.update(userOrgMembershipsTable).set({ vendorPeopleId: person.id }).where(eq(userOrgMembershipsTable.id, membership.id));
    return { status: 200, person };
  });
  if (result.error) { res.status(result.status).json({ error: result.error, code: "vendor.staff_profile_link_failed" }); return; }
  res.status(result.status).json(result.person);
});

function noteOwner(session: Session) {
  if (session.role === "admin") return { ownerOrgType: "platform", ownerOrgId: 0 };
  if (session.role === "vendor" && session.vendorId) return { ownerOrgType: "vendor", ownerOrgId: session.vendorId };
  if (session.role === "partner" && session.partnerId) return { ownerOrgType: "partner", ownerOrgId: session.partnerId };
  throw new Error("Vendor note owner requires an authorized organization session");
}

function noteOwnerFilter(session: Session) {
  const owner = noteOwner(session);
  return and(eq(vendorNotesTable.ownerOrgType, owner.ownerOrgType), eq(vendorNotesTable.ownerOrgId, owner.ownerOrgId));
}

async function canAccessVendorNotes(session: Session, vendorId: number): Promise<boolean> {
  if (session.role === "admin") return true;
  if (session.role === "vendor") return session.vendorId === vendorId;
  if (session.role === "partner" && session.partnerId) return partnerHasVendorRelationship(session.partnerId, vendorId);
  return false;
}

async function partnerHasVendorRelationship(partnerId: number, vendorId: number): Promise<boolean> {
  const [rel] = await db
    .select({ id: partnerVendorRelationshipsTable.id })
    .from(partnerVendorRelationshipsTable)
    .where(
      and(
        eq(partnerVendorRelationshipsTable.partnerId, partnerId),
        eq(partnerVendorRelationshipsTable.vendorId, vendorId),
      ),
    )
    .limit(1);
  return !!rel;
}

router.get("/vendors", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
    return;
  }
  if (session.role !== "admin" && session.role !== "partner") {
    res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
    return;
  }
  if (session.role === "partner") {
    if (!session.partnerId) {
      res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
      return;
    }
    const vendors = await db
      .select({ vendor: vendorsTable })
      .from(vendorsTable)
      .innerJoin(
        partnerVendorRelationshipsTable,
        and(
          eq(partnerVendorRelationshipsTable.vendorId, vendorsTable.id),
          eq(partnerVendorRelationshipsTable.partnerId, session.partnerId),
        ),
      )
      .orderBy(vendorsTable.createdAt);
    sendResponse(res, ListVendorsResponse, vendors.map((r) => r.vendor));
    return;
  }
  const vendors = await db.select().from(vendorsTable).orderBy(vendorsTable.createdAt);
  sendResponse(res, ListVendorsResponse, vendors);
});

router.post("/vendors", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
    return;
  }
  if (session.role !== "admin") {
    res.status(403).json({ error: "Admin access required", code: "auth.admin_required" });
    return;
  }
  const parsed = CreateVendorBody.safeParse(req.body);
  if (!parsed.success) {
    sendValidationFailed(res, parsed.error, { code: "validation.invalid_input" });
    return;
  }
  // Server-side guard against exact-name duplicates. The web form runs a
  // fuzzy lookup and warns the admin, but direct API calls / older
  // clients can still POST a duplicate, so block it here too.
  //
  // We use the same `normalizeVendorName` the duplicate-warning UI uses
  // (NFKD-folded, lowercased, punctuation stripped, generic corporate
  // suffixes dropped) so "Acme Inc.", "ACME, LLC" and "  acme  " all
  // collapse to the same canonical form. The DB has a separate unique
  // index on `lower(btrim(name))` that catches case/whitespace dupes;
  // this check is intentionally stricter and runs first so we can return
  // a friendly 409 with the conflicting row instead of a generic 500
  // from the unique-violation.
  const normalizedNew = normalizeVendorName(parsed.data.name);
  if (normalizedNew) {
    const existing = await db
      .select({ id: vendorsTable.id, name: vendorsTable.name })
      .from(vendorsTable);
    const conflict = existing.find(
      (v) => normalizeVendorName(v.name) === normalizedNew,
    );
    if (conflict) {
      res.status(409).json({
        error: `A vendor named "${conflict.name}" already exists.`,
        code: "vendor.duplicate_name",
        existingVendor: { id: conflict.id, name: conflict.name },
        // `details` is forwarded as i18next interpolation values by the
        // web client's translateApiError helper, so the Spanish/English
        // copy can render the conflicting name (e.g. "{{name}}") instead
        // of the bare generic "A vendor with that name already exists."
        details: { name: conflict.name },
      });
      return;
    }
  }
  try {
    const [vendor] = await db.insert(vendorsTable).values(parsed.data).returning();
    sendResponseStatus(res, 201, GetVendorResponse, vendor);
  } catch (err) {
    // Race-condition fallback: a concurrent insert slipped past the
    // pre-check and the DB unique index (`vendors_canonical_name_unique`
    // on `lower(btrim(name))`) caught it. Translate the Postgres unique
    // violation into the same 409 shape so the client sees a consistent
    // error.
    const cause = (err as { cause?: { code?: string; constraint?: string } })
      .cause;
    if (
      cause?.code === "23505" &&
      cause?.constraint === "vendors_canonical_name_unique"
    ) {
      // Look up the persisted row so the client sees the actual stored
      // name (preserved casing/punctuation) rather than the raw text the
      // racing caller submitted, which is consistent with the pre-check
      // path above.
      const [existing] = await db
        .select({ name: vendorsTable.name })
        .from(vendorsTable)
        .where(
          sql`lower(btrim(${vendorsTable.name})) = lower(btrim(${parsed.data.name}))`,
        )
        .limit(1);
      const conflictName = existing?.name ?? parsed.data.name;
      res.status(409).json({
        error: `A vendor named "${conflictName}" already exists.`,
        code: "vendor.duplicate_name",
        details: { name: conflictName },
      });
      return;
    }
    throw err;
  }
});

// Must be declared before GET /vendors/:id so "match" isn't parsed as an id.
router.get("/vendors/match", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
    return;
  }
  if (session.role !== "admin") {
    res.status(403).json({ error: "Admin access required", code: "auth.admin_required" });
    return;
  }
  const nameRaw = req.query.name;
  if (typeof nameRaw !== "string" || nameRaw.trim().length === 0) {
    res.json({ matches: [] });
    return;
  }
  const all = await db
    .select({ id: vendorsTable.id, name: vendorsTable.name })
    .from(vendorsTable);
  const matches = findVendorMatches(nameRaw, all);
  res.json({
    matches: matches.map((m) => ({
      id: m.id,
      name: m.name,
      score: Math.round(m.score * 1000) / 1000,
    })),
  });
});

// Public counterpart of /vendors/match for the unauthenticated mobile
// signup flow. Returns name+score only (no IDs/PII).
router.get("/vendors/check-name", async (req, res): Promise<void> => {
  const nameRaw = req.query.name;
  if (typeof nameRaw !== "string" || nameRaw.trim().length === 0) {
    res.json({ matches: [] });
    return;
  }
  const all = await db
    .select({ id: vendorsTable.id, name: vendorsTable.name })
    .from(vendorsTable);
  const matches = findVendorMatches(nameRaw, all);
  res.json({
    matches: matches.map((m) => ({
      name: m.name,
      score: Math.round(m.score * 1000) / 1000,
    })),
  });
});

router.get("/vendors/:id", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
    return;
  }
  const params = GetVendorParams.safeParse(req.params);
  if (!params.success) {
    sendValidationFailed(res, params.error, { code: "validation.invalid_input" });
    return;
  }
  if (
    session.role !== "admin" &&
    session.role !== "partner" &&
    session.role !== "vendor" &&
    session.role !== "field_employee"
  ) {
    res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
    return;
  }
  // Vendor admins/members and field employees can only read their own
  // vendor record. The mobile app's BrandProvider hits this endpoint to
  // hydrate org branding (color, logo, square logo) on every login —
  // without this, field employees on a vendor with branding configured
  // see the default amber + VNDRLY logo instead of their employer's
  // chrome.
  if (
    (session.role === "vendor" || session.role === "field_employee") &&
    session.vendorId !== params.data.id
  ) {
    res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
    return;
  }
  if (session.role === "partner") {
    if (!session.partnerId || !(await partnerHasVendorRelationship(session.partnerId, params.data.id))) {
      res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
      return;
    }
  }
  const [vendor] = await db.select().from(vendorsTable).where(eq(vendorsTable.id, params.data.id));
  if (!vendor) {
    res.status(404).json({ error: "Vendor not found", code: "vendor.not_found" });
    return;
  }
  sendResponse(res, GetVendorResponse, vendor);
});

router.patch("/vendors/:id", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
    return;
  }
  const params = UpdateVendorParams.safeParse(req.params);
  if (!params.success) {
    sendValidationFailed(res, params.error, { code: "validation.invalid_input" });
    return;
  }
  if (session.role === "vendor" && session.vendorId !== params.data.id) {
    res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
    return;
  }
  if (session.role !== "admin" && session.role !== "vendor") {
    res.status(403).json({ error: "Admin or vendor access required", code: "auth.admin_or_vendor_required" });
    return;
  }
  if (session.role === "vendor" && session.membershipRole !== "admin") {
    res.status(403).json({ error: "Vendor admin access required", code: "auth.vendor_admin_required" });
    return;
  }
  const parsed = UpdateVendorBody.safeParse(req.body);
  if (!parsed.success) {
    sendValidationFailed(res, parsed.error, { code: "validation.invalid_input" });
    return;
  }
  // Mirror the POST /vendors duplicate-name guard for renames. Without
  // this, an admin can edit "Acme" → "Acme Inc." and end up with two
  // rows that canonicalize to the same form — exactly what the POST
  // guard was added to prevent. We use the same `normalizeVendorName`
  // helper (NFKD-folded, lowercased, punctuation stripped, generic
  // corporate suffixes dropped) so casing/punctuation/suffix-only
  // changes against any *other* vendor are rejected with a friendly
  // 409. The DB unique index on `lower(btrim(name))` only catches
  // exact case/whitespace dupes, so this stricter pre-check runs
  // first.
  if (typeof parsed.data.name === "string") {
    const normalizedNew = normalizeVendorName(parsed.data.name);
    if (normalizedNew) {
      const others = await db
        .select({ id: vendorsTable.id, name: vendorsTable.name })
        .from(vendorsTable);
      const conflict = others.find(
        (v) =>
          v.id !== params.data.id &&
          normalizeVendorName(v.name) === normalizedNew,
      );
      if (conflict) {
        res.status(409).json({
          error: `A vendor named "${conflict.name}" already exists.`,
          code: "vendor.duplicate_name",
          existingVendor: { id: conflict.id, name: conflict.name },
          // Forwarded as i18next interpolation values by the web
          // client's translateApiError helper so EN/ES copy can render
          // `{{name}}` instead of the bare generic string.
          details: { name: conflict.name },
        });
        return;
      }
    }
  }
  let vendor;
  try {
    if (parsed.data.physicalAddress !== undefined) {
      [vendor] = await updateVendorAddressAndCoverage(db, params.data.id, parsed.data);
    } else {
      [vendor] = await db
        .update(vendorsTable)
        .set(parsed.data)
        .where(eq(vendorsTable.id, params.data.id))
        .returning();
    }
  } catch (err) {
    // Race-condition fallback: a concurrent insert/rename slipped past
    // the pre-check and the DB unique index
    // (`vendors_canonical_name_unique` on `lower(btrim(name))`) caught
    // it. Translate the Postgres unique violation into the same 409
    // shape the pre-check returns so the client sees a consistent
    // error.
    const cause = (err as { cause?: { code?: string; constraint?: string } })
      .cause;
    if (
      cause?.code === "23505" &&
      cause?.constraint === "vendors_canonical_name_unique" &&
      typeof parsed.data.name === "string"
    ) {
      const [existing] = await db
        .select({ id: vendorsTable.id, name: vendorsTable.name })
        .from(vendorsTable)
        .where(
          sql`lower(btrim(${vendorsTable.name})) = lower(btrim(${parsed.data.name}))`,
        )
        .limit(1);
      const conflictName = existing?.name ?? parsed.data.name;
      res.status(409).json({
        error: `A vendor named "${conflictName}" already exists.`,
        code: "vendor.duplicate_name",
        existingVendor: existing
          ? { id: existing.id, name: existing.name }
          : undefined,
        details: { name: conflictName },
      });
      return;
    }
    throw err;
  }
  if (!vendor) {
    res.status(404).json({ error: "Vendor not found", code: "vendor.not_found" });
    return;
  }
  // Task #1156 — re-derive every partner relationship after a vendor
  // mutation. A compliance-doc URL or expiration-date edit might
  // unblock or trip a `auto_unapproved` lapse, and the engine is the
  // single source of truth for that decision. Fire-and-forget so the
  // PATCH response stays fast; the engine is idempotent.
  void (async () => {
    try {
      const { recomputeAllForVendor } = await import(
        "../lib/approval-derivation"
      );
      await recomputeAllForVendor(params.data.id, {
        triggerReason: "vendor_compliance_updated",
        actorUserId: session.userId ?? null,
        actorRole: session.role ?? null,
      });
    } catch {
      /* best-effort; cron will catch anything missed */
    }
  })();
  sendResponse(res, UpdateVendorResponse, vendor);
});

// ──────────────────────────────────────────────────────────────────
// E-delivery consent for 1099 statements (per IRS Pub 1179 / Reg 31.6051-1)
// ──────────────────────────────────────────────────────────────────
//
// The IRS allows electronic delivery of payee statements only with the
// recipient's *affirmative* consent — and that consent must be made
// "in a manner that demonstrates the recipient can access the
// statement in the electronic format". We track three fields:
//   - consent (bool): has the vendor agreed to electronic delivery?
//   - consentAt: when consent was recorded (audit trail)
//   - consentEmail: the address consent was given for (so changing
//                   primary email later doesn't silently re-target).
// Withdrawing consent is just POSTing { consent: false }.

router.get(
  "/vendors/:vendorId/e-delivery-consent",
  async (req, res): Promise<void> => {
    const id = Number(req.params.vendorId);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: "Bad vendorId", code: "vendor.invalid_id" });
      return;
    }
    const session = getSession(req);
    if (!session) {
      res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
      return;
    }
    if (
      session.role !== "admin" &&
      !(session.role === "vendor" && session.vendorId === id)
    ) {
      res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
      return;
    }
    const [v] = await db
      .select({
        eDeliveryConsent: vendorsTable.eDeliveryConsent,
        eDeliveryConsentAt: vendorsTable.eDeliveryConsentAt,
        eDeliveryEmail: vendorsTable.eDeliveryEmail,
      })
      .from(vendorsTable)
      .where(eq(vendorsTable.id, id));
    if (!v) {
      res.status(404).json({ error: "Vendor not found", code: "vendor.not_found" });
      return;
    }
    res.json({
      consent: v.eDeliveryConsent,
      consentAt: v.eDeliveryConsentAt?.toISOString() ?? null,
      consentEmail: v.eDeliveryEmail,
    });
  },
);

router.post(
  "/vendors/:vendorId/e-delivery-consent",
  async (req, res): Promise<void> => {
    const id = Number(req.params.vendorId);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: "Bad vendorId", code: "vendor.invalid_id" });
      return;
    }
    const session = getSession(req);
    if (!session) {
      res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
      return;
    }
    // Only the vendor themself or an admin can record consent. Partners
    // cannot consent on a vendor's behalf.
    if (
      session.role !== "admin" &&
      !(session.role === "vendor" && session.vendorId === id)
    ) {
      res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
      return;
    }
    const body = req.body ?? {};
    const consent = body.consent === true;
    const email =
      typeof body.email === "string" && body.email.trim().length > 0
        ? body.email.trim()
        : null;
    if (consent && !email) {
      res.status(400).json({
        error: "Email is required when granting consent (IRS requires the address the statement will be delivered to).", code: "vendor.consent_email_required",
      });
      return;
    }
    const patch = consent
      ? {
          eDeliveryConsent: true,
          eDeliveryConsentAt: new Date(),
          eDeliveryEmail: email,
        }
      : {
          eDeliveryConsent: false,
          eDeliveryConsentAt: new Date(),
          eDeliveryEmail: null,
        };
    const [v] = await db
      .update(vendorsTable)
      .set(patch)
      .where(eq(vendorsTable.id, id))
      .returning({
        eDeliveryConsent: vendorsTable.eDeliveryConsent,
        eDeliveryConsentAt: vendorsTable.eDeliveryConsentAt,
        eDeliveryEmail: vendorsTable.eDeliveryEmail,
      });
    if (!v) {
      res.status(404).json({ error: "Vendor not found", code: "vendor.not_found" });
      return;
    }
    res.json({
      consent: v.eDeliveryConsent,
      consentAt: v.eDeliveryConsentAt?.toISOString() ?? null,
      consentEmail: v.eDeliveryEmail,
    });
  },
);

router.delete("/vendors/:id", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
    return;
  }
  if (session.role !== "admin") {
    res.status(403).json({ error: "Admin access required", code: "auth.admin_required" });
    return;
  }
  const params = GetVendorParams.safeParse(req.params);
  if (!params.success) {
    sendValidationFailed(res, params.error, { code: "validation.invalid_input" });
    return;
  }
  const [deleted] = await db.delete(vendorsTable).where(eq(vendorsTable.id, params.data.id)).returning();
  if (!deleted) {
    res.status(404).json({ error: "Vendor not found", code: "vendor.not_found" });
    return;
  }
  res.sendStatus(204);
});

router.get("/vendors/:vendorId/people-access", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
    return;
  }
  const params = VendorPersonAccessParams.safeParse(req.params);
  if (!params.success) {
    sendValidationFailed(res, params.error, { code: "validation.invalid_input" });
    return;
  }
  const auth = await assertCanManageVendorPeople(session, params.data.vendorId);
  if (!auth.ok) {
    res.status(auth.status).json({ error: auth.message, code: "auth.forbidden" });
    return;
  }

  const people = await db
    .select({
      id: fieldEmployeesTable.id,
      userId: fieldEmployeesTable.userId,
      vendorRole: fieldEmployeesTable.vendorRole,
    })
    .from(fieldEmployeesTable)
    .where(
      and(
        eq(fieldEmployeesTable.vendorId, params.data.vendorId),
        isNull(fieldEmployeesTable.deletedAt),
      ),
    );
  const peopleIds = people.map((person) => person.id);
  const [accessByPerson, membershipRows, authorizedSiteIds] = await Promise.all([
    loadPeopleAccess(peopleIds),
    peopleIds.length
      ? db
          .select({ vendorPeopleId: userOrgMembershipsTable.vendorPeopleId, role: userOrgMembershipsTable.role })
          .from(userOrgMembershipsTable)
          .where(
            and(
              eq(userOrgMembershipsTable.orgType, "vendor"),
              eq(userOrgMembershipsTable.vendorId, params.data.vendorId),
              inArray(userOrgMembershipsTable.vendorPeopleId, peopleIds),
            ),
          )
      : Promise.resolve([] as Array<{ vendorPeopleId: number | null; role: string }>),
    loadAuthorizedVendorSiteIds(params.data.vendorId),
  ]);
  const adminPeopleIds = new Set(
    membershipRows
      .filter((membership) => membership.role === "admin" && membership.vendorPeopleId != null)
      .map((membership) => membership.vendorPeopleId as number),
  );
  const eligibleSites = authorizedSiteIds.length
    ? await db
        .select({ id: siteLocationsTable.id, name: siteLocationsTable.name, partnerName: partnersTable.name })
        .from(siteLocationsTable)
        .leftJoin(partnersTable, eq(siteLocationsTable.partnerId, partnersTable.id))
        .where(inArray(siteLocationsTable.id, authorizedSiteIds))
        .orderBy(siteLocationsTable.name)
    : [];
  const allowedSites = new Set(authorizedSiteIds);

  res.json({
    eligibleSites,
    people: people.map((person) => {
      const stored = accessByPerson.get(person.id);
      const isAdmin = adminPeopleIds.has(person.id);
      const operationalRoles =
        stored && stored.operationalRoles.length > 0
          ? stored.operationalRoles
          : legacyOperationalRoles(person.vendorRole);
      const siteLocationIds = isAdmin
        ? []
        : (stored?.siteLocationIds ?? []).filter((siteId) => allowedSites.has(siteId));
      return {
        vendorPeopleId: person.id,
        isAdmin,
        operationalRoles,
        siteAccessMode: isAdmin ? "all_authorized" : "selected",
        siteLocationIds,
      };
    }),
  });
});

router.put("/vendors/:vendorId/people/:contactId/access", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
    return;
  }
  const params = VendorPersonAccessParams.safeParse(req.params);
  const body = VendorPersonAccessBody.safeParse(req.body);
  if (!params.success) {
    sendValidationFailed(res, params.error, { code: "validation.invalid_input" });
    return;
  }
  if (!body.success) {
    sendValidationFailed(res, body.error, { code: "validation.invalid_input" });
    return;
  }
  if (!params.data.contactId) {
    res.status(400).json({ error: "Employee id is required", code: "validation.invalid_input" });
    return;
  }
  const auth = await assertCanManageVendorPeople(session, params.data.vendorId);
  if (!auth.ok) {
    res.status(auth.status).json({ error: auth.message, code: "auth.forbidden" });
    return;
  }
  const [person] = await db
    .select({
      id: fieldEmployeesTable.id,
      vendorId: fieldEmployeesTable.vendorId,
      userId: fieldEmployeesTable.userId,
      vendorRole: fieldEmployeesTable.vendorRole,
    })
    .from(fieldEmployeesTable)
    .where(
      and(
        eq(fieldEmployeesTable.id, params.data.contactId),
        eq(fieldEmployeesTable.vendorId, params.data.vendorId),
        isNull(fieldEmployeesTable.deletedAt),
      ),
    )
    .limit(1);
  if (!person) {
    res.status(404).json({ error: "Employee not found", code: "employee.not_found" });
    return;
  }
  const [membership] = person.userId
    ? await db
        .select({ role: userOrgMembershipsTable.role })
        .from(userOrgMembershipsTable)
        .where(
          and(
            eq(userOrgMembershipsTable.userId, person.userId),
            eq(userOrgMembershipsTable.orgType, "vendor"),
            eq(userOrgMembershipsTable.vendorId, params.data.vendorId),
          ),
        )
        .limit(1)
    : [];
  const isAdmin = membership?.role === "admin";
  const authorizedSiteIds = await loadAuthorizedVendorSiteIds(params.data.vendorId);
  let prepared;
  try {
    prepared = prepareAccessReplacement(body.data, { isAdmin, authorizedSiteIds });
  } catch (error) {
    res.status(400).json({
      error: error instanceof Error ? error.message : "Invalid access update",
      code: "validation.invalid_input",
    });
    return;
  }

  await db.transaction(async (tx) => {
    for (const role of prepared.operationalRoles) {
      await tx
        .insert(vendorPersonOperationalRolesTable)
        .values({
          vendorPeopleId: person.id,
          role,
          isActive: true,
          grantedByUserId: session.userId,
        })
        .onConflictDoUpdate({
          target: [
            vendorPersonOperationalRolesTable.vendorPeopleId,
            vendorPersonOperationalRolesTable.role,
          ],
          set: { isActive: true, grantedByUserId: session.userId, updatedAt: new Date() },
        });
    }
    const roleDeactivateWhere = prepared.operationalRoles.length
      ? and(
          eq(vendorPersonOperationalRolesTable.vendorPeopleId, person.id),
          notInArray(vendorPersonOperationalRolesTable.role, prepared.operationalRoles),
        )
      : eq(vendorPersonOperationalRolesTable.vendorPeopleId, person.id);
    await tx
      .update(vendorPersonOperationalRolesTable)
      .set({ isActive: false, updatedAt: new Date() })
      .where(roleDeactivateWhere);

    for (const siteLocationId of prepared.siteLocationIds) {
      await tx
        .insert(vendorPersonSiteAccessTable)
        .values({
          vendorPeopleId: person.id,
          siteLocationId,
          isActive: true,
          grantedByUserId: session.userId,
        })
        .onConflictDoUpdate({
          target: [vendorPersonSiteAccessTable.vendorPeopleId, vendorPersonSiteAccessTable.siteLocationId],
          set: { isActive: true, grantedByUserId: session.userId, updatedAt: new Date() },
        });
    }
    const siteDeactivateWhere = prepared.siteLocationIds.length
      ? and(
          eq(vendorPersonSiteAccessTable.vendorPeopleId, person.id),
          notInArray(vendorPersonSiteAccessTable.siteLocationId, prepared.siteLocationIds),
        )
      : eq(vendorPersonSiteAccessTable.vendorPeopleId, person.id);
    await tx
      .update(vendorPersonSiteAccessTable)
      .set({ isActive: false, updatedAt: new Date() })
      .where(siteDeactivateWhere);

    if (!isAdmin) {
      const legacyVendorRole = projectLegacyVendorRole(prepared.operationalRoles) ?? "office";
      await tx
        .update(fieldEmployeesTable)
        .set({ vendorRole: legacyVendorRole })
        .where(eq(fieldEmployeesTable.id, person.id));
    }
  });

  res.json({
    vendorPeopleId: person.id,
    isAdmin,
    operationalRoles: prepared.operationalRoles,
    siteAccessMode: prepared.siteAccessMode,
    siteLocationIds: prepared.siteLocationIds,
  });
});

router.get("/vendor-contacts", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
    return;
  }
  // This endpoint is the internal office employee directory. Designated
  // business contacts remain available through /vendors/:vendorId/contacts.
  if (session.role === "partner") {
    res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
    return;
  }
  if (
    session.role !== "admin" &&
    session.role !== "vendor" &&
    !isForemanActor(session)
  ) {
    res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
    return;
  }
  let vendorId: number | null;
  if (session.role === "vendor" || isForemanActor(session)) {
    if (!session.vendorId) {
      res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
      return;
    }
    vendorId = session.vendorId;
  } else {
    const vendorIdParam = req.query.vendorId;
    vendorId = vendorIdParam ? Number(vendorIdParam) : null;
  }
  const includeDeleted = session.role === "admin" && (req.query.includeDeleted === "true" || req.query.includeDeleted === "1");
  const baseSelect = {
    id: fieldEmployeesTable.id,
    vendorId: fieldEmployeesTable.vendorId,
    vendorRole: fieldEmployeesTable.vendorRole,
    roles: fieldEmployeesTable.roles,
    jobTitle: fieldEmployeesTable.jobTitle,
    firstName: fieldEmployeesTable.firstName,
    lastName: fieldEmployeesTable.lastName,
    email: fieldEmployeesTable.email,
    phone: fieldEmployeesTable.phone,
    userId: fieldEmployeesTable.userId,
    vendorName: vendorsTable.name,
    vendorLogoUrl: vendorsTable.logoUrl,
    isActive: fieldEmployeesTable.isActive,
    pecCertification: fieldEmployeesTable.pecCertification,
    pecExpirationDate: fieldEmployeesTable.pecExpirationDate,
    photoUrl: fieldEmployeesTable.photoUrl,
    profilePendingReviewAt: fieldEmployeesTable.profilePendingReviewAt,
    createdAt: fieldEmployeesTable.createdAt,
    deletedAt: fieldEmployeesTable.deletedAt,
    deletedBy: fieldEmployeesTable.deletedBy,
    suspendedAt: usersTable.suspendedAt,
    mustChangePasswordRaw: usersTable.mustChangePassword,
  };
  // Shape the joined row into the wire shape used by the office Edit
  // modal: surface the suspended_at timestamp, derive a plain hasLogin
  // boolean from the linked user link, and coalesce the nullable
  // mustChangePassword flag.
  const shape = <
    R extends {
      userId: number | null;
      suspendedAt: Date | string | null;
      mustChangePasswordRaw: boolean | null;
      profilePendingReviewAt?: Date | string | null;
    },
  >(
    row: R,
  ) => {
    const { mustChangePasswordRaw, suspendedAt, profilePendingReviewAt, ...rest } = row;
    return {
      ...rest,
      suspendedAt:
        suspendedAt instanceof Date
          ? suspendedAt.toISOString()
          : (suspendedAt ?? null),
      profilePendingReviewAt:
        profilePendingReviewAt instanceof Date
          ? profilePendingReviewAt.toISOString()
          : (profilePendingReviewAt ?? null),
      hasLogin: row.userId !== null && row.userId !== undefined,
      mustChangePassword: !!mustChangePasswordRaw,
    };
  };
  const conds = [notInArray(fieldEmployeesTable.vendorRole, ["field", "foreman"])];
  if (vendorId) conds.push(eq(fieldEmployeesTable.vendorId, vendorId));
  if (!includeDeleted) conds.push(isNull(fieldEmployeesTable.deletedAt));
  const rows = await db
    .select(baseSelect)
    .from(fieldEmployeesTable)
    .leftJoin(vendorsTable, eq(fieldEmployeesTable.vendorId, vendorsTable.id))
    .leftJoin(usersTable, eq(fieldEmployeesTable.userId, usersTable.id))
    .where(and(...conds))
    .orderBy(fieldEmployeesTable.createdAt);
  res.json(rows.map(shape));
});

router.get("/vendors/:vendorId/contacts", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
    return;
  }
  const params = ListVendorContactsParams.safeParse(req.params);
  if (!params.success) {
    sendValidationFailed(res, params.error, { code: "validation.invalid_input" });
    return;
  }
  if (session.role !== "admin" && session.role !== "partner" && session.role !== "vendor") {
    res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
    return;
  }
  if (session.role === "vendor" && session.vendorId !== params.data.vendorId) {
    res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
    return;
  }
  if (session.role === "partner") {
    if (!session.partnerId || !(await partnerHasVendorRelationship(session.partnerId, params.data.vendorId))) {
      res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
      return;
    }
  }
  const includeDeleted = session.role === "admin" && (req.query.includeDeleted === "true" || req.query.includeDeleted === "1");
  const conds = [
    eq(vendorContactsTable.vendorId, params.data.vendorId),
    notInArray(vendorContactsTable.vendorRole, ["field", "foreman"]),
  ];
  let designatedEmail: string | null = null;
  if (session.role === "partner") {
    // The vendor profile's primary contact email is an explicit business
    // designation. An office role alone must not publish an employee directory.
    const [vendor] = await db.select({ contactEmail: vendorsTable.contactEmail }).from(vendorsTable)
      .where(eq(vendorsTable.id, params.data.vendorId)).limit(1);
    designatedEmail = vendor?.contactEmail?.trim().toLowerCase() || null;
    if (!designatedEmail) {
      sendResponse(res, ListVendorContactsResponse, []);
      return;
    }
    conds.push(sql`lower(trim(${vendorContactsTable.email})) = ${designatedEmail}`, eq(vendorContactsTable.isActive, true));
  }
  if (!includeDeleted) conds.push(isNull(vendorContactsTable.deletedAt));
  const contacts = await db
    .select()
    .from(vendorContactsTable)
    .where(and(...conds))
    .orderBy(vendorContactsTable.createdAt);
  const visibleContacts = session.role === "partner" ? contacts.filter(contact =>
    contact.isActive && !contact.deletedAt && contact.email.trim().toLowerCase() === designatedEmail,
  ).map(contact => ({
    id: contact.id,
    vendorId: contact.vendorId,
    vendorRole: contact.vendorRole,
    jobTitle: contact.jobTitle,
    firstName: contact.firstName,
    lastName: contact.lastName,
    email: contact.email,
    phone: contact.phone,
    isActive: contact.isActive,
    createdAt: contact.createdAt,
  })) : contacts;
  sendResponse(res, ListVendorContactsResponse, visibleContacts);
});

router.post("/vendors/:vendorId/contacts", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
    return;
  }
  const params = CreateVendorContactParams.safeParse(req.params);
  if (!params.success) {
    sendValidationFailed(res, params.error, { code: "validation.invalid_input" });
    return;
  }
  if (session.role === "vendor" && session.vendorId !== params.data.vendorId) {
    res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
    return;
  }
  if (session.role !== "admin" && session.role !== "vendor") {
    res.status(403).json({ error: "Admin or vendor access required", code: "auth.admin_or_vendor_required" });
    return;
  }
  const parsed = CreateVendorContactBody.safeParse(req.body);
  if (!parsed.success) {
    sendValidationFailed(res, parsed.error, { code: "validation.invalid_input" });
    return;
  }
  const [contact] = await db
    .insert(vendorContactsTable)
    .values({ ...parsed.data, vendorRole: parsed.data.vendorRole ?? "office", vendorId: params.data.vendorId })
    .returning();
  res.status(201).json(contact);
});

router.patch("/vendors/:vendorId/contacts/:contactId", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
    return;
  }
  const params = UpdateVendorContactParams.safeParse(req.params);
  if (!params.success) {
    sendValidationFailed(res, params.error, { code: "validation.invalid_input" });
    return;
  }
  const auth = await assertCanManageVendorPeople(session, params.data.vendorId);
  if (!auth.ok) {
    res.status(auth.status).json({ error: auth.message, code: "auth.forbidden" });
    return;
  }
  const parsed = UpdateVendorContactBody.safeParse(req.body);
  if (!parsed.success) {
    sendValidationFailed(res, parsed.error, { code: "validation.invalid_input" });
    return;
  }
  const [target] = await db
    .select({
      id: vendorContactsTable.id,
      vendorId: vendorContactsTable.vendorId,
      vendorRole: vendorContactsTable.vendorRole,
      pecCertification: vendorContactsTable.pecCertification,
      pecExpirationDate: vendorContactsTable.pecExpirationDate,
    })
    .from(vendorContactsTable)
    .where(and(
      eq(vendorContactsTable.id, params.data.contactId),
      eq(vendorContactsTable.vendorId, params.data.vendorId),
      isNull(vendorContactsTable.deletedAt),
    ));
  if (!target) {
    res.status(404).json({ error: "Contact not found", code: "contact.not_found" });
    return;
  }
  const roleCheck = await validateVendorRoleAssignment(session, target, parsed.data.vendorRole);
  if (!roleCheck.ok) {
    res.status(roleCheck.status).json({ error: roleCheck.message, code: "auth.forbidden" });
    return;
  }
  const [contact] = await db
    .update(vendorContactsTable)
    .set({
      ...parsed.data,
      ...(session.role === "vendor" || session.role === "admin"
        ? { profilePendingReviewAt: null }
        : {}),
    })
    .where(and(
      eq(vendorContactsTable.id, params.data.contactId),
      eq(vendorContactsTable.vendorId, params.data.vendorId),
      isNull(vendorContactsTable.deletedAt),
    ))
    .returning();
  if (!contact) {
    res.status(404).json({ error: "Contact not found", code: "contact.not_found" });
    return;
  }
  res.json(contact);
});

router.delete("/vendors/:vendorId/contacts/:contactId", async (req, res): Promise<void> => {
  const params = DeleteVendorContactParams.safeParse(req.params);
  if (!params.success) {
    sendValidationFailed(res, params.error, { code: "validation.invalid_input" });
    return;
  }
  const session = getSession(req);
  if (!session || !["admin", "vendor"].includes(session.role)) {
    res.status(401).json({ error: "Admin or vendor login required", code: "auth.admin_or_vendor_login_required" });
    return;
  }
  if (session.role === "vendor" && session.vendorId !== params.data.vendorId) {
    res.status(403).json({ error: "Not allowed", code: "auth.not_allowed" });
    return;
  }
  const [deleted] = await db
    .update(vendorContactsTable)
    .set({ deletedAt: sql`now()`, deletedBy: `${session.role}:${session.userId}`, isActive: false })
    .where(and(
      eq(vendorContactsTable.id, params.data.contactId),
      eq(vendorContactsTable.vendorId, params.data.vendorId),
      notInArray(vendorContactsTable.vendorRole, ["field", "foreman"]),
      isNull(vendorContactsTable.deletedAt),
    ))
    .returning();
  if (!deleted) {
    res.status(404).json({ error: "Contact not found", code: "contact.not_found" });
    return;
  }
  res.sendStatus(204);
});

router.post("/vendors/:vendorId/contacts/:contactId/restore", async (req, res): Promise<void> => {
  const params = DeleteVendorContactParams.safeParse(req.params);
  if (!params.success) {
    sendValidationFailed(res, params.error, { code: "validation.invalid_input" });
    return;
  }
  const session = getSession(req);
  if (!session || session.role !== "admin") {
    res.status(401).json({ error: "Admin login required", code: "auth.admin_login_required" });
    return;
  }
  const [restored] = await db
    .update(vendorContactsTable)
    .set({ deletedAt: null, deletedBy: null, isActive: true })
    .where(and(
      eq(vendorContactsTable.id, params.data.contactId),
      eq(vendorContactsTable.vendorId, params.data.vendorId),
      notInArray(vendorContactsTable.vendorRole, ["field", "foreman"]),
    ))
    .returning();
  if (!restored) {
    res.status(404).json({ error: "Contact not found", code: "contact.not_found" });
    return;
  }
  res.sendStatus(204);
});

router.get("/vendors/:vendorId/notes", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
    return;
  }
  const params = ListVendorNotesParams.safeParse(req.params);
  if (!params.success) {
    sendValidationFailed(res, params.error, { code: "validation.invalid_input" });
    return;
  }
  if (!(await canAccessVendorNotes(session, params.data.vendorId))) {
    res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
    return;
  }
  const notes = await db
    .select()
    .from(vendorNotesTable)
    .where(and(eq(vendorNotesTable.vendorId, params.data.vendorId), noteOwnerFilter(session)))
    .orderBy(vendorNotesTable.createdAt);
  sendResponse(res, ListVendorNotesResponse, notes);
});

router.post("/vendors/:vendorId/notes", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
    return;
  }
  const params = CreateVendorNoteParams.safeParse(req.params);
  if (!params.success) {
    sendValidationFailed(res, params.error, { code: "validation.invalid_input" });
    return;
  }
  if (!(await canAccessVendorNotes(session, params.data.vendorId))) {
    res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
    return;
  }
  const parsed = CreateVendorNoteBody.safeParse(req.body);
  if (!parsed.success) {
    sendValidationFailed(res, parsed.error, { code: "validation.invalid_input" });
    return;
  }
  const [note] = await db
    .insert(vendorNotesTable)
    .values({ ...parsed.data, vendorId: params.data.vendorId, ...noteOwner(session) })
    .returning();
  res.status(201).json(note);
});

router.delete("/vendors/:vendorId/notes/:noteId", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated", code: "auth.not_authenticated" });
    return;
  }
  const params = DeleteVendorNoteParams.safeParse(req.params);
  if (!params.success) {
    sendValidationFailed(res, params.error, { code: "validation.invalid_input" });
    return;
  }
  if (!(await canAccessVendorNotes(session, params.data.vendorId))) {
    res.status(403).json({ error: "Forbidden", code: "auth.forbidden" });
    return;
  }
  const [deleted] = await db
    .delete(vendorNotesTable)
    .where(and(
      eq(vendorNotesTable.id, params.data.noteId),
      eq(vendorNotesTable.vendorId, params.data.vendorId),
      noteOwnerFilter(session),
    ))
    .returning();
  if (!deleted) {
    res.status(404).json({ error: "Note not found", code: "note.not_found" });
    return;
  }
  res.sendStatus(204);
});

export default router;
