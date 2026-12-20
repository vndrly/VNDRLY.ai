import React from "react";
import {afterEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import type {Ticket} from "@workspace/api-client-react";
vi.mock("@/hooks/use-brand",()=>({useBrand:()=>({primary:"#3260CD",isOrgBranded:true})}));
vi.mock("@/lib/ios-admin-host",()=>({openIosAdminRoute:vi.fn()}));
vi.mock("./VendorTranslation",()=>({useVendorTranslation:()=>({t:(key:string)=>key,i18n:{language:"en"}})}));
vi.mock("../../../vwin-admin-native/src/shared/ui",()=>({Icon:()=>null}));
vi.mock("./analytics-native-ui",()=>({BrandedSelect:()=>null,NativeOption:()=>null}));
vi.mock("@/components/SphereBackButton",()=>({default:()=>null}));
import History from "./TicketHistory";
afterEach(cleanup);
describe("web TicketActivityCard native click scope",()=>{
 it("keeps extra footer content outside the ticket link and gives reopened its own history href",()=>{
  const navigate=vi.fn();const ticket={id:42,status:"in_progress",createdAt:"2020-01-01",updatedAt:"2020-01-02",siteName:"Site A",vendorName:"Vendor A",workTypeName:"Welding",fieldEmployeeName:"Crew Person",unreadCommentCount:2,unlockedAt:"2020-01-01",unlockCount:2,unlockedByName:"Admin"} as Ticket;
  render(<History items={[ticket]} total={1} loading={false} error={null} reload={()=>{}} search="" setSearch={()=>{}} site="all" setSite={()=>{}} status="all" setStatus={()=>{}} page={0} setPage={()=>{}} sort="created:desc" setSort={()=>{}} sites={[]} onNavigate={navigate}/>);
  fireEvent.click(screen.getByTestId("row-ticket-42"));expect(navigate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Crew Person"));expect(navigate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("link-ticket-42"));expect(navigate).toHaveBeenLastCalledWith("/tickets/42");
  fireEvent.click(screen.getByTestId("badge-reopened-42"));expect(navigate).toHaveBeenLastCalledWith("/tickets/42#unlock-history");
 });
});
