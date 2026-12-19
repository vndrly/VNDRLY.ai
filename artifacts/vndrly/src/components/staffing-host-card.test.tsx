import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import StaffingHostCard from "./staffing-host-card";
vi.mock("./sitecom-mini-button", () => ({ SiteComMiniButton: ({ icon, active, ...props }: any) => <button {...props}>{icon}</button> }));
const panels = ["Subcontractor hours", "Subscriptions", "Manage groups", "Finance role assignments", "Define roles"].map((label, index) => ({ id: ["hours", "subscriptions", "groups", "finance", "roles"][index], label, content: <p>{label} contents</p> }));
afterEach(() => { cleanup(); history.replaceState(null, "", "/"); });
it("opens each existing section inside the same staffing host, one at a time", () => {
  render(<StaffingHostCard title="MidCon Solutions Staffing" panels={panels}><p>Staffing contents</p></StaffingHostCard>);
  const host = screen.getByTestId("vendor-staffing-card");
  for (const panel of panels) {
    fireEvent.click(screen.getByRole("button", { name: panel.label }));
    const region = screen.getByRole("region", { name: panel.label });
    expect(host.contains(region)).toBe(true);
    expect(region.textContent).toBe(`${panel.label} contents`);
    expect(screen.getByRole("button", { name: panel.label }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText("Staffing contents")).toBeNull();
  }
  fireEvent.click(screen.getByRole("button", { name: "Define roles" }));
  expect(screen.getByRole("region", { name: "Staffing list" }).textContent).toBe("Staffing contents");
});
it("keeps existing Manage groups deep links inside the staffing host", () => {
  history.replaceState(null, "", "/employees#manage-groups");
  render(<StaffingHostCard title="MidCon Solutions Staffing" panels={panels}>Staffing</StaffingHostCard>);
  expect(screen.getByRole("region", { name: "Manage groups" }).textContent).toBe("Manage groups contents");
});
