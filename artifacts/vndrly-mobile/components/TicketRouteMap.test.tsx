import React from "react";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {afterEach,it,expect,vi} from "vitest";
const state=vi.hoisted(()=>({replay:vi.fn()}));
vi.mock("./MapboxNativeMap",()=>({default:()=>null}));
vi.mock("./MapRouteReplay",()=>({default:(props:any)=>{state.replay(props);return <div>Replay view</div>;}}));
vi.mock("./TogglePillButton",()=>({default:({children,onPress,disabled}:any)=><button data-default-action="true" onClick={onPress} disabled={disabled}>{children}</button>}));
vi.mock("@/hooks/useColors",()=>({useColors:()=>({primary:"#08b5d5",foreground:"white",border:"grey",muted:"black"})}));
vi.mock("@/hooks/use-brand",()=>({useBrand:()=>({primary:"#08b5d5"})}));
vi.mock("react-i18next",()=>({useTranslation:()=>({t:(key:string)=>key})}));
import {TicketRouteMap} from "./TicketRouteMap";
const points=[{id:1,latitude:35,longitude:-97,recordedAt:"2026-12-08T12:00:00Z"},{id:2,latitude:35.01,longitude:-97,recordedAt:"2026-12-08T12:01:00Z"}];
afterEach(()=>{cleanup();vi.clearAllMocks();});
it("preserves the existing default replay button for other surfaces",()=>{render(<TicketRouteMap tracking={points}/>);expect(screen.getByRole("button",{name:"Replay recorded route"}).getAttribute("data-default-action")).toBe("true");});
it("uses ticket mini controls through the nested replay without changing recorded route inputs",()=>{
 const Mini=({children,onPress,disabled}:any)=><button data-ticket-mini="true" onClick={onPress} disabled={disabled}>{children}</button>;
 render(<TicketRouteMap height={220} tracking={points} ActionButton={Mini}/>);
 for(const label of ["Center site","Fit visit","Streets","Replay recorded route"]){expect(screen.getByRole("button",{name:label}).getAttribute("data-ticket-mini")).toBe("true");}
 fireEvent.click(screen.getByRole("button",{name:"Replay recorded route"}));expect(state.replay.mock.lastCall?.[0].ActionButton).toBe(Mini);expect(state.replay.mock.lastCall?.[0].height).toBe(220);expect(state.replay.mock.lastCall?.[0].points).toEqual(points.map(({latitude,longitude,recordedAt})=>({latitude,longitude,recordedAt:new Date(recordedAt).toISOString()})));expect(screen.getByRole("button",{name:"Close replay"})).toBeTruthy();
});
