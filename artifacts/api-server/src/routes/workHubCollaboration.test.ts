import { randomUUID } from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import {
  db,
  partnersTable,
  partnerVendorRelationshipsTable,
  usersTable,
  vendorsTable,
  userOrgMembershipsTable,
  workHubChannelsTable,
  workHubChannelMembersTable,
  notificationsTable,
} from "@workspace/db";
import collaboration from "./workHubCollaboration";
import channels from "./workHubChannels";
import { buildTestCookie } from "../test-utils/session";
vi.mock("../work-hub/feature-access", () => ({ isWorkHubEnabled: async () => true }));
const app = express().use(express.json()).use(cookieParser()).use(collaboration).use(channels);
// These integration fixtures may only be inserted by an isolated-database wrapper.
describe.skipIf(process.env.VNDRLY_ISOLATED_TEST_DB !== "1")("collaboration durable authorization", () => {
  let ownerId: number, otherOrg: number, adminId: number, memberId: number, externalId: number;
  let relatedPartnerUserId: number;
  let adminCookie: string, memberCookie: string, externalCookie: string, crewId: string;
  beforeAll(async () => {
    const suffix = randomUUID();
    const companies = await db.insert(vendorsTable).values(["A", "B"].map(n => ({ name: `Collaboration ${n} ${suffix}`, contactName: "Test", contactEmail: `${n}.${suffix}@example.invalid` }))).returning();
    ownerId = companies[0]!.id; otherOrg = companies[1]!.id;
    const people = await db.insert(usersTable).values(["Admin", "Member", "External"].map(n => ({ username: `${n}.${suffix}@example.invalid`, email: `${n}.${suffix}@example.invalid`, displayName: n, passwordHash: "unused-test-hash", role: "vendor" }))).returning();
    [adminId, memberId, externalId] = people.map(p => p.id) as [number, number, number];
    await db.insert(userOrgMembershipsTable).values([{ userId: adminId, orgType: "vendor", vendorId: ownerId, role: "admin" }, { userId: memberId, orgType: "vendor", vendorId: ownerId, role: "member" }, { userId: externalId, orgType: "vendor", vendorId: otherOrg, role: "admin" }]);
    adminCookie = buildTestCookie({ userId: adminId, role: "vendor", vendorId: ownerId, membershipRole: "admin" });
    // Deliberately stale elevation claim must be ignored in favor of DB membership.
    memberCookie = buildTestCookie({ userId: memberId, role: "vendor", vendorId: ownerId, membershipRole: "admin" });
    externalCookie = buildTestCookie({ userId: externalId, role: "vendor", vendorId: otherOrg, membershipRole: "admin" });

    const [relatedPartner] = await db
      .insert(partnersTable)
      .values({
        name: `Related Partner ${suffix}`,
        contactName: "Related Contact",
        contactEmail: `related.${suffix}@example.invalid`,
      })
      .returning();
    const [relatedPartnerUser] = await db
      .insert(usersTable)
      .values({
        username: `related.person.${suffix}@example.invalid`,
        email: `related.person.${suffix}@example.invalid`,
        displayName: "Related Partner Person",
        passwordHash: "unused-test-hash",
        role: "partner",
      })
      .returning();
    relatedPartnerUserId = relatedPartnerUser!.id;
    await db.insert(userOrgMembershipsTable).values({
      userId: relatedPartnerUserId,
      orgType: "partner",
      partnerId: relatedPartner!.id,
      role: "member",
    });
    await db.insert(partnerVendorRelationshipsTable).values({
      vendorId: ownerId,
      partnerId: relatedPartner!.id,
      status: "approved",
    });
  });

  it("does not expose customer channels to an unscoped platform admin", async () => {
    const suffix = randomUUID();
    const [platformAdmin] = await db.insert(usersTable).values({
      username: `platform.${suffix}@example.invalid`, email: `platform.${suffix}@example.invalid`,
      displayName: "Platform Admin", passwordHash: "unused-test-hash", role: "admin",
    }).returning();
    const [ownChannel, foreignChannel] = await db.insert(workHubChannelsTable).values([
      { ownerOrgType: "vendor", ownerOrgId: ownerId, contextKind: "organization", contextId: String(ownerId), name: `Own ${suffix}`, visibility: "private", createdById: adminId },
      { ownerOrgType: "vendor", ownerOrgId: otherOrg, contextKind: "organization", contextId: String(otherOrg), name: `Foreign ${suffix}`, visibility: "organization", createdById: externalId },
    ]).returning();
    const cookie = buildTestCookie({ userId: platformAdmin!.id, role: "admin" });
    const initial = await request(app).get("/work-hub/channels?limit=100").set("Cookie", cookie);
    expect(initial.status).toBe(200);
    expect(initial.body.some((channel: { id: string }) => [ownChannel!.id, foreignChannel!.id].includes(channel.id))).toBe(false);
    expect((await request(app).get(`/work-hub/channels/${foreignChannel!.id}/messages`).set("Cookie", cookie)).status).toBe(404);

    await db.insert(workHubChannelMembersTable).values({ channelId: ownChannel!.id, userId: platformAdmin!.id, mode: "member" });
    const joined = await request(app).get("/work-hub/channels?limit=100").set("Cookie", cookie);
    expect(joined.body.some((channel: { id: string }) => channel.id === ownChannel!.id)).toBe(false);
    expect(joined.body.some((channel: { id: string }) => channel.id === foreignChannel!.id)).toBe(false);
    expect((await request(app).get(`/work-hub/channels/${ownChannel!.id}/messages`).set("Cookie", cookie)).status).toBe(404);

    await db.insert(userOrgMembershipsTable).values({ userId: platformAdmin!.id, orgType: "vendor", vendorId: ownerId, role: "admin" });
    const scopedCookie = buildTestCookie({ userId: platformAdmin!.id, role: "admin", vendorId: ownerId, membershipRole: "admin" });
    const scoped = await request(app).get("/work-hub/channels?limit=100").set("Cookie", scopedCookie);
    expect(scoped.body.some((channel: { id: string }) => channel.id === ownChannel!.id)).toBe(true);
    expect(scoped.body.some((channel: { id: string }) => channel.id === foreignChannel!.id)).toBe(false);
  });

  it("lists approved relationship contacts without exposing their email", async () => {
    const response = await request(app)
      .get("/work-hub/people?search=related.person")
      .set("Cookie", adminCookie);
    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      expect.objectContaining({
        id: relatedPartnerUserId,
        displayName: "Related Partner Person",
        organizationType: "partner",
        sameCompany: false,
      }),
    ]);
    expect(response.body[0]).not.toHaveProperty("email");
  });
  it("rejects stale admin claims and foreign owner spoofing; retries create only one Crew", async () => {
    const body = { owner: { type: "vendor", id: ownerId }, name: "Durable crew", operationId: randomUUID() };
    expect((await request(app).post("/work-hub/crews").set("Cookie", memberCookie).send(body)).status).toBe(403);
    expect((await request(app).post("/work-hub/crews").set("Cookie", externalCookie).send(body)).status).toBe(403);
    const first = await request(app).post("/work-hub/crews").set("Cookie", adminCookie).send(body);
    expect(first.status).toBe(201); crewId = first.body.id;
    const replay = await request(app).post("/work-hub/crews").set("Cookie", adminCookie).send(body);
    expect(replay.status).toBe(200); expect(replay.body.id).toBe(crewId);
  });
  it("enforces Crew membership and private-channel invitations", async () => {
    expect((await request(app).get(`/work-hub/crews/${crewId}/members`).set("Cookie", externalCookie)).status).toBe(404);
    expect((await request(app).post(`/work-hub/crews/${crewId}/members`).set("Cookie", adminCookie).send({ userId: externalId })).status).toBe(403);
    expect((await request(app).post(`/work-hub/crews/${crewId}/members`).set("Cookie", adminCookie).send({ userId: memberId })).status).toBe(200);
    const privateChannel = await request(app).post(`/work-hub/crews/${crewId}/channels`).set("Cookie", adminCookie).send({ name: "Private", visibility: "private", operationId: randomUUID() });
    expect(privateChannel.status).toBe(201);
    expect((await request(app).get(`/work-hub/channels/${privateChannel.body.id}/messages`).set("Cookie", memberCookie)).status).toBe(404);
    const wide = await request(app).post(`/work-hub/crews/${crewId}/channels`).set("Cookie", adminCookie).send({ name: "Everyone", visibility: "crew" });
    expect((await request(app).get(`/work-hub/channels/${wide.body.id}/messages`).set("Cookie", memberCookie)).status).toBe(200);
  });
  it("creates one group chat only after Start Chat and snapshots current members", async () => {
    const createdGroup = await request(app)
      .post("/work-hub/crews")
      .set("Cookie", adminCookie)
      .send({
        owner: { type: "vendor", id: ownerId },
        name: "Group chat source",
        operationId: randomUUID(),
      });
    expect(createdGroup.status).toBe(201);
    expect(
      (
        await request(app)
          .post(`/work-hub/crews/${createdGroup.body.id}/members`)
          .set("Cookie", adminCookie)
          .send({ userId: memberId, mode: "member" })
      ).status,
    ).toBe(200);

    const first = await request(app)
      .post("/work-hub/chats/groups")
      .set("Cookie", adminCookie)
      .send({ crewId: createdGroup.body.id, operationId: randomUUID() });
    expect(first.status).toBe(201);
    expect(first.body.reopened).toBe(false);
    const firstMembers = await db
      .select({ userId: workHubChannelMembersTable.userId })
      .from(workHubChannelMembersTable)
      .where(eq(workHubChannelMembersTable.channelId, first.body.channel.id));
    expect(firstMembers.map((row) => row.userId)).toEqual(
      expect.arrayContaining([adminId, memberId]),
    );

    const replay = await request(app)
      .post("/work-hub/chats/groups")
      .set("Cookie", adminCookie)
      .send({ crewId: createdGroup.body.id, operationId: randomUUID() });
    expect(replay.status).toBe(200);
    expect(replay.body).toMatchObject({
      reopened: true,
      channel: { id: first.body.channel.id },
    });
  });
  it("reserves channel creation and deletion for organization admins", async () => {
    expect((await request(app).post(`/work-hub/crews/${crewId}/members`).set("Cookie", adminCookie).send({ userId: memberId, mode: "owner" })).status).toBe(200);
    expect((await request(app).post(`/work-hub/crews/${crewId}/channels`).set("Cookie", memberCookie).send({ name: "Owner side channel", visibility: "crew" })).status).toBe(403);

    const channel = await request(app).post(`/work-hub/crews/${crewId}/channels`).set("Cookie", adminCookie).send({ name: "Admin managed", visibility: "crew" });
    expect(channel.status).toBe(201);
    const envelope = { operationId: randomUUID(), owner: { type: "vendor", id: ownerId }, context: { kind: "organization", id: String(ownerId) }, expectedVersion: null, payloadVersion: 1, payload: {} };
    expect((await request(app).delete(`/work-hub/channels/${channel.body.id}`).set("Cookie", memberCookie).send(envelope)).status).toBe(403);
    expect((await request(app).delete(`/work-hub/channels/${channel.body.id}`).set("Cookie", adminCookie).send({ ...envelope, operationId: randomUUID() })).status).toBe(200);
  });
  it("allows an owner handoff but never removes the final Crew owner", async () => {
    expect((await request(app).delete(`/work-hub/crews/${crewId}/members/${adminId}`).set("Cookie", adminCookie)).status).toBe(200);
    const finalOwnerDemotion = await request(app).post(`/work-hub/crews/${crewId}/members`).set("Cookie", adminCookie).send({ userId: memberId, mode: "member" });
    expect(finalOwnerDemotion.status).toBe(409);
    expect(finalOwnerDemotion.body.code).toBe("crew.last_owner");
    const finalOwner = await request(app).delete(`/work-hub/crews/${crewId}/members/${memberId}`).set("Cookie", adminCookie);
    expect(finalOwner.status).toBe(409);
    expect(finalOwner.body.code).toBe("crew.last_owner");
  });
  it("lets organization admins archive or delete an empty Crew without erasing linked history", async () => {
    const archived = await request(app).post("/work-hub/crews").set("Cookie", adminCookie).send({ owner: { type: "vendor", id: ownerId }, name: "Archive me" });
    expect(archived.status).toBe(201);
    expect((await request(app).post(`/work-hub/crews/${archived.body.id}/archive`).set("Cookie", adminCookie)).status).toBe(200);
    expect((await request(app).get("/work-hub/crews").set("Cookie", adminCookie)).body.some((crew: { id: string }) => crew.id === archived.body.id)).toBe(false);

    const duplicate = await request(app).post("/work-hub/crews").set("Cookie", adminCookie).send({ owner: { type: "vendor", id: ownerId }, name: "Duplicate crew" });
    expect(duplicate.status).toBe(201);
    expect((await request(app).delete(`/work-hub/crews/${duplicate.body.id}`).set("Cookie", adminCookie)).status).toBe(200);
    expect((await request(app).get("/work-hub/crews").set("Cookie", adminCookie)).body.some((crew: { id: string }) => crew.id === duplicate.body.id)).toBe(false);
  });
  it("reuses a colleague chat and delivers a retried message exactly once", async () => {
    const chat = await request(app).post("/work-hub/chats").set("Cookie", adminCookie).send({ recipientUserId: memberId });
    expect(chat.status).toBe(201);
    const channelId = chat.body.channel.id;
    const reused = await request(app).post("/work-hub/chats").set("Cookie", adminCookie).send({ recipientUserId: memberId });
    expect(reused.body.channel.id).toBe(channelId);
    const envelope = { operationId: randomUUID(), owner: { type: "vendor", id: ownerId }, context: { kind: "organization", id: String(ownerId) }, expectedVersion: null, payloadVersion: 1, payload: { body: "Joe, you are late.", kind: "text", mentionUserIds: [] } };
    const endpoint = "/work-hub/channels/" + channelId + "/messages";
    const first = await request(app).post(endpoint).set("Cookie", adminCookie).send(envelope);
    expect(first.status).toBe(201);
    const replay = await request(app).post(endpoint).set("Cookie", adminCookie).send(envelope);
    expect(replay.status).toBe(200);
    expect(replay.body.resource.id).toBe(first.body.resource.id);
    const notifications = await db.select().from(notificationsTable).where(eq(notificationsTable.dedupeKey, `work-hub-message:${first.body.resource.id}:1`));
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({ userId: memberId, type: "work_hub_message", body: envelope.payload.body });
    const received = await request(app).get(endpoint).set("Cookie", memberCookie);
    expect(received.status).toBe(200);
    expect(received.body.filter((message: { body: string }) => message.body === envelope.payload.body)).toHaveLength(1);
    const overview = await request(app).get("/work-hub/channels?limit=100").set("Cookie", memberCookie).expect(200);
    expect(overview.body.find((channel: { id: string }) => channel.id === channelId)).toMatchObject({
      directContactUserId: adminId,
      lastMessageAt: received.body.find((message: { id: string }) => message.id === first.body.resource.id).createdAt,
    });
    expect((await request(app).get(endpoint).set("Cookie", externalCookie)).status).toBe(404);
  });
  it("does not expose cross-company chats until the recipient accepts", async () => {
    const [relationship] = await db.insert(workHubChannelsTable).values({ ownerOrgType: "vendor", ownerOrgId: ownerId, contextKind: "organization", contextId: randomUUID(), name: "Authorized relationship", visibility: "private", createdById: adminId }).returning();
    await db.insert(workHubChannelMembersTable).values([{ channelId: relationship!.id, userId: adminId, mode: "owner" }, { channelId: relationship!.id, userId: externalId, mode: "member" }]);
    const created = await request(app).post("/work-hub/chats").set("Cookie", adminCookie).send({ recipientUserId: externalId });
    expect(created.status).toBe(201); const invitation = created.body.invitation;
    expect((await request(app).get(`/work-hub/channels/${invitation.channelId}/messages`).set("Cookie", adminCookie)).status).toBe(200);
    expect((await request(app).get(`/work-hub/channels/${invitation.channelId}/messages`).set("Cookie", externalCookie)).status).toBe(404);
    expect((await request(app).post(`/work-hub/invitations/${invitation.id}/respond`).set("Cookie", memberCookie).send({ accept: true })).status).toBe(404);
    expect((await request(app).post(`/work-hub/invitations/${invitation.id}/respond`).set("Cookie", externalCookie).send({ accept: true })).status).toBe(200);
    expect((await request(app).get(`/work-hub/channels/${invitation.channelId}/messages`).set("Cookie", adminCookie)).status).toBe(200);
    const replay = await request(app).post("/work-hub/chats").set("Cookie", adminCookie).send({ recipientUserId: externalId });
    expect(replay.body.channel.id).toBe(invitation.channelId);
  });
});
