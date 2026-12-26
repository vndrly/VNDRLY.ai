import { expect, it } from "vitest";
import { canAccessWorkflows } from "./workflows-access";
import { productNavigation } from "./product-navigation";
it.each(["v@vndrly.ai", "john@elerick.com", " V@VNDRLY.AI "])("allows John's identity %s", username => {
 expect(canAccessWorkflows({username})).toBe(true);
 expect(productNavigation({username,role:"admin"}).some(item=>item.key==="workflows")).toBe(true);
});
it.each([undefined, null, "", "other@vndrly.ai", "john@elerick.com.evil", "v@vndrly.ai.evil"])("denies every other identity %s", username => {
 expect(canAccessWorkflows({username})).toBe(false);
 expect(productNavigation({username,role:"admin"}).some(item=>item.key==="workflows")).toBe(false);
});
it("denies missing sessions",()=>{expect(canAccessWorkflows(null)).toBe(false);expect(canAccessWorkflows(undefined)).toBe(false);});
