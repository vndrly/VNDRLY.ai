import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { buildTestCookie } from "../test-utils/session";
const mocks = vi.hoisted(() => ({
  allowed: true,
  list: vi.fn(),
  save: vi.fn(),
  query: vi.fn(),
  release: vi.fn(),
}));
vi.mock("../services/marketplace/vendor-store", () => ({
  createPostgresVendorMarketplaceStore: () => ({
    authorize: async () => mocks.allowed,
  }),
}));
vi.mock("../services/marketplace/partner-store", () => ({
  createPostgresPartnerMarketplaceStore: () => ({
    authorize: async () => mocks.allowed,
  }),
}));
vi.mock("../services/marketplace/master-catalog", () => ({
  listMasterCatalog: mocks.list,
  saveMasterSelection: mocks.save,
}));
vi.mock("../services/marketplace/feature", () => ({
  isSemanticMarketplaceEnabled: async () => true,
}));
vi.mock("@workspace/db", () => ({
  pool: {
    query: mocks.query,
    connect: async () => ({ query: mocks.query, release: mocks.release }),
  },
}));
import router from "./masterServiceCatalog";
const app = () =>
  express().use(cookieParser()).use(express.json()).use("/api", router);
const cookie = (vendorId = 7, role = "vendor") =>
  buildTestCookie({
    userId: 12,
    role,
    vendorId,
    activeMembershipId: 5,
    membershipRole: "admin",
  });
const body = {
  selected: true,
  unitPrice: 45,
  unit: "per_hour",
  currency: "USD",
  capacity: 2,
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.allowed = true;
  mocks.list.mockResolvedValue([{ id: 1, name: "Gatekeeping" }]);
  mocks.save.mockResolvedValue({ selected: true });
  mocks.query.mockResolvedValue({ rows: [] });
});
describe("master service catalog authorization and transactions", () => {
  it("projects a business profile without private company fields or partner rates", async () => {
    mocks.query.mockResolvedValue({
      rows: [
        {
          id: 7,
          name: "GateGo",
          blurb: "Access control",
          federalTaxId: "private",
          gateMapPins: ["private"],
          billingAddress: "private",
        },
      ],
    });
    mocks.list.mockResolvedValue([
      {
        id: 1,
        name: "Gatekeeping",
        definition: "Staffed entry",
        selections: [
          {
            active: true,
            rate: {
              unitPrice: 45,
              unit: "per_hour",
              currency: "USD",
              privateTerms: "private",
            },
          },
        ],
      },
    ]);
    const partner = buildTestCookie({
      userId: 12,
      role: "partner",
      partnerId: 9,
      activeMembershipId: 5,
      membershipRole: "admin",
    });
    const response = await request(app())
      .get("/api/service-catalog/vendors/7/profile")
      .set("Cookie", partner);
    expect(response.status).toBe(200);
    expect(JSON.stringify(response.body)).not.toContain("private");
    expect(response.body.services[0].rates[0]).toEqual({
      unitPrice: 45,
      unit: "per_hour",
      currency: "USD",
    });
  });
  it("allows a new vendor to browse without an existing partner approval", async () => {
    const response = await request(app())
      .get("/api/service-catalog?vendorId=7&q=site%20presence")
      .set("Cookie", cookie());
    expect(response.status).toBe(200);
    expect(mocks.list).toHaveBeenCalledWith(
      expect.anything(),
      7,
      "site presence",
    );
  });
  it("rejects cross-company access before loading private prices", async () => {
    expect(
      (
        await request(app())
          .get("/api/service-catalog?vendorId=8")
          .set("Cookie", cookie())
      ).status,
    ).toBe(403);
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it("rejects a revoked/stale membership and public demo mutation", async () => {
    mocks.allowed = false;
    expect(
      (
        await request(app())
          .put("/api/vendors/7/service-catalog/1")
          .set("Cookie", cookie())
          .send(body)
      ).status,
    ).toBe(403);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("rejects public demo writes even with an otherwise valid organization", async () => {
    const demo = buildTestCookie({
      userId: 12,
      role: "vendor",
      vendorId: 7,
      activeMembershipId: 5,
      membershipRole: "admin",
      publicDemo: true,
    });
    expect(
      (
        await request(app())
          .put("/api/vendors/7/service-catalog/1")
          .set("Cookie", demo)
          .send(body)
      ).status,
    ).toBe(403);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("commits the selected service and its associations atomically", async () => {
    expect(
      (
        await request(app())
          .put("/api/vendors/7/service-catalog/1")
          .set("Cookie", cookie())
          .send(body)
      ).status,
    ).toBe(200);
    expect(mocks.save).toHaveBeenCalledWith(expect.anything(), 7, 1, body, 12);
    expect(mocks.query.mock.calls.map((c) => c[0])).toEqual([
      "BEGIN",
      "COMMIT",
    ]);
    expect(mocks.release).toHaveBeenCalled();
  });
  it("rolls back when downstream association creation fails", async () => {
    mocks.save.mockRejectedValueOnce(new Error("association failed"));
    expect(
      (
        await request(app())
          .put("/api/vendors/7/service-catalog/1")
          .set("Cookie", cookie())
          .send(body)
      ).status,
    ).toBe(503);
    expect(mocks.query.mock.calls.map((c) => c[0])).toEqual([
      "BEGIN",
      "ROLLBACK",
    ]);
  });
  it("rejects invalid prices and caller-supplied approval fields", async () => {
    expect(
      (
        await request(app())
          .put("/api/vendors/7/service-catalog/1")
          .set("Cookie", cookie())
          .send({ ...body, unitPrice: -1, approved: true })
      ).status,
    ).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
