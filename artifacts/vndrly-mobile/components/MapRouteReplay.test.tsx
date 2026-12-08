import React from "react";
import {render,screen,cleanup,fireEvent,act} from "@testing-library/react";
import {it,expect,vi,afterEach} from "vitest";
const map=vi.hoisted(()=>vi.fn());
vi.mock("./MapboxNativeMap",()=>({default:(props:unknown)=>{map(props);return <div>Recorded map</div>;}}));
vi.mock("./TogglePillButton",()=>({default:({children,onPress,disabled}:{children:React.ReactNode;onPress:()=>void;disabled?:boolean})=><button onClick={onPress} disabled={disabled}>{children}</button>}));
vi.mock("@/hooks/useColors",()=>({useColors:()=>({primary:"cyan",foreground:"white",card:"black",mutedForeground:"grey",border:"grey"})}));
import MapRouteReplay from "./MapRouteReplay";
const sample=(seconds:number)=>({latitude:35,longitude:-97+seconds/10000,recordedAt:new Date(Date.UTC(2026,0,1)+seconds*1000).toISOString()});
afterEach(()=>{cleanup();vi.useRealTimers();map.mockClear();});
it("shows an empty state without inventing a marker or map",()=>{render(<MapRouteReplay points={[]}/>);expect(screen.getByText("No recorded location samples.")).toBeTruthy();expect(map).not.toHaveBeenCalled();});
it("passes latitude then longitude to the shared native/web renderer",()=>{render(<MapRouteReplay points={[sample(0),sample(60)]}/>);expect(map.mock.lastCall![0].lines[0].coordinates[0]).toEqual([35,-97]);});
it("plays, changes rate, pauses, and restarts with estimated labels",()=>{vi.useFakeTimers();const points=[sample(0),sample(60)];render(<MapRouteReplay points={points}/>);fireEvent.click(screen.getByRole("button",{name:"4x"}));fireEvent.click(screen.getByRole("button",{name:"Play"}));act(()=>vi.advanceTimersByTime(1000));expect(screen.getByText(/00:00:04 \/ 00:01:00/)).toBeTruthy();expect(screen.getByText("Estimated position between recorded samples")).toBeTruthy();fireEvent.click(screen.getByRole("button",{name:"Pause"}));act(()=>vi.advanceTimersByTime(1000));expect(screen.getByText(/00:00:04 \/ 00:01:00/)).toBeTruthy();fireEvent.click(screen.getByRole("button",{name:"Restart"}));expect(screen.getByText(/00:00:00 \/ 00:01:00/)).toBeTruthy();});
it("scrubs to recorded events and leaves a long recording gap without a marker",()=>{const points=[sample(0),sample(60),sample(300)];render(<MapRouteReplay points={points} events={[{id:"event",recordedAt:sample(180).recordedAt,label:"Pause reported"}]}/>);fireEvent.click(screen.getByRole("button",{name:/Pause reported/}));expect(screen.getByText("Location unknown during this recording gap")).toBeTruthy();const last=map.mock.calls.at(-1)![0];expect(last.points).toEqual([]);expect(last.lines).toHaveLength(1);expect(last.lines[0].coordinates).toHaveLength(2);});
it("finishes playback and resets when a different history is selected",()=>{vi.useFakeTimers();const first=[sample(0),sample(1)],view=render(<MapRouteReplay points={first}/>);fireEvent.click(screen.getByRole("button",{name:"16x"}));fireEvent.click(screen.getByRole("button",{name:"Play"}));act(()=>vi.advanceTimersByTime(1000));expect(screen.getByRole("button",{name:"Play"})).toBeTruthy();expect(screen.getByText(/00:00:01 \/ 00:00:01/)).toBeTruthy();view.rerender(<MapRouteReplay points={[sample(30),sample(90)]}/>);expect(screen.getByText(/00:00:00 \/ 00:01:00/)).toBeTruthy();});

it("uses the supplied ticket action renderer while keeping replay controls operational",()=>{
 const Mini=({children,onPress,disabled}:any)=><button data-ticket-mini="true" disabled={disabled} onClick={onPress}>{children}</button>;
 render(<MapRouteReplay points={[sample(0),sample(60)]} ActionButton={Mini}/>);
 expect(screen.getByRole("button",{name:"Play"}).getAttribute("data-ticket-mini")).toBe("true");fireEvent.click(screen.getByRole("button",{name:"4x"}));expect(screen.getByRole("button",{name:"Restart"}).getAttribute("data-ticket-mini")).toBe("true");
});
