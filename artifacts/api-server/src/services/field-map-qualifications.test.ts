import { beforeEach, expect, it, vi } from "vitest";
const {execute} = vi.hoisted(()=>({execute:vi.fn()}));
vi.mock("@workspace/db",()=>({db:{execute}}));
import { withFieldMapQualifications } from "./field-map-qualifications";
beforeEach(()=>execute.mockReset());
it("uses one batch and preserves authorized worker/ticket pairing", async()=>{
  execute.mockResolvedValue({rows:[{employee_id:2,ticket_id:8,required:["H2S"],certificates:[{name:"H2S",expirationDate:null,verified:true}],licenses:[],awards:[]}]});
  const rows=await withFieldMapQualifications([{employeeId:2,ticketId:8},{employeeId:3,ticketId:8}]);
  expect(execute).toHaveBeenCalledTimes(1);
  expect(rows[0].qualification.color).toBe("green");
  expect(rows[1].qualification.color).toBe("unknown");
});
it("requires no query for an empty map and does not treat no job as qualified",async()=>{
  expect(await withFieldMapQualifications([])).toEqual([]);
  expect(execute).not.toHaveBeenCalled();
  execute.mockResolvedValue({rows:[]});
  expect((await withFieldMapQualifications([{employeeId:2,activeTicket:null}]))[0].qualification.color).toBe("unknown");
});
