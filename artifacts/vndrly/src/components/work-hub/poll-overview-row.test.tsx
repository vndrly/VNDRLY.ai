import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ send: vi.fn(), config: { title: "Synthetic poll", kind: "poll", question: "Choose?" } }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("./form-campaigns/use-campaign", () => ({ useCampaign: () => ({ data: { config: mock.config, state: { version: 2, status: "published" }, resultsVisible: true, totals: [{ id: "yes", label: "Yes", votes: 3 }, { id: "no", label: "No", votes: 1 }] }, query: {}, mutation: {}, send: mock.send }) }));
vi.mock("./form-campaigns", () => ({ EmployeeForm: ({ onSubmitted }: any) => <button onClick={onSubmitted}>Submit test response</button>, CampaignEditor: () => <div>Edit test form</div> }));
vi.mock("./calls", () => ({ formatCallTime: () => "Created today" }));
import PollOverviewRow from "./poll-overview-row";
const poll: any = { campaignId: "test", title: "Synthetic poll", kind: "poll", instanceId: "assignment", canManage: true, state: { status: "published", version: 2 }, completed: false };
it("opens participation in a pop-up and closes after successful submission", async () => {
  render(<PollOverviewRow poll={poll} />);
  fireEvent.click(screen.getByRole("button", { name: "Take poll", exact: true }));
  expect(screen.getByRole("dialog")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Submit test response" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
it("opens a matching results card with counts and the leading answer highlighted", () => {
  render(<PollOverviewRow poll={poll} />);
  expect(screen.queryByLabelText("Poll results")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "See poll results" }));
  expect(screen.getByRole("dialog")).toBeTruthy();
  expect(screen.getByRole("dialog").querySelector("[aria-label='Poll results']")!.textContent).toContain("Yes (3)");
  expect(screen.getByRole("dialog").querySelector("[aria-label='Poll results']")!.textContent).toContain("No (1)");
  expect(screen.getByText("Yes (3)").getAttribute("data-leading")).toBe("true");
  expect(screen.queryByText("Voting closed")).toBeNull();
  expect(screen.queryByRole("radio")).toBeNull();
});
it("does not offer editing or ending to participants and retains Take poll for closed polls", () => {
  render(<PollOverviewRow poll={{ ...poll, canManage: false, state: { ...poll.state, status: "closed" } }} />);
  expect(screen.queryByRole("button", { name: "Edit poll" })).toBeNull();
  expect(screen.queryByRole("button", { name: "End poll" })).toBeNull();
  expect(screen.getByRole("button", { name: "Take poll" })).toBeTruthy();
});
