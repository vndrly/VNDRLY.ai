import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ManagedCrews } from "./managed-crews";
vi.mock("@/components/work-hub/dashboard-tasks",()=>({default:()=> <section aria-label="Tasks"/>}));
vi.mock("@/components/work-hub/chrome",()=>({WorkHubPageHeading:({title}:any)=><h1>{title}</h1>,WORK_HUB_CARD_CLASS:""}));
it("keeps ticket assignments without the shelved Tasks card",()=>{
 const request=vi.fn();vi.stubGlobal("fetch",request);
 render(<ManagedCrews personalTasks={<section aria-label="My Tasks"/>}/>);
 expect(screen.getByRole("heading",{name:"Tasks & Crews"})).toBeTruthy();
 expect(screen.queryByRole("region",{name:"Current work crews"})).toBeNull();
 expect(screen.queryByRole("region",{name:"Tasks"})).toBeNull();
 expect(screen.getByRole("region",{name:"My Tasks"})).toBeTruthy();expect(request).not.toHaveBeenCalled();
});
