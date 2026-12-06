import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { assertFreshLocalTestDatabaseEnvironment } from '../../../../scripts/fresh-test-database.mjs';
import { buildTestCookie } from '../test-utils/session';
vi.mock('../lib/tax-jurisdiction',()=>({persistSiteTaxJurisdiction:vi.fn()}));
describe.runIf(process.env.VNDRLY_TEST_DB_MODE==='fresh-local')('Ask V site operation durable receipt',()=>{
 it('replays after response loss/concurrent retries, rejects changed body/session/company, and preserves ACL',async()=>{
  assertFreshLocalTestDatabaseEnvironment(process.env);
  const [{db,pool,...schema},{default:router}]=await Promise.all([import('@workspace/db'),import('./siteLocations')]);
  const app=express().use(express.json()).use(cookieParser()).use('/api',router);
  app.use((err:any,_req:any,res:any,_next:any)=>res.status(err.status??500).json({error:err.message}));
  const tag=randomUUID();const org=(name:string)=>({name:`Synthetic ${tag} ${name}`,contactName:'Synthetic',contactEmail:`${tag}-${name}@example.test`});
  const [partner,other]=await db.insert(schema.partnersTable).values([org('partner'),org('other')]).returning();
  const [user]=await db.insert(schema.usersTable).values({username:`site-${tag}`,passwordHash:'synthetic-test-hash',role:'admin',displayName:'Synthetic admin'}).returning();
  const actor={userId:user.id,role:'admin',activeMembershipId:null,sv:1} as const;
  const body={expectedActor:JSON.stringify([actor.userId,actor.role,null,actor.activeMembershipId,null]),operationId:randomUUID(),partnerId:partner.id,name:`Synthetic Site ${tag}`,address:'Synthetic address',latitude:35,longitude:-97,siteRadiusMeters:1609,autoAssignAllVendors:false,afe:null,photoUrl:null};
  const send=(data=body,session:any=actor)=>request(app).post('/api/site-locations').set('Cookie',buildTestCookie(session)).send(data);
  // The caller can lose every response here; replay is identified by committed receipt, never a name search.
  const responses=await Promise.all([send(),send(),send()]);
  for(const response of responses)expect(response.status,JSON.stringify(response.body)).toBe(201);
  const id=responses[0].body.id;expect(responses.every(r=>r.body.id===id)).toBe(true);
  expect((await pool.query('SELECT count(*)::int count FROM site_locations WHERE name=$1',[body.name])).rows[0].count).toBe(1);
  expect((await pool.query("SELECT count(*)::int count FROM work_hub_client_operations WHERE user_id=$1 AND command_kind='site_location.create' AND operation_id=$2",[user.id,body.operationId])).rows[0].count).toBe(1);
  const read=await request(app).get(`/api/site-locations/${id}`).set('Cookie',buildTestCookie(actor));expect(read.status).toBe(200);expect(read.body).toMatchObject({id,name:body.name,partnerId:partner.id,latitude:35,longitude:-97});
  const refreshed=await send({...body,expectedActor:JSON.stringify([actor.userId,actor.role,null,actor.activeMembershipId,200])},{...actor,iat:200});expect(refreshed.status).toBe(201);expect(refreshed.body.id).toBe(id);
  expect((await send({...body,name:'Changed body'})).status).toBe(409);
  expect((await send(body,{...actor,sv:2})).status).toBe(409);
  expect((await send({...body,operationId:randomUUID()},{...actor,userId:user.id+1})).status).toBe(409);
  expect((await send({...body,partnerId:other.id})).status).toBe(409);
  expect((await send({...body,operationId:randomUUID()},{...actor,role:'partner',partnerId:partner.id,membershipRole:'member'})).status).toBe(403);
  expect((await send({...body,operationId:randomUUID(),partnerId:other.id},{...actor,role:'partner',partnerId:partner.id,membershipRole:'admin'})).status).toBe(403);
  expect((await send({...body,operationId:randomUUID()},{...actor,role:'vendor',vendorId:1})).status).toBe(403);
 });
});

