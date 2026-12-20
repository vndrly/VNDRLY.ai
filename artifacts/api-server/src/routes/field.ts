import { readFieldTicketCreate, saveFieldTicketCreate, fieldTicketFingerprint, FieldTicketOperationConflict } from "../services/field-ticket-create-receipt";
import { assertRequiredWorkClear, RequiredWorkError } from "../work-hub/required-work-guard";
import { Router, type IRouter } from "express";
import { eq, and, desc, gte, lte, inArray, ne, or, sql, isNull, isNotNull } from "drizzle-orm";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { z } from "zod/v4";
import { bulkEmployeeLoginRowSchema } from "@workspace/api-zod/bulk-employee-login";
import { bindNativePushToken } from "../services/native-push-token";
import { NativeOperationError } from "../services/native-operations-policy";
import {
  db,
  vendorPeopleTable,
  vendorsTable,
  siteLocationsTable,
  partnersTable,
  siteWorkAssignmentsTable,
  workTypesTable,
  ticketsTable,
  usersTable,
  userOrgMembershipsTable,
  gpsLogsTable,
  fieldPushTokensTable,
  ticketCheckInsTable,
  ticketCrewTable,
  vendorCrewPresetsTable,
} from "@workspace/db";
import { markEmployeeProfilePendingReview } from "../lib/employee-profile-review";
import { grantsNewPositionAccess } from "../lib/staff-position-access";
import { notifyUsers, notifyFieldEmployee } from "./notifications";
import { removeMembership } from "../lib/membership-sync";
import { recordTicketTransition } from "../lib/ticket-transitions";
import { isGeofenceBypassActive } from "../lib/geo";
import { unreadTicketCommentCountSql } from "../lib/unread-comments";
import { enforceTicketsRateLimit } from "../lib/tickets-rate-limit";
import { mobileOfficeTicketVisibilityCondition } from "../lib/mobile-office-ticket-list";

import { SESSION_SECRET } from "../lib/session";
import {
  assertCanManageVendorPeople,
  isVendorOfficeStaff,
  membershipRoleForVendorPerson,
  sessionUserRoleForVendorPerson,
  usesFieldEmployeeLogin,
} from "../lib/vendor-people-management";
import {
  resolveVendorPersonPhotoUrl,
  storageApiPathFromObjectPath,
} from "../lib/vendor-person-photo";

const COOKIE_NAME = "vndrly_session";

type Session = { userId: number; role: string; vendorId: number | null; partnerId: number | null; displayName?: string; vendorRole?: string | null };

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
  } catch {
    return null;
  }
  try {
    const obj = JSON.parse(Buffer.from(payload, "base64").toString("utf-8"));
    const now = Math.floor(Date.now() / 1000);
    if (!obj || typeof obj.exp !== "number" || obj.exp < now) return null;
    return obj;
  } catch {
    return null;
  }
}

function normalizeLanguage(value: unknown): "en" | "es" | "pt" | null {
  if (value === "en" || value === "es" || value === "pt") return value;
  return null;
}

/**
 * Ensure a `user_org_memberships` row exists linking the given user to
 * the given vendor as a field employee, and that the user's
 * `activeMembershipId` points at it.
 *
 * Called from the user-creation paths (`POST /field-employees/:id/login`
 * and `POST /field-employees/bulk-login`) so the membership row is
 * inserted in the same transaction as the user row — eliminating the
 * "user without membership" window that the boot-time backfill used to
 * cover. Idempotent for existing users via `onConflictDoNothing` on
 * (user_id, vendor_id).
 */
async function ensureFieldEmployeeMembershipTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  userId: number,
  vendorId: number,
  vendorPeopleId: number,
): Promise<void> {
  const inserted = await tx
    .insert(userOrgMembershipsTable)
    .values({
      userId,
      orgType: "vendor",
      partnerId: null,
      vendorId,
      role: "field_employee",
      vendorPeopleId,
    })
    .onConflictDoNothing()
    .returning({ id: userOrgMembershipsTable.id });

  let membershipId: number | null = inserted[0]?.id ?? null;
  if (!membershipId) {
    const [existing] = await tx
      .select({ id: userOrgMembershipsTable.id })
      .from(userOrgMembershipsTable)
      .where(
        and(
          eq(userOrgMembershipsTable.userId, userId),
          eq(userOrgMembershipsTable.vendorId, vendorId),
        ),
      )
      .limit(1);
    membershipId = existing?.id ?? null;
    // Heal a pre-existing membership that's missing the vendor_people
    // link (e.g. created by an earlier code path before this helper
    // started writing it). Mirrors the heal step in the boot backfill.
    if (membershipId) {
      await tx
        .update(userOrgMembershipsTable)
        .set({ vendorPeopleId, role: "field_employee" })
        .where(eq(userOrgMembershipsTable.id, membershipId));
    }
  }

  if (membershipId) {
    await tx
      .update(usersTable)
      .set({ activeMembershipId: membershipId })
      .where(eq(usersTable.id, userId));
  }
}

async function ensureVendorPortalMembershipTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  userId: number,
  vendorId: number,
  vendorPeopleId: number,
  vendorRole: string | null,
): Promise<void> {
  const membershipRole = membershipRoleForVendorPerson(vendorRole);
  const inserted = await tx
    .insert(userOrgMembershipsTable)
    .values({
      userId,
      orgType: "vendor",
      partnerId: null,
      vendorId,
      role: membershipRole,
      vendorPeopleId,
    })
    .onConflictDoNothing()
    .returning({ id: userOrgMembershipsTable.id });

  let membershipId: number | null = inserted[0]?.id ?? null;
  if (!membershipId) {
    const [existing] = await tx
      .select({ id: userOrgMembershipsTable.id })
      .from(userOrgMembershipsTable)
      .where(
        and(
          eq(userOrgMembershipsTable.userId, userId),
          eq(userOrgMembershipsTable.vendorId, vendorId),
        ),
      )
      .limit(1);
    membershipId = existing?.id ?? null;
    if (membershipId) {
      await tx
        .update(userOrgMembershipsTable)
        .set({ vendorPeopleId, role: membershipRole })
        .where(eq(userOrgMembershipsTable.id, membershipId));
    }
  }

  if (membershipId) {
    await tx
      .update(usersTable)
      .set({ activeMembershipId: membershipId })
      .where(eq(usersTable.id, userId));
  }
}

async function disableVendorPersonPortalLogin(employeeId: number, employee: typeof vendorPeopleTable.$inferSelect): Promise<void> {
  if (!employee.userId) return;
  const membershipRole = membershipRoleForVendorPerson(employee.vendorRole);
  const memberships = await db
    .select({ id: userOrgMembershipsTable.id })
    .from(userOrgMembershipsTable)
    .where(and(
      eq(userOrgMembershipsTable.userId, employee.userId),
      eq(userOrgMembershipsTable.orgType, "vendor"),
      eq(userOrgMembershipsTable.vendorId, employee.vendorId),
      eq(userOrgMembershipsTable.role, membershipRole),
      eq(userOrgMembershipsTable.vendorPeopleId, employeeId),
    ));
  for (const m of memberships) {
    await removeMembership(m.id);
  }
  await db.transaction(async (tx) => {
    const expectedRole = sessionUserRoleForVendorPerson(employee.vendorRole);
    await tx.delete(usersTable).where(and(
      eq(usersTable.id, employee.userId!),
      eq(usersTable.role, expectedRole),
    ));
    await tx.update(vendorPeopleTable).set({ userId: null }).where(eq(vendorPeopleTable.id, employeeId));
  });
}

async function requireFieldUser(req: any, res: any) {
  const session = getSession(req);
  if (!session || session.role !== "field_employee" || session.vendorId == null) {
    res.status(401).json({
      code: "field.login_required",
      error: "field_login_required",
      message: "Field employee login required",
    });
    return null;
  }
  const [fe] = await db
    .select({
      id: vendorPeopleTable.id,
      vendorId: vendorPeopleTable.vendorId,
      firstName: vendorPeopleTable.firstName,
      lastName: vendorPeopleTable.lastName,
      email: vendorPeopleTable.email,
      isActive: vendorPeopleTable.isActive,
      hourlyRate: vendorPeopleTable.hourlyRate,
      vendorName: vendorsTable.name,
    })
    .from(vendorPeopleTable)
    .leftJoin(vendorsTable, eq(vendorPeopleTable.vendorId, vendorsTable.id))
    .where(and(eq(vendorPeopleTable.userId, session.userId),eq(vendorPeopleTable.vendorId,session.vendorId),isNull(vendorPeopleTable.deletedAt)));
  if (!fe || !fe.isActive) {
    res.status(403).json({ message: "Field account not active", code: "field.account_inactive" });
    return null;
  }
  return { session, employee: fe };
}

async function requireForemanFieldUser(req: any, res: any) {
  const ctx = await requireFieldUser(req, res);
  if (!ctx) return null;
  const role = ctx.session.vendorRole;
  if (role !== "foreman" && role !== "both") {
    res.status(403).json({
      code: "foreman.required",
      error: "foreman_required",
      message: "Foreman access required",
    });
    return null;
  }
  return ctx;
}

function parseEmployeeIdList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n > 0);
}

function startOfLocalDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function endOfLocalDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

type MobileViewerContext =
  | {
      mode: "field";
      session: Session;
      vendorId: number;
      vendorName: string | null;
      employee: NonNullable<Awaited<ReturnType<typeof requireFieldUser>>>["employee"];
    }
  | {
      mode: "vendor";
      session: Session;
      vendorId: number;
      vendorName: string | null;
    }
  | {
      mode: "partner";
      session: Session;
      partnerId: number;
      partnerName: string | null;
    }
  | {
      mode: "admin";
      session: Session;
    };

const OPEN_BROAD_STATUSES = [
  "initiated",
  "draft",
  "in_progress",
  "kicked_back",
  "pending_review",
] as const;

/**
 * Mobile viewer gate for shared iOS endpoints (open-tickets, /field/me).
 *
 * Each role gets a tailored mobile experience while reusing the same
 * denormalized ticket row shape:
 *
 *   - `field`   — field employee (vendorPeople row, scoped tickets)
 *   - `vendor`  — vendor office admin (mobileOfficeTicketVisibilityCondition)
 *   - `partner` — partner office user (same visibility rule on their sites)
 *   - `admin`   — platform admin (same visibility rule)
 */
async function requireFieldOrVendor(req: any, res: any): Promise<MobileViewerContext | null> {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({
      code: "auth.required",
      error: "login_required",
      message: "Login required",
    });
    return null;
  }

  if (session.role === "field_employee") {
    const ctx = await requireFieldUser(req, res);
    if (!ctx) return null;
    return {
      mode: "field",
      session: ctx.session,
      vendorId: ctx.employee.vendorId,
      vendorName: ctx.employee.vendorName,
      employee: ctx.employee,
    };
  }

  if (session.role === "vendor" && session.vendorId != null) {
    const [vendor] = await db
      .select({ id: vendorsTable.id, name: vendorsTable.name })
      .from(vendorsTable)
      .where(eq(vendorsTable.id, session.vendorId));
    if (!vendor) {
      res.status(403).json({
        code: "field.vendor_not_found",
        error: "field_vendor_not_found",
        message: "Vendor not found",
      });
      return null;
    }
    return {
      mode: "vendor",
      session,
      vendorId: vendor.id,
      vendorName: vendor.name ?? null,
    };
  }

  if (session.role === "partner" && session.partnerId != null) {
    const [partner] = await db
      .select({ id: partnersTable.id, name: partnersTable.name })
      .from(partnersTable)
      .where(eq(partnersTable.id, session.partnerId));
    if (!partner) {
      res.status(403).json({
        code: "field.partner_not_found",
        error: "field_partner_not_found",
        message: "Partner not found",
      });
      return null;
    }
    return {
      mode: "partner",
      session,
      partnerId: partner.id,
      partnerName: partner.name ?? null,
    };
  }

  if (session.role === "admin") {
    return { mode: "admin", session };
  }

  res.status(401).json({
    code: "field.mobile_viewer_login_required",
    error: "field_mobile_viewer_login_required",
    message: "Login required",
  });
  return null;
}

const router: IRouter = Router();

// ── GET /api/field/me — mobile profile shape for every viewer role ──
//
// Field employees get the full vendor_people payload. Office-side
// vendor, partner, and admin sessions get a minimal `viewerRole`
// discriminator so the iOS profile/header can render without 401-ing.
router.get("/field/me", async (req, res): Promise<void> => {
  const ctx = await requireFieldOrVendor(req, res);
  if (!ctx) return;

  if (ctx.mode === "vendor") {
    const [linkedPerson] = await db
      .select({
        id: vendorPeopleTable.id,
        firstName: vendorPeopleTable.firstName,
        lastName: vendorPeopleTable.lastName,
        email: vendorPeopleTable.email,
        jobTitle: vendorPeopleTable.jobTitle,
        phone: vendorPeopleTable.phone,
        pecExpirationDate: vendorPeopleTable.pecExpirationDate,
        pecCertification: vendorPeopleTable.pecCertification,
        profilePhotoPath: vendorPeopleTable.profilePhotoPath,
        photoUrl: vendorPeopleTable.photoUrl,
        vendorLogoUrl: vendorsTable.logoUrl,
        vendorName: vendorsTable.name,
      })
      .from(vendorPeopleTable)
      .leftJoin(vendorsTable, eq(vendorPeopleTable.vendorId, vendorsTable.id))
      .where(
        and(
          eq(vendorPeopleTable.userId, ctx.session.userId),
          eq(vendorPeopleTable.vendorId, ctx.vendorId),
          eq(vendorPeopleTable.isActive, true),
          isNull(vendorPeopleTable.deletedAt),
        ),
      );

    if (linkedPerson) {
      res.json({
        viewerRole: "vendor",
        employeeId: linkedPerson.id,
        userId: ctx.session.userId,
        firstName: linkedPerson.firstName,
        lastName: linkedPerson.lastName,
        email: linkedPerson.email,
        vendorId: ctx.vendorId,
        partnerId: null,
        vendorName: linkedPerson.vendorName ?? ctx.vendorName,
        partnerName: null,
        jobTitle: linkedPerson.jobTitle ?? null,
        phone: linkedPerson.phone ?? null,
        pecExpirationDate: linkedPerson.pecExpirationDate ?? null,
        pecCertification: linkedPerson.pecCertification ?? false,
        vendorLogoUrl: linkedPerson.vendorLogoUrl ?? null,
        profilePhotoPath: linkedPerson.profilePhotoPath ?? null,
        photoUrl: resolveVendorPersonPhotoUrl(
          linkedPerson.profilePhotoPath,
          linkedPerson.photoUrl,
        ),
      });
      return;
    }

    const [vendor] = await db
      .select({ logoUrl: vendorsTable.logoUrl, name: vendorsTable.name })
      .from(vendorsTable)
      .where(eq(vendorsTable.id, ctx.vendorId));
    const [account] = await db.select({displayName:usersTable.displayName,email:usersTable.email,profilePhotoPath:usersTable.profilePhotoPath}).from(usersTable).where(eq(usersTable.id,ctx.session.userId));
    res.json({
      viewerRole: "vendor",
      employeeId: null,
      userId: ctx.session.userId,
      firstName: account?.displayName ?? ctx.session.displayName ?? null,
      lastName: null,
      email: account?.email ?? null,
      vendorId: ctx.vendorId,
      partnerId: null,
      vendorName: vendor?.name ?? ctx.vendorName,
      partnerName: null,
      jobTitle: null,
      phone: null,
      pecExpirationDate: null,
      pecCertification: false,
      vendorLogoUrl: vendor?.logoUrl ?? null,
      profilePhotoPath: account?.profilePhotoPath ?? null,
      photoUrl: account?.profilePhotoPath ? storageApiPathFromObjectPath(account.profilePhotoPath) : null,
    });
    return;
  }

  if (ctx.mode === "partner") {
    const [partner] = await db
      .select({ logoUrl: partnersTable.logoUrl, name: partnersTable.name })
      .from(partnersTable)
      .where(eq(partnersTable.id, ctx.partnerId));
    const [account] = await db.select({displayName:usersTable.displayName,email:usersTable.email,profilePhotoPath:usersTable.profilePhotoPath}).from(usersTable).where(eq(usersTable.id,ctx.session.userId));
    res.json({
      viewerRole: "partner",
      employeeId: null,
      userId: ctx.session.userId,
      firstName: account?.displayName ?? ctx.session.displayName ?? null,
      lastName: null,
      email: account?.email ?? null,
      vendorId: null,
      partnerId: ctx.partnerId,
      vendorName: null,
      partnerName: partner?.name ?? ctx.partnerName,
      jobTitle: null,
      phone: null,
      pecExpirationDate: null,
      pecCertification: false,
      vendorLogoUrl: null,
      profilePhotoPath: account?.profilePhotoPath ?? null,
      photoUrl: account?.profilePhotoPath ? storageApiPathFromObjectPath(account.profilePhotoPath) : null,
    });
    return;
  }

  if (ctx.mode === "admin") {
    const [account] = await db.select({displayName:usersTable.displayName,email:usersTable.email,profilePhotoPath:usersTable.profilePhotoPath}).from(usersTable).where(eq(usersTable.id,ctx.session.userId));
    res.json({
      viewerRole: "admin",
      employeeId: null,
      userId: ctx.session.userId,
      firstName: account?.displayName ?? ctx.session.displayName ?? null,
      lastName: null,
      email: account?.email ?? null,
      vendorId: null,
      partnerId: null,
      vendorName: null,
      partnerName: null,
      jobTitle: null,
      phone: null,
      pecExpirationDate: null,
      pecCertification: false,
      vendorLogoUrl: null,
      profilePhotoPath: account?.profilePhotoPath ?? null,
      photoUrl: account?.profilePhotoPath ? storageApiPathFromObjectPath(account.profilePhotoPath) : null,
    });
    return;
  }

  const [extra] = await db
    .select({
      profilePhotoPath: vendorPeopleTable.profilePhotoPath,
      photoUrl: vendorPeopleTable.photoUrl,
      jobTitle: vendorPeopleTable.jobTitle,
      phone: vendorPeopleTable.phone,
      pecExpirationDate: vendorPeopleTable.pecExpirationDate,
      pecCertification: vendorPeopleTable.pecCertification,
      vendorLogoUrl: vendorsTable.logoUrl,
    })
    .from(vendorPeopleTable)
    .leftJoin(vendorsTable, eq(vendorPeopleTable.vendorId, vendorsTable.id))
    .where(eq(vendorPeopleTable.id, ctx.employee.id));
  res.json({
    viewerRole: "field_employee",
    employeeId: ctx.employee.id,
    // Task #498: the auth user id behind this field employee — needed
    // by the mobile new-ticket adjacent-mode foreman picker so it can
    // tell "self" apart from other foreman-eligible vendor people. The
    // /api/field/foremen list keys off `userId`, so the picker compares
    // foremanUserId selection against this value to render the
    // checkmark on the "self" chip and to suppress a duplicate entry
    // in the rest of the list.
    userId: ctx.session.userId,
    firstName: ctx.employee.firstName,
    lastName: ctx.employee.lastName,
    email: ctx.employee.email,
    vendorId: ctx.employee.vendorId,
    vendorName: ctx.employee.vendorName,
    jobTitle: extra?.jobTitle ?? null,
    phone: extra?.phone ?? null,
    pecExpirationDate: extra?.pecExpirationDate ?? null,
    pecCertification: extra?.pecCertification ?? false,
    vendorLogoUrl: extra?.vendorLogoUrl ?? null,
    profilePhotoPath: extra?.profilePhotoPath ?? null,
    photoUrl: resolveVendorPersonPhotoUrl(
      extra?.profilePhotoPath,
      extra?.photoUrl,
    ),
  });
});

// Give an existing vendor login its own compliance identity when the account
// predates vendor_people linkage (for example, a shared gate account). This
// does not grant a new role or change the account's active membership.
router.post("/field/me/compliance-profile", async (req, res): Promise<void> => {
  const ctx = await requireFieldOrVendor(req, res);
  if (!ctx) return;

  if (ctx.mode === "field") {
    res.status(200).json({ employeeId: ctx.employee.id });
    return;
  }
  if (ctx.mode !== "vendor") {
    res.status(403).json({
      code: "compliance.vendor_account_required",
      error: "compliance_vendor_account_required",
      message: "A vendor account is required for a compliance card",
    });
    return;
  }

  const [alreadyLinked] = await db
    .select({ id: vendorPeopleTable.id })
    .from(vendorPeopleTable)
    .where(and(
      eq(vendorPeopleTable.userId, ctx.session.userId),
      eq(vendorPeopleTable.vendorId, ctx.vendorId),
      eq(vendorPeopleTable.isActive, true),
      isNull(vendorPeopleTable.deletedAt),
    ))
    .limit(1);
  if (alreadyLinked) {
    res.status(200).json({ employeeId: alreadyLinked.id });
    return;
  }

  const [account] = await db
    .select({
      username: usersTable.username,
      email: usersTable.email,
      displayName: usersTable.displayName,
    })
    .from(usersTable)
    .where(eq(usersTable.id, ctx.session.userId))
    .limit(1);
  if (!account) {
    res.status(404).json({
      code: "compliance.account_not_found",
      error: "compliance_account_not_found",
      message: "Account not found",
    });
    return;
  }

  const email = (account.email ?? account.username).trim().toLowerCase();
  const displayName = (account.displayName || ctx.session.displayName || email).trim();
  const nameParts = displayName.split(/\s+/).filter(Boolean);
  const firstName = nameParts.shift() || "Gate";
  const lastName = nameParts.join(" ");

  const result = await db.transaction(async (tx) => {
    // Serialize creation for this login. A deleted person still owns the
    // globally unique user_id; opening a card must not recreate or restore it.
    await tx.select({ id: usersTable.id }).from(usersTable)
      .where(eq(usersTable.id, ctx.session.userId)).for("update");
    const [linked] = await tx.select({
      id: vendorPeopleTable.id,
      vendorId: vendorPeopleTable.vendorId,
      isActive: vendorPeopleTable.isActive,
      deletedAt: vendorPeopleTable.deletedAt,
    }).from(vendorPeopleTable)
      .where(eq(vendorPeopleTable.userId, ctx.session.userId))
      .limit(1).for("update");
    if (linked) {
      if (linked.vendorId !== ctx.vendorId) {
        return { status: 409, message: "This login already has a staff profile in another company. Switch to that company to open its Compliance Card." };
      }
      if (linked.deletedAt || !linked.isActive) {
        return { status: 409, message: "Your staff profile is inactive or removed. An administrator must restore it before you can open a Compliance Card." };
      }
      return { status: 200, employeeId: linked.id };
    }

    const [unlinkedMatch] = await tx
      .select({ id: vendorPeopleTable.id })
      .from(vendorPeopleTable)
      .where(and(
        eq(vendorPeopleTable.vendorId, ctx.vendorId),
        sql`lower(${vendorPeopleTable.email}) = ${email}`,
        isNull(vendorPeopleTable.userId),
        eq(vendorPeopleTable.isActive, true),
        isNull(vendorPeopleTable.deletedAt),
      ))
      .limit(1).for("update");

    if (unlinkedMatch) {
      await tx
        .update(vendorPeopleTable)
        .set({ userId: ctx.session.userId })
        .where(eq(vendorPeopleTable.id, unlinkedMatch.id));
      return { status: 200, employeeId: unlinkedMatch.id };
    }

    const [created] = await tx
      .insert(vendorPeopleTable)
      .values({
        vendorId: ctx.vendorId,
        vendorRole: ctx.session.vendorRole ?? "field",
        roles: [],
        firstName,
        lastName,
        email,
        userId: ctx.session.userId,
      })
      .returning({ id: vendorPeopleTable.id });
    return { status: 201, employeeId: created.id };
  });

  if (result.message) {
    res.status(result.status).json({
      code: "vendor.staff_profile_link_failed",
      error: "compliance_profile_unavailable",
      message: result.message,
    });
    return;
  }
  res.status(result.status).json({ employeeId: result.employeeId });
});

// ── PATCH /api/field/me — update current field employee profile ──
router.patch("/field/me", async (req, res): Promise<void> => {
  const viewer = await requireFieldOrVendor(req, res);
  if (!viewer) return;
  const employee = viewer.mode === "field" ? viewer.employee : viewer.mode === "vendor" ? (await db.select().from(vendorPeopleTable).where(and(eq(vendorPeopleTable.userId, viewer.session.userId), eq(vendorPeopleTable.vendorId, viewer.vendorId), eq(vendorPeopleTable.isActive, true), isNull(vendorPeopleTable.deletedAt))).limit(1))[0] : null;
  const ctx = {session: viewer.session, employee};
  const body = (req.body ?? {}) as {
    profilePhotoPath?: string | null;
    firstName?: string;
    lastName?: string;
    email?: string;
    jobTitle?: string | null;
    phone?: string | null;
    pecExpirationDate?: string | null;
  };

  const updates: Record<string, unknown> = {};
  let normalizedEmail: string | undefined;
  if ("profilePhotoPath" in body) {
    const path = body.profilePhotoPath ?? null;
    updates.profilePhotoPath = path;
    // Keep photoUrl in sync so legacy clients and web onboarding URLs
    // cannot mask a newer mobile upload on reload.
    updates.photoUrl = path ? storageApiPathFromObjectPath(path) : null;
  }
  if (typeof body.firstName === "string") {
    const v = body.firstName.trim();
    if (!v) {
      res.status(400).json({
        code: "field.first_name_required",
        error: "field_first_name_required",
        message: "First name is required",
      });
      return;
    }
    updates.firstName = v;
  }
  if (typeof body.lastName === "string") updates.lastName = body.lastName.trim();
  if (typeof body.email === "string") {
    normalizedEmail = body.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      res.status(400).json({
        code: "field.invalid_email",
        error: "field_invalid_email",
        message: "Enter a valid email address",
      });
      return;
    }
    const [conflict] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(and(
        eq(usersTable.username, normalizedEmail),
        ne(usersTable.id, ctx.session.userId),
      ));
    if (conflict) {
      res.status(409).json({
        code: "field.email_in_use",
        error: "field_email_in_use",
        message: "That email is already in use",
      });
      return;
    }
    updates.email = normalizedEmail;
  }
  if ("jobTitle" in body) {
    const v = body.jobTitle == null ? null : String(body.jobTitle).trim() || null;
    updates.jobTitle = v;
  }
  if ("phone" in body) {
    const v = body.phone == null ? null : String(body.phone).trim() || null;
    updates.phone = v;
  }
  if ("pecExpirationDate" in body) {
    const raw = body.pecExpirationDate;
    if (raw == null || raw === "") {
      updates.pecExpirationDate = null;
      updates.pecCertification = false;
    } else {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(raw))) {
        res.status(400).json({
          code: "field.invalid_pec_date",
          error: "field_invalid_pec_date",
          message: "PEC expiration date must be YYYY-MM-DD",
        });
        return;
      }
      updates.pecExpirationDate = String(raw);
      updates.pecCertification = true;
    }
  }

  if (!ctx.employee) {
    const [account] = await db.select({displayName: usersTable.displayName, email: usersTable.email, profilePhotoPath: usersTable.profilePhotoPath}).from(usersTable).where(eq(usersTable.id, ctx.session.userId));
    if (!account) {res.status(404).json({error:"account_not_found"});return;}
    if (updates.jobTitle || updates.phone || updates.pecExpirationDate) {res.status(400).json({error:"employee_profile_required",message:"Create your company compliance profile before editing employee details."});return;}
    const displayName = (typeof updates.firstName === "string" || typeof updates.lastName === "string") ? [updates.firstName ?? account.displayName, updates.lastName ?? ""].join(" ").trim() : account.displayName;
    await db.update(usersTable).set({displayName,...("profilePhotoPath" in updates ? {profilePhotoPath: updates.profilePhotoPath as string | null} : {}),...(normalizedEmail ? {username:normalizedEmail,email:normalizedEmail}: {})}).where(eq(usersTable.id,ctx.session.userId));
    const profilePhotoPath = "profilePhotoPath" in updates ? updates.profilePhotoPath as string | null : account.profilePhotoPath;
    res.json({firstName:displayName,lastName:"",email:normalizedEmail ?? account.email ?? "",jobTitle:null,phone:null,profilePhotoPath:profilePhotoPath ?? null,photoUrl:profilePhotoPath ? storageApiPathFromObjectPath(profilePhotoPath) : null});return;
  }
  const linkedEmployee = ctx.employee;
  const employeeId = linkedEmployee.id;
  if ("jobTitle" in updates) {
    const [current] = await db.select({ vendorId: vendorPeopleTable.vendorId, jobTitle: vendorPeopleTable.jobTitle, roles: vendorPeopleTable.roles })
      .from(vendorPeopleTable).where(eq(vendorPeopleTable.id, employeeId));
    if (current && (current.jobTitle ?? null) === updates.jobTitle) {
      // Profile forms resend every field; an unchanged title is not an edit.
      delete updates.jobTitle;
    } else if (current && !(await isVendorOfficeStaff(ctx.session, current.vendorId)) &&
        await grantsNewPositionAccess(current.vendorId, current, { jobTitle: updates.jobTitle as string | null, roles: current.roles })) {
      res.status(403).json({
        code: "field.job_title_office_required",
        error: "field_job_title_office_required",
        message: "Only company office staff can assign this job title because it grants additional access",
      });
      return;
    }
  }
  if (Object.keys(updates).length > 0) {
    await db.transaction(async (tx) => {
      await tx
        .update(vendorPeopleTable)
        .set(updates)
        .where(eq(vendorPeopleTable.id, employeeId));

      const userUpdates: Record<string, unknown> = {};
      if ("firstName" in updates || "lastName" in updates) {
        const newFirst = (updates.firstName as string) ?? linkedEmployee.firstName;
        const newLast = (updates.lastName as string) ?? linkedEmployee.lastName;
        const display = `${newFirst} ${newLast}`.trim();
        if (display) userUpdates.displayName = display;
      }
      if (normalizedEmail) {
        userUpdates.username = normalizedEmail;
        userUpdates.email = normalizedEmail;
      }
      if (Object.keys(userUpdates).length > 0) {
        await tx
          .update(usersTable)
          .set(userUpdates)
          .where(eq(usersTable.id, ctx.session.userId));
      }
    });
    await markEmployeeProfilePendingReview(employeeId);
  }

  const [extra] = await db
    .select({
      profilePhotoPath: vendorPeopleTable.profilePhotoPath,
      photoUrl: vendorPeopleTable.photoUrl,
      jobTitle: vendorPeopleTable.jobTitle,
      phone: vendorPeopleTable.phone,
      email: vendorPeopleTable.email,
      firstName: vendorPeopleTable.firstName,
      lastName: vendorPeopleTable.lastName,
      pecExpirationDate: vendorPeopleTable.pecExpirationDate,
      pecCertification: vendorPeopleTable.pecCertification,
    })
    .from(vendorPeopleTable)
    .where(eq(vendorPeopleTable.id, employeeId));
  const row = extra ?? {};
  res.json({
    ...row,
    photoUrl: resolveVendorPersonPhotoUrl(row.profilePhotoPath, row.photoUrl),
  });
});

// ── POST /api/field/me/password — change current field employee password ──
router.post("/field/me/password", async (req, res): Promise<void> => {
  const ctx = await requireFieldOrVendor(req, res);
  if (!ctx) return;
  const { currentPassword, newPassword } = (req.body ?? {}) as {
    currentPassword?: string;
    newPassword?: string;
  };
  if (!currentPassword || !newPassword) {
    res.status(400).json({
      code: "field.password_required",
      error: "field_password_required",
      message: "Current and new password are required",
    });
    return;
  }
  if (newPassword.length < 8) {
    res.status(400).json({
      code: "field.password_too_short",
      error: "field_password_too_short",
      message: "New password must be at least 8 characters",
    });
    return;
  }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, ctx.session.userId));
  if (!user) {
    res.status(404).json({
      code: "field.user_not_found",
      error: "field_user_not_found",
      message: "User not found",
    });
    return;
  }
  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) {
    res.status(401).json({
      code: "field.current_password_incorrect",
      error: "field_current_password_incorrect",
      message: "Current password is incorrect",
    });
    return;
  }
  const passwordHash = bcrypt.hashSync(newPassword, 10);
  await db.update(usersTable).set({ passwordHash }).where(eq(usersTable.id, ctx.session.userId));
  res.status(204).send();
});

// ── GET /api/field/history — closed/past tickets for the current field employee ──
router.get("/field/history", async (req, res): Promise<void> => {
  // Task #761: same per-session cap that protects /api/tickets and
  // /api/tickets/:id (Task #675/#687). The mobile History tab and a
  // misbehaving client share this budget so a runaway poll loop on
  // the field endpoints can't outrun the office-app guard rail.
  // Enforced before requireFieldUser so abusive unauthenticated
  // traffic still counts against the IP-keyed bucket.
  const earlySession = getSession(req);
  if (!await enforceTicketsRateLimit(req, res, earlySession)) return;
  const ctx = await requireFieldUser(req, res);
  if (!ctx) return;

  const rows = await db
    .select({
      id: ticketsTable.id,
      status: ticketsTable.status,
      checkInTime: ticketsTable.checkInTime,
      checkOutTime: ticketsTable.checkOutTime,
      siteLocationId: ticketsTable.siteLocationId,
      siteName: siteLocationsTable.name,
      partnerName: partnersTable.name,
      workTypeId: ticketsTable.workTypeId,
      workTypeName: workTypesTable.name,
      createdAt: ticketsTable.createdAt,
      // Task #605: mobile history pill escalates to amber when the
      // ticket has gone untouched for the same 7-day window the web
      // dispatcher view uses, so it needs the same updatedAt the web
      // TicketStatusBadge consumes.
      updatedAt: ticketsTable.updatedAt,
    })
    .from(ticketsTable)
    .leftJoin(siteLocationsTable, eq(ticketsTable.siteLocationId, siteLocationsTable.id))
    .leftJoin(partnersTable, eq(siteLocationsTable.partnerId, partnersTable.id))
    .leftJoin(workTypesTable, eq(ticketsTable.workTypeId, workTypesTable.id))
    .where(and(
      eq(ticketsTable.vendorId, ctx.employee.vendorId),
      eq(ticketsTable.fieldEmployeeId, ctx.employee.id),
      inArray(ticketsTable.status, ["completed", "submitted", "approved", "cancelled"]),
    ))
    .orderBy(desc(ticketsTable.createdAt))
    .limit(100);

  res.json(rows);
});

// ── GET /api/field/sites — sites approved for current vendor ──
router.get("/field/sites", async (req, res): Promise<void> => {
  const ctx = await requireFieldUser(req, res);
  if (!ctx) return;

  const result = await db.execute(sql`
    SELECT DISTINCT s.id, s.name, s.address, s.state, s.site_code AS "siteCode",
           s.partner_id AS "partnerId", p.name AS "partnerName"
    FROM site_work_assignments swa
    INNER JOIN site_locations s ON s.id = swa.site_location_id
    LEFT JOIN partners p ON p.id = s.partner_id
    WHERE swa.vendor_id = ${ctx.employee.vendorId}
    ORDER BY s.name
  `);
  res.json(result.rows);
});

// ── GET /api/field/sites/:siteId/work-types — approved work types for this site ──
router.get("/field/sites/:siteId/work-types", async (req, res): Promise<void> => {
  const ctx = await requireFieldUser(req, res);
  if (!ctx) return;
  const siteId = parseInt(req.params.siteId);
  if (Number.isNaN(siteId)) {
    res.status(400).json({
      code: "field.invalid_site_id",
      error: "field_invalid_site_id",
      message: "Invalid siteId",
    });
    return;
  }

  const rows = await db
    .select({
      id: workTypesTable.id,
      name: workTypesTable.name,
      category: workTypesTable.category,
    })
    .from(siteWorkAssignmentsTable)
    .innerJoin(workTypesTable, eq(siteWorkAssignmentsTable.workTypeId, workTypesTable.id))
    .where(and(
      eq(siteWorkAssignmentsTable.vendorId, ctx.employee.vendorId),
      eq(siteWorkAssignmentsTable.siteLocationId, siteId),
    ))
    .orderBy(workTypesTable.name);

  res.json(rows);
});

/** Active ticket_crew display names keyed by ticket id. */
async function crewNamesByTicketIds(
  ticketIds: number[],
): Promise<Map<number, Array<{ name: string; userId: number | null }>>> {
  if (ticketIds.length === 0) return new Map();
  const crewRows = await db
    .select({
      ticketId: ticketCrewTable.ticketId,
      userId: vendorPeopleTable.userId,
      firstName: vendorPeopleTable.firstName,
      lastName: vendorPeopleTable.lastName,
    })
    .from(ticketCrewTable)
    .innerJoin(vendorPeopleTable, eq(ticketCrewTable.employeeId, vendorPeopleTable.id))
    .where(and(
      inArray(ticketCrewTable.ticketId, ticketIds),
      isNull(ticketCrewTable.removedAt),
    ));
  const map = new Map<number, Array<{ name: string; userId: number | null }>>();
  for (const row of crewRows) {
    const name = `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim();
    if (!name) continue;
    const list = map.get(row.ticketId) ?? [];
    list.push({ name, userId: row.userId });
    map.set(row.ticketId, list);
  }
  return map;
}

function orderCrewNamesForemanFirst(
  crew: Array<{ name: string; userId: number | null }>,
  foremanUserId: number | null | undefined,
): string[] {
  const foremanId = foremanUserId ?? null;
  return [...crew]
    .sort((a, b) => {
      const aForeman = foremanId != null && a.userId === foremanId;
      const bForeman = foremanId != null && b.userId === foremanId;
      if (aForeman !== bForeman) return aForeman ? -1 : 1;
      return a.name.localeCompare(b.name);
    })
    .map((c) => c.name);
}

function attachOpenTicketCrewNames<T extends { id: number; foremanUserId?: number | null }>(
  rows: T[],
  crewMap: Map<number, Array<{ name: string; userId: number | null }>>,
): Array<T & { crewNames: string[] }> {
  return rows.map((row) => ({
    ...row,
    crewNames: orderCrewNamesForemanFirst(crewMap.get(row.id) ?? [], row.foremanUserId),
  }));
}

// ── GET /api/field/open-tickets — ticket list for this viewer ──
//
// Role-specific mobile home lists:
//   * field_employee → own tickets (foreman may widen with ?vendorWide=1)
//   * vendor / partner / admin → all non-completed tickets plus completed
//     within MOBILE_OFFICE_COMPLETED_RETENTION_DAYS (30) for audit/review
router.get("/field/open-tickets", async (req, res): Promise<void> => {
  // Task #761: share the per-session tickets rate-limit budget so a
  // runaway client can't hammer the field-specific list endpoint and
  // dodge the cap that already protects /api/tickets.
  const earlySession = getSession(req);
  if (!await enforceTicketsRateLimit(req, res, earlySession)) return;
  const ctx = await requireFieldOrVendor(req, res);
  if (!ctx) return;

  const isForemanSession =
    ctx.session.vendorRole === "foreman" || ctx.session.vendorRole === "both";
  const vendorWide =
    (req.query.vendorWide === "1" || req.query.vendorWide === "true") &&
    isForemanSession;
  const statusFilter =
    ctx.mode === "partner" || ctx.mode === "vendor" || ctx.mode === "admin"
      ? mobileOfficeTicketVisibilityCondition()
      : inArray(
          ticketsTable.status,
          [...OPEN_BROAD_STATUSES],
        );
  const conditions: ReturnType<typeof eq>[] = [statusFilter];
  if (ctx.mode === "field" || ctx.mode === "vendor") {
    conditions.push(eq(ticketsTable.vendorId, ctx.vendorId));
  } else if (ctx.mode === "partner") {
    conditions.push(eq(siteLocationsTable.partnerId, ctx.partnerId));
  }
  if (ctx.mode === "field" && !vendorWide) {
    if (isForemanSession) {
      const crewRows = await db
        .select({ ticketId: ticketCrewTable.ticketId })
        .from(ticketCrewTable)
        .where(and(
          eq(ticketCrewTable.employeeId, ctx.employee.id),
          isNull(ticketCrewTable.removedAt),
        ));
      const crewTicketIds = crewRows.map((row) => row.ticketId);
      conditions.push(or(
        eq(ticketsTable.fieldEmployeeId, ctx.employee.id),
        eq(ticketsTable.foremanUserId, ctx.session.userId),
        crewTicketIds.length > 0
          ? inArray(ticketsTable.id, crewTicketIds)
          : sql`false`,
      )!);
    } else {
      conditions.push(eq(ticketsTable.fieldEmployeeId, ctx.employee.id));
    }
  }

  if (req.query.assignedToMe === "1" && ctx.mode !== "field") {
    // My Work is personal even when this viewer can inspect the company's tickets.
    conditions.push(sql`(${ticketsTable.foremanUserId}=${ctx.session.userId} or exists (select 1 from vendor_people vp where vp.id=${ticketsTable.fieldEmployeeId} and vp.user_id=${ctx.session.userId}) or exists (select 1 from ticket_crew tc join vendor_people vp on vp.id=tc.employee_id where tc.ticket_id=${ticketsTable.id} and tc.removed_at is null and vp.user_id=${ctx.session.userId}))`);
  }

  const rows = await db
    .select({
      id: ticketsTable.id,
      status: ticketsTable.status,
      checkInTime: ticketsTable.checkInTime,
      siteLocationId: ticketsTable.siteLocationId,
      siteName: siteLocationsTable.name,
      partnerName: partnersTable.name,
      vendorName: vendorsTable.name,
      workTypeId: ticketsTable.workTypeId,
      workTypeName: workTypesTable.name,
      fieldEmployeeId: ticketsTable.fieldEmployeeId,
      foremanUserId: ticketsTable.foremanUserId,
      fieldEmployeeFirstName: vendorPeopleTable.firstName,
      fieldEmployeeLastName: vendorPeopleTable.lastName,
      assignedAt: sql<string | null>`coalesce((select max(n.created_at) from notifications n where n.user_id=${ctx.session.userId} and n.type='ticket_assigned' and n.link=('/tickets/' || ${ticketsTable.id}::text)), (select max(tc.added_at) from ticket_crew tc join vendor_people vp on vp.id=tc.employee_id where tc.ticket_id=${ticketsTable.id} and vp.user_id=${ctx.session.userId} and tc.removed_at is null), ${ticketsTable.createdAt})`,
      createdAt: ticketsTable.createdAt,
      scheduledStartAt: ticketsTable.scheduledStartAt,
      // Task #605: mobile open-tickets pill mirrors the web 7-day
      // inactivity escalation, which keys off updatedAt.
      updatedAt: ticketsTable.updatedAt,
      // Task #51 — unread comment badge. Counts ticket-thread comments
      // this viewer hasn't seen yet (excluding their own and deleted).
      // Drops back to 0 the next time the list re-fetches after the
      // detail screen runs `markAllSeen` on its comments thread.
      unreadCommentCount: unreadTicketCommentCountSql(
        sql`${ticketsTable.id}`,
        ctx.session.userId,
      ),
    })
    .from(ticketsTable)
    .leftJoin(siteLocationsTable, eq(ticketsTable.siteLocationId, siteLocationsTable.id))
    .leftJoin(partnersTable, eq(siteLocationsTable.partnerId, partnersTable.id))
    .leftJoin(vendorsTable, eq(ticketsTable.vendorId, vendorsTable.id))
    .leftJoin(workTypesTable, eq(ticketsTable.workTypeId, workTypesTable.id))
    .leftJoin(vendorPeopleTable, eq(ticketsTable.fieldEmployeeId, vendorPeopleTable.id))
    .where(and(...conditions))
    .orderBy(desc(ticketsTable.createdAt));

  const crewMap = await crewNamesByTicketIds(rows.map((r) => r.id));
  res.json(attachOpenTicketCrewNames(rows, crewMap));
});

// ── GET /api/field/open-tickets/:id — single open-ticket row for this field employee ──
//
// Task #668 — companion to GET /api/field/open-tickets that returns the
// same denormalized row shape (siteName/partnerName/workTypeName joins,
// status, createdAt, etc.) for one ticket. The mobile open-tickets list
// uses this for the surgical per-row refresh on a foreground
// `ticket_unblocked` push so a single ticket transition no longer
// triggers a full /api/field/open-tickets refetch on a slow link.
//
// Visibility rules mirror the list endpoint exactly:
//   * field_employee → scoped to (this employee's vendor, this employee's id)
//   * vendor (admin)  → scoped to vendorId only (any employee on that vendor)
//   * partner / vendor / admin office viewers → same list visibility as
//       GET /field/open-tickets (all non-completed + recent completed)
//   * field_employee → scoped + narrow/broad open statuses
// A ticket that fails either check responds 404 so the client knows the
// row should be dropped from local state (e.g. the office reassigned
// the ticket to a different field employee, or the worker closed it
// in another tab).
router.get("/field/open-tickets/:id", async (req, res): Promise<void> => {
  // Task #761: same per-session cap as the list endpoint and
  // /api/tickets/:id, so the surgical per-row refresh path can't be
  // looped to bypass the tickets-detail budget.
  const earlySession = getSession(req);
  if (!await enforceTicketsRateLimit(req, res, earlySession)) return;
  const ctx = await requireFieldOrVendor(req, res);
  if (!ctx) return;

  const ticketId = Number(req.params.id);
  if (!Number.isInteger(ticketId) || ticketId < 1) {
    res.status(400).json({
      code: "field.invalid_ticket_id",
      error: "field_invalid_ticket_id",
      message: "invalid ticket id",
    });
    return;
  }

  const statusFilter =
    ctx.mode === "partner" || ctx.mode === "vendor" || ctx.mode === "admin"
      ? mobileOfficeTicketVisibilityCondition()
      : inArray(ticketsTable.status, [...OPEN_BROAD_STATUSES]);
  const conditions: ReturnType<typeof eq>[] = [
    eq(ticketsTable.id, ticketId),
    statusFilter,
  ];
  if (ctx.mode === "field" || ctx.mode === "vendor") {
    conditions.push(eq(ticketsTable.vendorId, ctx.vendorId));
  } else if (ctx.mode === "partner") {
    conditions.push(eq(siteLocationsTable.partnerId, ctx.partnerId));
  }
  if (ctx.mode === "field") {
    conditions.push(eq(ticketsTable.fieldEmployeeId, ctx.employee.id));
  }

  const [row] = await db
    .select({
      id: ticketsTable.id,
      status: ticketsTable.status,
      checkInTime: ticketsTable.checkInTime,
      siteLocationId: ticketsTable.siteLocationId,
      siteName: siteLocationsTable.name,
      partnerName: partnersTable.name,
      vendorName: vendorsTable.name,
      workTypeId: ticketsTable.workTypeId,
      workTypeName: workTypesTable.name,
      fieldEmployeeId: ticketsTable.fieldEmployeeId,
      foremanUserId: ticketsTable.foremanUserId,
      fieldEmployeeFirstName: vendorPeopleTable.firstName,
      fieldEmployeeLastName: vendorPeopleTable.lastName,
      createdAt: ticketsTable.createdAt,
      scheduledStartAt: ticketsTable.scheduledStartAt,
      // Task #605: matches the list endpoint so the surgical per-row
      // refresh keeps the inactivity-escalated pill color correct.
      updatedAt: ticketsTable.updatedAt,
      // Task #51 — must mirror the list endpoint so the surgical
      // per-row refresh keeps the unread-comment badge in sync.
      unreadCommentCount: unreadTicketCommentCountSql(
        sql`${ticketsTable.id}`,
        ctx.session.userId,
      ),
    })
    .from(ticketsTable)
    .leftJoin(siteLocationsTable, eq(ticketsTable.siteLocationId, siteLocationsTable.id))
    .leftJoin(partnersTable, eq(siteLocationsTable.partnerId, partnersTable.id))
    .leftJoin(vendorsTable, eq(ticketsTable.vendorId, vendorsTable.id))
    .leftJoin(workTypesTable, eq(ticketsTable.workTypeId, workTypesTable.id))
    .leftJoin(vendorPeopleTable, eq(ticketsTable.fieldEmployeeId, vendorPeopleTable.id))
    .where(and(...conditions));

  if (!row) {
    res.status(404).json({
      code: "field.ticket_not_found",
      error: "field_ticket_not_found",
      message: "ticket not found",
    });
    return;
  }

  const crewMap = await crewNamesByTicketIds([row.id]);
  res.json(attachOpenTicketCrewNames([row], crewMap)[0]);
});

// ── GET /api/field/foremen — vendor people on this vendor who can be foremen ──
//
// Task #498: backs the "suggested foreman = self (overridable)" picker
// on the mobile new-ticket / adjacent-ticket form. Field-employee users
// don't have access to the vendor-side `/api/field-employees` listing
// (admin/vendor role only), so we expose a narrow, field-scoped read
// here that lists exactly the vendor_people in the current employee's
// vendor whose vendor_role is `foreman` or `both`. The shape is
// intentionally minimal — `userId` is the value the new-ticket form
// forwards as `foremanUserId` on POST /api/field/tickets, and
// `firstName` / `lastName` give the picker a label. Inactive or
// soft-deleted rows are excluded so the picker can't suggest someone
// who no longer works there.
router.get("/field/foremen", async (req, res): Promise<void> => {
  const ctx = await requireFieldUser(req, res);
  if (!ctx) return;
  const rows = await db
    .select({
      vendorPersonId: vendorPeopleTable.id,
      userId: vendorPeopleTable.userId,
      firstName: vendorPeopleTable.firstName,
      lastName: vendorPeopleTable.lastName,
    })
    .from(vendorPeopleTable)
    .where(and(
      eq(vendorPeopleTable.vendorId, ctx.employee.vendorId),
      eq(vendorPeopleTable.isActive, true),
      isNull(vendorPeopleTable.deletedAt),
      inArray(vendorPeopleTable.vendorRole, ["foreman", "both"]),
      isNotNull(vendorPeopleTable.userId),
    ))
    .orderBy(vendorPeopleTable.firstName, vendorPeopleTable.lastName);
  res.json(rows);
});

// ── POST /api/field/tickets — create ticket + auto check-in ──
router.get("/field/ticket-operations/:operationId", async (req,res):Promise<void>=>{
  const ctx=await requireFieldUser(req,res);
  if(!ctx)return;
  const operationId=String(req.params.operationId);
  if(!z.uuid().safeParse(operationId).success){res.status(400).json({code:"field_ticket.operation_invalid"});return;}
  try {
    const receipt=await db.transaction(tx=>readFieldTicketCreate<{id:number}>(tx,{userId:ctx.session.userId,role:ctx.session.role,vendorId:ctx.employee.vendorId},operationId));
    if(!receipt){res.status(404).json({code:"field_ticket.operation_not_found"});return;}
    res.json({ticketId:receipt.id,status:"applied"});
  } catch(error) {
    if(error instanceof FieldTicketOperationConflict){res.status(409).json({code:"field_ticket.operation_conflict"});return;}
    throw error;
  }
});
router.post("/field/tickets", async (req, res): Promise<void> => {
  try {
  const ctx = await requireFieldUser(req, res);
  if (!ctx) return;
  const operationId = req.get("X-Field-Operation-Id");
  if (operationId && !z.uuid().safeParse(operationId).success) {
    res.status(400).json({code:"field_ticket.operation_invalid",message:"Invalid job operation"}); return;
  }
  const actor = {userId:ctx.session.userId,role:ctx.session.role,vendorId:ctx.employee.vendorId};
  const fingerprint = fieldTicketFingerprint(actor, req.body);
  const {
    siteLocationId,
    fieldEmployeeId: assignedEmployeeId,
    workTypeId,
    latitude,
    longitude,
    description,
    initialState,
    adjacent,
    foremanUserId: rawForemanUserId,
    startingMileage: rawStartingMileage,
  } = req.body ?? {};

  const assigning = assignedEmployeeId != null;
  let targetEmployeeId = ctx.employee.id;
  if (assigning) {
    if (!["foreman", "both"].includes(ctx.session.vendorRole ?? "")) {
      res.status(403).json({code:"foreman.required",message:"Foreman access required"}); return;
    }
    if (!Number.isInteger(assignedEmployeeId) || assignedEmployeeId <= 0) {
      res.status(400).json({code:"ticket.employee_invalid",message:"Invalid employee"}); return;
    }
    const [target] = await db.select({id:vendorPeopleTable.id}).from(vendorPeopleTable).where(and(
      eq(vendorPeopleTable.id,assignedEmployeeId),eq(vendorPeopleTable.vendorId,ctx.employee.vendorId),
      eq(vendorPeopleTable.isActive,true),isNull(vendorPeopleTable.deletedAt),
      inArray(vendorPeopleTable.vendorRole,["field","foreman","both"])
    ));
    if (!target) {res.status(400).json({code:"ticket.employee_vendor_mismatch",message:"Employee must be active in this company"});return;}
    targetEmployeeId=target.id;
  }

  // T004: field self-create may include the starting odometer. The
  // mobile new-ticket form prompts for it whenever `initialState ===
  // 'pending_arrival'` (the en-route lifecycle starts implicitly with
  // ticket creation in that path) so the value is captured at the same
  // moment as a stand-alone /en-route press would capture it.
  let startingMileage: string | null = null;
  if (rawStartingMileage != null) {
    const n = Number(rawStartingMileage);
    if (!Number.isFinite(n) || n < 0) {
      res.status(400).json({
        code: "field_ticket.starting_mileage_invalid",
        error: "starting_mileage_invalid",
        message: "Starting mileage must be a non-negative number",
      });
      return;
    }
    startingMileage = (Math.round(n * 10) / 10).toFixed(1);
  }
  if (!siteLocationId || !workTypeId) {
    res.status(400).json({
      code: "field.site_and_work_type_required",
      error: "field_site_and_work_type_required",
      message: "siteLocationId and workTypeId are required",
    });
    return;
  }

  // Look up site first so we can both (a) emit a structured
  // `site_not_found` code if the row is missing and (b) reuse the
  // coordinates for the geofence check below. Mirrors the office
  // POST /tickets path (Task #517) so the mobile new-ticket form can
  // surface the validation inline next to the offending picker via the
  // shared `errors.<code>` lookup in artifacts/vndrly-mobile/lib/apiErrors.ts.
  const [site] = await db
    .select({
      latitude: siteLocationsTable.latitude,
      longitude: siteLocationsTable.longitude,
      siteRadiusMeters: siteLocationsTable.siteRadiusMeters,
    })
    .from(siteLocationsTable)
    .where(eq(siteLocationsTable.id, siteLocationId));
  if (!site) {
    res.status(400).json({
      code: "field_ticket.site_not_found",
      error: "site_not_found",
      message: "Site not found.",
    });
    return;
  }

  const { assertSiteActiveForWork } = await import("../lib/safety-site-gate");
  const inactiveMsg = await assertSiteActiveForWork(Number(siteLocationId));
  if (inactiveMsg) {
    res.status(409).json({
      code: "safety.site_inactive",
      error: "site_inactive",
      message: inactiveMsg,
    });
    return;
  }

  // Task #528: split the legacy single 403 ("Not approved for this
  // site & work type") into structured codes so the mobile new-ticket
  // screen can surface the validation inline on the right picker.
  //
  // The happy path stays a single (vendor, site, work_type) query. On
  // miss we narrow the diagnosis with one extra read:
  //   * vendor has no assignment at this site at all → emit
  //     `site_vendor_mismatch` (400). Site picker is wrong.
  //   * vendor IS at the site but not for this work type → emit
  //     `work_type_not_allowed` (400). Work-type picker is wrong.
  // These two 400 codes fully replace the legacy 403 — the new mobile
  // UI keys off `err.data.error` and never sees a status code.
  const [assignment] = await db
    .select({ id: siteWorkAssignmentsTable.id })
    .from(siteWorkAssignmentsTable)
    .where(and(
      eq(siteWorkAssignmentsTable.vendorId, ctx.employee.vendorId),
      eq(siteWorkAssignmentsTable.siteLocationId, siteLocationId),
      eq(siteWorkAssignmentsTable.workTypeId, workTypeId),
    ));
  if (!assignment) {
    const [vendorAssignment] = await db
      .select({ id: siteWorkAssignmentsTable.id })
      .from(siteWorkAssignmentsTable)
      .where(and(
        eq(siteWorkAssignmentsTable.vendorId, ctx.employee.vendorId),
        eq(siteWorkAssignmentsTable.siteLocationId, siteLocationId),
      ));
    if (!vendorAssignment) {
      res.status(400).json({
        code: "field_ticket.site_vendor_mismatch",
        error: "site_vendor_mismatch",
        message: "Vendor is not assigned to work at this site.",
      });
      return;
    }
    // (vendor, site) row exists but the (vendor, site, work_type) row
    // doesn't — it's the work type, not the site, that the vendor isn't
    // approved for.
    res.status(400).json({
      code: "field_ticket.work_type_not_allowed",
      error: "work_type_not_allowed",
      message: "Vendor is not approved for this work type at this site.",
    });
    return;
  }

  const DEFAULT_RADIUS = 150;
  const hasCoords = typeof latitude === "number" && typeof longitude === "number";
  let insideGeofence = false;
  if (hasCoords && site) {
    const R = 6371000;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(site.latitude - latitude);
    const dLng = toRad(site.longitude - longitude);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(latitude)) * Math.cos(toRad(site.latitude)) * Math.sin(dLng / 2) ** 2;
    const meters = 2 * R * Math.asin(Math.sqrt(a));
    insideGeofence = meters <= (site.siteRadiusMeters ?? DEFAULT_RADIUS);
  }
  // Demo bypass — see lib/geo.ts. While the bypass window is active treat
  // any submitted coords as inside the geofence so field self-create lands
  // on_site / in_progress regardless of the device's actual location.
  if (hasCoords && isGeofenceBypassActive()) {
    insideGeofence = true;
  }

  const requestedState = initialState === "pending_arrival" ? "pending_arrival" : "on_site";
  // Task #498: an "adjacent" ticket is initiated by a field employee who
  // is already on-site for another ticket on the same location. The
  // crew/site is already coordinated, so we accept the implicit check-in
  // and skip the geofence requirement — drop straight into in_progress
  // regardless of whether device GPS happens to land inside the polygon
  // at the moment of submission.
  const isAdjacent = adjacent === true || adjacent === "1";
  if (isAdjacent && !assigning) {
    const [currentJob] = await db.select({ id: ticketsTable.id }).from(ticketsTable).where(and(
      eq(ticketsTable.vendorId, ctx.employee.vendorId),
      eq(ticketsTable.fieldEmployeeId, ctx.employee.id),
      eq(ticketsTable.siteLocationId, siteLocationId),
      eq(ticketsTable.status, "in_progress"),
      eq(ticketsTable.lifecycleState, "on_site"),
      isNull(ticketsTable.checkOutTime),
    )).limit(1);
    if (!currentJob) {
      res.status(409).json({ code: "field_ticket.adjacent_job_required", error: "adjacent_job_required",
        message: "Resume an active job at this site before adding adjacent work, or start this job with its own arrival." });
      return;
    }
  }
  const shouldCheckIn =
    !assigning && (isAdjacent || (requestedState === "on_site" && insideGeofence));
  const now = new Date();
  const initialStatus = shouldCheckIn ? "in_progress" : "initiated";

  // Task #498: "suggested foreman = self (overridable)". Default the
  // foreman attribution to the creating field employee so the on-site
  // lead is recorded automatically — but allow the mobile new-ticket
  // form to override with another vendor person who is foreman-eligible
  // (vendor_role IN ('foreman','both')) on the SAME vendor. We silently
  // fall back to self for any invalid override (wrong vendor, missing
  // role, soft-deleted, inactive) so a buggy or malicious client cannot
  // attribute a job to someone who isn't a real foreman on this vendor.
  // /api/field/foremen above lists exactly the eligible options the
  // picker should show.
  let resolvedForemanUserId: number = ctx.session.userId;
  const overrideId =
    typeof rawForemanUserId === "number" && Number.isInteger(rawForemanUserId)
      ? rawForemanUserId
      : null;
  if (overrideId != null && overrideId !== ctx.session.userId) {
    const [foreman] = await db
      .select({ userId: vendorPeopleTable.userId })
      .from(vendorPeopleTable)
      .where(and(
        eq(vendorPeopleTable.userId, overrideId),
        eq(vendorPeopleTable.vendorId, ctx.employee.vendorId),
        eq(vendorPeopleTable.isActive, true),
        isNull(vendorPeopleTable.deletedAt),
        inArray(vendorPeopleTable.vendorRole, ["foreman", "both"]),
      ));
    if (foreman?.userId != null) {
      resolvedForemanUserId = foreman.userId;
    }
  }

  // Field self-create is always vendor_field_self_service per the lifecycle
  // spec — the office-on-behalf paths land in routes/tickets.ts instead.
  const creation = await db.transaction(async (tx) => {
    if (operationId) {
      const prior = await readFieldTicketCreate<typeof ticketsTable.$inferSelect>(tx, actor, operationId, fingerprint);
      if (prior) return {ticket:prior,replayed:true};
    }
    const mapping = await tx.execute(sql`select m.canonical_service_id as id
      from service_mappings m join canonical_services c on c.id=m.canonical_service_id
      where m.subject_type='partner_work_type' and m.subject_id=${Number(workTypeId)}
        and m.status='active' and m.superseded_at is null and c.active=true limit 1`);
    const canonicalServiceId = (mapping.rows[0] as {id:number}|undefined)?.id ?? null;
    if (shouldCheckIn) await assertRequiredWorkClear(tx, ctx.session.userId, {type:"vendor",id:ctx.employee.vendorId});
    const [t] = await tx
      .insert(ticketsTable)
      .values({
        siteLocationId,
        vendorId: ctx.employee.vendorId,
        fieldEmployeeId: targetEmployeeId,
        workTypeId,
        canonicalServiceId,
        status: initialStatus,
        intakeChannel: "vendor_field_self_service",
        lifecycleState: shouldCheckIn ? "on_site" : "pending_arrival",
        description: description || null,
        checkInTime: shouldCheckIn ? now : null,
        arrivedAt: shouldCheckIn ? now : null,
        checkInLatitude: shouldCheckIn ? latitude : null,
        checkInLongitude: shouldCheckIn ? longitude : null,
        startingMileage,
        // Task #498: field self-create defaults foreman to the creator so a
        // freshly opened ticket is immediately attributed to the on-site
        // lead. Spec calls for this to be overridable — see
        // resolvedForemanUserId above for the validated override path.
        foremanUserId: assigning ? null : resolvedForemanUserId,
      })
      .returning();
    await recordTicketTransition({
      tx,
      ticketId: t.id,
      fromStatus: null,
      toStatus: initialStatus,
      actorUserId: ctx.session.userId,
      actorRole: ctx.session.role,
      reason: shouldCheckIn ? "field self-create with auto-check-in" : "field self-create",
    });
  if (shouldCheckIn && hasCoords) {
    await tx.insert(gpsLogsTable).values({
      ticketId: t.id,
      latitude,
      longitude,
      eventType: "check_in",
    });
  }

  // Dual-write a ticket_check_ins session whenever the field self-create
  // path auto-checks-in. Without this row regenerateAutoLaborLines() finds
  // zero sessions on check-out and inserts zero [auto] labor rows, so the
  // vendor's Parts & Labor tab stays empty even after a full work day
  // (root cause of T001 — ticket 136 only had a session because someone
  // later added Joe via the crew flow). hourly_rate_at_time freezes
  // whatever rate vendor_people.hourly_rate is at clock-in so a later
  // people-record edit doesn't retroactively rewrite history.
  if (shouldCheckIn) {
    await tx.insert(ticketCheckInsTable).values({
      ticketId: t.id,
      employeeId: ctx.employee.id,
      checkInAt: now,
      checkInLatitude: hasCoords ? latitude : null,
      checkInLongitude: hasCoords ? longitude : null,
      hourlyRateAtTime: ctx.employee.hourlyRate ?? null,
      source: "auto",
    });
  }

    if (operationId) await saveFieldTicketCreate(tx, actor, operationId, fingerprint, t);
    return {ticket:t,replayed:false};
  });
  const ticket = creation.ticket;

  // In-app + push via notifyUsers (prefs, badge, bell sound).
  if (!creation.replayed) void notifyFieldEmployee(targetEmployeeId, {
    type: "ticket_assigned",
    title: assigning ? "New Ticket Assigned" : "New Tracking Started",
    body: assigning ? `Ticket #${ticket.id} has been assigned to you.` : `Tracking #${String(ticket.id).padStart(4, "0")} is now in progress.`,
    link: `/tickets/${ticket.id}`,
    pushData: { ticketId: ticket.id, type: "ticket_assigned" },
  });

  res.status(201).json(ticket);
  } catch (err) {
    if (err instanceof FieldTicketOperationConflict) {res.status(409).json({code:"field_ticket.operation_conflict",message:err.message});return;}
    if(err instanceof RequiredWorkError) {res.status(409).json({code:err.code,error:err.message,assignments:err.assignments});return;}
    req.log.error({ err }, "POST /field/tickets failed");
    res.status(500).json({
      code: "field_ticket.create_failed",
      error: "internal_error",
      message: "Failed to create ticket",
    });
  }
});

// ── POST /api/field/push-token — register expo push token for current user ──
router.post("/field/push-token", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({
      code: "auth.required",
      error: "login_required",
      message: "Login required",
    });
    return;
  }
  const { token, platform } = req.body ?? {};
  if (req.body?.deviceId != null) {
    try { await bindNativePushToken(session, { token, platform, deviceId: req.body.deviceId }); res.status(204).send(); }
    catch(error) { if(error instanceof NativeOperationError){res.status(error.status).json({code:error.code});return;} if(error instanceof z.ZodError){res.status(400).json({code:"native.push_token_invalid"});return;} throw error; }
    return;
  }
  if (!token || typeof token !== "string") {
    res.status(400).json({
      code: "field.token_required",
      error: "field_token_required",
      message: "token required",
    });
    return;
  }
  await db
    .insert(fieldPushTokensTable)
    .values({ userId: session.userId, expoToken: token, platform: platform ?? null })
    .onConflictDoUpdate({
      target: fieldPushTokensTable.expoToken,
      set: { userId: session.userId, platform: platform ?? null },
    });
  res.status(204).send();
});

// ── DELETE /api/field/push-token — unregister expo push token ──
router.delete("/field/push-token", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({
      code: "auth.required",
      error: "login_required",
      message: "Login required",
    });
    return;
  }
  const { token } = req.body ?? {};
  if (!token) {
    res.status(400).json({
      code: "field.token_required",
      error: "field_token_required",
      message: "token required",
    });
    return;
  }
  await db.delete(fieldPushTokensTable).where(eq(fieldPushTokensTable.expoToken, token));
  res.status(204).send();
});

// ── POST /api/field-employees/:id/login — set or update login credentials ──
router.post("/field-employees/:id/login", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({
      code: "field.admin_or_vendor_login_required",
      error: "field_admin_or_vendor_login_required",
      message: "Login required",
    });
    return;
  }
  const employeeId = parseInt(req.params.id);
  const body = req.body ?? {};
  const portalLoginEnabled = body.portalLoginEnabled;
  const emailRaw = body.email;
  const email = typeof emailRaw === "string" ? emailRaw.trim() : "";
  const passwordRaw = body.password;
  const password = typeof passwordRaw === "string" ? passwordRaw : "";
  const displayName = body.displayName;
  const preferredLanguage = body.preferredLanguage;
  const mustChangePasswordRaw = body.mustChangePassword;
  const mustChangePassword = mustChangePasswordRaw === true;

  const [employee] = await db
    .select()
    .from(vendorPeopleTable)
    .where(and(eq(vendorPeopleTable.id, employeeId), isNull(vendorPeopleTable.deletedAt)));
  if (!employee) {
    res.status(404).json({
      code: "field.employee_not_found",
      error: "field_employee_not_found",
      message: "Employee not found",
    });
    return;
  }

  const auth = await assertCanManageVendorPeople(session, employee.vendorId);
  if (!auth.ok) {
    res.status(auth.status).json({ message: auth.message, code: "field.forbidden" });
    return;
  }

  if (portalLoginEnabled === false) {
    await disableVendorPersonPortalLogin(employeeId, employee);
    res.status(204).send();
    return;
  }

  if (!email) {
    res.status(400).json({
      code: "field.email_required",
      error: "field_email_required",
      message: "email is required",
    });
    return;
  }

  const creating = !employee.userId;
  if (creating && password.length < 8) {
    res.status(400).json({
      code: "field.password_too_short",
      error: "field_password_too_short",
      message: "Password must be at least 8 characters",
    });
    return;
  }
  if (!creating && password.length > 0 && password.length < 8) {
    res.status(400).json({
      code: "field.password_too_short",
      error: "field_password_too_short",
      message: "Password must be at least 8 characters",
    });
    return;
  }
  if (creating && !password) {
    res.status(400).json({
      code: "field.password_required",
      error: "field_password_required",
      message: "password is required when enabling portal login",
    });
    return;
  }

  if (preferredLanguage !== undefined && preferredLanguage !== null && normalizeLanguage(preferredLanguage) === null) {
    res.status(400).json({
      code: "field.invalid_preferred_language",
      error: "field_invalid_preferred_language",
      message: "preferredLanguage must be 'en' or 'es'",
    });
    return;
  }
  const langForInsert = normalizeLanguage(preferredLanguage);
  const langProvided = preferredLanguage !== undefined;
  const expectedUserRole = sessionUserRoleForVendorPerson(employee.vendorRole);
  const finalDisplayName = displayName || `${employee.firstName} ${employee.lastName}`.trim() || email;

  try {
    const result = await db.transaction(async (tx) => {
      if (employee.userId) {
        const [existing] = await tx.select().from(usersTable).where(eq(usersTable.id, employee.userId));
        if (existing && existing.role !== expectedUserRole) {
          throw Object.assign(new Error("Linked login role does not match employee role"), { http: 409 });
        }
        const [conflict] = await tx.select({ id: usersTable.id }).from(usersTable).where(and(eq(usersTable.username, email), ne(usersTable.id, employee.userId)));
        if (conflict) throw Object.assign(new Error("That email is already in use by another login"), { http: 409 });
        const updateValues: Record<string, unknown> = {
          username: email,
          email,
          displayName: finalDisplayName,
          role: expectedUserRole,
          mustChangePassword,
          sessionVersion: sql`${usersTable.sessionVersion} + 1`,
        };
        if (password) updateValues.passwordHash = bcrypt.hashSync(password, 10);
        if (langProvided) updateValues.preferredLanguage = langForInsert;
        await tx
          .update(usersTable)
          .set(updateValues)
          .where(eq(usersTable.id, employee.userId));
        if (usesFieldEmployeeLogin(employee.vendorRole)) {
          await ensureFieldEmployeeMembershipTx(tx, employee.userId, employee.vendorId, employeeId);
        } else {
          await ensureVendorPortalMembershipTx(tx, employee.userId, employee.vendorId, employeeId, employee.vendorRole);
        }
        await tx.update(vendorPeopleTable).set({ email }).where(eq(vendorPeopleTable.id, employeeId));
        return { userId: employee.userId, status: "updated" as const };
      }
      const duplicateLinks = await tx
        .select()
        .from(vendorPeopleTable)
        .where(and(
          eq(vendorPeopleTable.vendorId, employee.vendorId),
          eq(vendorPeopleTable.email, email),
          isNotNull(vendorPeopleTable.userId),
        ));
      const dormantLinks = duplicateLinks.filter((person) =>
        person.id !== employeeId && (!person.isActive || person.deletedAt != null),
      );
      if (dormantLinks.length > 1) {
        throw Object.assign(new Error("Multiple inactive employee records own this login; contact support to reconcile them."), { http: 409 });
      }
      const dormant = dormantLinks[0];
      if (dormant?.userId) {
        const [existing] = await tx.select().from(usersTable).where(eq(usersTable.id, dormant.userId));
        if (!existing) throw Object.assign(new Error("The inactive employee login could not be found."), { http: 409 });
        if (existing.role !== expectedUserRole) {
          throw Object.assign(new Error("Linked login role does not match employee role"), { http: 409 });
        }
        const [conflict] = await tx.select({ id: usersTable.id }).from(usersTable)
          .where(and(eq(usersTable.username, email), ne(usersTable.id, dormant.userId)));
        if (conflict) throw Object.assign(new Error("That email is already in use by another login"), { http: 409 });
        const updateValues: Record<string, unknown> = {
          username: email,
          email,
          displayName: finalDisplayName,
          role: expectedUserRole,
          passwordHash: bcrypt.hashSync(password, 10),
          mustChangePassword,
          sessionVersion: sql`${usersTable.sessionVersion} + 1`,
        };
        if (langProvided) updateValues.preferredLanguage = langForInsert;
        await tx.update(usersTable).set(updateValues).where(eq(usersTable.id, dormant.userId));
        await tx.update(vendorPeopleTable).set({ userId: null }).where(eq(vendorPeopleTable.id, dormant.id));
        await tx.update(vendorPeopleTable).set({ userId: dormant.userId, email }).where(eq(vendorPeopleTable.id, employeeId));
        if (usesFieldEmployeeLogin(employee.vendorRole)) {
          await ensureFieldEmployeeMembershipTx(tx, dormant.userId, employee.vendorId, employeeId);
        } else {
          await ensureVendorPortalMembershipTx(tx, dormant.userId, employee.vendorId, employeeId, employee.vendorRole);
        }
        return { userId: dormant.userId, status: "relinked" as const };
      }
      const [conflict] = await tx.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.username, email));
      if (conflict) throw Object.assign(new Error("That email is already in use by another login"), { http: 409 });
      const [newUser] = await tx
        .insert(usersTable)
        .values({
          username: email,
          email,
          passwordHash: bcrypt.hashSync(password, 10),
          role: expectedUserRole,
          displayName: finalDisplayName,
          preferredLanguage: langForInsert,
          mustChangePassword,
        })
        .returning();
      await tx
        .update(vendorPeopleTable)
        .set({ userId: newUser.id, email })
        .where(eq(vendorPeopleTable.id, employeeId));
      if (usesFieldEmployeeLogin(employee.vendorRole)) {
        await ensureFieldEmployeeMembershipTx(tx, newUser.id, employee.vendorId, employeeId);
      } else {
        await ensureVendorPortalMembershipTx(tx, newUser.id, employee.vendorId, employeeId, employee.vendorRole);
      }
      return { userId: newUser.id, status: "created" as const };
    });
    res.status(result.status === "created" ? 201 : 200).json({ employeeId, userId: result.userId, email, status: result.status, preferredLanguage: langForInsert });
  } catch (err: any) {
    res.status(err.http || 500).json({ message: err.message || "Failed to save credentials" });
  }
});

// ── POST /api/field-employees/bulk-login — five-field staff onboarding ──
router.post("/field-employees/bulk-login", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session || !["admin", "vendor"].includes(session.role)) {
    res.status(401).json({ code: "field.admin_or_vendor_login_required", message: "Admin or vendor login required" });
    return;
  }
  const vendorId = session.vendorId;
  if (!vendorId) {
    res.status(403).json({ code: "field.company_required", message: "Select a company before importing employee logins" });
    return;
  }
  const authorization = await assertCanManageVendorPeople(session, vendorId);
  if (!authorization.ok) { res.status(authorization.status).json({ message: authorization.message }); return; }
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
  if (!rows?.length || rows.length > 500) {
    res.status(400).json({ code: "field.rows_required", message: "Provide between 1 and 500 rows" });
    return;
  }
  const results: Array<{ index: number; firstName?: string; lastName?: string; email?: string; status: "created" | "updated" | "error"; message?: string; preferredLanguage?: "en" | "es" | "pt" }> = [];
  const emails = new Map<string, number>();
  for (const row of rows) if (typeof row?.email === "string") {
    const email = row.email.trim().toLowerCase(); emails.set(email, (emails.get(email) ?? 0) + 1);
  }
  for (let index = 0; index < rows.length; index++) {
    const parsed = bulkEmployeeLoginRowSchema.safeParse(rows[index]);
    if (!parsed.success) { results.push({ index, status: "error", message: parsed.error.issues[0]?.message ?? "Invalid employee row" }); continue; }
    const { firstName, lastName, email, password, language } = parsed.data;
    if ((emails.get(email) ?? 0) > 1) { results.push({ index, email, status: "error", message: "Email appears more than once in this upload" }); continue; }
    try {
      const passwordHash = await bcrypt.hash(password, 10);
      const status = await db.transaction(async tx => {
        const matches = await tx.select().from(vendorPeopleTable).where(and(
          eq(vendorPeopleTable.vendorId, vendorId),
          sql`lower(${vendorPeopleTable.email}) = ${email}`,
          isNull(vendorPeopleTable.deletedAt),
        )).limit(2);
        if (matches.length > 1) throw new Error("Multiple employee profiles use this email; resolve the duplicate before importing");
        let employee = matches[0];
        if (employee && !employee.isActive) throw new Error("This employee is inactive; reactivate the profile before importing");
        const expectedRole = sessionUserRoleForVendorPerson(employee?.vendorRole ?? "field");
        const conflicts = await tx.select({ id: usersTable.id }).from(usersTable).where(
          sql`lower(coalesce(${usersTable.email}, ${usersTable.username})) = ${email}`,
        );
        if (conflicts.some(user => user.id !== employee?.userId)) throw new Error("That email is already in use by another login");
        if (!employee) {
          [employee] = await tx.insert(vendorPeopleTable).values({ vendorId, firstName, lastName, email, vendorRole: "field", preferredLanguage: language }).returning();
        }
        let userId = employee.userId;
        const status = userId ? "updated" as const : "created" as const;
        if (userId) {
          const [existing] = await tx.select().from(usersTable).where(eq(usersTable.id, userId));
          if (!existing || existing.role !== expectedRole) throw new Error("Linked login does not match this employee's account type");
          await tx.update(usersTable).set({ username: email, email, passwordHash, displayName: `${firstName} ${lastName}`, preferredLanguage: language }).where(eq(usersTable.id, userId));
        } else {
          const [user] = await tx.insert(usersTable).values({ username: email, email, passwordHash, displayName: `${firstName} ${lastName}`, role: expectedRole, preferredLanguage: language }).returning();
          userId = user.id;
        }
        await tx.update(vendorPeopleTable).set({ firstName, lastName, email, userId, preferredLanguage: language }).where(eq(vendorPeopleTable.id, employee.id));
        if (usesFieldEmployeeLogin(employee.vendorRole)) await ensureFieldEmployeeMembershipTx(tx, userId, vendorId, employee.id);
        else await ensureVendorPortalMembershipTx(tx, userId, vendorId, employee.id, employee.vendorRole);
        return status;
      });
      results.push({ index, firstName, lastName, email, status, preferredLanguage: language });
    } catch (error) {
      results.push({ index, firstName, lastName, email, status: "error", message: error instanceof Error ? error.message : "Failed to save employee login" });
    }
  }
  const created = results.filter(row => row.status === "created").length;
  const updated = results.filter(row => row.status === "updated").length;
  const errors = results.filter(row => row.status === "error").length;
  res.status(errors === results.length ? 400 : 200).json({ created, updated, errors, results });
});

// ── DELETE /api/field-employees/:id/login — disable credentials ──
router.delete("/field-employees/:id/login", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({
      code: "field.admin_or_vendor_login_required",
      error: "field_admin_or_vendor_login_required",
      message: "Login required",
    });
    return;
  }
  const employeeId = parseInt(req.params.id);
  const [employee] = await db.select().from(vendorPeopleTable).where(and(eq(vendorPeopleTable.id, employeeId), isNull(vendorPeopleTable.deletedAt)));
  if (!employee) {
    res.status(404).json({
      code: "field.employee_not_found",
      error: "field_employee_not_found",
      message: "Employee not found",
    });
    return;
  }
  const auth = await assertCanManageVendorPeople(session, employee.vendorId);
  if (!auth.ok) {
    res.status(auth.status).json({ message: auth.message, code: "field.forbidden" });
    return;
  }
  await disableVendorPersonPortalLogin(employeeId, employee);
  res.status(204).send();
});

// ── GET /api/field-employees/:id/login — get login status ──
router.get("/field-employees/:id/login", async (req, res): Promise<void> => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({
      code: "field.admin_or_vendor_login_required",
      error: "field_admin_or_vendor_login_required",
      message: "Login required",
    });
    return;
  }
  const employeeId = parseInt(req.params.id);
  const [employee] = await db.select().from(vendorPeopleTable).where(and(eq(vendorPeopleTable.id, employeeId), isNull(vendorPeopleTable.deletedAt)));
  if (!employee) {
    res.status(404).json({
      code: "field.employee_not_found",
      error: "field_employee_not_found",
      message: "Employee not found",
    });
    return;
  }
  const auth = await assertCanManageVendorPeople(session, employee.vendorId);
  if (!auth.ok) {
    res.status(auth.status).json({ message: auth.message, code: "field.forbidden" });
    return;
  }
  if (!employee.userId) {
    res.json({ hasLogin: false, portalLoginEnabled: false });
    return;
  }
  const expectedUserRole = sessionUserRoleForVendorPerson(employee.vendorRole);
  const [user] = await db
    .select({
      id: usersTable.id,
      username: usersTable.username,
      role: usersTable.role,
      mustChangePassword: usersTable.mustChangePassword,
    })
    .from(usersTable)
    .where(eq(usersTable.id, employee.userId));
  if (!user || user.role !== expectedUserRole) {
    res.json({ hasLogin: false, portalLoginEnabled: false });
    return;
  }
  res.json({
    hasLogin: true,
    portalLoginEnabled: true,
    email: user.username,
    userId: user.id,
    mustChangePassword: !!user.mustChangePassword,
  });
});

// ── GET /api/field/co-workers — active vendor people for foreman crew tools ──
router.get("/field/co-workers", async (req, res): Promise<void> => {
  const ctx = await requireForemanFieldUser(req, res);
  if (!ctx) return;
  const rows = await db
    .select({
      id: vendorPeopleTable.id,
      userId: vendorPeopleTable.userId,
      firstName: vendorPeopleTable.firstName,
      lastName: vendorPeopleTable.lastName,
      vendorRole: vendorPeopleTable.vendorRole,
      jobTitle: vendorPeopleTable.jobTitle,
    })
    .from(vendorPeopleTable)
    .where(and(
      eq(vendorPeopleTable.vendorId, ctx.employee.vendorId),
      eq(vendorPeopleTable.isActive, true),
      isNull(vendorPeopleTable.deletedAt),
    ))
    .orderBy(vendorPeopleTable.firstName, vendorPeopleTable.lastName);
  res.json(rows);
});

// ── GET /api/field/crew-presets ──
router.get("/field/crew-presets", async (req, res): Promise<void> => {
  const ctx = await requireForemanFieldUser(req, res);
  if (!ctx) return;
  const rows = await db
    .select()
    .from(vendorCrewPresetsTable)
    .where(eq(vendorCrewPresetsTable.vendorId, ctx.employee.vendorId))
    .orderBy(vendorCrewPresetsTable.name);
  res.json(rows.map((row) => ({
    id: row.id,
    name: row.name,
    memberEmployeeIds: parseEmployeeIdList(row.memberEmployeeIds),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  })));
});

// ── POST /api/field/crew-presets ──
router.post("/field/crew-presets", async (req, res): Promise<void> => {
  const ctx = await requireForemanFieldUser(req, res);
  if (!ctx) return;
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  if (!name) {
    res.status(400).json({ code: "validation.required", message: "name required" });
    return;
  }
  const memberEmployeeIds = parseEmployeeIdList(req.body?.memberEmployeeIds);
  if (memberEmployeeIds.length > 0) {
    const valid = await db
      .select({ id: vendorPeopleTable.id })
      .from(vendorPeopleTable)
      .where(and(
        inArray(vendorPeopleTable.id, memberEmployeeIds),
        eq(vendorPeopleTable.vendorId, ctx.employee.vendorId),
        isNull(vendorPeopleTable.deletedAt),
      ));
    if (valid.length !== memberEmployeeIds.length) {
      res.status(400).json({ code: "crew.invalid_members", message: "Invalid crew members" });
      return;
    }
  }
  const now = new Date();
  const [row] = await db
    .insert(vendorCrewPresetsTable)
    .values({
      vendorId: ctx.employee.vendorId,
      name,
      memberEmployeeIds,
      createdByUserId: ctx.session.userId,
      updatedAt: now,
    })
    .returning();
  res.status(201).json({
    id: row.id,
    name: row.name,
    memberEmployeeIds,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
});

// ── PATCH /api/field/crew-presets/:id ──
router.patch("/field/crew-presets/:id", async (req, res): Promise<void> => {
  const ctx = await requireForemanFieldUser(req, res);
  if (!ctx) return;
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ code: "validation.invalid_id", message: "Invalid id" });
    return;
  }
  const [existing] = await db
    .select()
    .from(vendorCrewPresetsTable)
    .where(and(
      eq(vendorCrewPresetsTable.id, id),
      eq(vendorCrewPresetsTable.vendorId, ctx.employee.vendorId),
    ));
  if (!existing) {
    res.status(404).json({ code: "crew_preset.not_found", message: "Not found" });
    return;
  }
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (typeof req.body?.name === "string" && req.body.name.trim()) {
    patch.name = req.body.name.trim();
  }
  if (req.body?.memberEmployeeIds != null) {
    const memberEmployeeIds = parseEmployeeIdList(req.body.memberEmployeeIds);
    if (memberEmployeeIds.length > 0) {
      const valid = await db
        .select({ id: vendorPeopleTable.id })
        .from(vendorPeopleTable)
        .where(and(
          inArray(vendorPeopleTable.id, memberEmployeeIds),
          eq(vendorPeopleTable.vendorId, ctx.employee.vendorId),
          isNull(vendorPeopleTable.deletedAt),
        ));
      if (valid.length !== memberEmployeeIds.length) {
        res.status(400).json({ code: "crew.invalid_members", message: "Invalid crew members" });
        return;
      }
    }
    patch.memberEmployeeIds = memberEmployeeIds;
  }
  const [row] = await db
    .update(vendorCrewPresetsTable)
    .set(patch)
    .where(eq(vendorCrewPresetsTable.id, id))
    .returning();
  res.json({
    id: row.id,
    name: row.name,
    memberEmployeeIds: parseEmployeeIdList(row.memberEmployeeIds),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
});

// ── DELETE /api/field/crew-presets/:id ──
router.delete("/field/crew-presets/:id", async (req, res): Promise<void> => {
  const ctx = await requireForemanFieldUser(req, res);
  if (!ctx) return;
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ code: "validation.invalid_id", message: "Invalid id" });
    return;
  }
  const deleted = await db
    .delete(vendorCrewPresetsTable)
    .where(and(
      eq(vendorCrewPresetsTable.id, id),
      eq(vendorCrewPresetsTable.vendorId, ctx.employee.vendorId),
    ))
    .returning({ id: vendorCrewPresetsTable.id });
  if (deleted.length === 0) {
    res.status(404).json({ code: "crew_preset.not_found", message: "Not found" });
    return;
  }
  res.status(204).end();
});

// ── POST /api/field/batch-schedule-reminders ──
// Notify crews about jobs scheduled on a specific day N days from today.
router.post("/field/batch-schedule-reminders", async (req, res): Promise<void> => {
  const ctx = await requireForemanFieldUser(req, res);
  if (!ctx) return;
  const daysAhead = Number(req.body?.daysAhead);
  if (![1, 2, 3].includes(daysAhead)) {
    res.status(400).json({
      code: "validation.invalid_days_ahead",
      message: "daysAhead must be 1, 2, or 3",
    });
    return;
  }
  const target = new Date();
  target.setDate(target.getDate() + daysAhead);
  const windowStart = startOfLocalDay(target);
  const windowEnd = endOfLocalDay(target);

  const tickets = await db
    .select({
      id: ticketsTable.id,
      scheduledStartAt: ticketsTable.scheduledStartAt,
      workTypeName: workTypesTable.name,
      siteName: siteLocationsTable.name,
      siteAddress: siteLocationsTable.address,
      partnerName: partnersTable.name,
    })
    .from(ticketsTable)
    .leftJoin(workTypesTable, eq(ticketsTable.workTypeId, workTypesTable.id))
    .leftJoin(siteLocationsTable, eq(ticketsTable.siteLocationId, siteLocationsTable.id))
    .leftJoin(partnersTable, eq(siteLocationsTable.partnerId, partnersTable.id))
    .where(and(
      eq(ticketsTable.vendorId, ctx.employee.vendorId),
      eq(ticketsTable.foremanUserId, ctx.session.userId),
      isNotNull(ticketsTable.scheduledStartAt),
      gte(ticketsTable.scheduledStartAt, windowStart),
      lte(ticketsTable.scheduledStartAt, windowEnd),
    ));

  let notifiedUsers = 0;
  let ticketsProcessed = 0;
  for (const ticket of tickets) {
    ticketsProcessed += 1;
    const crew = await db
      .select({ userId: vendorPeopleTable.userId })
      .from(ticketCrewTable)
      .innerJoin(vendorPeopleTable, eq(ticketCrewTable.employeeId, vendorPeopleTable.id))
      .where(and(
        eq(ticketCrewTable.ticketId, ticket.id),
        isNull(ticketCrewTable.removedAt),
        isNotNull(vendorPeopleTable.userId),
      ));
    const userIds = [...new Set(crew.map((c) => c.userId).filter((u): u is number => u != null))];
    if (userIds.length === 0) continue;

    const when = ticket.scheduledStartAt
      ? new Date(ticket.scheduledStartAt).toLocaleString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })
      : "TBD";
    const job = ticket.workTypeName ?? "Job";
    const where = [ticket.partnerName, ticket.siteName].filter(Boolean).join(" — ") || "site";
    const title = `Scheduled in ${daysAhead} day${daysAhead === 1 ? "" : "s"}: ${job}`;
    const body = `${where}\n${when}${ticket.siteAddress ? `\n${ticket.siteAddress}` : ""}`;

    notifiedUsers += await notifyUsers(userIds, {
      type: "schedule_reminder_batch",
      title,
      body,
      link: `/tickets/${ticket.id}`,
      dedupeKey: `schedule-batch:${ticket.id}:${daysAhead}:${windowStart.toISOString().slice(0, 10)}`,
      pushData: { ticketId: ticket.id, type: "schedule_reminder_batch", daysAhead },
    });
  }

  res.json({ ok: true, ticketsProcessed, notifiedUsers, daysAhead });
});

export default router;
