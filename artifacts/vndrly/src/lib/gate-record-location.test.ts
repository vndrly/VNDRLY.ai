import { expect, it } from "vitest";
import { gateRecordLocation as web } from "./gate-record-flags";
import { gateRecordLocation as native } from "../../../vndrly-mobile/lib/gate-record-flags";

it.each([["web",web],["iPhone",native]] as const)("%s shows the captured exit location and retains full precision in details",(_,location)=>{
 const result=location({checkOutTime:"2026-12-12T12:00:00Z",checkInGpsEvidence:{status:"verified",latitude:35,longitude:-97},checkOutGpsEvidence:{status:"verified",latitude:35.123456,longitude:-97.654321}});
 expect(result).toEqual({text:"GPS · 35.1235, -97.6543",title:"Out GPS · 35.123456, -97.654321"});
});
it.each([["web",web],["iPhone",native]] as const)("%s labels an entry fallback rather than presenting it as exit GPS",(_,location)=>{
 expect(location({checkOutTime:"2026-12-12T12:00:00Z",checkInGpsEvidence:{status:"mismatch",latitude:0,longitude:0},checkOutGpsEvidence:{status:"unavailable"}})?.text).toBe("In GPS · 0.0000, 0.0000");
});
it.each([["web",web],["iPhone",native]] as const)("%s does not invent a point from missing or invalid evidence",(_,location)=>{
 expect(location({checkInGpsEvidence:{status:"verified"}})).toBeNull();
 expect(location({checkInGpsEvidence:{status:"mismatch",latitude:NaN,longitude:1}})).toBeNull();
 expect(location({checkInGpsEvidence:{status:"mismatch",latitude:91,longitude:1}})).toBeNull();
});
