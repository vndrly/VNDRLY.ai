import {it,expect} from "vitest";
import {canViewSiteComAdministration} from "./sitecom-administration-access";
const admin={role:"vendor",vendorId:1054,partnerId:null,membershipRole:"admin"};
it("requires both a Site Security company and current admin access",()=>{
 expect(canViewSiteComAdministration(admin,true)).toBe(true);
 expect(canViewSiteComAdministration(admin,false)).toBe(false);
 expect(canViewSiteComAdministration({...admin,membershipRole:"member",vendorRole:"gatekeeper"},true)).toBe(false);
 expect(canViewSiteComAdministration({...admin,vendorId:null},true)).toBe(false);
 expect(canViewSiteComAdministration(null,true)).toBe(false);
});
