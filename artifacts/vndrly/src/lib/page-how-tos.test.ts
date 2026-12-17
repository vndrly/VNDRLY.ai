import {expect,it} from "vitest";
import {howTosForPage} from "./page-how-tos";
it("uses the current Work Hub cards and puts training in its own product",()=>{
 const work=JSON.stringify(howTosForPage("/work-hub"));expect(work).toContain("Site awareness");expect(work).toContain("Comms");expect(work).toContain("Calendar");expect(work).toContain("Profile & Settings");expect(work).not.toContain("Today");expect(work).not.toContain("training card");
 expect(JSON.stringify(howTosForPage("/vndrly-u"))).toContain("assignments");
});
it.each([["/site-security","/gate"],["/work-hub/library","/vndrly-u"],["/equipment","/equipment-tracking"],["/gate-admin","/workflows"]])("uses the same corrected workflow steps for native %s and web %s",(native,web)=>{expect(howTosForPage(native)).toEqual(howTosForPage(web));expect(howTosForPage(web).length).toBeGreaterThan(0);});
it("covers all equipment operations and does not invent admin or policy product mechanics",()=>{const guides=JSON.stringify(howTosForPage("/equipment-tracking"));for(const action of ["Add Equipment","Edit / Track","(Re)Assign","Check Out","Check In","Connect","Disconnect / Drop","Location / Activity"])expect(guides).toContain(action);expect(JSON.stringify(howTosForPage("/workflows"))).not.toContain("Policies");expect(howTosForPage("/admin")).toEqual([]);});
