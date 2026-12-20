vi.mock("../services/asset-hold-release", () => ({readAssetHolds:async()=>[],authorizeAssetHoldRelease:vi.fn(),createAssetHoldReleaseService:vi.fn()}));
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildTestCookie } from "../test-utils/session";
import { createMemoryAssetRepository, type AssetRepository } from "../services/assets";
import canonicalSummary from "../test-fixtures/asset-summary.json";

const state = vi.hoisted(() => ({
  repository: null as AssetRepository | null,
  holderName: null as string | null,
  revoked: false,
  revokeManagerDuringRead: false,
  managerReads: 0,
  position: null as string | null,
  policy: { photosRequiredOnCheckout: false, photosRequiredOnReturn: false, expectedReturnRequired: false, supervisorApprovalRequired: false, identifierRequired: false },
}));
vi.mock("../assistant/chatgpt-grant-store", () => ({ validateAssistantSession: async (session: unknown) => { if (state.revoked) throw new Error("revoked"); return session; } }));
vi.mock("../services/asset-database-repository", () => ({ databaseAssetRepository: {
  create: (...args: Parameters<AssetRepository["create"]>) => state.repository!.create(...args),
  get: (...args: Parameters<AssetRepository["get"]>) => state.repository!.get(...args),
  find: (...args: Parameters<AssetRepository["find"]>) => state.repository!.find(...args),
  save: (...args: Parameters<AssetRepository["save"]>) => state.repository!.save(...args),
  all: (...args: Parameters<AssetRepository["all"]>) => state.repository!.all(...args),
} }));
vi.mock("@workspace/db", async (importOriginal) => {
  const original = await importOriginal<typeof import("@workspace/db")>();
  return { ...original, pool: { query: async () => ({ rows: [{ user_id: 12, display_name: "Synthetic coworker" }] }) }, db: { execute: async () => ({ rows: state.position ? [{ job_title: state.position, roles: [], staff_role_catalog: null }] : [] }), select: () => ({ from: (table: unknown) => ({
    innerJoin: () => ({ where: async () => state.revokeManagerDuringRead && ++state.managerReads === 1 ? [{ role: "asset_manager" }] : [] }),
    where: () => table === original.usersTable
      ? { limit: async () => state.holderName ? [{ displayName: state.holderName }] : [] }
      : table === original.userOrgMembershipsTable
      ? Promise.resolve([{ orgType: "vendor", vendorId: 7, partnerId: null }])
      : { limit: async () => [state.policy] },
  }) }) } };
});
import assetsRouter from "./implementationAAssets";

const app = express().use(express.json()).use(cookieParser()).use(assetsRouter);
const owner = { type: "vendor" as const, id: 7 };
const gatekeeper = buildTestCookie({ userId: 11, role: "field_employee", vendorId: 7, vendorRole: "gatekeeper" });
const otherGatekeeper = buildTestCookie({ userId: 15, role: "field_employee", vendorId: 7, vendorRole: "gatekeeper" });
const supervisor = buildTestCookie({ userId: 12, role: "field_employee", vendorId: 7, vendorRole: "gate_supervisor" });
const admin = buildTestCookie({ userId: 13, role: "vendor", vendorId: 7, membershipRole: "admin" });
const member = buildTestCookie({ userId: 14, role: "field_employee", vendorId: 7, membershipRole: "member" });
const command = (version: number, operationId = crypto.randomUUID()) => ({ operationId, expectedVersion: version, condition: "good", confirmed: true, photos: [] });

beforeEach(() => {
  state.repository = createMemoryAssetRepository();
  state.holderName = null;
  state.revoked = false;
  state.revokeManagerDuringRead = false;
  state.managerReads = 0;
  state.position = null;
  state.policy = { photosRequiredOnCheckout: false, photosRequiredOnReturn: false, expectedReturnRequired: false, supervisorApprovalRequired: false, identifierRequired: false };
});

describe("asset inventory and custody routes", () => {
  it("connects an active Inventory Coordinator assignment to inventory creation and revokes it immediately", async () => {
    const input = { name: "Assigned inventory tool", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [] };
    state.position = "Inventory Coordinator";
    const allowed = await request(app).post("/implementation-a/assets").set("Cookie", member).send(input);
    expect(allowed.status).toBe(201);
    state.position = null;
    const denied = await request(app).post("/implementation-a/assets").set("Cookie", member).send(input);
    expect(denied.status).toBe(403);
  });
  it("rechecks a managed Asset Manager grant after asynchronous reads even when the session remains valid", async () => {
    const asset = await state.repository!.create({ name: "Synthetic held tool", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [], provisional: false });
    await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", admin).send({ ...command(1), holderUserId: 11 });
    const path = `/implementation-a/assets/${asset.id}`;
    for (const action of ["choices", "readback", "transfer"]) {
      state.revokeManagerDuringRead = true; state.managerReads = 0;
      const input = { ...command(2), toHolderUserId: 12 };
      const response = action === "choices" ? await request(app).get(`${path}/transfer-recipients`).set("Cookie", member)
        : action === "readback" ? await request(app).get(`${path}/transfers/${input.operationId}`).set("Cookie", member)
        : await request(app).post(`${path}/transfer`).set("Cookie", member).send(input);
      expect(response.status).toBe(403);
      expect(response.body.code).toBe("asset.transfer_forbidden");
      expect(state.managerReads).toBe(2);
      expect(await state.repository!.get(asset.id)).toMatchObject({ holderUserId: 11, version: 2 });
    }
  });
  it("offers scoped transfer choices and reconciles only an exact saved own transfer", async () => {
    const asset = await state.repository!.create({ name: "Synthetic tool", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [], provisional: false });
    await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", admin).send({ ...command(1), holderUserId: 11 });
    const path = `/implementation-a/assets/${asset.id}`;
    const choices = await request(app).get(`${path}/transfer-recipients`).set("Cookie", gatekeeper);
    expect(choices.status).toBe(200);
    expect(choices.body).toMatchObject({ actorUserId: 11, holderUserId: 11, version: 2, canTransfer: true, recipients: [{ userId: 12, displayName: "Synthetic coworker" }] });
    expect((await request(app).get(`${path}/transfer-recipients`).set("Cookie", otherGatekeeper)).status).toBe(403);
    expect((await request(app).get(`${path}/transfer-recipients`).set("Cookie", member)).status).toBe(403);
    const input = { ...command(2), toHolderUserId: 12, note: "Recorded custody transfer" };
    expect((await request(app).get(`${path}/transfers/${input.operationId}`).set("Cookie", gatekeeper)).body.receipt).toBeNull();
    expect((await request(app).post(`${path}/transfer`).set("Cookie", gatekeeper).send(input)).body.status).toBe("applied");
    const receipt = await request(app).get(`${path}/transfers/${input.operationId}`).set("Cookie", gatekeeper);
    expect(receipt.body).toMatchObject({ currentVersion: 3, receipt: { actorUserId: 11, fromHolderUserId: 11, toHolderUserId: 12, operationId: input.operationId, physicalHandoffVerified: false } });
    expect((await request(app).post(`${path}/transfer`).set("Cookie", gatekeeper).send(input)).body.status).toBe("applied");
    state.revoked = true;
    expect((await request(app).get(`${path}/transfers/${input.operationId}`).set("Cookie", gatekeeper)).status).toBe(403);
    expect((await request(app).post(`${path}/transfer`).set("Cookie", gatekeeper).send(input)).status).toBe(403);
  });
  it("attributes a hold to the authenticated administrator rather than a supplied actor", async () => {
    const asset = await state.repository!.create({ name: "Synthetic radio", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [], provisional: false });
    const response = await request(app).post(`/implementation-a/assets/${asset.id}/hold`).set("Cookie", admin).send({ reason: "Inspect before reissue", expectedVersion: 1, actorUserId: 999 });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "held", version: 2 });
    expect((await state.repository!.get(asset.id))!.history.at(-1)).toMatchObject({ type: "hold", actorUserId: 13, note: "Inspect before reissue" });
  });
  it("does not reveal or modify a foreign asset through provisional registration", async () => {
    const identifier = { kind: "plate" as const, jurisdiction: "TX", value: "FOREIGN1" };
    const foreign = await state.repository!.create({ name: "Private truck", category: "vehicle", legalOwner: "Other company", responsibleOwner: { type: "vendor", id: 8 }, aliases: [identifier], provisional: false });
    const response = await request(app).post("/implementation-a/assets/provisional").set("Cookie", admin).send({ identifier });
    expect(response.status).toBe(404);
    expect(JSON.stringify(response.body)).not.toContain("Private truck");
    expect(await state.repository!.get(foreign.id)).toEqual(foreign);
    expect(await state.repository!.all(foreign.responsibleOwner)).toHaveLength(1);
    expect(await state.repository!.all(owner)).toHaveLength(0);
  });
  it.each(["admin-issued", "transferred"])("lets the current recipient verify %s equipment and serializes a safe custodian", async (kind) => {
    const asset = await state.repository!.create({ name: "Issued radio", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [], provisional: false });
    const issued = await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", admin).send({ ...command(1), holderUserId: kind === "admin-issued" ? 11 : 13 });
    expect(issued.body.status).toBe("applied");
    let version = 2;
    if (kind === "transferred") {
      const moved = await request(app).post(`/implementation-a/assets/${asset.id}/transfer`).set("Cookie", supervisor).send({ ...command(2), toHolderUserId: 11 });
      expect(moved.body.status).toBe("applied");
      version = 3;
    }
    const list = await request(app).get("/implementation-a/assets").set("Cookie", gatekeeper);
    const savedCheckout = (await state.repository!.get(asset.id))!.history.find(event => event.type === "checkout")!;
    expect(list.body.assets[0]).toEqual({ ...canonicalSummary, capabilities: { ...canonicalSummary.capabilities, canTransfer: true }, id: asset.id, version, checkedOutAt: savedCheckout.occurredAt.toISOString(), custodyDays: 0 });
    const input = command(version);
    const verified = await request(app).post(`/implementation-a/assets/${asset.id}/verify-issued`).set("Cookie", gatekeeper).send(input);
    expect(verified.body.status).toBe("applied");
    expect((await request(app).post(`/implementation-a/assets/${asset.id}/verify-issued`).set("Cookie", otherGatekeeper).send(command(version + 1))).status).toBe(403);
    expect((await request(app).post(`/implementation-a/assets/${asset.id}/verify-issued`).set("Cookie", gatekeeper).send(input)).body.version).toBe(version + 1);
  });
  it("returns canonical assets and capability object to a gatekeeper", async () => {
    await state.repository!.create({ name: "Radio", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [], provisional: false });
    const response = await request(app).get("/implementation-a/assets").set("Cookie", gatekeeper);
    expect(response.status).toBe(200);
    expect(response.body).toEqual(expect.objectContaining({ assets: expect.any(Array), capabilities: expect.objectContaining({ canCheckOutAsset: true, canVerifyIssuedAsset: true, canManageAsset: false }) }));
    expect(response.body.assets[0]).toMatchObject({ name: "Radio", currentLocation: null });
  });

  it("labels the entire authorized inventory complete, including inventories over a page-sized count", async () => {
    for (let i=0;i<105;i++) await state.repository!.create({ name:`Synthetic asset ${i}`,category:"equipment",legalOwner:"Vendor",responsibleOwner:owner,aliases:[],provisional:false });
    await state.repository!.create({ name:"Foreign asset",category:"equipment",legalOwner:"Other",responsibleOwner:{type:"vendor",id:8},aliases:[],provisional:false });
    const response=await request(app).get("/implementation-a/assets").set("Cookie",admin);
    expect(response.status).toBe(200);
    expect(response.body.assets).toHaveLength(105);
    expect(response.body.page).toMatchObject({returnedCount:105,total:105,complete:true,paginated:false,hasMore:false,nextCursor:null,scope:"all_authorized_company_assets"});
    expect(response.body.assets.some((asset:any)=>asset.name==="Foreign asset")).toBe(false);
  });

  it("states an empty authorized inventory is complete rather than unavailable", async () => {
    const response=await request(app).get("/implementation-a/assets").set("Cookie",admin);
    expect(response.status).toBe(200);
    expect(response.body.page).toMatchObject({returnedCount:0,total:0,complete:true,hasMore:false,nextCursor:null});
  });

  it("denies catalog mutation to a gatekeeper", async () => {
    const response = await request(app).post("/implementation-a/assets").set("Cookie", gatekeeper).send({ name: "Radio", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [] });
    expect(response.status).toBe(403);
  });

  it("denies custody changes to an ordinary vendor member", async () => {
    const asset = await state.repository!.create({ name: "Radio", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [], provisional: false });
    expect((await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", member).send(command(1))).status).toBe(403);
    const condition = await request(app).post(`/implementation-a/assets/${asset.id}/condition`).set("Cookie", member).send({ condition: "damaged", expectedVersion: 1 });
    expect(condition.status).toBe(403);
  });

  it("lets an admin manage the catalog", async () => {
    const response = await request(app).post("/implementation-a/assets").set("Cookie", admin).send({ name: "Radio", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [] });
    expect(response.status).toBe(201);
  });

  it("keeps an organization admin inside their owner on every custody action", async () => {
    const foreign = await state.repository!.create({ name: "Other radio", category: "equipment", legalOwner: "Other", responsibleOwner: { type: "vendor", id: 8 }, aliases: [], provisional: false });
    const paths = ["checkout", "return", "verify-issued"];
    for (const action of paths) {
      const response = await request(app).post(`/implementation-a/assets/${foreign.id}/${action}`).set("Cookie", admin).send(command(1));
      expect(response.status, action).toBe(404);
    }
  });

  it("applies gatekeeper self checkout once and rejects a stale version", async () => {
    const asset = await state.repository!.create({ name: "Radio", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [], provisional: false });
    const first = await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", gatekeeper).send(command(1));
    expect(first.body).toMatchObject({ status: "applied", asset: { holderUserId: 11, version: 2 } });
    const stale = await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", gatekeeper).send(command(1));
    expect(stale.body).toMatchObject({ status: "conflict", code: "asset.version_conflict" });
  });

  it("replays an exact checkout after policy changes without applying it again", async () => {
    const asset = await state.repository!.create({ name: "Radio", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [], provisional: false });
    const input = command(1);
    expect((await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", gatekeeper).send(input)).body.status).toBe("applied");
    state.policy.photosRequiredOnCheckout = true;
    state.policy.expectedReturnRequired = true;
    const replay = await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", gatekeeper).send(input);
    expect(replay.body).toMatchObject({ status: "applied", version: 2 });
  });

  it("blocks checkout when held or category evidence is missing", async () => {
    const asset = await state.repository!.create({ name: "Radio", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [], provisional: false });
    state.policy.photosRequiredOnCheckout = true;
    state.policy.expectedReturnRequired = true;
    const missing = await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", gatekeeper).send(command(1));
    expect(missing.body.code).toBe("asset.checkout_photos_required");
    const complete = await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", gatekeeper).send({ ...command(1), photos: ["https://example.test/radio.jpg"], expectedReturnAt: "2026-10-01T12:00:00Z" });
    expect(complete.body.status).toBe("applied");
    await state.repository!.save({ ...complete.body.asset, expectedReturnAt: new Date("2026-10-01T12:00:00Z"), status: "held" }, 2);
    const held = await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", gatekeeper).send({ ...command(3), photos: ["https://example.test/radio.jpg"], expectedReturnAt: "2026-10-01T12:00:00Z" });
    expect(held.body).toMatchObject({ status: "blocked", code: "asset.on_hold" });
  });

  it("requires supervisor approval when category policy says so", async () => {
    const asset = await state.repository!.create({ name: "Radio", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [], provisional: false });
    state.policy.supervisorApprovalRequired = true;
    const denied = await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", gatekeeper).send(command(1));
    expect(denied.status).toBe(403);
    const approved = await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", supervisor).send(command(1));
    expect(approved.body).toMatchObject({ status: "applied", asset: { holderUserId: 12 } });
  });

  it("lets a gatekeeper verify only an asset they issued and a supervisor oversee crew custody", async () => {
    const asset = await state.repository!.create({ name: "Radio", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [], provisional: false });
    const checked = await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", gatekeeper).send(command(1));
    expect(checked.body.status).toBe("applied");
    const denied = await request(app).post(`/implementation-a/assets/${asset.id}/verify-issued`).set("Cookie", member).send(command(2));
    expect(denied.status).toBe(403);
    const notIssuer = await request(app).post(`/implementation-a/assets/${asset.id}/verify-issued`).set("Cookie", otherGatekeeper).send(command(2));
    expect(notIssuer.status).toBe(403);
    const verified = await request(app).post(`/implementation-a/assets/${asset.id}/verify-issued`).set("Cookie", gatekeeper).send(command(2));
    expect(verified.body).toMatchObject({ status: "applied", asset: { version: 3 } });
    const oversight = await request(app).post(`/implementation-a/assets/${asset.id}/return`).set("Cookie", supervisor).send(command(3));
    expect(oversight.body).toMatchObject({ status: "applied", asset: { holderUserId: null } });
  });

  it("accepts the same return operation after custody is cleared", async () => {
    const asset = await state.repository!.create({ name: "Radio", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [], provisional: false });
    await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", gatekeeper).send(command(1));
    const input = command(2);
    const first = await request(app).post(`/implementation-a/assets/${asset.id}/return`).set("Cookie", gatekeeper).send(input);
    const retry = await request(app).post(`/implementation-a/assets/${asset.id}/return`).set("Cookie", gatekeeper).send(input);
    expect(first.body).toMatchObject({ status: "applied", version: 3 });
    expect(retry.body).toMatchObject({ status: "applied", version: 3 });
  });

  it("replays a transfer only for the original recipient and evidence", async () => {
    const asset = await state.repository!.create({ name: "Radio", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [], provisional: false });
    await request(app).post(`/implementation-a/assets/${asset.id}/checkout`).set("Cookie", gatekeeper).send(command(1));
    const input = { ...command(2), toHolderUserId: 12, note: "handoff", photos: ["https://example.test/first.jpg"] };
    const first = await request(app).post(`/implementation-a/assets/${asset.id}/transfer`).set("Cookie", supervisor).send(input);
    expect(first.body).toMatchObject({ status: "applied", asset: { holderUserId: 12, currentLocationId: "12" } });
    const retry = await request(app).post(`/implementation-a/assets/${asset.id}/transfer`).set("Cookie", supervisor).send(input);
    expect(retry.body).toMatchObject({ status: "applied", version: 3 });
    const altered = await request(app).post(`/implementation-a/assets/${asset.id}/transfer`).set("Cookie", supervisor).send({ ...input, photos: ["https://example.test/second.jpg"] });
    expect(altered.body).toMatchObject({ status: "conflict", code: "asset.operation_reused" });
  });
});

it("filters long-held custody while reporting unknown dates separately", async () => {
  const old = await state.repository!.create({ name: "Old radio", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [], provisional: false });
  const unknown = await state.repository!.create({ name: "Undated radio", category: "equipment", legalOwner: "Vendor", responsibleOwner: owner, aliases: [], provisional: false });
  await state.repository!.save({ ...old, status: "checked_out", holderUserId: 11, history: [{ id: crypto.randomUUID(), type: "checkout", toHolderUserId: 11, fromHolderUserId: null, occurredAt: new Date(Date.now() - 91 * 86400000) }] }, old.version);
  await state.repository!.save({ ...unknown, status: "checked_out", holderUserId: 11 }, unknown.version);
  const result = await request(app).get("/implementation-a/assets?checkedOutLongerThanDays=90").set("Cookie", admin);
  expect(result.status).toBe(200);
  expect(result.body.assets.map((row: { id: string }) => row.id)).toEqual([old.id]);
  expect(result.body.unknownCustodyDates.map((row: { id: string }) => row.id)).toEqual([unknown.id]);
  expect((await request(app).get("/implementation-a/assets?checkedOutLongerThanDays=-1").set("Cookie", admin)).status).toBe(400);
});

it("keeps long-held custody reports inside the connected company", async () => {
  const foreign = await state.repository!.create({ name: "Foreign long-held truck", category: "vehicle", legalOwner: "Foreign vendor", responsibleOwner: { type: "vendor", id: 8 }, aliases: [], provisional: false });
  await state.repository!.save({ ...foreign, status: "checked_out", holderUserId: 99, history: [{ id: crypto.randomUUID(), type: "checkout", occurredAt: new Date(Date.now() - 100 * 86400000), actorUserId: 99, toHolderUserId: 99 }] }, foreign.version);
  const response = await request(app).get("/implementation-a/assets?checkedOutLongerThanDays=90").set("Cookie", admin);
  expect(response.status).toBe(200);
  expect(response.body.assets).toEqual([]);
  expect(response.body.unknownCustodyDates).toEqual([]);
  expect(JSON.stringify(response.body)).not.toContain(foreign.id);
  expect((await request(app).get("/implementation-a/assets?checkedOutLongerThanDays=90")).status).toBe(401);
});

it("includes an authorized holder name in the custody list",async()=>{
 const asset=await state.repository!.create({name:"Radio",category:"equipment",legalOwner:"Vendor",responsibleOwner:owner,aliases:[],provisional:false});
 await request(app).post("/implementation-a/assets/"+asset.id+"/checkout").set("Cookie",admin).send({...command(1),holderUserId:11});
 state.holderName="Synthetic Gatekeeper";
 const response=await request(app).get("/implementation-a/assets").set("Cookie",admin);
 expect(response.status).toBe(200);expect(response.body.assets[0]).toMatchObject({holderUserId:11,currentHolderDisplayName:"Synthetic Gatekeeper"});
});
it('returns named custody history through exact asset and alias lookup',async()=>{
 const asset=await state.repository!.create({name:'Radio',category:'equipment',legalOwner:'Vendor',responsibleOwner:owner,aliases:[{kind:'serial',value:'SYNTHETIC-RADIO-1'}],provisional:false});
 await request(app).post('/implementation-a/assets/'+asset.id+'/checkout').set('Cookie',admin).send({...command(1),holderUserId:11});
 state.holderName='Synthetic Gatekeeper';
 const detail=await request(app).get('/implementation-a/assets/'+asset.id).set('Cookie',admin);
 expect(detail.body).toMatchObject({holderUserId:11,currentHolderDisplayName:'Synthetic Gatekeeper'});
 expect(detail.body.history[0]).toMatchObject({type:'checkout',toHolderUserId:11,toHolderDisplayName:'Synthetic Gatekeeper'});
 const found=await request(app).get('/implementation-a/assets/find').query({kind:'serial',value:'SYNTHETIC-RADIO-1'}).set('Cookie',admin);
 expect(found.status).toBe(200);expect(found.body.currentHolderDisplayName).toBe('Synthetic Gatekeeper');
});
