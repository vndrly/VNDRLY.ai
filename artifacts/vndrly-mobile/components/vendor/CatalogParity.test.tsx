import React from "react";
import {afterEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
const mocks=vi.hoisted(()=>({save:vi.fn().mockResolvedValue({}),raw:vi.fn(),fetch:vi.fn()}));
vi.mock("@/hooks/use-brand",()=>({useBrand:()=>({primary:"#3260CD"})}));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{role:"vendor",vendorId:7,availableMemberships:[{orgType:"vendor",orgId:7,role:"admin"}]}})}));
vi.mock("@/lib/api",()=>({apiFetch:(...args:unknown[])=>mocks.fetch(...args),apiFetchRaw:(...args:unknown[])=>mocks.raw(...args)}));
vi.mock("@/lib/ios-admin-host",()=>({openIosAdminRoute:vi.fn()}));
vi.mock("./VendorTranslation",()=>({useVendorTranslation:()=>({t:(key:string)=>key})}));
vi.mock("@expo/vector-icons",()=>({Feather:()=>null}));
vi.mock("../../../vwin-admin-native/src/shared/ui",()=>({Icon:()=>null}));
vi.mock("@workspace/api-client-react",()=>({
  useListVendorMarketplaceServiceAreas:()=>({data:{items:[{active:true,effectiveUntil:null,vendorCapabilityId:null,radiusMiles:"100"}]},isPending:false,isError:false}),
  useSaveVendorMarketplaceServiceArea:()=>({mutateAsync:mocks.save,isPending:false}),
  useClearVendorMarketplaceServiceAreaOverride:()=>({mutateAsync:vi.fn(),isPending:false}),
  getListVendorMarketplaceServiceAreasQueryKey:(id:number)=>["areas",id],
  getListVendorMarketplaceMatchingDemandQueryKey:(id:number)=>["demand",id],
}));
import ServiceArea,{validServiceRadius} from "./CatalogServiceArea";
import PricingSummary from "./CatalogPricingSummary";
function mount(children:React.ReactNode){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});return render(<QueryClientProvider client={client}>{children}</QueryClientProvider>);}
afterEach(()=>{cleanup();vi.clearAllMocks();});
describe("native catalog source behavior",()=>{
  it("retains web radius precision and range boundaries",()=>{
    expect(validServiceRadius("20000")).toBe(true);
    expect(validServiceRadius("0.001")).toBe(true);
    for(const value of ["","0","-1","20001","1.0001","NaN"])expect(validServiceRadius(value)).toBe(false);
  });
  it("submits only vendor capability and radius through the existing coverage mutation",async()=>{
    mocks.fetch.mockResolvedValue({physicalAddress:"100 Main",geocodedAt:"2020-01-01T00:00:00Z",latitude:35,longitude:-97});
    mount(<ServiceArea vendorId={7} draftCache={new Map()} companyControlsOnly/>);
    const input=await screen.findByLabelText("marketplace.companyRadius");
    fireEvent.change(input,{target:{value:"175"}});
    fireEvent.click(screen.getByRole("button",{name:"marketplace.saveCompanyCoverage"}));
    await waitFor(()=>expect(mocks.save).toHaveBeenCalledWith({vendorId:7,data:{vendorCapabilityId:null,radiusMiles:175}}));
  });
  it("keeps service then partner ordering and summary edit target IDs",async()=>{
    const onEdit=vi.fn();
    mocks.raw.mockResolvedValue({ok:true,json:async()=>({items:[
      {id:3,name:"Welding",partnerName:"Zeta",selected:true,unitPrice:null},
      {id:2,name:"Welding",partnerName:"Alpha",selected:true,unitPrice:"10",currency:"USD",unit:"per_hour"},
      {id:1,name:"Hauling",partnerName:"Beta",selected:true,unitPrice:"5",currency:"USD",unit:"per_job"},
      {id:4,name:"Hidden",partnerName:"Other",selected:false,unitPrice:null},
    ]})});
    mount(<PricingSummary vendorId={7} summary onEditService={onEdit}/>);
    await screen.findByText("Services & Pricing summary (2)");
    const actions=screen.getAllByRole("button");
    expect(actions.map(node=>node.textContent)).toEqual(["Hauling","Beta$5.00 per job","Welding","Alpha$10.00 per hour","ZetaNo price"]);
    fireEvent.click(screen.getByRole("button",{name:"Edit Welding for Alpha"}));
    expect(onEdit).toHaveBeenCalledWith(2);
  });
});
