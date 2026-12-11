import {beforeEach,it,expect,vi} from 'vitest';
import onlineInstruction from '../data/online-instruction.json';
const mocks=vi.hoisted(()=>({personal:vi.fn(),catalog:vi.fn(),where:vi.fn(),history:[] as unknown[]}));
vi.mock('./library-assignments',()=>({employeeChecklist:mocks.personal}));
vi.mock('./catalog-training',()=>({catalogTrainingState:mocks.catalog}));
vi.mock('@workspace/db',async()=>{
 const {pgTable,integer,uuid,timestamp}=await import('drizzle-orm/pg-core');
 return {workHubFormSubmissionsTable:pgTable('work_hub_form_submissions',{instanceId:uuid('instance_id'),submittedById:integer('submitted_by_id'),submittedAt:timestamp('submitted_at')}),
 db:{select:()=>({from:()=>({where:(condition:unknown)=>{mocks.where(condition);return {groupBy:async()=>mocks.history};}})})}};
});
import {PgDialect} from 'drizzle-orm/pg-core';
import {latestResumableCourse,resumeLibraryCourse} from './library-resume';
const actor={userId:7,vendorId:12,role:'vendor' as const};
beforeEach(()=>{vi.clearAllMocks();mocks.history=[];mocks.personal.mockResolvedValue({items:[]});mocks.catalog.mockResolvedValue({assignments:[],courses:[]});});
it('returns no course without actual personal activity',async()=>{
 expect(await resumeLibraryCourse(actor)).toEqual({course:null});
 expect(latestResumableCourse([{title:'Invalid',href:'/invalid',lastWorkedAt:'invalid'}])).toBeNull();
});
it('selects most recently worked personal course across saved instruction and assignment history',async()=>{
 const instruction=onlineInstruction.courses[0];
 mocks.personal.mockResolvedValue({items:[{instanceId:'own-1',kind:'training',title:'Own guided course',href:'/work-hub/training/own-1',assignment:{status:'in_progress'}}]});
 mocks.history=[{instanceId:'own-1',lastWorkedAt:'2026-12-11T15:00:00Z'},{instanceId:'someone-else',lastWorkedAt:'2026-12-11T18:00:00Z'}];
 mocks.catalog.mockResolvedValue({courses:[{id:instruction.id,title:'Saved online course',percent:30,completedAt:null}],assignments:[{courseId:instruction.id,progress:{instruction:{version:instruction.version,sessionId:instruction.sessions[1]?.id,updatedAt:'2026-12-11T16:00:00Z'}}}]});
 const result=await resumeLibraryCourse(actor);
 expect(result.course?.href).toBe(`/work-hub/course/${instruction.id}?resume=1`);
 expect(mocks.personal).toHaveBeenCalledWith(actor);expect(mocks.catalog).toHaveBeenCalledWith(actor);
 const query=new PgDialect().sqlToQuery(mocks.where.mock.calls[0][0]);
 expect(query.params).toEqual([actor.userId,'own-1']);
 mocks.history=[{instanceId:'own-1',lastWorkedAt:'2026-12-11T17:00:00Z'}];
 expect((await resumeLibraryCourse(actor)).course?.href).toBe('/work-hub/training/own-1');
});
it('does not restart completed courses or stale instruction versions',async()=>{
 const instruction=onlineInstruction.courses[0];
 mocks.personal.mockResolvedValue({items:[{instanceId:'done',kind:'training',assignment:{status:'completed'}}]});
 mocks.catalog.mockResolvedValue({courses:[{id:instruction.id,title:'Done',percent:100,completedAt:'2026-12-11T16:00:00Z'}],assignments:[{courseId:instruction.id,progress:{instruction:{version:instruction.version,updatedAt:'2026-12-11T16:00:00Z'}}}]});
 expect((await resumeLibraryCourse(actor)).course).toBeNull();
 mocks.catalog.mockResolvedValue({courses:[{id:instruction.id,title:'Stale',percent:20}],assignments:[{courseId:instruction.id,progress:{instruction:{version:'old-version',updatedAt:'2026-12-11T16:00:00Z'}}}]});
 expect((await resumeLibraryCourse(actor)).course).toBeNull();
});
