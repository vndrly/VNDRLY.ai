import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { assertFreshLocalTestDatabaseEnvironment } from "../../../../scripts/fresh-test-database.mjs";
const isolated = process.env.VNDRLY_TEST_DB_MODE === "fresh-local" && process.env.VNDRLY_ISOLATED_TEST_DB === "1";
if (isolated) assertFreshLocalTestDatabaseEnvironment(process.env);
describe.skipIf(!isolated)("coverage window canonical isolated database E2E", () => {
 it("exhausts over 100 rows without duplicates, honors offset overlap and rejects cursor/account tampering", async () => {
  assertFreshLocalTestDatabaseEnvironment(process.env);
  const s = await import("@workspace/db"), express = (await import("express")).default,
    cookieParser = (await import("cookie-parser")).default, request = (await import("supertest")).default,
    { buildTestCookie } = await import("../test-utils/session"), { resolveContext } = await import("../routes/auth");
  const tag=randomUUID();
  const vendors=await s.db.insert(s.vendorsTable).values([0,1].map(i=>({name:`Coverage ${tag}-${i}`,contactName:"Synthetic",contactEmail:`${i}.${tag}@example.invalid`}))).returning();
  const users=await s.db.insert(s.usersTable).values([0,1,2].map(i=>({username:`coverage-${tag}-${i}`,passwordHash:"synthetic-not-a-login",displayName:"Synthetic",role:i===2?"field_employee":"vendor"}))).returning();
  // A field membership without an owned vendor_people link is intentionally
  // unactivated by resolveContext. Seed a real employee, not that denied state.
  const [employee] = await s.db.insert(s.vendorPeopleTable).values({userId:users[2].id,vendorId:vendors[0].id,firstName:"Synthetic",lastName:"Coverage employee",vendorRole:"field",isActive:true,email:`worker.${tag}@example.invalid`}).returning();
  await s.db.insert(s.userOrgMembershipsTable).values(users.map((u,i)=>({userId:u.id,orgType:"vendor",vendorId:vendors[i===1?1:0].id,role:i===2?"field_employee":"admin",vendorPeopleId:i===2?employee.id:null})));
  const actors=await Promise.all(users.map(async u=>({userId:u.id,...await resolveContext(u),sv:u.sessionVersion})));
  expect(actors[2]).toMatchObject({role:"field_employee",membershipRole:"field_employee",vendorId:vendors[0].id,vendorPeopleId:employee.id});
  expect(actors[2].activeMembershipId).toEqual(expect.any(Number));
  const start="2026-11-01T00:00:00-05:00", end="2026-11-08T00:00:00-06:00";
  const starts=new Date(start), ends=new Date(end);
  const shifts=await s.db.insert(s.workHubShiftsTable).values(Array.from({length:108},(_,i)=>({ownerOrgType:"vendor",ownerOrgId:vendors[i===107?1:0].id,title:`Synthetic ${i}`,createdById:users[0].id,timezone:"America/Chicago",
    startsAt:i===105?new Date(starts.getTime()-3600000):i===106?ends:i===104?new Date(starts.getTime()-3600000):starts,
    endsAt:i===105?starts:i===104?new Date(starts.getTime()+1):new Date(ends.getTime()+3600000)}))).returning();
  const records=await s.db.insert(s.workforceCoverageRecordsTable).values(shifts.map(shift=>({shiftId:shift.id,vacancyOrigin:"synthetic"}))).returning();
  await s.db.insert(s.workHubShiftAssignmentsTable).values({shiftId:shifts[104].id,userId:users[2].id,assignedById:users[0].id});
  const app=express().use(express.json()).use(cookieParser()).use((await import("../routes/implementationAWorkforce")).default);
  const path="/implementation-a/workforce/coverage", base={startsAt:start,endsAt:end,limit:31};
  const cookie=buildTestCookie(actors[0]);
  const first=await request(app).get(path).query(base).set("Cookie",cookie).expect(200);
  expect(first.body.page).toMatchObject({hasMore:true,complete:false,returnedCount:31,window:{startsAt:starts.toISOString(),endsAt:ends.toISOString()}});
  const cursor=first.body.page.nextCursor;
  // Equivalent offset representations preserve the same requested instants.
  await request(app).get(path).query({...base,startsAt:starts.toISOString(),endsAt:ends.toISOString(),cursor}).set("Cookie",cookie).expect(200);
  await request(app).get(path).query({startsAt:start}).set("Cookie",cookie).expect(400);
  for(const query of [{...base,cursor,endsAt:"2026-11-09T00:00:00-06:00"},{...base,cursor:cursor.slice(0,-1)+(cursor.endsWith("a")?"b":"a")}]) await request(app).get(path).query(query).set("Cookie",cookie).expect(400);
  await request(app).get(path).query({...base,cursor}).set("Cookie",buildTestCookie(actors[1])).expect(400);
  await request(app).get(path).query({...base,cursor}).set("Cookie",buildTestCookie(actors[2])).expect(400);
  await request(app).get(path).query({startsAt:"2026-11-01",endsAt:end}).set("Cookie",cookie).expect(400);
  await request(app).get(path).query({startsAt:end,endsAt:start}).set("Cookie",cookie).expect(400);
  await request(app).get(path).expect(404);
  const all=[...first.body.coverage]; let page=first.body.page;
  while(page.hasMore){ const next=await request(app).get(path).query({...base,cursor:page.nextCursor}).set("Cookie",cookie).expect(200);all.push(...next.body.coverage);page=next.body.page; }
  expect(page).toMatchObject({complete:true,hasMore:false,nextCursor:null});
  expect(all).toHaveLength(105);expect(new Set(all.map(r=>r.id)).size).toBe(105);
  expect(new Set(all.map(r=>r.id))).toEqual(new Set(records.slice(0,105).map(r=>r.id)));
  const own=await request(app).get(path).query(base).set("Cookie",buildTestCookie(actors[2])).expect(200);
  expect(own.body.coverage.map((r:{id:string})=>r.id)).toEqual([records[104].id]);
  const foreign=await request(app).get(path).query(base).set("Cookie",buildTestCookie(actors[1])).expect(200);
  expect(foreign.body.coverage.map((r:{id:string})=>r.id)).toEqual([records[107].id]);
 });
});
