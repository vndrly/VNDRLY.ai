import {
  db,
  demoWorkspacesTable,
  partnersTable,
  vendorsTable,
  usersTable,
  userOrgMembershipsTable,
  vendorPeopleTable,
  siteLocationsTable,
  workTypesTable,
  ticketsTable,
  type DemoAudience,
} from "@workspace/db";
import { eq } from "drizzle-orm";

export interface DemoWorkspaceTransaction {
  createWorkspace(args: { audience: DemoAudience; expiresAt: Date; ownerKeyHash?: string; templateVersion: number }): Promise<string>;
  createPartner(args: { workspaceId: string; name: string }): Promise<number>;
  createVendor(args: { workspaceId: string; name: string }): Promise<number>;
  createUser(args: { workspaceId: string; username: string; displayName: string; role: string }): Promise<number>;
  createMembership(args: { userId: number; orgType: "partner" | "vendor"; orgId: number; role: "admin" | "field_employee"; vendorPeopleId?: number }): Promise<number>;
  createFieldPerson(args: { vendorId: number; userId: number; firstName: string; lastName: string; email: string }): Promise<number>;
  createSite(args: { partnerId: number; name: string; address: string; latitude: number; longitude: number; radiusMeters: number; siteCode: string; photoUrl: string }): Promise<number>;
  createWorkType(args: { partnerId: number; name: string }): Promise<number>;
  createTicket(args: { siteId: number; vendorId: number; fieldEmployeeId: number; workTypeId: number; status: string; lifecycleState: string; description: string }): Promise<number>;
  activateWorkspace(workspaceId: string): Promise<void>;
}

export interface DemoWorkspaceStore {
  transaction<T>(run: (tx: DemoWorkspaceTransaction) => Promise<T>): Promise<T>;
}

export const databaseDemoWorkspaceStore: DemoWorkspaceStore = {
  transaction: (run) => db.transaction(async (databaseTx) => {
    const tx: DemoWorkspaceTransaction = {
      async createWorkspace(args) {
        const [row] = await databaseTx.insert(demoWorkspacesTable).values({
          audience: args.audience,
          expiresAt: args.expiresAt,
          ownerKeyHash: args.ownerKeyHash,
          templateVersion: args.templateVersion,
          generation: 1,
          status: "provisioning",
        }).returning({ id: demoWorkspacesTable.id });
        return row.id;
      },
      async createPartner(args) {
        const [row] = await databaseTx.insert(partnersTable).values({
          demoWorkspaceId: args.workspaceId,
          name: args.name,
          contactName: "Morgan Demo",
          contactEmail: "partner@example.invalid",
          blurb: "Synthetic partner organization for VNDRLY product review.",
          logoUrl: "/demo/apple-review/demo-job-plan.svg",
        }).returning({ id: partnersTable.id });
        return row.id;
      },
      async createVendor(args) {
        const [row] = await databaseTx.insert(vendorsTable).values({
          demoWorkspaceId: args.workspaceId,
          name: args.name,
          contactName: "Morgan Demo",
          contactEmail: "vendor@example.invalid",
          blurb: "Synthetic vendor organization for VNDRLY product review.",
          logoUrl: "/demo/apple-review/demo-job-plan.svg",
        }).returning({ id: vendorsTable.id });
        return row.id;
      },
      async createUser(args) {
        const [row] = await databaseTx.insert(usersTable).values({
          demoWorkspaceId: args.workspaceId,
          username: args.username,
          email: null,
          passwordHash: "!synthetic-demo-session-only!",
          role: args.role,
          displayName: args.displayName,
          emailVerifiedAt: new Date(),
        }).returning({ id: usersTable.id });
        return row.id;
      },
      async createMembership(args) {
        const [row] = await databaseTx.insert(userOrgMembershipsTable).values({
          userId: args.userId,
          orgType: args.orgType,
          partnerId: args.orgType === "partner" ? args.orgId : null,
          vendorId: args.orgType === "vendor" ? args.orgId : null,
          role: args.role,
          vendorPeopleId: args.vendorPeopleId,
        }).returning({ id: userOrgMembershipsTable.id });
        return row.id;
      },
      async createFieldPerson(args) {
        const [row] = await databaseTx.insert(vendorPeopleTable).values({
          vendorId: args.vendorId,
          userId: args.userId,
          vendorRole: "field_employee",
          roles: ["field_employee"],
          firstName: args.firstName,
          lastName: args.lastName,
          email: args.email,
          pecCertification: true,
          pecExpirationDate: "2030-12-31",
        }).returning({ id: vendorPeopleTable.id });
        return row.id;
      },
      async createSite(args) {
        const [row] = await databaseTx.insert(siteLocationsTable).values({
          partnerId: args.partnerId,
          name: args.name,
          address: args.address,
          latitude: args.latitude,
          longitude: args.longitude,
          state: "OK",
          siteCode: args.siteCode,
          siteRadiusMeters: args.radiusMeters,
          photoUrl: args.photoUrl,
        }).returning({ id: siteLocationsTable.id });
        return row.id;
      },
      async createWorkType(args) {
        const [row] = await databaseTx.insert(workTypesTable).values({
          partnerId: args.partnerId,
          name: args.name,
          category: "Demo Field Services",
          description: "Synthetic service type for product review.",
        }).returning({ id: workTypesTable.id });
        return row.id;
      },
      async createTicket(args) {
        const [row] = await databaseTx.insert(ticketsTable).values({
          siteLocationId: args.siteId,
          vendorId: args.vendorId,
          fieldEmployeeId: args.fieldEmployeeId,
          workTypeId: args.workTypeId,
          status: args.status,
          lifecycleState: args.lifecycleState,
          description: args.description,
        }).returning({ id: ticketsTable.id });
        return row.id;
      },
      async activateWorkspace(workspaceId) {
        await databaseTx.update(demoWorkspacesTable).set({ status: "active", updatedAt: new Date() }).where(eq(demoWorkspacesTable.id, workspaceId));
      },
    };
    return run(tx);
  }),
};
