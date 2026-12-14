import {isWorkHubAdmin,type WorkHubUser} from "./work-hub-client";
/** The Calendar card and its map opener must use the same company/admin visibility rule. */
export function canViewSiteComAdministration(user:WorkHubUser|null|undefined,siteSecurityCompany:boolean){
 return Boolean(user?.vendorId && siteSecurityCompany && isWorkHubAdmin(user));
}
