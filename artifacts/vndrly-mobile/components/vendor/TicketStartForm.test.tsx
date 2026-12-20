import React from "react";
import {afterEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
const state=vi.hoisted(()=>({create:vi.fn(),navigate:vi.fn()}));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{role:"vendor",vendorId:7}})}));
vi.mock("@/hooks/use-brand",()=>({useBrand:()=>({primary:"#3260CD"})}));
vi.mock("@/lib/ios-admin-host",()=>({openIosAdminRoute:(...args:unknown[])=>state.navigate(...args)}));
vi.mock("@/lib/api",()=>({apiFetch:vi.fn().mockResolvedValue([])}));
vi.mock("expo-router",()=>({useLocalSearchParams:()=>({})}));
vi.mock("@/components/work-hub/LocalDateTimeField",()=>({default:()=>null}));
vi.mock("../../../vwin-admin-native/src/shared/ui",()=>({Icon:()=>null}));
vi.mock("./VendorTranslation",()=>({useVendorTranslation:()=>({t:(key:string,options?:Record<string,unknown>)=>options?.defaultValue??key,i18n:{language:"en"}})}));
vi.mock("@workspace/api-client-react",()=>({
 useListSiteLocations:()=>({data:[{id:1,name:"Site A"}]}),useListWorkTypes:()=>({data:[{id:3,name:"Welding",category:"Trades"},{id:4,name:"Hauling",category:"Transport"}]}),
 useListVendors:()=>({data:[]}),getListVendorsQueryKey:()=>["vendors"],
 useGetSiteLocation:()=>({data:{assignments:[{vendorId:7,workTypeId:3},{vendorId:7,workTypeId:4}]}}),getGetSiteLocationQueryKey:(id:number)=>["site",id],
 useCreateTicket:()=>({mutateAsync:(...args:unknown[])=>state.create(...args)}),
 getListTicketsQueryKey:()=>["tickets"],getListSiteLocationsQueryKey:()=>["sites"],getListWorkTypesQueryKey:()=>["work-types"],
}));
import TicketStartForm from "./TicketStartForm";
function mount(onCreated=vi.fn()){const query=new QueryClient({defaultOptions:{queries:{retry:false}}});render(<QueryClientProvider client={query}><TicketStartForm onCreated={onCreated}/></QueryClientProvider>);return onCreated;}
async function selectSite(){fireEvent.click(screen.getByTestId("select-site"));fireEvent.click(await screen.findByTestId("site-option-1"));}
afterEach(()=>{cleanup();vi.clearAllMocks();});
describe("native exact Start ticket workflow",()=>{
 it("creates a separate tracking number for every selected site-scoped service",async()=>{
  state.create.mockResolvedValueOnce({id:11}).mockResolvedValueOnce({id:12});const onCreated=mount();
  await selectSite();fireEvent.click(screen.getByRole("switch",{name:"Welding"}));fireEvent.click(screen.getByRole("switch",{name:"Hauling"}));
  fireEvent.change(screen.getByTestId("input-description"),{target:{value:"Crew work"}});
  fireEvent.click(screen.getByTestId("button-submit-ticket"));
  await waitFor(()=>expect(onCreated).toHaveBeenCalledWith([{id:11},{id:12}]));
  expect(state.create.mock.calls.map(args=>args[0])).toEqual([3,4].map(workTypeId=>({data:{siteLocationId:1,vendorId:7,workTypeId,fieldEmployeeId:null,description:"Crew work",checkInLatitude:0,checkInLongitude:0}})));
 });
 it("clears the site and dependent services when all creates reject a removed site",async()=>{
  state.create.mockRejectedValue({data:{error:"site_not_found"}});mount();await selectSite();fireEvent.click(screen.getByRole("switch",{name:"Welding"}));fireEvent.click(screen.getByTestId("button-submit-ticket"));
  await screen.findByTestId("add-site-unavailable-banner");expect(screen.getByText("Pick a site first.")).toBeTruthy();expect(screen.queryByRole("switch",{name:"Welding"})).toBeNull();
 });
 it("preserves the site but clears services when approval has changed",async()=>{
  state.create.mockRejectedValue({data:{error:"work_type_not_allowed"}});mount();await selectSite();fireEvent.click(screen.getByRole("switch",{name:"Welding"}));fireEvent.click(screen.getByTestId("button-submit-ticket"));
  await screen.findByTestId("add-work-type-unavailable-banner");expect(screen.getByRole("switch",{name:"Welding"}).getAttribute("aria-checked")).toBe("false");expect(screen.getByTestId("select-site").textContent).toContain("Site A");
 });
});
