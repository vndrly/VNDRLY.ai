import { randomUUID } from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { assertFreshLocalTestDatabaseEnvironment } from "../../../../scripts/fresh-test-database.mjs";
import { buildTestCookie } from "../test-utils/session";
import { submissionDigest, freezeTicketSubmission, type TicketSubmission } from "../lib/ticket-submissions";
import { assertTicketApprovalRouteComplete } from "../lib/ticket-approval-gate";
vi.mock("./notifications", () => ({ notifyUsers: vi.fn(), notifyFieldEmployee: vi.fn(), findVendorUserIds: async () => [], findPartnerUserIds: async () => [] }));
const isolated = process.env.VNDRLY_TEST_DB_MODE === "fresh-local" && process.env.VNDRLY_ISOLATED_TEST_DB === "1";
describe.skipIf(!isolated)("Five-role ticket approval route in isolated PostgreSQL", () => {
  let database: typeof import("@workspace/db"), app: express.Express;
  beforeAll(async () => {
    assertFreshLocalTestDatabaseEnvironment(process.env);
    process.env.WORK_HUB_ENABLED = "1";
    database = await import("@workspace/db");
    app = express().use(cookieParser()).use(express.json()).use("/api", (await import("./workHubOperations")).default);
  });
  async function fixture() {
    const { pool, db, usersTable } = database, { eq } = await import("drizzle-orm"), { resolveContext } = await import("./auth");
    const seed = randomUUID();
    const partner = (await pool.query("insert into partners(name,contact_name,contact_email) values($1,'Fixture','fixture@example.invalid') returning id", [seed])).rows[0].id;
    const vendor = (await pool.query("insert into vendors(name,contact_name,contact_email) values($1,'Fixture','fixture@example.invalid') returning id", [seed])).rows[0].id;
    const site = (await pool.query("insert into site_locations(partner_id,name,address,site_code,latitude,longitude) values($1,$2,'Fixture',$2,30,-100) returning id", [partner, seed])).rows[0].id;
    const work = (await pool.query("insert into work_types(partner_id,name,category) values($1,$2,'Fixture') returning id", [partner, seed])).rows[0].id;
    const ticket = (await pool.query("insert into tickets(site_location_id,vendor_id,work_type_id,status) values($1,$2,$3,'submitted') returning *", [site, vendor, work])).rows[0];
    const people = [] as { id: number; cookie: string }[];
    for (let i = 0; i < 5; i++) {
      const id = (await pool.query("insert into users(username,password_hash,role,display_name) values($1,'unusable-fixture','partner',$2) returning id", [seed + i, `Reviewer ${i + 1}`])).rows[0].id;
      const membership = (await pool.query("insert into user_org_memberships(user_id,org_type,partner_id,role) values($1,'partner',$2,$3) returning id", [id, partner, i === 0 ? "admin" : "member"])).rows[0].id;
      await pool.query("update users set active_membership_id=$1 where id=$2", [membership, id]);
      const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id));
      people.push({ id, cookie: buildTestCookie({ ...(await resolveContext(user)), userId: id, sv: user.sessionVersion }) });
    }
    const owner = { type: "partner", id: partner }, context = { kind: "ticket", id: ticket.id };
    const content: Omit<TicketSubmission, "digest"> = { revision: 1, submittedAt: new Date().toISOString(), submittedById: people[0].id,
      ticketId: ticket.id, jobId: null, afe: null, ticket: {}, job: null, lineItems: [], notes: [], checkIns: [], gps: [], gate: null };
    const proof = { ...content, digest: submissionDigest(content) };
    await pool.query("update tickets set submission_revision=1,proof_submissions=$1::jsonb where id=$2", [JSON.stringify([proof]), ticket.id]);
    ticket.submission_revision = 1;
    const command = (payload: unknown, operationId = randomUUID()) => ({ owner, context, operationId, payloadVersion: 1, expectedVersion: null, payload });
    const stages = people.map((person, i) => ({ key: `role-${i}`, label: `Internal role ${i + 1}`, approverUserId: person.id, stampText: `Stamp ${i + 1}` }));
    return { partner, ticket, people, owner, proof, command, stages };
  }
  it("enforces five signers, preserves stamps and idempotent receipts, and invalidates older revision approvals", async () => {
    const f = await fixture();
    const created = await request(app).post("/api/work-hub/admin/approvals").set("Cookie", f.people[0].cookie).send(f.command({ subjectType: "ticket", subjectId: String(f.ticket.id), subjectVersion: 1, mode: "ordered", stages: f.stages }));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const routeId = created.body.resource.id;
    const steps = (await database.pool.query("select * from work_hub_approval_steps where request_id=$1 order by step_order", [routeId])).rows;
    expect(steps).toHaveLength(5);
    const decide = (index: number, body = f.command({ decision: "approved", stepId: steps[index].id })) => request(app).post(`/api/work-hub/admin/approvals/${routeId}/decide`).set("Cookie", f.people[index].cookie).send(body);
    expect((await decide(4)).status).toBe(409);
    for (let i = 0; i < 4; i++) expect((await decide(i)).status).toBe(200);
    await expect(assertTicketApprovalRouteComplete(database.db, f.ticket, f.proof.digest)).rejects.toThrow(/every required/);
    const finalCommand = f.command({ decision: "approved", stepId: steps[4].id });
    expect((await decide(4, finalCommand)).body.resource.status).toBe("approved");
    expect((await decide(4, finalCommand)).body.replayed).toBe(true);
    await expect(assertTicketApprovalRouteComplete(database.db, f.ticket, f.proof.digest)).resolves.toBeUndefined();
    const read = await request(app).get(`/api/work-hub/tickets/${f.ticket.id}/approval-route?ownerType=partner&ownerId=${f.partner}`).set("Cookie", f.people[0].cookie);
    expect(read.status, JSON.stringify(read.body)).toBe(200);
    expect(read.body.requests[0].definition.stages[0]).toMatchObject({ label: "Internal role 1", stampText: "Stamp 1" });
    expect(read.body.requests[0].steps[0]).toMatchObject({ stamp: { signerName: "Reviewer 1", proofDigest: f.proof.digest } });
    expect((await database.pool.query("select id from work_hub_audit_log where subject_id=$1 and action='approval.approved'", [routeId])).rows).toHaveLength(5);
    await database.pool.query("update tickets set submission_revision=2 where id=$1", [f.ticket.id]);
    await expect(assertTicketApprovalRouteComplete(database.db, { ...f.ticket, submission_revision: 2 }, "new-digest")).rejects.toThrow();
    expect((await decide(4)).status).toBe(409);
    const queue = await request(app).get("/api/work-hub/required-actions").set("Cookie", f.people[0].cookie);
    expect(queue.status).toBe(200);
    expect(queue.body.approvals.some((item: any) => item.request.id === routeId)).toBe(false);
  });
  it("automatically snapshots reusable partner roles into the submitted proof and prepares all five sign-offs", async () => {
    const f = await fixture();
    const definition = { mode: "ordered", stages: f.stages };
    await database.pool.query("insert into vendor_partner_billing_settings(vendor_id,partner_id,ticket_routing_profile) values($1,$2,$3::jsonb)", [f.ticket.vendor_id, f.partner, JSON.stringify({ version: 7, approvalRoutes: { partner: definition } })]);
    const proof = await database.db.transaction(tx => freezeTicketSubmission(tx, f.ticket.id, f.people[0].id));
    expect(proof).toMatchObject({ revision: 2, approvalProfileVersion: 7, approvalRoutes: { partner: definition } });
    const read = await request(app).get(`/api/work-hub/tickets/${f.ticket.id}/approval-route?ownerType=partner&ownerId=${f.partner}`).set("Cookie", f.people[0].cookie);
    expect(read.status, JSON.stringify(read.body)).toBe(200);
    expect(read.body.requests[0]).toMatchObject({ subjectVersion: 2, status: "pending", definition: { policySource: "ticket-routing-profile", proofDigest: proof.digest } });
    expect(read.body.requests[0].steps).toHaveLength(5);
    await expect(assertTicketApprovalRouteComplete(database.db, { ...f.ticket, submission_revision: 2 }, proof.digest, proof.approvalRoutes)).rejects.toThrow();
  });
  it("rolls back the proof revision when a required signer is no longer active", async () => {
    const f = await fixture();
    await database.pool.query("insert into vendor_partner_billing_settings(vendor_id,partner_id,ticket_routing_profile) values($1,$2,$3::jsonb)", [f.ticket.vendor_id, f.partner, JSON.stringify({ version: 1, approvalRoutes: { partner: { mode: "ordered", stages: f.stages } } })]);
    await database.pool.query("update users set suspended_at=now() where id=$1", [f.people[4].id]);
    await expect(database.db.transaction(tx => freezeTicketSubmission(tx, f.ticket.id, f.people[0].id))).rejects.toThrow(/no current company member/);
    const saved = (await database.pool.query("select submission_revision,proof_submissions from tickets where id=$1", [f.ticket.id])).rows[0];
    expect(saved.submission_revision).toBe(1); expect(saved.proof_submissions).toHaveLength(1);
    expect((await database.pool.query("select id from work_hub_approval_requests where subject_type='ticket' and subject_id=$1", [String(f.ticket.id)])).rows).toHaveLength(0);
  });
  it("returns rejected work for correction and preserves its reason, proof and status audit", async () => {
    const f = await fixture();
    const created = await request(app).post("/api/work-hub/admin/approvals").set("Cookie", f.people[0].cookie).send(f.command({ subjectType: "ticket", subjectId: String(f.ticket.id), subjectVersion: 1, mode: "parallel", stages: f.stages }));
    expect(created.status).toBe(201);
    const routeId = created.body.resource.id;
    const step = (await database.pool.query("select id from work_hub_approval_steps where request_id=$1 and approver_user_id=$2", [routeId, f.people[2].id])).rows[0];
    const command = f.command({ decision: "rejected", stepId: step.id, comment: "Completion photo is missing" });
    const decide = () => request(app).post(`/api/work-hub/admin/approvals/${routeId}/decide`).set("Cookie", f.people[2].cookie).send(command);
    expect((await decide()).status).toBe(200);
    // Receipt replay remains available after the ticket has left submitted status.
    expect((await decide()).body.replayed).toBe(true);
    const saved = (await database.pool.query("select status,kickback_reason,submission_revision,proof_submissions from tickets where id=$1", [f.ticket.id])).rows[0];
    expect(saved).toMatchObject({ status: "kicked_back", kickback_reason: "Completion photo is missing", submission_revision: 1 });
    expect(saved.proof_submissions).toHaveLength(1);
    const history = (await database.pool.query("select * from ticket_status_history where ticket_id=$1", [f.ticket.id])).rows;
    expect(history).toHaveLength(1); expect(history[0]).toMatchObject({ from_status: "submitted", to_status: "kicked_back", actor_user_id: f.people[2].id });
  });
});
