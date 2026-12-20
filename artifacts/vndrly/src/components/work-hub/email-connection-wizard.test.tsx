import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ChatConnectionWizard, EmailConnectionWizard } from "./email-connection-wizard";
const { request, invalidate, accounts } = vi.hoisted(() => ({ request: vi.fn(), invalidate: vi.fn(), accounts: { current: [] as Array<{ id: string; provider: string; label: string; status: string }> } }));
vi.mock("./connector-client", () => ({ connectorRequest: request, useAccounts: () => ({ data: { accounts: accounts.current, configured: { outlook: true, gmail: true, teams: true, slack: true } }, isPending: false }) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: invalidate }) }));
vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ primary: "#00b5cc" }) }));
vi.mock("@/components/mini-card-dialog-content", () => ({ default: ({ label, children }: any) => <div><h2>{label}</h2>{children}</div> }));
afterEach(() => { cleanup(); accounts.current = []; vi.clearAllMocks(); });
it("starts with one launcher and only prepares OAuth after a provider is selected", async () => {
  request.mockResolvedValue({ id: "test", authorizationUrl: "https://accounts.google.com/o/oauth2/auth" });
  render(<EmailConnectionWizard />);
  fireEvent.click(screen.getByRole("button", { name: "Connect account" }));
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Google / Gmail" }));
  const link = await screen.findByRole("link", { name: "Continue to Google" });
  expect(link.getAttribute("href")).toBe("https://accounts.google.com/o/oauth2/auth");
  expect(request).toHaveBeenCalledWith("/gmail/connect", {});
  expect(screen.queryByText("Gmail connected successfully.")).toBeNull();
});
it("shows success only when the attempt confirms connection and offers another account", async () => {
  request.mockImplementation((path: string) => Promise.resolve(path.includes("attempts") ? { status: "connected" } : { id: "test", authorizationUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize" }));
  render(<EmailConnectionWizard />);
  fireEvent.click(screen.getByRole("button", { name: "Connect account" }));
  fireEvent.click(screen.getByRole("button", { name: "Outlook / Microsoft 365" }));
  fireEvent.click(await screen.findByRole("link", { name: "Continue to Microsoft" }));
  await screen.findByText("Outlook connected successfully.");
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["comms-accounts"] });
  fireEvent.click(screen.getByRole("button", { name: "Connect another account" }));
  expect(screen.getByRole("button", { name: "Google / Gmail" })).toBeTruthy();
});
it("lists signed-in Teams and Slack accounts before adding another", async () => {
  accounts.current = [
    { id: "t", provider: "teams", label: "crew@midcon.com", status: "connected" },
    { id: "s", provider: "slack", label: "midcon", status: "connected" },
    { id: "g", provider: "gmail", label: "hidden@gmail.com", status: "connected" },
  ];
  request.mockResolvedValue({ id: "test", authorizationUrl: "https://slack.com/oauth/v2/authorize" });
  render(<ChatConnectionWizard />);
  fireEvent.click(screen.getByRole("button", { name: "Connect Teams and Slack" }));
  expect(screen.getByText("crew@midcon.com · Connected")).toBeTruthy();
  expect(screen.getByText("midcon · Connected")).toBeTruthy();
  expect(screen.queryByText("hidden@gmail.com · Connected")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Slack" }));
  const link = await screen.findByRole("link", { name: "Continue to Slack" });
  expect(link.getAttribute("href")).toBe("https://slack.com/oauth/v2/authorize");
  expect(request).toHaveBeenCalledWith("/slack/connect", {});
});
it("rejects an unexpected authorization host and permits retry", async () => {
  request.mockResolvedValue({ id: "test", authorizationUrl: "https://example.com" });
  render(<EmailConnectionWizard />);
  fireEvent.click(screen.getByRole("button", { name: "Connect account" }));
  fireEvent.click(screen.getByRole("button", { name: "Google / Gmail" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Invalid authorization address"));
  expect(screen.queryByRole("link")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Choose another provider" }));
  expect(screen.getByRole("button", { name: "Google / Gmail" })).toBeTruthy();
});
