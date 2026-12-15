import { randomUUID } from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { assertFreshLocalTestDatabaseEnvironment } from "../../../../scripts/fresh-test-database.mjs";
import { buildTestCookie } from "../test-utils/session";
vi.mock("./notifications",()=>({notifyUsers:vi.fn(),notifyFieldEmployee:vi.fn()}));
const isolated=process.env.VNDRLY_TEST_DB_MODE==="fresh-local" && process.env.VNDRLY_ISOLATED_TEST_DB==="1";
describe.skipIf(!isolated)("Field job creation against isolated PostgreSQL",()=>{
  let pool:typeof import("@workspace/db").pool,app:express.Express;
  beforeAll(async()=>{
    assertFreshLocalTestDatabaseEnvironment(process.env);
    await import("../../scripts/migrate-catalog-training");
    ({pool}=await import("@workspace/db"));
    const {default:route}=await import("./field");
    app=express().use(express.json(),cookieParser());
    app.use((req,_res,next)=>{(req as any).log={error:vi.fn()};next();});
    app.use("/api",route);
  });
  async function fixture(){
    const key=randomUUID();
    const partner=(await pool.query("insert into partners(name,contact_name,contact_email) values($1,'Fixture','fixture@example.invalid') returning id",[key])).rows[0].id;
    const vendor=(await pool.query("insert into vendors(name,contact_name,contact_email) values($1,'Fixture','fixture@example.invalid') returning id",[key])).rows[0].id;
    const user=(await pool.query("insert into users(username,password_hash,role,display_name) values($1,'unusable-fixture','field_employee','Field fixture') returning id",[key])).rows[0].id;
    const employee=(await pool.query("insert into vendor_people(vendor_id,user_id,first_name,last_name,email,vendor_role,hourly_rate) values($1,$2,'Field','Fixture',$3,'field',25) returning id",[vendor,user,key+'@example.invalid'])).rows[0].id;
    await pool.query("insert into user_org_memberships(user_id,org_type,vendor_id,role,vendor_people_id) values($1,'vendor',$2,'member',$3)",[user,vendor,employee]);
    const site=(await pool.query("insert into site_locations(partner_id,name,address,latitude,longitude,site_code,status,is_active) values($1,$2,'Fixture',30,-100,$3,'active',true) returning id",[partner,key,key])).rows[0].id;
    const work=(await pool.query("insert into work_types(partner_id,name,category,required_certifications) values($1,$2,'field',ARRAY['H2S']) returning id",[partner,key])).rows[0].id;
    await pool.query("insert into site_work_assignments(site_location_id,work_type_id,vendor_id) values($1,$2,$3)",[site,work,vendor]);
    const canonical=(await pool.query("insert into canonical_services(code,name,category,definition) values($1,$1,'field','Fixture') returning id",[key])).rows[0].id;
    await pool.query("insert into service_mappings(subject_type,subject_id,work_type_id,canonical_service_id,status,confidence,explanation,evidence,model_version,mapping_version) values('partner_work_type',$1,$1,$2,'active',1,'Reviewed fixture','{}','fixture',1)",[work,canonical]);
    const cookie=buildTestCookie({userId:user,vendorId:vendor,role:"field_employee",vendorRole:"field"});
    const body={siteLocationId:site,workTypeId:work,latitude:30,longitude:-100,initialState:"on_site"};
    const post=(operation:string,input=body)=>request(app).post("/api/field/tickets").set("Cookie",cookie).set("X-Field-Operation-Id",operation).send(input);
    return {vendor,user,employee,canonical,body,post};
  }
  it("replays simultaneous creates and stores catalog, arrival and work session once",async()=>{
    const f=await fixture(),operation=randomUUID();
    const [a,b]=await Promise.all([f.post(operation),f.post(operation)]);
    expect([a.status,b.status]).toEqual([201,201]);
    expect(a.body.id).toBe(b.body.id);
    const tickets=await pool.query("select id,canonical_service_id from tickets where vendor_id=$1",[f.vendor]);
    expect(tickets.rows).toEqual([{id:a.body.id,canonical_service_id:f.canonical}]);
    expect((await pool.query("select id from ticket_check_ins where ticket_id=$1",[a.body.id])).rows).toHaveLength(1);
    expect((await pool.query("select id from gps_logs where ticket_id=$1",[a.body.id])).rows).toHaveLength(1);
    const conflict=await f.post(operation,{...f.body,workTypeId:f.body.workTypeId,description:"Different input"} as typeof f.body);
    expect(conflict.status).toBe(409);
  });
  it("rolls back the ticket and GPS when the initial work session is rejected",async()=>{
    const f=await fixture();
    // Additive constraint on a newly created isolated database; no shared data or cleanup deletion.
    await pool.query(`alter table ticket_check_ins add constraint field_fixture_reject_${Number(f.employee)} check(employee_id <> ${Number(f.employee)})`);
    expect((await f.post(randomUUID())).status).toBe(500);
    expect((await pool.query("select id from tickets where vendor_id=$1",[f.vendor])).rows).toHaveLength(0);
    expect((await pool.query("select id from ticket_check_ins where employee_id=$1",[f.employee])).rows).toHaveLength(0);
  });
  it("reflects expiration and renewal from the employee credential on the same job",async()=>{
    const f=await fixture(),created=await f.post(randomUUID());
    expect(created.status).toBe(201);
    const {withFieldMapQualifications}=await import("../services/field-map-qualifications");
    const read=async()=> (await withFieldMapQualifications([{employeeId:f.employee,ticketId:created.body.id}]))[0].qualification;
    expect((await read()).color).toBe("red");
    const credential=(await pool.query("insert into employee_certifications(employee_id,name,expiration_date,vendor_verified_at) values($1,'H2S',current_date+365,now()) returning id",[f.employee])).rows[0].id;
    expect((await read()).color).toBe("green");
    await pool.query("update employee_certifications set expiration_date=current_date-1 where id=$1",[credential]);
    expect((await read()).color).toBe("red");
    await pool.query("insert into employee_certifications(employee_id,name,expiration_date,vendor_verified_at) values($1,'H2S',current_date+365,now())",[f.employee]);
    expect((await read()).color).toBe("green");
  });
});
