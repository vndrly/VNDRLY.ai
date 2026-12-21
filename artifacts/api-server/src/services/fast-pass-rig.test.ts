import {describe,it,expect,vi} from "vitest";
import {db} from "@workspace/db";
vi.mock("./gate-change-over",()=>({requireChangeOverAccess:vi.fn(),requireGateOperatingContext:vi.fn()}));
vi.mock("./gate-notification-events",()=>({notifyGateSiteEvent:vi.fn()}));
import {assertFastPassRigOwner} from "./fast-pass";
describe("V/PASS rig ownership",()=>{
 it("rejects an asset absent from company-owned active assets",async()=>{const limit=vi.fn().mockResolvedValue([]);const where=vi.fn(()=>({limit}));const select=vi.spyOn(db,"select").mockReturnValue({from:()=>({where})} as never);await expect(assertFastPassRigOwner({type:"vendor",id:1},"other-company-rig")).rejects.toMatchObject({status:403});expect(where).toHaveBeenCalled();select.mockRestore();});
 it("accepts an asset returned by the ownership-filtered query",async()=>{const select=vi.spyOn(db,"select").mockReturnValue({from:()=>({where:()=>({limit:async()=>[{id:"owned-rig"}]})})} as never);await expect(assertFastPassRigOwner({type:"vendor",id:1},"owned-rig")).resolves.toBeUndefined();select.mockRestore();});
});
