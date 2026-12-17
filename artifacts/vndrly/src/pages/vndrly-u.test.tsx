import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import VndrlyUProduct from "./vndrly-u";
vi.mock("./work-hub-library",()=>({default:({kind="library",id}:{kind?:string;id?:string})=><main aria-label="VNDRLY/U product">{kind}:{id??"home"}</main>}));
afterEach(cleanup);
it.each([
  ["/vndrly-u","library:home"],
  ["/vndrly-u/course/VUC003-C01","course:VUC003-C01"],
  ["/vndrly-u/bundle/VUC003","bundle:VUC003"],
  ["/vndrly-u/library/item-1","library:item-1"],
  ["/vndrly-u/assignment/record-1","assignment:record-1"],
  ["/vndrly-u/training/record-1","training:record-1"],
  ["/vndrly-u/checklist/record-1","checklist:record-1"],
])("opens %s within the independent product",(path,expected)=>{
  const location=memoryLocation({path});
  render(<Router hook={location.hook}><VndrlyUProduct /></Router>);
  expect(screen.getByRole("main",{name:"VNDRLY/U product"}).textContent).toBe(expected);
});
