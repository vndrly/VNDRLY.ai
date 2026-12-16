import express from "express";
import request from "supertest";
import {beforeEach,expect,it,vi} from "vitest";

const services=vi.hoisted(()=>({read:vi.fn(),options:vi.fn(),mutate:vi.fn()}));
vi.mock("../lib/session",()=>({getSessionFromRequest:()=>({userId:7,role:"field_employee",vendorId:1})}));
vi.mock("../work-hub/feature-access",()=>({isWorkHubEnabled:async()=>true}));
vi.mock("./notifications",()=>({notifyUsers:vi.fn()}));
vi.mock("../services/workday",()=>({WorkdayError:class extends Error{status=409;code="test";}}));
vi.mock("../services/gate-task-hopper",()=>({
 GateTaskError:class extends Error{status=403;},
 readGateTaskHopper:services.read,gateTaskOptions:services.options,mutateGateTask:services.mutate,
}));
import router from "./gateTaskHopper";
const app=express();app.use(express.json());app.use("/api",router);
const taskId="10000000-0000-4000-8000-000000000042";
beforeEach(()=>{vi.clearAllMocks();services.read.mockResolvedValue({tasks:[]});services.options.mockResolvedValue({canComplete:true});services.mutate.mockResolvedValue({task:{id:taskId},replayed:false});});

it("retires collection and creation-options reads without accessing task data",async()=>{
 for(const path of ["/api/work-hub/gate-task-hopper","/api/work-hub/gate-task-hopper?before="+taskId,"/api/work-hub/gate-task-hopper/options"]){
  expect((await request(app).get(path)).status).toBe(404);
 }
 expect(services.read).not.toHaveBeenCalled();expect(services.options).not.toHaveBeenCalled();
});
it.each(["create","import","clear","delete"])("retires the hopper %s action without mutating data",async action=>{
 expect((await request(app).post("/api/work-hub/gate-task-hopper").send({action})).status).toBe(404);
 expect(services.mutate).not.toHaveBeenCalled();
});
it("retains permission-checked reads and completion for an identified existing task",async()=>{
 expect((await request(app).get("/api/work-hub/gate-task-hopper?taskId="+taskId)).status).toBe(200);
 expect(services.read).toHaveBeenCalledWith(expect.objectContaining({userId:7}),{taskId});
 expect((await request(app).get("/api/work-hub/gate-task-hopper/options?taskId="+taskId)).status).toBe(200);
 expect(services.options).toHaveBeenCalledWith(expect.objectContaining({userId:7}),taskId);
 const body={operationId:"10000000-0000-4000-8000-000000000099",actorUserId:7,action:"complete",taskId,expectedVersion:3,note:"Checked"};
 expect((await request(app).post("/api/work-hub/gate-task-hopper").send(body)).status).toBe(200);
 expect(services.mutate).toHaveBeenCalledWith(expect.objectContaining({userId:7}),body);
});
