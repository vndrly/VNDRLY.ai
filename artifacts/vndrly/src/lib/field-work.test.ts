import { describe, expect, it } from "vitest";
import { fieldWorkQueue, filterFieldWork } from "@workspace/ticket-status-meta";
describe("Field Ops queues", () => {
  it("keeps review, corrections and historical work out of active work", () => {
    expect(fieldWorkQueue({id:1,status:"submitted"})).toBe("review");
    expect(fieldWorkQueue({id:1,status:"kicked_back"})).toBe("attention");
    expect(fieldWorkQueue({id:1,status:"completed"})).toBe("history");
    expect(fieldWorkQueue({id:1,status:"new_unknown_state"})).toBe("attention");
    expect(fieldWorkQueue({id:1,status:"in_progress",checkInTime:null})).toBe("working");
  });
  it("searches only the selected queue without dropping service/site context", () => {
    const tickets = [{id:1,status:"in_progress",siteName:"North",workTypeName:"Weld repair"},
      {id:2,status:"submitted",siteName:"North"}];
    expect(filterFieldWork(tickets,"working"," WELD ").map(t=>t.id)).toEqual([1]);
    expect(filterFieldWork(tickets,"review","north").map(t=>t.id)).toEqual([2]);
  });
});
