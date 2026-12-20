import React from "react";
import {afterEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
const state=vi.hoisted(()=>({list:vi.fn(),bid:vi.fn().mockResolvedValue({}),review:vi.fn(),get:vi.fn(),accept:vi.fn(),decline:vi.fn(),refetch:vi.fn().mockResolvedValue({}),offer:null as any}));
vi.mock("@/hooks/use-brand",()=>({useBrand:()=>({primary:"#3260CD"})}));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{role:"vendor",vendorId:7}})}));
vi.mock("@/hooks/use-rate-limit-gate",()=>({useRateLimitGate:()=>({rateLimited:false})}));
vi.mock("@/lib/ios-admin-host",()=>({openIosAdminRoute:vi.fn()}));
vi.mock("./VendorTranslation",()=>({useVendorTranslation:()=>({t:(key:string)=>key})}));
vi.mock("expo-router",()=>({useLocalSearchParams:()=>({})}));
vi.mock("expo-crypto",()=>({randomUUID:()=>"native-operation-key"}));
vi.mock("@expo/vector-icons",()=>({Feather:()=>null}));
vi.mock("../../../vwin-admin-native/src/shared/ui",()=>({Icon:()=>null}));
vi.mock("@/components/work-hub/LocalDateTimeField",()=>({default:()=>null}));
vi.mock("@/components/CommentsPanel",()=>({default:()=>null}));
vi.mock("@/components/SphereBackButton",async()=>{const {createElement}=await import("react");return {default:({onPress,accessibilityLabel,disabled,testID}:any)=>createElement("button",{onClick:onPress,"aria-label":accessibilityLabel,disabled,"data-testid":testID})};});
vi.mock("./TicketLive",()=>({useTicketLiveConnectionStatus:()=>"live"}));
vi.mock("./TicketHotlistData",()=>({hotlistApi:{list:(...args:unknown[])=>state.list(...args),bid:(...args:unknown[])=>state.bid(...args)},isVendorListResponse:(value:unknown)=>!Array.isArray(value),useOnboardingProgress:()=>({progress:null})}));
vi.mock("@workspace/api-client-react",()=>({
 useListVendorMarketplaceJobOffers:()=>({data:{items:[state.offer]},isFetching:false,isLoading:false,isError:false,refetch:state.refetch}),
 getMarketplaceJobOffer:(...args:unknown[])=>state.get(...args),reviewMarketplaceJobOffer:(...args:unknown[])=>state.review(...args),
 acceptMarketplaceJobOffer:(...args:unknown[])=>state.accept(...args),declineMarketplaceJobOffer:(...args:unknown[])=>state.decline(...args),
 useListMarketplaceJobTickets:()=>({data:{items:[]},isError:false,refetch:state.refetch}),createMarketplaceJobTicket:vi.fn(),
}));
import {VendorHotlist} from "./TicketHotlist";
import VendorJobOfferInbox from "./TicketJobOffers";
function mount(node:React.ReactNode){return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>{node}</QueryClientProvider>);}
afterEach(()=>{cleanup();vi.clearAllMocks();});
describe("native vendor hotlist and offer workflows",()=>{
 it("retains service-filter toggles and sends the original bid body",async()=>{
  state.list.mockResolvedValue({vendor:{operatingRadiusMiles:100,latitude:35,longitude:-97},catalog:{size:1,filteredCount:2},jobs:[{id:4,title:"Welding",locationAddress:"Site A",myTier:"approved",outOfRadius:false}]});
  mount(<VendorHotlist/>);
  await screen.findByText("Welding");
  fireEvent.click(screen.getByTestId("button-show-all-jobs"));
  await waitFor(()=>expect(state.list).toHaveBeenCalledWith({includeAll:true}));
  fireEvent.click(await screen.findByTestId("button-bid-4"));
  fireEvent.change(await screen.findByTestId("input-bid-amount"),{target:{value:"125.50"}});
  fireEvent.change(screen.getByTestId("input-bid-eta"),{target:{value:"3"}});
  fireEvent.change(screen.getByTestId("input-bid-notes"),{target:{value:"Two workers"}});
  fireEvent.click(screen.getByTestId("button-submit-bid"));
  await waitFor(()=>expect(state.bid).toHaveBeenCalledWith(4,{amountUsd:125.5,etaDays:3,notes:"Two workers"}));
 });
 it("reviews the current offer version and uses the same idempotency-key contract when accepting",async()=>{
  const navigate=vi.fn();
  state.offer={id:8,status:"offered",expiresAt:"2099-01-01T00:00:00Z",version:2,scope:"Crew work",commercialSnapshot:{currency:"USD",unitPrice:"5",unit:"per_hour"},crewCount:1,attachments:[]};
  state.get.mockResolvedValue(state.offer);state.review.mockResolvedValue({...state.offer,status:"vendor_reviewing",version:3});state.accept.mockResolvedValue({ticketId:42});
  mount(<VendorJobOfferInbox vendorId={7} embedded onNavigate={navigate}/>);
  fireEvent.click(screen.getByRole("button",{name:"jobOffers.review"}));
  await waitFor(()=>expect(state.review).toHaveBeenCalledWith(8,{version:2}));
  fireEvent.click(await screen.findByRole("button",{name:"jobOffers.accept"}));
  await waitFor(()=>expect(state.accept).toHaveBeenCalledWith(8,{version:3},{headers:{"Idempotency-Key":"native-operation-key"}}));
  expect(navigate).toHaveBeenCalledWith("/tickets/42");
 });
});
