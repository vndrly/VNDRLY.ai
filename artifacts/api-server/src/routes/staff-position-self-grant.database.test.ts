import { randomUUID } from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { assertFreshLocalTestDatabaseEnvironment } from "../../../../scripts/fresh-test-database.mjs";
import { buildTestCookie } from "../test-utils/session";

const isolated = process.env.VNDRLY_TEST_DB_MODE === "fresh-local" && process.env.VNDRLY_ISOLATED_TEST_DB === "1";

describe.skipIf(!isolated)("positions that grant access cannot be self-assigned", () => {
  let pool: typeof import("@workspace/db").pool;
  let app: express.Express;
  beforeAll(async () => {
    assertFreshLocalTestDatabaseEnvironment(process.env);
    ({ pool } = await import("@workspace/db"));
    const { default: field } = await import("./field");
    const { default: employees } = await import("./fieldEmployees");
    app = express().use(express.json()).use(cookieParser()).use("/api", field, employees);
  });

  async function person(vendorRole: string, options: { jobTitle?: string; catalog?: unknown; vendorId?: number } = {}) {
    const email = `${randomUUID()}@example.invalid`;
    const office = vendorRole === "office";
    const role = office ? "vendor" : "field_employee";
    const vendorId = options.vendorId ?? (await pool.query("INSERT INTO vendors(name,contact_name,contact_email,staff_role_catalog) VALUES($1,'Synthetic',$2,$3) RETURNING id", [`Positions ${email}`, email, options.catalog ? JSON.stringify(options.catalog) : null])).rows[0].id as number;
    const userId = (await pool.query("INSERT INTO users(username,email,password_hash,role,display_name) VALUES($1,$1,'unusable-synthetic',$2,'Position Person') RETURNING id", [email, role])).rows[0].id as number;
    const id = (await pool.query("INSERT INTO vendor_people(vendor_id,user_id,first_name,last_name,email,vendor_role,job_title) VALUES($1,$2,'Position','Person',$3,$4,$5) RETURNING id", [vendorId, userId, email, vendorRole, options.jobTitle ?? null])).rows[0].id as number;
    const cookie = buildTestCookie({ userId, vendorId, role, vendorRole, vendorPeopleId: id });
    return {
      id, vendorId,
      self: (body: object) => request(app).patch("/api/field/me").set("Cookie", cookie).send(body),
      edit: (target: number, body: object) => request(app).patch(`/api/field-employees/${target}`).set("Cookie", cookie).send(body),
    };
  }
  const stored = async (id: number) => (await pool.query("SELECT job_title,roles,phone FROM vendor_people WHERE id=$1", [id])).rows[0];

  it.each(["Scheduler", "Project Coordinator", "Inventory Coordinator", "Warehouse Coordinator"])("refuses a self-assigned %s title and saves nothing else from the request", async jobTitle => {
    const worker = await person("field", { jobTitle: "Welder" });
    const response = await worker.self({ jobTitle: ` ${jobTitle} `, phone: "555-0100" });
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("field.job_title_office_required");
    expect(await stored(worker.id)).toMatchObject({ job_title: "Welder", phone: null });
  });

  it("refuses a title the company renamed from a functional position", async () => {
    const worker = await person("field", { catalog: { version: 1, entries: [{ id: "common:Scheduler", label: "Watch Planner", group: "Office" }] } });
    expect((await worker.self({ jobTitle: "Watch Planner" })).status).toBe(403);
    expect((await stored(worker.id)).job_title).toBeNull();
  });

  it("still saves ordinary titles, unchanged assigned titles and a title given up", async () => {
    const worker = await person("field", { jobTitle: "Scheduler" });
    expect((await worker.self({ jobTitle: "Scheduler", phone: "555-0101" })).status).toBe(200);
    expect(await stored(worker.id)).toMatchObject({ job_title: "Scheduler", phone: "555-0101" });
    expect((await worker.self({ jobTitle: "Welder" })).status).toBe(200);
    expect((await stored(worker.id)).job_title).toBe("Welder");
    expect((await worker.self({ jobTitle: "Scheduler" })).status).toBe(403);
  });

  it("refuses foremen granting positions to themselves or crew, by title or role", async () => {
    const foreman = await person("foreman");
    const worker = await person("field", { vendorId: foreman.vendorId });
    for (const target of [foreman.id, worker.id]) {
      expect((await foreman.edit(target, { jobTitle: "Inventory Coordinator" })).status).toBe(403);
      expect((await foreman.edit(target, { roles: ["Scheduler"] })).status).toBe(403);
      expect(await stored(target)).toMatchObject({ job_title: null, roles: [] });
    }
    expect((await foreman.edit(worker.id, { jobTitle: "Welder" })).status).toBe(200);
    expect((await stored(worker.id)).job_title).toBe("Welder");
  });

  it("lets company office staff assign a functional position", async () => {
    const office = await person("office");
    const worker = await person("field", { vendorId: office.vendorId });
    expect((await office.edit(worker.id, { jobTitle: "Scheduler" })).status).toBe(200);
    expect((await stored(worker.id)).job_title).toBe("Scheduler");
  });
});
