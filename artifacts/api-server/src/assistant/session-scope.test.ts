import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionPayload } from "../lib/session";

const selectMock = vi.fn();

vi.mock("@workspace/db", () => ({
  db: {
    select: (...args: unknown[]) => selectMock(...args),
  },
  userOrgMembershipsTable: {
    orgType: "org_type",
    partnerId: "partner_id",
    vendorId: "vendor_id",
    vendorPeopleId: "vendor_people_id",
    id: "id",
    userId: "user_id",
  },
}));

import { resolveDataToolSession } from "./session-scope";

function chainLimit(rows: unknown[]) {
  return {
    from: () => ({
      where: () => ({
        limit: () => Promise.resolve(rows),
      }),
    }),
  };
}

describe("resolveDataToolSession", () => {
  beforeEach(() => {
    selectMock.mockReset();
  });

  it("returns admin sessions unchanged", async () => {
    const session: SessionPayload = { userId: 1, role: "admin" };
    await expect(resolveDataToolSession(session)).resolves.toBe(session);
    expect(selectMock).not.toHaveBeenCalled();
  });

  it("returns partner sessions that already have partnerId", async () => {
    const session: SessionPayload = { userId: 1, role: "partner", partnerId: 9 };
    await expect(resolveDataToolSession(session)).resolves.toBe(session);
    expect(selectMock).not.toHaveBeenCalled();
  });

  it("hydrates partnerId from active membership when missing on token", async () => {
    selectMock.mockReturnValueOnce(
      chainLimit([{ orgType: "partner", partnerId: 42, vendorId: null, vendorPeopleId: null }]),
    );
    const session: SessionPayload = {
      userId: 1,
      role: "partner",
      partnerId: null,
      activeMembershipId: 7,
    };
    const resolved = await resolveDataToolSession(session);
    expect(resolved.partnerId).toBe(42);
  });

  it("hydrates vendorId from active membership when missing on token", async () => {
    selectMock.mockReturnValueOnce(
      chainLimit([{ orgType: "vendor", partnerId: null, vendorId: 3, vendorPeopleId: 11 }]),
    );
    const session: SessionPayload = {
      userId: 2,
      role: "vendor",
      vendorId: null,
      activeMembershipId: 8,
    };
    const resolved = await resolveDataToolSession(session);
    expect(resolved.vendorId).toBe(3);
    expect(resolved.vendorPeopleId).toBe(11);
  });

  it("leaves session unchanged when membership lookup is empty", async () => {
    selectMock.mockReturnValueOnce(chainLimit([]));
    const session: SessionPayload = {
      userId: 1,
      role: "partner",
      partnerId: null,
      activeMembershipId: 99,
    };
    await expect(resolveDataToolSession(session)).resolves.toEqual(session);
  });
});
