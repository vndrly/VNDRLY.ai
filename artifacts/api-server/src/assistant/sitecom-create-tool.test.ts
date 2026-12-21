import {describe,it,expect} from "vitest";
import {siteComCreateIntent} from "./sitecom-create-tool";
const actor={userId:7,vendorId:8,activeMembershipId:9,role:"vendor"};
const command={partnerId:2,siteName:"Actual site",gateName:"Main",idempotencyKey:"spoken-request-1"};
describe("same-card SiteCom create command",()=>{
 it("returns device submission with stable retry identity and server actor binding",()=>{const first=siteComCreateIntent(command,actor,10);expect(first).toEqual(siteComCreateIntent(command,actor,10));expect(first).toMatchObject({status:"awaiting_device_submission",intent:{name:"create_sitecom_gate",arguments:{siteName:"Actual site",expectedActor:{userId:7,vendorId:8,activeMembershipId:9}}}});expect(first).not.toHaveProperty("siteId");});
 it("rejects model GPS instead of treating invented coordinates as device evidence",()=>expect(()=>siteComCreateIntent({...command,latitude:35,longitude:-97},actor,10)).toThrow());
 it("refuses a different company portal",()=>expect(siteComCreateIntent(command,{userId:7,role:"partner"},10)).toMatchObject({ok:false}));
 it("keeps separate company command identities",()=>expect(siteComCreateIntent(command,actor,10)).not.toEqual(siteComCreateIntent(command,{...actor,vendorId:99},10)));
});
