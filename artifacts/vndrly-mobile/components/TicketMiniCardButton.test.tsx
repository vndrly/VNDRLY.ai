import React from "react";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {afterEach,it,expect,vi} from "vitest";
vi.mock("@/hooks/use-brand",()=>({useBrand:()=>({primary:"#2688cc"})}));
vi.mock("@/hooks/useColors",()=>({useColors:()=>({primary:"#2688cc"})}));
import TicketMiniCardButton from "./TicketMiniCardButton";
afterEach(cleanup);
it("renders the requested flat32px miniature card and preserves busy/disabled action semantics",()=>{
 const action=vi.fn(),view=render(<TicketMiniCardButton onPress={action} height={40}>Schedule</TicketMiniCardButton>);
 const button=screen.getByRole("button",{name:"Schedule"}) as HTMLElement;
 expect(button.style.height).toBe("32px");expect(button.style.minHeight).toBe("32px");expect(button.style.maxHeight).toBe("32px");expect(button.style.borderTopLeftRadius).toBe("8px");expect(button.style.backgroundColor).toBe("rgb(43, 43, 47)");expect(button.querySelector("img")).toBeNull();
 fireEvent.click(button);expect(action).toHaveBeenCalledOnce();view.rerender(<TicketMiniCardButton onPress={action} busy>Schedule</TicketMiniCardButton>);expect(button.getAttribute("aria-disabled")).toBe("true");fireEvent.click(button);expect(action).toHaveBeenCalledOnce();
});
