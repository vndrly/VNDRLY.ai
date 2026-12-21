import { describe, it, expect, vi } from "vitest";
const mocks=vi.hoisted(()=>({authorize:vi.fn(),notify:vi.fn()}));
vi.mock("./gate-change-over",()=>({requireChangeOverAccess:vi.fn(),requireGateOperatingContext:mocks.authorize}));
vi.mock("./gate-notification-events",()=>({notifyGateSiteEvent:mocks.notify}));
import { changeFastPassClearance } from "./fast-pass";
describe("V/Pass gate authority",()=>{
 it("rejects clearance before touching attendance or notifying when gate authorization fails",async()=>{
 mocks.authorize.mockRejectedValue(Object.assign(new Error("Denied"),{status:403}));
 await expect(changeFastPassClearance({userId:1,role:"vendor",vendorId:2} as never,{tripId:"trip",siteId:99,gateId:"gate"})).rejects.toMatchObject({status:403});
 expect(mocks.authorize).toHaveBeenCalledWith(expect.anything(),99,"gate");expect(mocks.notify).not.toHaveBeenCalled();
 });
});
