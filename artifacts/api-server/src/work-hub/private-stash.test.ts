import {describe,it,expect} from "vitest";
import {canViewPrivateStash} from "./private-stash";
describe("private stash identity",()=>{
 it("accepts only John's database identity",()=>{
  expect(canViewPrivateStash({email:"John@Elerick.com"},{})).toBe(true);
  expect(canViewPrivateStash({username:"john@elerick.com"},{})).toBe(true);
  expect(canViewPrivateStash({email:"other@elerick.com"},{})).toBe(false);
  expect(canViewPrivateStash({},{})).toBe(false);
 });
 it("never allows a demo or managed worker identity",()=>{
  for(const session of [{realm:"demo"},{publicDemo:true},{managedSubcontractor:{}}])expect(canViewPrivateStash({email:"john@elerick.com"},session)).toBe(false);
 });
});
