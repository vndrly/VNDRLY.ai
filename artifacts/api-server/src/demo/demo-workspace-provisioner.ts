import type { DemoAudience } from "@workspace/db";
import { DEMO_TEMPLATE, DEMO_TEMPLATE_VERSION } from "./demo-template";
import {
  databaseDemoWorkspaceStore,
  type DemoWorkspaceStore,
} from "./demo-workspace-store";

export interface ProvisionedDemoWorkspace {
  workspaceId: string;
  partnerId: number;
  vendorId: number;
  primaryUserId: number;
  fieldUserId: number;
  fieldEmployeeId: number;
  siteId: number;
  ticketIds: number[];
  qrCode: string;
}

export interface ProvisionDemoWorkspaceArgs {
  audience: DemoAudience;
  expiresAt: Date;
  ownerKeyHash?: string;
}

export async function provisionDemoWorkspaceWithStore(
  store: DemoWorkspaceStore,
  args: ProvisionDemoWorkspaceArgs,
): Promise<ProvisionedDemoWorkspace> {
  return store.transaction(async (tx) => {
    const workspaceId = await tx.createWorkspace({ ...args, templateVersion: DEMO_TEMPLATE_VERSION });
    const suffix = workspaceId.slice(0, 8);
    const partnerId = await tx.createPartner({ workspaceId, name: `${DEMO_TEMPLATE.partner.name} ${suffix}` });
    const vendorId = await tx.createVendor({ workspaceId, name: `${DEMO_TEMPLATE.vendor.name} ${suffix}` });
    const primaryUserId = await tx.createUser({
      workspaceId,
      username: `demo-primary-${workspaceId}@example.invalid`,
      displayName: DEMO_TEMPLATE.people[0].name,
      role: "partner",
    });
    const fieldUserId = await tx.createUser({
      workspaceId,
      username: `demo-field-${workspaceId}@example.invalid`,
      displayName: DEMO_TEMPLATE.people[1].name,
      role: "field_employee",
    });
    await tx.createMembership({ userId: primaryUserId, orgType: "partner", orgId: partnerId, role: "admin" });
    await tx.createMembership({ userId: primaryUserId, orgType: "vendor", orgId: vendorId, role: "admin" });
    const fieldEmployeeId = await tx.createFieldPerson({
      vendorId,
      userId: fieldUserId,
      firstName: "Riley",
      lastName: "Demo",
      email: `demo-field-${workspaceId}@example.invalid`,
    });
    await tx.createMembership({ userId: fieldUserId, orgType: "vendor", orgId: vendorId, role: "field_employee", vendorPeopleId: fieldEmployeeId });
    const siteId = await tx.createSite({
      partnerId,
      name: `${DEMO_TEMPLATE.site.name} ${suffix}`,
      address: DEMO_TEMPLATE.site.address,
      latitude: DEMO_TEMPLATE.site.latitude,
      longitude: DEMO_TEMPLATE.site.longitude,
      radiusMeters: DEMO_TEMPLATE.site.radiusMeters,
      siteCode: `DEMO-${suffix.toUpperCase()}`,
      photoUrl: DEMO_TEMPLATE.assets[1],
    });
    const workTypeId = await tx.createWorkType({ partnerId, name: `Demo Well Service ${suffix}` });
    const ticketIds: number[] = [];
    for (const ticket of DEMO_TEMPLATE.tickets) {
      ticketIds.push(await tx.createTicket({
        siteId,
        vendorId,
        fieldEmployeeId,
        workTypeId,
        status: ticket.status,
        lifecycleState: ticket.lifecycleState,
        description: ticket.description,
      }));
    }
    await tx.activateWorkspace(workspaceId);
    return {
      workspaceId,
      partnerId,
      vendorId,
      primaryUserId,
      fieldUserId,
      fieldEmployeeId,
      siteId,
      ticketIds,
      qrCode: DEMO_TEMPLATE.qr.payload,
    };
  });
}

export function provisionDemoWorkspace(
  args: ProvisionDemoWorkspaceArgs,
): Promise<ProvisionedDemoWorkspace> {
  return provisionDemoWorkspaceWithStore(databaseDemoWorkspaceStore, args);
}
