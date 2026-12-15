import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CommsAutoflows } from "./comms-autoflows";

const state = vi.hoisted(() => ({ next: null as any }));
vi.mock("@/components/next-steps", () => ({ useNextSteps: () => state.next }));
vi.mock("@/components/guidance-surface", () => ({ selectGuidance: vi.fn() }));
vi.mock("./chrome", () => ({ WorkHubMiniCardButton: (props: any) => <button {...props} /> }));
afterEach(cleanup);
const workflow = { id: "handoff", title: "Review handoff", message: "Unresolved gate action", action: { title: "Review record", href: "/gate/change-over" }, context: { stationId: "gate-1" }, priority: 1 };
it("opens the existing workflow with its saved context, without completing it", () => {
  state.next = { workflows: [workflow], select: vi.fn(), continueWorkflow: vi.fn(), refresh: vi.fn() };
  const reveal = vi.fn(); window.addEventListener("vndrly-guidance-askv", reveal);
  render(<CommsAutoflows />);
  fireEvent.click(screen.getByRole("button", { name: "Start Review handoff" }));
  expect(state.next.select).toHaveBeenCalledWith(workflow);
  expect(state.next.continueWorkflow).toHaveBeenCalledWith(workflow);
  expect(reveal.mock.calls[0][0].detail).toMatchObject({ modal: true, workflowPrompt: expect.stringContaining("gate-1") });
  window.removeEventListener("vndrly-guidance-askv", reveal);
});
it("retains the active workflow and prevents switching to another one", () => {
  state.next = { workflows: [workflow, { ...workflow, id: "other", title: "Other work" }], selected: workflow };
  render(<CommsAutoflows />);
  expect(screen.getByRole("button", { name: "Resume Review handoff" }).hasAttribute("disabled")).toBe(false);
  expect(screen.getByRole("button", { name: "Start Other work" }).hasAttribute("disabled")).toBe(true);
});
it("distinguishes an unavailable queue from no pending work", () => {
  state.next = { workflows: [], isError: true };
  render(<CommsAutoflows />);
  expect(screen.getByRole("alert").textContent).toContain("could not be loaded");
  expect(screen.queryByText(/No pending workflows/)).toBeNull();
});
