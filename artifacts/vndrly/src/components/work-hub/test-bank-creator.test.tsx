import {it,expect,vi} from "vitest";
import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import TestBankCreator from "./test-bank-creator";
it("requires a correct answer and saves a company multiple-choice bank without a prior augmentation",async()=>{
 const save=vi.fn().mockResolvedValue({});render(<TestBankCreator options={[{id:"aug-course",title:"Company augmented course"}]} onSave={save}/>);
 fireEvent.click(screen.getByText("Test Bank Creator"));
 fireEvent.change(screen.getByLabelText("Course or certification"),{target:{value:"aug-course"}});
 fireEvent.change(screen.getByLabelText("Company assessment title"),{target:{value:"Company site rules"}});
 fireEvent.change(screen.getByLabelText("Passing score (%)"),{target:{value:"100"}});
 fireEvent.click(screen.getByText("Add question"));
 fireEvent.change(screen.getByLabelText("Question 1 text"),{target:{value:"What should you do when unsafe?"}});
 for(const [index,text] of ["Stop work","Continue","Ignore","Wait"].entries())fireEvent.change(screen.getByLabelText(`Question 1 answer ${index+1}`),{target:{value:text}});
 fireEvent.click(screen.getByText("Save company test bank"));
 expect(save).not.toHaveBeenCalled();expect(screen.getByRole("alert")).toBeTruthy();
 fireEvent.change(screen.getByLabelText("Question 1 correct answer"),{target:{value:"0"}});
 fireEvent.click(screen.getByText("Save company test bank"));
 await waitFor(()=>expect(save).toHaveBeenCalledOnce());
 expect(save.mock.calls[0][0]).toMatchObject({title:"Company site rules",baseId:"aug-course",passingScore:100,questions:[{prompt:"What should you do when unsafe?",correctIndex:0,options:["Stop work","Continue","Ignore","Wait"]}]});
});
it("cannot save without an available course or certification",()=>{
 const save=vi.fn();render(<TestBankCreator options={[]} onSave={save}/>);fireEvent.click(screen.getByText("Test Bank Creator"));
 expect(screen.getByText("No courses or certifications are available.")).toBeTruthy();
 fireEvent.click(screen.getByText("Save company test bank"));expect(save).not.toHaveBeenCalled();
});
