import { beforeEach, expect, it, vi } from "vitest";
import { emptyTicketRouting } from "@workspace/gate-booth";
const m = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn() }));
vi.mock("@workspace/db", () => ({ pool: { connect: async () => ({ query: m.query, release: m.release }) } }));
import { editTicketRouting, readTicketRouting, transitionTicketRouting } from "./ticket-routing";
const actor = { userId: 7, role: "vendor", vendorId: 3, sv: 1, activeMembershipId: 5 };
const operationId = "00000000-0000-4000-8000-000000000001";
let row: any, catalog: any[], prior: any;
beforeEach(() => {
  vi.clearAllMocks(); catalog = []; prior = null;
  row = { id: 9, vendor_id: 3, partner_id: 2, partner_name: "Partner", site_name: "Site", partner_tracking_number: null, submission_routing: null };
  m.query.mockImplementation(async (sql: string) => {
    if (sql.startsWith("SELECT t.id")) return { rows: row ? [row] : [] };
    if (sql.startsWith("SELECT w.id")) return { rows: catalog };
    if (sql.startsWith("SELECT tool_input")) return { rows: prior ? [prior] : [] };
    return { rows: [] };
  });
});
const edit = () => ({ operationId, expectedVersion: 0, fields: emptyTicketRouting().fields, profile: emptyTicketRouting().profile, allocations: [] });
it("requires company administration and prevents changing the other company's approval roles", async () => {
  const definition = { mode: "ordered" as const, stages: [{ key: "review", label: "Internal review", approverUserId: 7, stampText: "Reviewed" }] };
  const input = edit(); input.profile.approvalRoutes = { vendor: definition };
  await expect(editTicketRouting(actor, 9, input)).rejects.toMatchObject({ status: 403 });
  row.can_save_partner_defaults = true;
  const saved = await editTicketRouting(actor, 9, input);
  expect(saved.profile.approvalRoutes).toEqual({ vendor: definition });
  vi.clearAllMocks();
  input.profile.approvalRoutes = { partner: definition };
  await expect(editTicketRouting(actor, 9, input)).rejects.toMatchObject({ status: 403 });
  expect(m.query.mock.calls.some(([query]) => query.startsWith("UPDATE tickets"))).toBe(false);
});
it("rejects unassigned reusable approval roles before saving", async () => {
  const input = edit(); input.profile.approvalRoutes = { partner: { mode: "ordered", stages: [{ key: "review", label: "Review", approverUserId: 0 }] } };
  await expect(editTicketRouting(actor, 9, input)).rejects.toThrow();
  expect(m.query).not.toHaveBeenCalled();
});
it("preserves the other company's newer default roles when saving from an older ticket snapshot", async () => {
  const older = { mode: "ordered", stages: [{ key: "old", label: "Old partner role", approverUserId: 8 }] };
  const newer = { mode: "ordered", stages: [{ key: "new", label: "New partner role", approverUserId: 9 }] };
  const input = edit(); input.profile.approvalRoutes = { partner: older as any, vendor: { mode: "ordered", stages: [{ key: "office", label: "Vendor office", approverUserId: 7 }] } };
  row.can_save_partner_defaults = true;
  row.submission_routing = { ...emptyTicketRouting(), profile: { ...emptyTicketRouting().profile, approvalRoutes: { partner: older } } };
  const previous = m.query.getMockImplementation()!;
  m.query.mockImplementation(async (query: string, ...args: unknown[]) => query.startsWith("SELECT ticket_routing_profile") ? { rows: [{ ticket_routing_profile: { version: 3, approvalRoutes: { partner: newer } } }] } : previous(query, ...args));
  await editTicketRouting(actor, 9, { ...input, saveAsPartnerDefault: true, expectedPartnerProfileVersion: 3 });
  const saved = m.query.mock.calls.find(([query]) => query.startsWith("INSERT INTO vendor_partner_billing_settings"));
  expect(JSON.parse(saved![1][2]).approvalRoutes).toEqual({ partner: newer, vendor: input.profile.approvalRoutes.vendor });
});
it("retains leading zeros and resolves a unique exact partner catalog code, separate from GL", async () => {
  catalog = [{ partnerWorkTypeId: 20, name: "Gatekeeping", canonicalServiceId: 4, mappingVersion: 2, catalogSourceHash: "hash", code: "SEC-001" }];
  const input = edit(); input.fields.partnerTrackingNumber = "0001"; input.fields.serviceCode = "SEC-001"; input.fields.glCode = "6000";
  const saved = await editTicketRouting(actor, 9, input);
  expect(saved.fields).toMatchObject({ partnerTrackingNumber: "0001", serviceCode: "SEC-001", glCode: "6000" });
  expect(saved.serviceBinding).toMatchObject({ partnerWorkTypeId: 20, code: "SEC-001", canonicalServiceId: 4 });
  expect(m.query.mock.calls.find(([sql]) => sql.startsWith("UPDATE tickets"))?.[1][1]).toBe("0001");
});
it("rejects invented and ambiguous codes without changing the ticket", async () => {
  const input = edit(); input.fields.serviceCode = "invented";
  await expect(editTicketRouting(actor, 9, input)).rejects.toMatchObject({ status: 409, code: "ticket_routing.catalog_match_required" });
  expect(m.query.mock.calls.some(([sql]) => sql.startsWith("UPDATE tickets"))).toBe(false);
  catalog = [{ partnerWorkTypeId: 20, code: "invented" }, { partnerWorkTypeId: 21, code: "invented" }];
  await expect(editTicketRouting(actor, 9, input)).rejects.toMatchObject({ status: 409 });
});
it("checks current session and tenant access before returning any receipt", async () => {
  row = null;
  await expect(readTicketRouting(actor, 9)).rejects.toMatchObject({ status: 404 });
  const [sql, args] = m.query.mock.calls.find(([sql]) => sql.startsWith("SELECT t.id"))!;
  expect(sql).toContain("u.session_version=$3"); expect(sql).toContain("m.id=$7");
  expect(args).toEqual([9, 7, 1, "vendor", 3, null, 5]);
  expect(m.release).toHaveBeenCalledOnce();
});
it("does not silently recode a submitted revision when the catalog changes", async () => {
  row.submission_routing = { ...emptyTicketRouting(), stage: "sent" };
  catalog = [{ partnerWorkTypeId: 20, code: "NEW" }];
  const result = await readTicketRouting(actor, 9);
  expect(result.document.fields.serviceCode).toBe("");
});
it("rejects stale edits and vendor-recorded partner approvals", async () => {
  row.submission_routing = { ...emptyTicketRouting(), version: 3, stage: "preparation" };
  await expect(editTicketRouting(actor, 9, edit())).rejects.toMatchObject({ code: "ticket_routing.version_changed" });
  await expect(transitionTicketRouting(actor, 9, { operationId, expectedVersion: 3, stage: "field_review", reference: "signed-paper", note: "", amountCents: null })).rejects.toMatchObject({ status: 403 });
});
it("saves administrator defaults without altering billing rates and rejects non-administrators", async () => {
  const input = { ...edit(), saveAsPartnerDefault:true, expectedPartnerProfileVersion:null };
  await expect(editTicketRouting(actor,9,input)).rejects.toMatchObject({status:403});
  row.can_save_partner_defaults = true;
  const result = await editTicketRouting(actor,9,input);
  expect(result.profile.version).toBe(1);
  const [sql,args] = m.query.mock.calls.find(([sql])=>sql.startsWith("INSERT INTO vendor_partner_billing_settings"))!;
  expect(sql).toContain("DO UPDATE SET ticket_routing_profile=excluded.ticket_routing_profile");
  expect(sql).not.toContain("payment_terms_days");
  expect(args.slice(0,2)).toEqual([3,2]);
});
it("does not overwrite another administrator's newer partner defaults", async () => {
  row.can_save_partner_defaults = true;
  const previous = m.query.getMockImplementation()!;
  m.query.mockImplementation((sql:string,...args:any[])=>sql.startsWith("SELECT ticket_routing_profile") ? Promise.resolve({rows:[{ticket_routing_profile:{version:2}}]}) : previous(sql,...args));
  await expect(editTicketRouting(actor,9,{...edit(),saveAsPartnerDefault:true,expectedPartnerProfileVersion:1})).rejects.toMatchObject({code:"ticket_routing.profile_changed"});
  expect(m.query.mock.calls.some(([sql])=>sql.startsWith("INSERT INTO vendor_partner_billing_settings"))).toBe(false);
});
it("allows a late partner reference without recoding a paid or frozen claim", async () => {
  const doc = emptyTicketRouting(); doc.stage="reconciled"; doc.fields.serviceCode="OLD-CATALOG-CODE";
  row.status="funds_dispersed"; row.submission_routing=doc;
  const result=await editTicketRouting(actor,9,{...edit(),fields:{...doc.fields,partnerTrackingNumber:"0001"}});
  expect(result.fields).toMatchObject({partnerTrackingNumber:"0001",serviceCode:"OLD-CATALOG-CODE"});
  expect(result.stage).toBe("reconciled");
  expect(m.query.mock.calls.some(([sql])=>sql.startsWith("SELECT w.id"))).toBe(false);
});
it("requires the established correction workflow before changing approved claim coding", async () => {
  row.status="approved";
  await expect(editTicketRouting(actor,9,{...edit(),fields:{...edit().fields,afe:"NEW-AFE"}})).rejects.toMatchObject({code:"ticket_routing.approved_claim"});
  expect(m.query.mock.calls.some(([sql])=>sql.startsWith("UPDATE tickets"))).toBe(false);
});
