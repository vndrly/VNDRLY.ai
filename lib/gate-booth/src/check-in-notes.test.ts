import {expect,it} from "vitest";
import {checkInNotes} from "./check-in-notes";
it("formats typed details and appends voice details without replacing or duplicating existing notes",()=>{
 expect(checkInNotes("• Red Peterbilt\nDelivery for crew", "• Red Peterbilt; Staying until noon")).toBe("• Red Peterbilt\n• Delivery for crew\n• Staying until noon");
 expect(checkInNotes(checkInNotes("Gate 2; 12.5-foot load"))).toBe("• Gate 2\n• 12.5-foot load");
});
