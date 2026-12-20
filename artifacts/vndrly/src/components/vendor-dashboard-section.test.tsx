import { act, render, screen } from "@testing-library/react";
import { lazy } from "react";
import { describe, expect, it } from "vitest";
import VendorDashboardSection from "./vendor-dashboard-section";

describe("vendor dashboard section loading", () => {
  it("renders its card shell and adjacent content before a module resolves", async () => {
    let finish!: (module: { default: () => React.JSX.Element }) => void;
    const Deferred = lazy(() => new Promise<{ default: () => React.JSX.Element }>(resolve => { finish = resolve; }));
    render(<><VendorDashboardSection title="Staffing" icon={<svg />} minHeight={260}><Deferred /></VendorDashboardSection><p>Adjacent card stays visible</p></>);
    expect(screen.getByRole("heading", { name: "Staffing" })).toBeTruthy();
    expect(screen.getByText("Adjacent card stays visible")).toBeTruthy();
    await act(async () => { finish({ default: () => <p>Loaded staff</p> }); });
    expect(screen.getByText("Loaded staff")).toBeTruthy();
    expect(screen.getByText("Adjacent card stays visible")).toBeTruthy();
  });
});
