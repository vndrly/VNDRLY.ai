import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { OwnerProgress } from "./index";

const { campaign } = vi.hoisted(() => ({
  campaign: {
    config: { title: "Crew poll", kind: "poll", anonymous: true, audience: { mode: "all_active" } },
    state: { status: "closed" },
    counts: { eligible: 4, responded: 4, pending: 0, overdue: 0, excluded: 0 },
    briefings: [],
    totals: [{ id: "a", label: "Option A", votes: 3 }, { id: "b", label: "Option B", votes: 1 }],
  },
}));

vi.mock("./use-campaign", () => ({
  useCampaign: () => ({ data: campaign, query: {}, mutation: {} }),
}));

it("moves the brand styling to the new poll leader and leaves ties unmarked", () => {
  const progress = <OwnerProgress id="crew-poll" />;
  const { rerender } = render(progress);
  expect(screen.getByText("Option A: 3").classList.contains("hub-poll-leading-result")).toBe(true);

  campaign.totals = [{ id: "a", label: "Option A", votes: 1 }, { id: "b", label: "Option B", votes: 3 }];
  rerender(<OwnerProgress id="crew-poll" />);
  expect(screen.getByText("Option A: 1").classList.contains("hub-poll-leading-result")).toBe(false);
  expect(screen.getByText("Option B: 3").classList.contains("hub-poll-leading-result")).toBe(true);

  campaign.totals = campaign.totals.map(option => ({ ...option, votes: 2 }));
  rerender(<OwnerProgress id="crew-poll" />);
  expect(document.querySelector(".hub-poll-leading-result")).toBeNull();
});

it("opens and closes publication review without publishing", () => {
  campaign.state.status = "draft";
  render(<OwnerProgress id="crew-poll" />);
  const review = screen.getByRole("button", { name: "Review publication" });
  expect(review.getAttribute("aria-expanded")).toBe("false");

  fireEvent.click(review);
  expect(review.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("button", { name: "Publish reviewed campaign" })).toBeTruthy();

  fireEvent.click(review);
  expect(review.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("button", { name: "Publish reviewed campaign" })).toBeNull();
});

it("does not render poll results for a security policy even when poll detail fallbacks are supplied", () => {
  campaign.config.kind = "acknowledgement";
  campaign.config.anonymous = false;
  campaign.state.status = "draft";
  render(<OwnerProgress id="security-policy" pollDetail fallbackPoll fallbackTitle="Company security policy" />);
  expect(screen.queryByText("Results")).toBeNull();
  expect(screen.queryByText(/Option A:/)).toBeNull();
  expect(screen.queryByText(/Option B:/)).toBeNull();
  expect(screen.getByText("Acknowledgment receipts")).toBeTruthy();
  expect(screen.getByText(/acknowledged/)).toBeTruthy();
  expect(screen.getByText("Briefing history")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save and publish" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Review publication" })).toBeNull();
});
