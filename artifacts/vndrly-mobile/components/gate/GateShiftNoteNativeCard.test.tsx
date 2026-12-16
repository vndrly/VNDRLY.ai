import React from "react";
import {cleanup,render,screen} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
vi.mock("@/hooks/useColors",()=>({useColors:()=>({primary:"#08b5d5"})}));
vi.mock("react-i18next",()=>({useTranslation:()=>({i18n:{language:"en"}})}));
vi.mock("./GateDashboardActivityCard",()=>({default:()=> <div>Saved activity</div>}));
import GateShiftNoteNativeCard from "./GateShiftNoteNativeCard";
afterEach(cleanup);
it("preserves note history without displaying the removed hopper",()=>{
 const note={filed_at:"2026-12-15T12:00:00Z",outgoing_name:"Outgoing worker",incoming_name:"Incoming worker",notes:"Radio accounted for. Verify east gate arm lamp after dusk.",snapshot:{taskItems:[{id:"1",text:"Verify east gate arm lamp after dusk.",status:"resolved",resolution:"Replaced lamp; tested working."}]}} as unknown as React.ComponentProps<typeof GateShiftNoteNativeCard>["note"];
 const {container}=render(<GateShiftNoteNativeCard note={note}/>);
 expect(screen.getByText(note.notes!)).toBeTruthy();
 expect(screen.getByText("Saved activity")).toBeTruthy();
 expect(container.textContent).not.toContain("Unassigned Task Hopper");
 expect(container.textContent).not.toContain("No unassigned tasks");
 expect(note.snapshot.taskItems![0].resolution).toBe("Replaced lamp; tested working.");
});
