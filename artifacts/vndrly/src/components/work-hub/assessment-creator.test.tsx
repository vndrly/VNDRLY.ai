import {it,expect,vi} from "vitest";
import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import AssessmentCreator from "./assessment-creator";
it("creates a practical with a title, target, observable steps and optional not-applicable permission",async()=>{
 const save=vi.fn();render(<AssessmentCreator kind="practical" title="" baseId="" options={[{id:"course",title:"Course"}]} targetLabel="Course or certification" criteria={[]} onSave={save} submitLabel="Save practical"/>);
 fireEvent.click(screen.getByText("Practical Creator"));
 fireEvent.change(screen.getByLabelText("Course or certification"),{target:{value:"course"}});
 fireEvent.change(screen.getByLabelText("Practical title"),{target:{value:"Safe start"}});
 fireEvent.change(screen.getByLabelText("Practical steps — one per line"),{target:{value:"Inspect guards\nStart equipment"}});
 fireEvent.click(screen.getByLabelText("Allow an assessor to mark an item not applicable, with a reason"));
 fireEvent.click(screen.getByText("Save practical"));
 await waitFor(()=>expect(save).toHaveBeenCalledOnce());
 expect(save.mock.calls[0][0]).toMatchObject({title:"Safe start",baseId:"course",allowNotApplicable:true});
 expect(save.mock.calls[0][0].criteria.map((item:any)=>item.label)).toEqual(["Inspect guards","Start equipment"]);
});
