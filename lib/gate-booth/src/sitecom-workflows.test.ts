import {expect,it} from "vitest";
import {siteComWorkflows} from "./sitecom-workflows";
it("offers searchable operational help without granting administration or claiming saved work",()=>{
 const field=siteComWorkflows(false),admin=siteComWorkflows(true);
 expect(field.some(item=>item.id==="gate-station-management")).toBe(false);
 expect(admin.some(item=>item.id==="gate-station-management")).toBe(true);
 expect(new Set(admin.map(item=>item.id)).size).toBe(admin.length);
 expect(admin.every(item=>item.title&&item.prompt)).toBe(true);
 expect(siteComWorkflows(false,true)[0].title).not.toBe(field[0].title);
});
