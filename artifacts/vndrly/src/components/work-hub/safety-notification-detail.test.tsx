import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ request: vi.fn(), refetch: vi.fn(), incident: null as any }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 4, activeMembershipId: 8 } }) }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: state.incident, refetch: state.refetch, isError: false }) }));
vi.mock("../gate-profile-chrome", () => ({ profileRequest: state.request }));
vi.mock("./chrome", () => ({ WorkHubMiniCardButton: (props: any) => <button {...props} /> }));
import SafetyNotificationDetail from "./safety-notification-detail";
beforeEach(() => { vi.clearAllMocks(); state.request.mockResolvedValue({}); state.refetch.mockResolvedValue({}); state.incident = {
  number: "TEST-1", location: "Synthetic site", reporter: "Synthetic reporter", reportedAt: "2026-12-01T12:00:00Z",
  description: "Synthetic incident", status: "open", clearedAt: null, clearedBy: null, canClear: false, notes: [],
}; });
it("keeps sample notes and clearance local, requiring a resolution", async () => {
  render(<SafetyNotificationDetail eventId={null} sample reportedAt="2026-12-01T12:00:00Z" />);
  fireEvent.change(screen.getByLabelText("Incident note"), { target: { value: "Synthetic access restriction" } });
  fireEvent.click(screen.getByRole("button", { name: "Add note" }));
  expect(await screen.findByText("Synthetic access restriction")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Clear incident report", exact: true }));
  const confirm = screen.getByRole("button", { name: "Confirm clear incident report" }) as HTMLButtonElement;
  expect(confirm.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Resolution steps"), { target: { value: "Synthetic corrective action verified" } });
  fireEvent.click(confirm);
  expect(await screen.findByText("Incident report cleared")).toBeTruthy();
  expect(screen.getByText("Synthetic corrective action verified")).toBeTruthy();
  expect(state.request).not.toHaveBeenCalled();
});
it("saves live notes through the existing incident evidence endpoint without exposing clearance", async () => {
  render(<SafetyNotificationDetail eventId={12} sample={false} reportedAt="2026-12-01T12:00:00Z" />);
  expect(screen.queryByRole("button", { name: "Clear incident report" })).toBeNull();
  fireEvent.change(screen.getByLabelText("Incident note"), { target: { value: "Observed restriction" } });
  fireEvent.click(screen.getByRole("button", { name: "Add note" }));
  await waitFor(() => expect(state.request).toHaveBeenCalledWith("/implementation-a/safety/incidents/12/evidence", {
    method: "POST", body: JSON.stringify({ kind: "note", value: "Observed restriction" }),
  }));
  expect(state.refetch).toHaveBeenCalled();
});
it("does not clear a failed live submission or discard its resolution", async () => {
  state.incident.canClear = true; state.request.mockRejectedValue(Error("Clearance denied"));
  render(<SafetyNotificationDetail eventId={12} sample={false} reportedAt="2026-12-01T12:00:00Z" />);
  fireEvent.click(screen.getByRole("button", { name: "Clear incident report", exact: true }));
  fireEvent.change(screen.getByLabelText("Resolution steps"), { target: { value: "Checks recorded" } });
  fireEvent.click(screen.getByRole("button", { name: "Confirm clear incident report" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Clearance denied");
  expect((screen.getByLabelText("Resolution steps") as HTMLTextAreaElement).value).toBe("Checks recorded");
  expect(state.refetch).not.toHaveBeenCalled();
});
