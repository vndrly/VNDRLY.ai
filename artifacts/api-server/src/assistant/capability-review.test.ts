import {expect,it} from "vitest";
import {needsCapabilityReview} from "./capability-review";
it("reviews premature capability refusals across unrelated domains",()=>{
 for(const text of ["I only have the current summary, not history.","I can’t access those records.","I don't have a tool to retrieve that.","That graph is not available."])
 expect(needsCapabilityReview(text,[]),text).toBe(true);
});
it("does not turn an authorization denial or pending confirmation into a retry",()=>{
 expect(needsCapabilityReview("I can't access the data",[{name:"read",output:'{"error":"permission denied"}'}])).toBe(false);
 expect(needsCapabilityReview("I can't retrieve it",[{name:"write",output:'{"requiresConfirmation":true}'}])).toBe(false);
 expect(needsCapabilityReview("The total is 32 hours.",[])).toBe(false);
});
