import { expect, it } from "vitest";
import { frappeFinance } from "./frappe-finance";

it("builds ERPNext invoice and Frappe HR payroll links from the site origin", () => {
  expect(frappeFinance("https://books.example.test/desk/")).toEqual({
    siteUrl: "https://books.example.test",
    billingUrl: "https://books.example.test/app/sales-invoice",
    payrollUrl: "https://books.example.test/app/payroll-entry",
  });
  expect(frappeFinance("")).toBeNull();
  expect(frappeFinance("not a url")).toBeNull();
});
