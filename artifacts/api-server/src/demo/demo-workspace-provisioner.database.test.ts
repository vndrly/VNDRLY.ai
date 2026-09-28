import { describe, expect, it } from "vitest";
import type { DemoWorkspaceStore, DemoWorkspaceTransaction } from "./demo-workspace-store";
import { provisionDemoWorkspaceWithStore } from "./demo-workspace-provisioner";

type Stored = { workspaces: string[]; partners: number[]; vendors: number[]; users: number[] };

function memoryStore(failAt?: keyof Stored): { store: DemoWorkspaceStore; state: Stored } {
  const state: Stored = { workspaces: [], partners: [], vendors: [], users: [] };
  let serial = 0;
  const next = () => ++serial;
  const store: DemoWorkspaceStore = {
    async transaction<T>(run: (tx: DemoWorkspaceTransaction) => Promise<T>) {
      const draft = structuredClone(state);
      const maybeFail = (kind: keyof Stored) => {
        if (failAt === kind) throw new Error(`injected ${kind} failure`);
      };
      const tx: DemoWorkspaceTransaction = {
        async createWorkspace() { maybeFail("workspaces"); const id = crypto.randomUUID(); draft.workspaces.push(id); return id; },
        async createPartner() { maybeFail("partners"); const id = next(); draft.partners.push(id); return id; },
        async createVendor() { maybeFail("vendors"); const id = next(); draft.vendors.push(id); return id; },
        async createUser() { maybeFail("users"); const id = next(); draft.users.push(id); return id; },
        async createMembership() { return next(); },
        async createFieldPerson() { return next(); },
        async createSite() { return next(); },
        async createWorkType() { return next(); },
        async createTicket() { return next(); },
        async activateWorkspace() {},
      };
      const result = await run(tx);
      Object.assign(state, draft);
      return result;
    },
  };
  return { store, state };
}

describe("demo workspace transactional provisioner", () => {
  it("rolls back every discoverable root row after a mid-provision failure", async () => {
    const { store, state } = memoryStore("vendors");
    await expect(
      provisionDemoWorkspaceWithStore(store, {
        audience: "public",
        expiresAt: new Date(Date.now() + 60_000),
      }),
    ).rejects.toThrow("injected vendors failure");
    expect(state).toEqual({ workspaces: [], partners: [], vendors: [], users: [] });
  });

  it("creates isolated IDs with equivalent baseline content", async () => {
    const { store } = memoryStore();
    const args = { audience: "public" as const, expiresAt: new Date(Date.now() + 60_000) };
    const first = await provisionDemoWorkspaceWithStore(store, args);
    const second = await provisionDemoWorkspaceWithStore(store, args);
    expect(second.workspaceId).not.toBe(first.workspaceId);
    expect(second.partnerId).not.toBe(first.partnerId);
    expect(second.vendorId).not.toBe(first.vendorId);
    expect(second.ticketIds).toHaveLength(first.ticketIds.length);
    expect(second.ticketIds).not.toEqual(first.ticketIds);
    expect(second.qrCode).toBe(first.qrCode);
  });
});
