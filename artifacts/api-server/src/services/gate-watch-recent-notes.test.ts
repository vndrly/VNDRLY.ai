import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({query:vi.fn(),release:vi.fn()}));
vi.mock("@workspace/db",()=>({pool:{connect:async()=>({query:m.query,release:m.release})}}));
import {listGateWatchNotes} from "./gate-change-over";
const actor={userId:1,role:"admin" as const,sv:1};
beforeEach(()=>{vi.clearAllMocks();m.query.mockImplementation(async(sql:string)=>({rows:
 sql==="SELECT * FROM gate_stations WHERE id=$1"?[{id:"gate",site_id:10}]:
 sql.startsWith("SELECT id, role, session_version")?[{id:1,role:"admin",session_version:1}]:
 sql.startsWith("SELECT id, name, partner_id")?[{id:10}]:
 sql.startsWith("SELECT id FROM gate_shifts")?[{id:"current"},{id:"previous"}]:
 sql.includes("FROM gate_shift_actions a")?[{id:"note",text:"Latest corrected note",created_at:"2026-12-13T00:00:00Z",author_name:"Operator"}]:[]}));});
it("authorizes the gate and reads only its latest two watches, including unsigned notes",async()=>{
 const result=await listGateWatchNotes(actor,{stationId:"gate"});
 expect(result.notes[0].text).toBe("Latest corrected note");
 expect(m.query.mock.calls.find(([sql])=>sql.startsWith("SELECT id FROM gate_shifts"))?.[0]).toContain("ORDER BY started_at DESC,id DESC LIMIT 2");
 const [sql,args]=m.query.mock.calls.find(([sql])=>sql.includes("FROM gate_shift_actions a"))!;
 expect(args).toEqual(["gate",["current","previous"]]);
 expect(sql).toContain("shift_note_edit");expect(sql).toContain("<>'shift_note_delete'");
 expect(sql).not.toContain("JOIN gate_handovers");expect(m.release).toHaveBeenCalled();
});
it("does not read notes for an unauthorized or missing gate",async()=>{
 m.query.mockResolvedValue({rows:[]});
 await expect(listGateWatchNotes(actor,{stationId:"other"})).rejects.toMatchObject({status:404});
 expect(m.query.mock.calls.some(([sql])=>sql.includes("FROM gate_shift_actions a"))).toBe(false);
});
