import React,{useState} from "react";
import {Dimensions,UIManager,View} from "react-native";
import {afterEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
vi.mock("@/hooks/use-brand",()=>({useBrand:()=>({primary:"#3260CD"})}));
vi.mock("@expo/vector-icons",()=>({Feather:()=>null}));
vi.mock("../../../vwin-admin-native/src/shared/ui",()=>({Icon:()=>null}));
import {Select,SelectTrigger,SelectValue,SelectContent,SelectItem} from "./CatalogNativeUI";
function Fixture({onChange,fullscreen=false,disabled=false}:{onChange:(value:string)=>void;fullscreen?:boolean;disabled?:boolean}){
 const [value,setValue]=useState("a");
 return <View style={fullscreen?{width:700,height:900}:{width:300}}><Select value={value} disabled={disabled} onValueChange={next=>{onChange(next);setValue(next);}}><SelectTrigger aria-label="Services" data-testid="service-select"><SelectValue placeholder="Select service"/></SelectTrigger><SelectContent><SelectItem value="a">Alpha</SelectItem><SelectItem value="blocked" disabled data-testid="blocked-option">Unavailable</SelectItem><SelectItem value="b" data-testid="beta-option">Beta</SelectItem></SelectContent></Select></View>;
}
afterEach(()=>{cleanup();vi.restoreAllMocks();});
describe("source-width anchored native Catalog Select",()=>{
 it("measures the trigger, preserves disabled choices and controlled selection, then remeasures fullscreen coordinates",async()=>{
  vi.spyOn(Dimensions,"get").mockReturnValue({width:800,height:900,scale:1,fontScale:1});
  let anchor={x:48,y:120,width:212,height:36};
  vi.spyOn(UIManager,"measureInWindow").mockImplementation((_node,callback)=>callback(anchor.x,anchor.y,anchor.width,anchor.height));
  const changed=vi.fn();const mounted=render(<Fixture onChange={changed}/>);
  fireEvent.click(screen.getByTestId("service-select"));
  let popup=await screen.findByRole("dialog",{name:"Services"});
  expect(popup.style.width).toBe("212px");expect(popup.style.left).toBe("48px");expect(popup.style.top).toBe("160px");
  fireEvent.click(screen.getByTestId("blocked-option"));expect(changed).not.toHaveBeenCalled();expect(screen.getByRole("dialog",{name:"Services"})).toBeTruthy();
  fireEvent.click(screen.getByTestId("beta-option"));expect(changed).toHaveBeenCalledWith("b");expect(screen.queryByRole("dialog",{name:"Services"})).toBeNull();expect(screen.getByTestId("service-select").textContent).toContain("Beta");
  anchor={x:12,y:20,width:390,height:36};mounted.rerender(<Fixture onChange={changed} fullscreen/>);fireEvent.click(screen.getByTestId("service-select"));
  popup=await screen.findByRole("dialog",{name:"Services"});expect(popup.style.width).toBe("390px");expect(popup.style.left).toBe("12px");expect(popup.style.top).toBe("60px");
  fireEvent.click(screen.getByLabelText("Dismiss Services"));expect(screen.queryByRole("dialog",{name:"Services"})).toBeNull();
 });
 it("does not measure or open a disabled trigger",()=>{
  const measure=vi.spyOn(UIManager,"measureInWindow");render(<Fixture disabled onChange={vi.fn()}/>);fireEvent.click(screen.getByTestId("service-select"));expect(measure).not.toHaveBeenCalled();expect(screen.queryByRole("dialog")).toBeNull();
 });
});
