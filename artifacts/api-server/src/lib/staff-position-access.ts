import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import type { WorkHubCapability } from "@workspace/api-zod";
import type { SessionPayload } from "./session";

export const STAFF_POSITION_FUNCTIONS = {
  Scheduler: { ticketScheduling: true, capabilities: ["shift.manage", "meeting.host"] },
  "Project Coordinator": { ticketScheduling: false, capabilities: ["task.assign", "meeting.host"] },
  "Inventory Coordinator": { ticketScheduling: false, capabilities: ["asset.create", "asset.manage", "asset.checkout", "asset.verify-issued"] },
  "Warehouse Coordinator": { ticketScheduling: false, capabilities: ["asset.create", "asset.manage", "asset.checkout", "asset.verify-issued"] },
} satisfies Record<string, { ticketScheduling: boolean; capabilities: WorkHubCapability[] }>;

type CatalogEntry = { id: string; label: string; aliases?: string[]; trainingAssessor?:boolean };
export function positionFunctions(positions: readonly string[], catalog: { entries?: CatalogEntry[] } | null = null) {
  const capabilities = new Set<WorkHubCapability>();
  let ticketScheduling = false;
  for (const position of positions) {
    const entry = catalog?.entries?.find(role => role.label === position || role.aliases?.includes(position));
    if(entry?.trainingAssessor)capabilities.add("training.assess");
    const canonical = entry?.id.startsWith("common:") ? entry.id.slice(7) : position;
    const definition = STAFF_POSITION_FUNCTIONS[canonical as keyof typeof STAFF_POSITION_FUNCTIONS];
    if (!definition) continue;
    ticketScheduling ||= definition.ticketScheduling;
    for (const capability of definition.capabilities) capabilities.add(capability);
  }
  return { ticketScheduling, capabilities: [...capabilities] };
}

type Positions = { jobTitle?: string | null; roles?: readonly string[] | null };
const positionNames = ({ jobTitle, roles }: Positions) => [...(jobTitle ? [jobTitle] : []), ...(roles ?? [])];

/**
 * Positions carry authority, so people who do not manage company staff may not
 * write one that adds access. Keeping or giving up an existing position is fine.
 */
export async function grantsNewPositionAccess(vendorId: number, before: Positions, after: Positions, database: Pick<typeof db, "execute"> = db) {
  const result = await database.execute(sql`SELECT staff_role_catalog FROM vendors WHERE id = ${vendorId}`);
  const catalog = (result.rows[0]?.staff_role_catalog ?? null) as { entries?: CatalogEntry[] } | null;
  const held = positionFunctions(positionNames(before), catalog);
  const next = positionFunctions(positionNames(after), catalog);
  return (next.ticketScheduling && !held.ticketScheduling) ||
    next.capabilities.some(capability => !held.capabilities.includes(capability));
}

/** Resolve live company-assigned positions, never a title supplied by a request. */
export async function readStaffPositionAccess(session: SessionPayload, database: Pick<typeof db, "execute"> = db) {
  if (!session.userId || !session.vendorId || session.managedSubcontractor ||
      !["vendor", "field_employee"].includes(session.role ?? "")) return positionFunctions([]);
  const result = await database.execute(sql`
    SELECT vp.job_title, vp.roles, v.staff_role_catalog
    FROM vendor_people vp JOIN vendors v ON v.id = vp.vendor_id
      JOIN users u ON u.id = vp.user_id AND u.suspended_at IS NULL
    WHERE vp.user_id = ${session.userId} AND vp.vendor_id = ${session.vendorId}
      AND vp.is_active = true AND vp.deleted_at IS NULL
      AND EXISTS (SELECT 1 FROM user_org_memberships m WHERE m.user_id = vp.user_id
        AND m.org_type = 'vendor' AND m.vendor_id = vp.vendor_id)
  `);
  const positions = result.rows.flatMap(row => [
    ...(typeof row.job_title === "string" ? [row.job_title] : []),
    ...(Array.isArray(row.roles) ? row.roles.filter((role): role is string => typeof role === "string") : []),
  ]);
  return positionFunctions(positions, result.rows[0]?.staff_role_catalog as { entries?: CatalogEntry[] } | null);
}

export async function withStaffPositionAccess<T extends SessionPayload>(session: T): Promise<T> {
  if (session.role === "admin" || session.membershipRole === "admin") return { ...session, staffPositionCapabilities: [] };
  const access = await readStaffPositionAccess(session);
  return { ...session, staffPositionCapabilities: access.capabilities };
}
