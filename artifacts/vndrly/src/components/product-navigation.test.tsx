import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ProductNavigation } from "./product-navigation";
const state=vi.hoisted(()=>({path:"/work-hub",user:{role:"vendor",vendorRole:"office"}}));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:state.user})}));
vi.mock("@/hooks/use-brand",()=>({useBrand:()=>({primary:"#00a6b2",accent:"#777",isOrgBranded:false})}));
vi.mock("wouter",()=>({useLocation:()=>[state.path,vi.fn()],Link:({href,children,...props}:any)=><a href={href} {...props}>{children}</a>}));
beforeEach(()=>{state.path="/work-hub";state.user.vendorRole="office";});
afterEach(cleanup);
it.each(["/work-hub","/site-security","/vndrly-u","/equipment-tracking","/fleet","/tickets"])("keeps every product and Admin in the same order on %s",path=>{
  state.path=path;
  render(<ProductNavigation />);
  expect(screen.getAllByRole("link").map(link=>link.textContent)).toEqual(["Work Hub","SiteCom","VNDRLY/U","Equipment & Tracking","Workflows","Admin"]);
  expect(screen.getByRole("link",{name:"Admin"}).getAttribute("href")).toBe("/");
  expect(screen.queryByText(/Return to/)).toBeNull();
  expect(screen.getAllByRole("link").filter(link=>link.getAttribute("aria-current")==="page")).toHaveLength(path==="/fleet"?0:1);
});
it("does not expose the Admin entry to a gatekeeper without office access",()=>{
  state.user.vendorRole="gatekeeper";
  render(<ProductNavigation />);
  expect(screen.queryByRole("link",{name:"Admin"})).toBeNull();
  expect(screen.getAllByRole("link")).toHaveLength(5);
});
