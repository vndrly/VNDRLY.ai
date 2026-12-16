import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { GateShiftNoteContent } from "./gate-shift-note-content";
afterEach(cleanup);
it("keeps saved note text and statistics without rendering the retired hopper",()=>{
 const instruction="Verify east gate arm lamp after dusk.";
 const note:any={notes:`Radio accounted for. ${instruction} [gatego-operations-v2] Fictional GateGo test data; no real attendance, GPS proof, payroll approval or payment.`,snapshot:{metrics:{checkIns:4,checkOuts:2,pendingAdmission:1},exceptions:[],openItems:[],taskItems:[{id:"1",text:instruction,status:"resolved",resolution:"Replaced lamp; tested working."}]}};
 const {container}=render(<GateShiftNoteContent note={note}/>);
 expect(container.querySelectorAll("details")).toHaveLength(4);
 expect([...container.querySelectorAll("details")].every(row => !row.open)).toBe(true);
 expect(container.textContent!.split(instruction)).toHaveLength(2);
 expect(screen.queryByRole("region",{name:"Unassigned Task Hopper"})).toBeNull();
 expect(screen.queryByText("No unassigned tasks.")).toBeNull();
 expect(note.snapshot.taskItems[0].resolution).toBe("Replaced lamp; tested working.");
 expect(container.textContent).not.toContain("Fictional GateGo");
 expect(container.textContent).toContain("Radio accounted for.");
});
