import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PickupShiftPill from "./PickupShiftPill";
const request=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/api",()=>({apiFetch:request}));
vi.mock("@/lib/auth",()=>({captureAuthScope:()=>({}),isAuthScopeCurrent:()=>true}));
afterEach(cleanup);
it("saves only Pickup Shifts without changing On Call or duty",async()=>{
  let resolveRead!: (status: { active: boolean }) => void;
  const initialRead = new Promise<{ active: boolean }>(resolve => { resolveRead = resolve; });
  request.mockImplementation((_path, init) => init?.method === "PUT"
    ? Promise.resolve({ active: true })
    : initialRead);
  render(<PickupShiftPill/>);
  const control=screen.getByRole("switch",{name:"Pickup Shifts"});
  await act(async () => { resolveRead({ active: false }); await initialRead; });
  expect(screen.getAllByRole("switch")).toHaveLength(1);fireEvent.click(control);
  await waitFor(()=>expect(control.getAttribute("aria-checked")).toBe("true"));
  expect(request).toHaveBeenCalledWith("/api/native-operations/pickup-shifts",
    { method: "PUT", body: JSON.stringify({ active: true, consent: true }) }, expect.anything());
  expect(request.mock.calls.every(([path])=>path==="/api/native-operations/pickup-shifts")).toBe(true);
});
