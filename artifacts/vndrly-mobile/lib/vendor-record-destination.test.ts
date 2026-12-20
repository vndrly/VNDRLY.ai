import {describe,it,expect} from "vitest";
import {vendorRecordDestination} from "./vendor-record-destination";
import {isGateReleasePath} from "./gate-release";
describe("vendor page record links",()=>{
 it("opens the existing native invoice and tracking detail routes",()=>{
  expect(vendorRecordDestination("/invoices/42")).toBe("/invoice/42");
  expect(vendorRecordDestination("/tickets/1870000840")).toBe("/tracking/1870000840");
  expect(isGateReleasePath(vendorRecordDestination("/invoices/42"))).toBe(true);
 });
 it.each(["/invoice/0","/invoice/new","/invoice/01","/invoice/-1","/invoice/1/edit","/invoice/9007199254740992","/invoice/%31","/invoice/1/../2"])("does not expose an invalid invoice route %s",path=>expect(isGateReleasePath(path)).toBe(false));
 it("keeps unrelated destinations unchanged",()=>expect(vendorRecordDestination("/mapping")).toBe("/mapping"));
});
