// Resolve org ids on the session before read-only data tools run.
//
// JWT cookies sometimes carry role + activeMembershipId but omit
// partnerId/vendorId until the user picks a context (dual-role
// accounts, freshly switched membership, etc.). Data tools need the
// org ids to scope SQL — without this helper they return
// "No org scope on this session" even though the user is legitimately
// signed in.

import { and, eq } from "drizzle-orm";
import { db, userOrgMembershipsTable } from "@workspace/db";
import type { SessionPayload } from "../lib/session";

function hasDataOrgScope(session: SessionPayload): boolean {
  if (session.role === "admin") return true;
  if (session.role === "partner" && session.partnerId) return true;
  if (session.role === "vendor" && session.vendorId) return true;
  if (session.role === "field_employee" && session.vendorPeopleId) return true;
  return false;
}

/**
 * Fill partnerId / vendorId / vendorPeopleId from the active membership
 * row when the session token omitted them. Returns the input unchanged
 * when scope is already present or cannot be resolved.
 */
export async function resolveDataToolSession(
  session: SessionPayload,
): Promise<SessionPayload> {
  if (hasDataOrgScope(session)) return session;
  if (!session.userId || !session.activeMembershipId) return session;

  const [membership] = await db
    .select({
      orgType: userOrgMembershipsTable.orgType,
      partnerId: userOrgMembershipsTable.partnerId,
      vendorId: userOrgMembershipsTable.vendorId,
      vendorPeopleId: userOrgMembershipsTable.vendorPeopleId,
    })
    .from(userOrgMembershipsTable)
    .where(
      and(
        eq(userOrgMembershipsTable.id, session.activeMembershipId),
        eq(userOrgMembershipsTable.userId, session.userId),
      ),
    )
    .limit(1);

  if (!membership) return session;

  if (session.role === "partner" && membership.orgType === "partner" && membership.partnerId) {
    return { ...session, partnerId: membership.partnerId };
  }
  if (session.role === "vendor" && membership.orgType === "vendor" && membership.vendorId) {
    return {
      ...session,
      vendorId: membership.vendorId,
      vendorPeopleId: membership.vendorPeopleId ?? session.vendorPeopleId ?? null,
    };
  }
  if (
    session.role === "field_employee" &&
    membership.vendorPeopleId != null
  ) {
    return { ...session, vendorPeopleId: membership.vendorPeopleId };
  }

  return session;
}
