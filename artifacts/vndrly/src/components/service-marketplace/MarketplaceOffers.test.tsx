import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18n from "@/lib/i18n";
import MarketplaceOffers from "./MarketplaceOffers";
vi.mock("@/hooks/use-brand", () => ({
  useBrand: () => ({ name: "GateGo", primary: "#f0b52d" }),
}));
let offer: any;
const writes: { path: string; body: any }[] = [];
beforeEach(async () => {
  await i18n.changeLanguage("en");
  writes.length = 0;
  offer = {
    id: 1,
    status: "offered",
    version: 3,
    partnerId: 9,
    vendorId: 7,
    siteLocationId: 1,
    workTypeId: 2,
    crewCount: 1,
    scope: "Entrance watch",
    commercialSnapshot: {
      unitPrice: "45.00",
      unit: "per_hour",
      currency: "USD",
      negotiation: {
        awaiting: "partner",
        turns: [
          {
            by: "vendor",
            unitPrice: "45.00",
            conditions: "One watch",
            at: "2026-10-30T10:00:00Z",
          },
        ],
      },
    },
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
    scheduledStartAt: "2027-01-02T10:00:00Z",
    scheduledEndAt: "2027-01-02T20:00:00Z",
    attachments: [],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      if (init?.method) {
        writes.push({ path, body: JSON.parse(String(init.body)) });
        offer = {
          ...offer,
          version: 4,
          commercialSnapshot: {
            ...offer.commercialSnapshot,
            negotiation: {
              ...offer.commercialSnapshot.negotiation,
              awaiting: "vendor",
            },
          },
        };
        return Response.json(offer);
      }
      return Response.json(
        path.endsWith("/job-offers") ? { items: [offer] } : offer,
      );
    }),
  );
});
function mount(side: "partner" | "vendor") {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MarketplaceOffers side={side} orgId={side === "vendor" ? 7 : 9} />
    </QueryClientProvider>,
  );
}
describe("counteroffer controls", () => {
  it("does not let a vendor accept its own counterproposal before partner approval", async () => {
    mount("vendor");
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    await screen.findByText(
      "Waiting for the partner to approve this counteroffer.",
    );
    expect(
      screen.queryByRole("button", { name: i18n.t("jobOffers.accept") }),
    ).toBeNull();
    expect(
      await screen.findByRole("button", { name: "Counteroffer" }),
    ).toBeTruthy();
  });
  it("submits partner approval for the displayed version and updates the readback", async () => {
    mount("partner");
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Approve Counteroffer" }),
    );
    await waitFor(() =>
      expect(writes).toEqual([
        {
          path: "/api/service-marketplace/job-offers/1/approve-counter",
          body: { version: 3 },
        },
      ]),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Approve Counteroffer" }),
      ).toBeNull(),
    );
  });
});
