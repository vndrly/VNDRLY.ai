import {render,screen,fireEvent,within} from "@testing-library/react";
import {expect,it,vi} from "vitest";
import CalendarAssigneePicker from "./calendar-assignee-picker";

it("shows individuals alphabetically in two columns while selecting the correct person",()=>{
  const onUsers=vi.fn();
  render(<CalendarAssigneePicker twoColumns people={[{id:4,displayName:"Zoe"},{id:2,displayName:"Ben"},{id:1,displayName:"Amy"},{id:3,displayName:"Chloe"}]} crews={[]} userIds={[]} crewIds={[]} onUsers={onUsers} onCrews={()=>{}} />);
  fireEvent.click(screen.getByRole("button",{name:"Individual"}));
  const list=screen.getByTestId("calendar-assignee-list");
  expect(within(list).getAllByRole("checkbox").map(box=>box.closest("label")?.textContent)).toEqual(["Amy","Ben","Chloe","Zoe"]);
  expect(list.style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
  fireEvent.click(screen.getByRole("checkbox",{name:"Chloe"}));
  expect(onUsers).toHaveBeenCalledWith([3]);
});
