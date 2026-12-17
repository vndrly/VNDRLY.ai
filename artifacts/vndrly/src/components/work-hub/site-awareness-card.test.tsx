import {render,screen,fireEvent} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import SiteAwarenessCard from "./site-awareness-card";
vi.mock("@/hooks/use-gate-selector-options",()=>({useGateSelectorOptions:()=>({data:{sites:[{id:1,name:"North site"}],gates:[{id:"gate-a",siteId:1,name:"Main gate"}]}})}));
vi.mock("@/hooks/use-brand",()=>({useBrand:()=>({primary:"#00a6b2"}),brandStyleVars:()=>({})}));
vi.mock("./site-awareness-cameras",()=>({useAwarenessCameras:()=>({cameras:[],pending:true,error:null}),AwarenessCameraView:()=>null}));
it("shows only its heading and a working site and gate selector",()=>{
  render(<SiteAwarenessCard />);
  expect(screen.getByRole("heading",{name:"Site awareness"})).toBeTruthy();
  const count=screen.getByRole("combobox",{name:"1 through 4"}) as HTMLSelectElement;
  expect(count.value).toBe("4");
  expect(screen.getAllByTestId("site-awareness-panel")).toHaveLength(4);
  expect(Array.from(count.options).map(option=>option.textContent)).toEqual(["1","2","3","4"]);
  fireEvent.change(count,{target:{value:"4"}});
  expect(count.value).toBe("4");
  expect(screen.getAllByTestId("site-awareness-panel")).toHaveLength(4);
  for(const value of ["2","3","1"]){
    fireEvent.change(count,{target:{value}});
    expect(screen.getAllByTestId("site-awareness-panel")).toHaveLength(Number(value));
  }
  expect(screen.getAllByRole("combobox").slice(0,2).map(element=>element.getAttribute("aria-label"))).toEqual(["1 through 4","Site | Gate"]);
  const selector=screen.getByRole("combobox",{name:"Site | Gate"}) as HTMLSelectElement;
  expect(screen.getByRole("option",{name:"North site | Main gate"})).toBeTruthy();
  fireEvent.change(selector,{target:{value:"gate-a"}});
  expect(selector.value).toBe("gate-a");
  const all=screen.getByRole("option",{name:"Site | Gate (All)"}) as HTMLOptionElement;
  expect(all.disabled).toBe(false);
  fireEvent.change(selector,{target:{value:""}});
  expect(selector.value).toBe("");
  expect(all.selected).toBe(true);
  expect(screen.queryByRole("status")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Expand Site awareness to full screen"}));
  expect(document.querySelector('[data-fullscreen-title="Site awareness"]')).toBeTruthy();
  expect(screen.getAllByTestId("site-awareness-panel")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button",{name:"Exit Site awareness fullscreen"}));
  expect(document.querySelector('[data-fullscreen-title="Site awareness"]')).toBeNull();
});
