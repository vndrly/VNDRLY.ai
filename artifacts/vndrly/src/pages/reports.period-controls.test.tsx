import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { role:"admin" } }) }));
vi.mock("@workspace/api-client-react", () => ({ useGetPartner:()=>({}), useGetVendor:()=>({}), getGetPartnerQueryKey:()=>[], getGetVendorQueryKey:()=>[] }));
vi.mock("react-i18next", () => ({ useTranslation:()=>({t:(key:string)=>key,i18n:{language:"en"}}) }));
import { PeriodControls } from "./reports";
import { AccountingExportHub } from "@/components/accounting-export-hub";
async function lastMonth(label:string) {
 HTMLElement.prototype.scrollIntoView=vi.fn();
 fireEvent.click(screen.getByLabelText(label));
 const options=await screen.findAllByRole("option");
 expect(options).toHaveLength(8);
 expect(options.map(option=>option.textContent)).toEqual(["this_month","last_month","this_quarter","last_quarter","this_year","last_year","ytd","custom"].map(p=>`reports.preset.${p}`));
 fireEvent.click(screen.getByRole("option",{name:"reports.preset.last_month"}));
}
describe("office report period pickers",()=>{
 it("changes crew report period through the branded popup",async()=>{
  const onChange=vi.fn();
  render(<PeriodControls value={{preset:"this_month",customStart:"",customEnd:""}} onChange={onChange}/>);
  await lastMonth("Report period");
  expect(onChange).toHaveBeenCalledWith({preset:"last_month",customStart:"",customEnd:""});
 });
 it("requests last month's accounting summary without saving",async()=>{
  const request=vi.fn().mockResolvedValue({ok:false,status:500,json:async()=>({error:"test"})});
  vi.stubGlobal("fetch",request);
  render(<AccountingExportHub role="vendor" orgId={7}/>);
  await lastMonth("Accounting export period");
  await waitFor(()=>expect(request).toHaveBeenCalled(),{timeout:1500});
  expect(request.mock.calls.at(-1)?.[0]).toContain("preset=last_month");
  expect(request.mock.calls.every(call=>!call[1]?.method || call[1].method==="GET")).toBe(true);
  vi.unstubAllGlobals();
 });
});
