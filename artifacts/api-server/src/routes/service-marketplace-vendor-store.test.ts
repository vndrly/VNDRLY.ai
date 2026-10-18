import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, getTableColumns } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { buildTestCookie } from "../test-utils/session";
import { subjectFingerprint } from "../services/service-matching/candidates";
import { vendorsTable } from "@workspace/db/schema";

const state = vi.hoisted(() => ({
  vendor: {} as Record<string, unknown>,
  matches: [] as any[],
  areas: [] as any[],
  writes: [] as string[],
}));

// Replace only external persistence. Real routes, validation, mapping checks,
// projection, geographic evaluation, and geocode-address guards remain real.
vi.mock("@workspace/db", async () => {
  const schema = await vi.importActual<typeof import("@workspace/db/schema")>(
    "@workspace/db/schema",
  );
  function query(
    mode: "select" | "update" | "insert",
    initialTable?: unknown,
    fields?: Record<string, unknown>,
  ) {
    let table = initialTable;
    let values: any;
    let take: number | undefined;
    let skip = 0;
    let condition: any;
    const builder: any = {
      from(value: unknown) {
        table = value;
        return builder;
      },
      innerJoin() {
        return builder;
      },
      leftJoin() {
        return builder;
      },
      where(value: unknown) {
        condition = value;
        return builder;
      },
      orderBy() {
        return builder;
      },
      for() {
        return builder;
      },
      limit(value: number) {
        take = value;
        return builder;
      },
      offset(value: number) {
        skip = value;
        return builder;
      },
      set(value: unknown) {
        values = value;
        return builder;
      },
      values(value: unknown) {
        values = value;
        return builder;
      },
      async execute() {
        const name = getTableName(table as never);
        if (mode === "select") {
          const rows =
            name === "vendors"
              ? [structuredClone(state.vendor)]
              : name === "vendor_capabilities" && fields?.capability
                ? state.matches
                : name === "vendor_service_areas"
                  ? state.areas
                  : [];
          return rows.slice(skip, take === undefined ? undefined : skip + take);
        }
        if (name === "vendors") {
          // Apply the real emitted address predicate, so omitting it lets the
          // stale Oklahoma result overwrite the Texas row and fails the test.
          const params = condition
            ? new PgDialect().sqlToQuery(condition).params
            : [];
          const address = params.find((value) => typeof value === "string");
          if (address !== undefined && address !== state.vendor.physicalAddress)
            return [];
          Object.assign(state.vendor, values);
          state.writes.push(name);
          return [structuredClone(state.vendor)];
        }
        if (name === "vendor_service_areas" && mode === "insert") {
          const row = { id: state.areas.length + 1, ...values };
          state.areas.push(row);
          state.writes.push(name);
          return [row];
        }
        return [];
      },
      returning() {
        return builder.execute();
      },
      then(
        resolve: (value: any) => unknown,
        reject: (error: unknown) => unknown,
      ) {
        return builder.execute().then(resolve, reject);
      },
    };
    return builder;
  }
  const db: any = {
    select: (fields?: Record<string, unknown>) =>
      query("select", undefined, fields),
    update: (table: unknown) => query("update", table),
    insert: (table: unknown) => query("insert", table),
    execute: async () => [],
  };
  db.transaction = (run: (tx: unknown) => Promise<unknown>) => run(db);
  return { ...schema, db };
});

import vendorsRouter from "./vendors";
import hotlistRouter from "./hotlist";
import { createPostgresVendorMarketplaceStore } from "../services/marketplace/vendor-store";

const admin = buildTestCookie({ userId: 1, role: "admin" });
let app: express.Express;
beforeEach(() => {
  state.vendor = {
    ...Object.fromEntries(
      Object.keys(getTableColumns(vendorsTable)).map((key) => [key, null]),
    ),
    id: 3,
    name: "MidCon",
    contactName: "Office",
    contactEmail: "office@example.com",
    physicalAddress: "Oklahoma City, OK 73102",
    latitude: 35.4676,
    longitude: -97.5164,
    geocodedAt: new Date("2026-10-17T12:00:00Z"),
    createdAt: new Date(),
    operatingRadiusMiles: 500,
    accountingFailureNotificationsEnabled: true,
    accountingReconciliationNotificationsEnabled: false,
    accountingReconciliationDigestCadence: "per_push",
    agingThresholdDays: [1, 15, 30],
    eDeliveryConsent: false,
  };
  state.matches = [];
  state.areas = [];
  state.writes = [];
  app = express()
    .use(cookieParser())
    .use(express.json())
    .use("/api", vendorsRouter)
    .use("/api", hotlistRouter)
    .use(
      (
        error: Error,
        _req: express.Request,
        res: express.Response,
        _next: express.NextFunction,
      ) => {
        res.status(500).json({ error: error.message });
      },
    );
});
afterEach(() => vi.unstubAllGlobals());

describe("marketplace persisted vendor boundaries", () => {
  it("cannot verify Oklahoma coordinates as a Texas service base after a profile address edit", async () => {
    const changed = await request(app)
      .patch("/api/vendors/3")
      .set("Cookie", admin)
      .send({ physicalAddress: "Houston, TX 77002" });
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    expect(state.vendor).toMatchObject({
      physicalAddress: "Houston, TX 77002",
      latitude: null,
      longitude: null,
      geocodedAt: null,
    });
    await expect(
      createPostgresVendorMarketplaceStore().saveArea(
        3,
        { vendorCapabilityId: null, radiusMiles: 500 },
        1,
      ),
    ).rejects.toMatchObject({
      code: "marketplace.verified_service_base_required",
    });
    expect(state.areas).toEqual([]);
  });

  it("preserves verified coordinates when the address itself has not changed", async () => {
    const changed = await request(app)
      .patch("/api/vendors/3")
      .set("Cookie", admin)
      .send({
        physicalAddress: "Oklahoma City, OK 73102",
        contactName: "New contact",
      });
    expect(changed.status).toBe(200);
    expect(state.vendor).toMatchObject({
      latitude: 35.4676,
      longitude: -97.5164,
      geocodedAt: new Date("2026-10-17T12:00:00Z"),
    });
    const row = await createPostgresVendorMarketplaceStore().saveArea(
      3,
      { vendorCapabilityId: null, radiusMiles: 500 },
      1,
    );
    expect(row).toMatchObject({
      address: "Oklahoma City, OK 73102",
      latitude: 35.4676,
      longitude: -97.5164,
    });
  });

  it("verifies the new Texas base only after a fresh lookup for the Texas address", async () => {
    expect(
      (
        await request(app)
          .patch("/api/vendors/3")
          .set("Cookie", admin)
          .send({ physicalAddress: "Houston, TX 77002" })
      ).status,
    ).toBe(200);
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      json: async () => [{ lat: "29.7604", lon: "-95.3698" }],
    }));
    const geocode = await request(app)
      .patch("/api/hotlist/vendors/3/operating-area")
      .set("Cookie", admin)
      .send({ operatingRadiusMiles: 500, refreshGeocode: true });
    expect(geocode.status).toBe(200);
    const area = await createPostgresVendorMarketplaceStore().saveArea(
      3,
      { vendorCapabilityId: null, radiusMiles: 500 },
      1,
    );
    expect(area).toMatchObject({
      address: "Houston, TX 77002",
      latitude: 29.7604,
      longitude: -95.3698,
    });
  });

  it("discards an in-flight Oklahoma geocode when the profile changes to Texas", async () => {
    vi.stubGlobal("fetch", async () => {
      const changed = await request(app)
        .patch("/api/vendors/3")
        .set("Cookie", admin)
        .send({ physicalAddress: "Houston, TX 77002" });
      expect(changed.status).toBe(200);
      return {
        ok: true,
        json: async () => [{ lat: "35.4676", lon: "-97.5164" }],
      };
    });
    const geocode = await request(app)
      .patch("/api/hotlist/vendors/3/operating-area")
      .set("Cookie", admin)
      .send({ operatingRadiusMiles: 500, refreshGeocode: true });
    expect(geocode.status).toBe(409);
    expect(geocode.body.code).toBe("hotlist.address_changed");
    expect(state.vendor).toMatchObject({
      physicalAddress: "Houston, TX 77002",
      latitude: null,
      longitude: null,
      geocodedAt: null,
    });
    await expect(
      createPostgresVendorMarketplaceStore().saveArea(
        3,
        { vendorCapabilityId: null, radiusMiles: 500 },
        1,
      ),
    ).rejects.toMatchObject({
      code: "marketplace.verified_service_base_required",
    });
  });

  it.each([
    [2, 3, 4],
    [205, 206, 207],
  ])(
    "paginates current matches after %i stale mappings, without hiding valid demand",
    async (staleCount, firstId, secondId) => {
      const capability = {
        id: 7,
        vendorId: 3,
        name: "Gate Services",
        description: "Visitor logs",
        active: true,
        capacity: 1,
      };
      const capabilityMapping = {
        canonicalServiceId: 5,
        status: "active",
        supersededAt: null,
        evidence: {
          serviceMatching: {
            subjectFingerprint: subjectFingerprint({
              subjectType: "vendor_capability",
              subjectId: 7,
              name: capability.name,
              description: capability.description,
            }),
          },
        },
      };
      state.matches = Array.from(
        { length: staleCount + 2 },
        (_, index) => index + 1,
      ).map((id, index) => {
        const workType = {
          id,
          partnerId: 9,
          name: `Gate ${id}`,
          category: "Security",
          description: "Visitor logs",
          requiredCertifications: [],
          blockingCertifications: [],
        };
        const snapshot = {
          subjectType: "partner_work_type" as const,
          subjectId: id,
          name: index < staleCount ? "Old wording" : workType.name,
          category: workType.category,
          description: workType.description,
        };
        return {
          capability,
          capabilityMapping,
          demandMapping: {
            canonicalServiceId: 5,
            status: "active",
            supersededAt: null,
            evidence: {
              serviceMatching: {
                subjectFingerprint: subjectFingerprint(snapshot),
              },
            },
          },
          workType,
          partnerName: "Flywheel",
        };
      });
      const store = createPostgresVendorMarketplaceStore();
      expect(
        (await store.listDemand(3, 1, 0)).map((row) => row.workTypeId),
      ).toEqual([firstId]);
      expect(
        (await store.listDemand(3, 1, 1)).map((row) => row.workTypeId),
      ).toEqual([secondId]);
      expect(await store.listDemand(3, 1, 2)).toEqual([]);
    },
  );
});
