import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import express from "express";
import cookieParser from "cookie-parser";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db, pool, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { assertFreshLocalTestDatabaseEnvironment } from "../../../../scripts/fresh-test-database.mjs";
import { resolveContext } from "../routes/auth";
import visits from "../routes/visits";
import { runTool } from "../routes/assistant";
import type { SessionPayload } from "../lib/session";

// Scripted conversational turns through the production dispatcher and real HTTP
// Gate APIs, with PostgreSQL readback. No live model or customer records are used.
const isolated = process.env.VNDRLY_TEST_DB_MODE === "fresh-local" && process.env.VNDRLY_ISOLATED_TEST_DB === "1";
describe.skipIf(!isolated)("Ask V Gate conversation with canonical saved results", () => {
  let server: Server, actor: SessionPayload, conversationId: number, siteId: number, gateId: string;
  const priorPort = process.env.PORT;
  const tag = randomUUID();
  beforeAll(async () => {
    assertFreshLocalTestDatabaseEnvironment(process.env);
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS revoked_staff_sessions jsonb");
    const partner = (await pool.query("INSERT INTO partners(name,contact_name,contact_email) VALUES($1,'Synthetic',$2) RETURNING id", [`Ask V ${tag}`, `${tag}@example.invalid`])).rows[0].id;
    const vendor = (await pool.query("INSERT INTO vendors(name,contact_name,contact_email) VALUES($1,'Synthetic',$2) RETURNING id", [`Ask V ${tag}`, `${tag}@example.invalid`])).rows[0].id;
    await pool.query("INSERT INTO partner_vendor_relationships(partner_id,vendor_id,status) VALUES($1,$2,'approved')", [partner, vendor]);
    siteId = (await pool.query("INSERT INTO site_locations(partner_id,name,address,latitude,longitude,site_code) VALUES($1,$2,'Isolated fixture',31,-102,$3) RETURNING id", [partner, `Ask V ${tag}`, tag])).rows[0].id;
    const work = (await pool.query("INSERT INTO work_types(name,category) VALUES($1,'Gate') RETURNING id", [`Gate ${tag}`])).rows[0].id;
    await pool.query("INSERT INTO site_work_assignments(site_location_id,work_type_id,vendor_id,is_gate_contractor) VALUES($1,$2,$3,true)", [siteId, work, vendor]);
    const userId = (await pool.query("INSERT INTO users(username,password_hash,role,display_name) VALUES($1,'fixture','vendor','Synthetic Gatekeeper') RETURNING id", [tag])).rows[0].id;
    const person = (await pool.query("INSERT INTO vendor_people(vendor_id,user_id,vendor_role,first_name,email) VALUES($1,$2,'gatekeeper','Synthetic',$3) RETURNING id", [vendor, userId, `${tag}@example.invalid`])).rows[0].id;
    await pool.query("INSERT INTO user_org_memberships(user_id,org_type,vendor_id,role,vendor_people_id) VALUES($1,'vendor',$2,'member',$3)", [userId, vendor, person]);
    await pool.query("INSERT INTO vendor_person_operational_roles(vendor_people_id,role) VALUES($1,'gatekeeper')", [person]);
    await pool.query("INSERT INTO vendor_person_site_access(vendor_people_id,site_location_id) VALUES($1,$2)", [person, siteId]);
    gateId = randomUUID();
    await pool.query("INSERT INTO gate_stations(id,site_id,name,latitude,longitude) VALUES($1,$2,'Outer fixture',31,-102)", [gateId, siteId]);
    await pool.query("INSERT INTO gate_shifts(station_id,operator_id) VALUES($1,$2)", [gateId, userId]);
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
    actor = { ...await resolveContext(user!), userId, sv: 1 };
    conversationId = (await pool.query("INSERT INTO assistant_conversations(user_id) VALUES($1) RETURNING id", [userId])).rows[0].id;
    const app = express().use(express.json()).use(cookieParser()).use("/api", visits);
    app.use((error: any, _req: any, res: any, _next: any) => res.status(error.status ?? 500).json({ message: error.message }));
    server = await new Promise<Server>(resolve => { const instance = app.listen(0, "127.0.0.1", () => resolve(instance)); });
    process.env.PORT = String((server.address() as { port: number }).port);
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    if (priorPort === undefined) delete process.env.PORT; else process.env.PORT = priorPort;
    if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  });
  const tool = async (name: string, input: unknown, session = actor, invite = false) => JSON.parse(await runTool(name, input, session, "", invite, true, conversationId));
  it("collects missing information, corrects, confirms, recovers a lost readback and checks out exactly once", async () => {
    const plate = "V" + tag.replaceAll("-", "").slice(0, 6).toUpperCase();
    let result = await tool("read_gate_task", {});
    expect(result.task).toBeNull();
    result = await tool("update_gate_task", { action: "start", expectedVersion: 0, taskType: "check_in", fields: { firstName: "Bob", siteLocationId: siteId, gateStationId: gateId, vehiclePlate: plate, plateState: "OK" } });
    const incomplete = await tool("prepare_visitor_check_in", result.task.fields);
    expect(incomplete.missing).toContain("lastName");
    result = await tool("update_gate_task", { action: "correct", expectedVersion: result.task.version, fields: { firstName: "Alice", lastName: "Fixture" } });
    expect(result.task.fields).toMatchObject({ firstName: "Alice", vehiclePlate: plate, gateStationId: gateId });
    expect(await tool("update_gate_task", { action: "correct", expectedVersion: 1, fields: { lastName: "Stale" } })).toMatchObject({ ok: false });
    const fields = result.task.fields;
    expect(await tool("confirm_visitor_check_in", { ...fields, firstName: "Bob", confirmed: true, idempotencyKey: "old" })).toMatchObject({ ok: false });
    expect(await tool("confirm_visitor_check_in", { ...fields, idempotencyKey: "preview" })).toMatchObject({ requiresConfirmation: true });
    const realFetch = globalThis.fetch;
    let failRead = true, writes = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (init?.method === "POST") writes++;
      if (String(url).endsWith("/receipt") && failRead) { failRead = false; throw new Error("Injected connection loss after commit"); }
      return realFetch(url, init);
    });
    const saved = await tool("confirm_visitor_check_in", { ...fields, confirmed: true, idempotencyKey: "confirm-entry" });
    expect(saved).toMatchObject({ ok: false, status: "outcome_unknown" });
    expect(writes).toBe(1);
    result = await tool("read_gate_task", {});
    expect(result.task.state).toBe("saved");
    const receipt = JSON.parse(result.task.execution.result);
    expect(receipt).toMatchObject({ ok: true, verification: "canonical_readback" });
    expect(await tool("confirm_visitor_check_in", { ...fields, confirmed: true, idempotencyKey: "confirm-entry" })).toMatchObject({ visitId: receipt.visitId });
    expect(writes).toBe(1);
    const visitsBeforeExit = (await pool.query("SELECT id,first_name,last_name,check_out_time FROM site_visits WHERE site_location_id=$1 AND vehicle_plate=$2", [siteId, plate])).rows;
    expect(visitsBeforeExit).toEqual([{ id: receipt.visitId, first_name: "Alice", last_name: "Fixture", check_out_time: null }]);
    const lookup = await tool("find_active_visitors", { siteLocationId: siteId, vehiclePlate: plate.slice(0, 3) + "-" + plate.slice(3), plateState: "Oklahoma" });
    expect(lookup.matches).toMatchObject([{ id: receipt.visitId, plateState: "OK" }]);
    result = await tool("update_gate_task", { action: "start", expectedVersion: result.task.version, taskType: "check_out", fields: { visitId: receipt.visitId, gateStationId: gateId } });
    expect(await tool("confirm_visitor_check_out", { ...result.task.fields, idempotencyKey: "preview-exit" })).toMatchObject({ requiresConfirmation: true });
    expect(await tool("confirm_visitor_check_out", { ...result.task.fields, confirmed: true, idempotencyKey: "confirm-exit" })).toMatchObject({ ok: true, visitId: receipt.visitId, verification: "canonical_readback" });
    expect(writes).toBe(2);
    const savedRows = (await pool.query("SELECT id,check_out_time FROM site_visits WHERE site_location_id=$1 AND vehicle_plate=$2", [siteId, plate])).rows;
    expect(savedRows).toHaveLength(1); expect(savedRows[0].check_out_time).toBeTruthy();
    result = await tool("read_gate_task", {});
    result = await tool("update_gate_task", { action: "start", expectedVersion: result.task.version, taskType: "check_in", fields });
    expect(await tool("update_gate_task", { action: "cancel", expectedVersion: result.task.version })).toMatchObject({ task: { state: "cancelled" } });
    expect(await tool("confirm_visitor_check_in", { ...fields, confirmed: true, idempotencyKey: "cancelled" })).toMatchObject({ ok: false });
    expect(await tool("confirm_visitor_check_in", fields, actor, true)).toHaveProperty("error");
    expect(await tool("read_gate_task", {}, { ...actor, vendorId: actor.vendorId! + 100000 })).toMatchObject({ task: null });
    expect(writes).toBe(2);
  });
});
