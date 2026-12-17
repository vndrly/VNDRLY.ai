import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import "@/lib/i18n";
import { WorkHubStartupStatus } from "./startup-status";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("renders the full safe shell immediately and keeps it visible throughout a hung session", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const retry = vi.fn();
  window.addEventListener("vndrly:authentication-required", retry);
  try {
    render(<WorkHubStartupStatus phase="session" />);
    for (const name of ["Workhub Dashboard", "Comms", "Work calendar", "My tasks", "Tasks"]) expect(screen.getByRole("heading", { name })).toBeTruthy();
    expect(screen.getAllByRole("button").every(button => (button as HTMLButtonElement).disabled)).toBe(true);
    expect(fetcher).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
    expect(screen.getByRole("heading", { name: "Comms" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Workspace data is not available yet");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: "Work calendar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  } finally { window.removeEventListener("vndrly:authentication-required", retry); }
});

it("also makes a stalled page chunk visible and offers recovery", async () => {
  vi.useFakeTimers();
  render(<WorkHubStartupStatus />);
  expect(screen.getByRole("heading", { name: "Comms" })).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
  expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
});
