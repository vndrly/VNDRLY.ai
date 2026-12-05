import {describe,expect,it,vi} from 'vitest';
import {runOpsDataTool} from './data-tools-ops';
const mocks=vi.hoisted(()=>({history:vi.fn()}));
vi.mock('../services/gate-change-over',async()=>({...await vi.importActual('../services/gate-change-over'),getShiftNotes:mocks.history}));
const stationId='44c6bfee-e3a1-4a49-a1f0-b3ff58ffb82c';
const session={userId:333333,role:'vendor',vendorId:1115};
const history=()=>({rows:Array.from({length:50},(_,index)=>({id:`00000000-0000-4000-8000-${String(100-index).padStart(12,'0')}`,preparation_id:`prep-${index}`,acknowledged_at:'2026-10-23T12:00:00.000Z',filed_at:'2026-10-23T11:59:00.000Z',station_id:stationId,station_name:'East Gate',site_id:399,notes:`Saved handoff ${index}: keep North Gate closed.`,summary:{source:'structured_facts',facts:{visitors:['private snapshot '.repeat(15000)]}},snapshot:{visitors:['private snapshot '.repeat(15000)]}})),actions:Array.from({length:72},(_,i)=>({id:`action-${i}`,station_id:stationId,created_at:'2026-10-23T12:00:00.000Z',kind:'add_shift_note',text:'Saved action note'})),nextBefore:'2026-10-23T12:00:00.000Z',nextBeforeId:'00000000-0000-4000-8000-000000000051',from:'2016-12-05T00:00:00.000Z',retention:'History is retained; this date range is a display filter.'});
describe('Ask V bounded shift note history',()=>{
 it('retains source-backed structured handoff metrics while bounding long fact lists',async()=>{
  const raw=history();
  raw.rows[0].summary={source:'structured_facts',facts:[
   ...Array.from({length:30},(_,i)=>({id:`item:${i}`,text:'Recorded item '.repeat(200)})),
   {id:'metrics:events',text:'2 check-ins and 1 check-out.'},
   {id:'metrics:occupancy',text:'1 visitor record remains on site.'},
  ]} as any;
  mocks.history.mockResolvedValue(raw);
  const result=JSON.parse(await runOpsDataTool('query_shift_notes',{stationId,limit:1},session));
  expect(result.rows[0].summary.facts).toEqual(expect.arrayContaining([
   expect.objectContaining({id:'metrics:events',text:'2 check-ins and 1 check-out.'}),
   expect.objectContaining({id:'metrics:occupancy',text:'1 visitor record remains on site.'}),
  ]));
  expect(result.rows[0].summary.facts.length).toBeLessThanOrEqual(20);
  expect(result.rows[0].summary.factsAvailable).toBe(32);
  expect(result.rows[0].summary.factsTruncated).toBe(true);
  expect(result.rows[0].summary.facts.every((fact:any)=>fact.text.length<=600)).toBe(true);
  expect(raw.rows[0].summary.facts).toHaveLength(32);
 });
 it('projects latest requested notes without embedded snapshots and exposes stable same-time cursors',async()=>{
  const raw=history();mocks.history.mockResolvedValue(raw);
  const result=JSON.parse(await runOpsDataTool('query_shift_notes',{stationId,days:3650,limit:3},session));
  expect(result.rows).toHaveLength(3);expect(result.rows[0]).toMatchObject({id:raw.rows[0].id,notes:raw.rows[0].notes,station_id:stationId,filed_at:raw.rows[0].filed_at});
  expect(result.rows[0]).not.toHaveProperty('snapshot');expect(JSON.stringify(result)).not.toContain('private snapshot');expect(JSON.stringify(result).length).toBeLessThan(20000);
  expect(result.nextBefore).toBe(raw.rows[2].acknowledged_at);expect(result.nextBeforeId).toBe(raw.rows[2].id);expect(result.hasMore).toBe(true);
  expect(mocks.history).toHaveBeenLastCalledWith(session,{stationId,days:3650});
 });
 it('passes both cursor parts through without enabling the UI compact-list sort mode',async()=>{
  mocks.history.mockResolvedValue({...history(),rows:[],actions:[],nextBefore:null,nextBeforeId:null});
  const before='2026-10-23T12:00:00.000Z',beforeId='00000000-0000-4000-8000-000000000098';
  const result=JSON.parse(await runOpsDataTool('query_shift_notes',{stationId,days:3650,before,beforeId,limit:3},session));
  expect(mocks.history).toHaveBeenLastCalledWith(session,{stationId,days:3650,before,beforeId});expect(result.hasMore).toBe(false);expect(result.nextBeforeId).toBeNull();
 });
 it('bounds long actual text explicitly and retains canonical source records unchanged',async()=>{
  const raw=history();raw.rows[0].notes='Actual saved text '.repeat(10000);mocks.history.mockResolvedValue(raw);
  const result=JSON.parse(await runOpsDataTool('query_shift_notes',{stationId,limit:1},session));
  expect(result.rows[0].notes.length).toBeLessThanOrEqual(4000);expect(result.rows[0].notesTruncated).toBe(true);expect(result.rows[0].notesLength).toBe(raw.rows[0].notes.length);
  expect(result.actions).toHaveLength(72);expect(result.actionsTruncated).toBe(false);expect(result.actions[71].id).toBe('action-71');expect(raw.rows).toHaveLength(50);expect(raw.rows[0].snapshot).toBeTruthy();
 });
});
