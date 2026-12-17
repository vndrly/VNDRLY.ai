import {beforeEach,expect,it} from "vitest";
import {readWorkflowUsage,recordWorkflowUse} from "./workflow-usage";
beforeEach(()=>localStorage.clear());
it("keeps counts isolated by account and company and persists them",()=>{
  recordWorkflowUse("alice:company1","check-in");recordWorkflowUse("alice:company1","check-in");
  expect(readWorkflowUsage("alice:company1")).toEqual({"check-in":2});
  expect(readWorkflowUsage("alice:company2")).toEqual({});
  expect(readWorkflowUsage("bob:company1")).toEqual({});
});
it("ignores malformed or invalid saved counts",()=>{
  localStorage.setItem("vndrly:workflow-usage:v1:scope",'{"negative":-2,"string":"5","valid":2}');
  expect(readWorkflowUsage("scope")).toEqual({valid:2});
});
