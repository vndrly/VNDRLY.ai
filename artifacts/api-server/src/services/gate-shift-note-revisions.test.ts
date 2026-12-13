import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({query:vi.fn(),access:vi.fn(),snapshot:vi.fn()}));
vi.mock("./gate-change-over",()=>({ChangeOverError:class extends Error {constructor(public status:number,public code:string,message:string){super(message);}},changeOverTransaction:async(work:any)=>work({query:m.query}),requireChangeOverAccess:m.access,gateTrafficSnapshot:m.snapshot}));
import {reviseGateShiftNote} from "./gate-shift-note-revisions";
const actor={userId:7,role:"vendor" as const,sv:1,vendorId:3};
const command={stationId:"gate",expectedWatchId:"watch",expectedPreparationId:"prep",noteId:"note",expectedVersion:"note",operationId:"operation",action:"edit" as const,text:"Corrected note"};
let shift:any,latest:any,prior:any;
beforeEach(()=>{
 vi.resetAllMocks();shift={id:"watch",operator_id:7,preparation_id:"prep",started_at:"2026-12-13T00:00:00Z"};latest=null;prior=null;
 m.access.mockResolvedValue({supervisor:false,user:{display_name:"Operator"}});m.snapshot.mockResolvedValue({facts:[]});
 m.query.mockImplementation(async(sql:string)=>{
  if(sql==="SELECT * FROM gate_stations WHERE id=$1")return {rows:[{id:"gate",site_id:9}]};
  if(sql.includes("FOR UPDATE"))return {rows:[{id:"gate",active:true}]};
  if(sql.includes("p.shift_id,p.summary"))return {rows:prior?[prior]:[]};
  if(sql.includes("FROM gate_shifts"))return {rows:shift?[shift]:[]};
  if(sql.includes("u.display_name AS author_name"))return {rows:[{id:"note",text:"Original note",created_at:"2026-12-13T00:00:00Z",author_name:"Operator"}]};
  if(sql.includes("SELECT id,kind,text"))return {rows:latest?[latest]:[]};
  if(sql.includes("SELECT notes FROM gate_preparations"))return {rows:[{notes:"Brief\n\n2026-12-13T00:00:00.000Z · Operator\nOriginal note"}]};
  if(sql.startsWith("INSERT")||sql.startsWith("UPDATE"))return {rows:[]};
  throw Error("Unexpected SQL");
 });
});
it("edits through a new unsigned preparation and retains the original note and audit",async()=>{
 await reviseGateShiftNote(actor,command);
 const insert=m.query.mock.calls.find(([sql])=>sql.startsWith("INSERT INTO gate_preparations"))!;
 expect(insert[1][4]).toBe("Brief\n\n2026-12-13T00:00:00.000Z · Operator\nCorrected note");
 expect(JSON.parse(insert[1][5])).not.toHaveProperty("signature");
 expect(m.query.mock.calls.some(([sql])=>/^(DELETE|UPDATE gate_shift_actions)/.test(sql))).toBe(false);
 expect(m.query.mock.calls.find(([sql])=>sql.startsWith("INSERT INTO gate_shift_actions"))![1]).toContain("shift_note_edit");
});
it("deletes the current card without deleting original evidence",async()=>{
 await reviseGateShiftNote(actor,{...command,action:"delete",text:undefined});
 expect(m.query.mock.calls.find(([sql])=>sql.startsWith("INSERT INTO gate_preparations"))![1][4]).toBe("Brief");
 expect(m.query.mock.calls.find(([sql])=>sql.startsWith("INSERT INTO gate_shift_actions"))![1]).toContain("shift_note_delete");
 expect(m.query.mock.calls.some(([sql])=>sql.startsWith("DELETE"))).toBe(false);
});
it.each(["closed","changed watch","changed preparation","changed note","not owner"])("rejects %s before writing",async(reason)=>{
 if(reason==="closed")shift=null;
 if(reason==="changed watch")shift.id="other";
 if(reason==="changed preparation")shift.preparation_id="signed-new-version";
 if(reason==="changed note")latest={id:"newer",kind:"shift_note_edit",text:"Someone changed it"};
 if(reason==="not owner")shift.operator_id=8;
 await expect(reviseGateShiftNote(actor,command)).rejects.toHaveProperty("status",reason==="not owner"?403:409);
 expect(m.query.mock.calls.some(([sql])=>sql.startsWith("INSERT"))).toBe(false);
});
it("replays only the same actor, watch and exact revision command",async()=>{
 prior={station_id:"gate",actor_id:7,item_id:"note",kind:"shift_note_edit",text:"Corrected note",shift_id:"watch",summary:{noteMutation:{expectedVersion:"note",expectedPreparationId:"prep"}}};
 await expect(reviseGateShiftNote(actor,command)).resolves.toEqual({id:"note",version:"operation"});
 await expect(reviseGateShiftNote(actor,{...command,expectedWatchId:"other"})).rejects.toHaveProperty("status",409);
 expect(m.query.mock.calls.some(([sql])=>sql.startsWith("INSERT"))).toBe(false);
});
