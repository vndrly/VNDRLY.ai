import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { clearGateSelections, saveGateSelection } from "@/lib/gate-selection";
const user = {userId:73,vendorId:1054};
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{userId:73,vendorId:1054}})}));
vi.mock("react-i18next",()=>({useTranslation:()=>({t:(key:string)=>key})}));
vi.mock("@/components/content-pane-back-link",()=>({default:()=>null}));
vi.mock("@/components/gate-coverage-map",()=>({GateCoverageMap:()=>null}));
vi.mock("@/components/gate-create-card",()=>({default:(props:{initialSiteId?:number;initialGateId?:string;allowedSiteIds?:number[]})=><output data-testid="destination-site">{JSON.stringify(props)}</output>}));
import GateMapPage from "./gate-map";
afterEach(()=>{cleanup();clearGateSelections();});
it("switches destination management to the gate selected at the top",()=>{
  saveGateSelection(user,10,"longhorn-inner");
  render(<GateMapPage/>);
  expect(JSON.parse(screen.getByTestId("destination-site").textContent!)).toMatchObject({initialSiteId:10,initialGateId:"longhorn-inner"});
  act(()=>saveGateSelection(user,411,"san-roman-one"));
  expect(JSON.parse(screen.getByTestId("destination-site").textContent!)).toMatchObject({initialSiteId:411,initialGateId:"san-roman-one"});
});
