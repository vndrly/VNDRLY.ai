import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { MarketplaceRankedVendor } from "@workspace/api-client-react";
import i18n from "@/lib/i18n";
import VendorPublicProfileButton from "./VendorPublicProfileButton";

describe("published business profiles", () => {
  it("loads only on request and shows advertised services in a closable flyout", async () => {
    await i18n.changeLanguage("en");
    const fetcher = vi.fn(
      async (_path: RequestInfo | URL, _init?: RequestInit) =>
        Response.json({
          company: {
            name: "MidCon",
            blurb: "Staffed site access",
            businessPhone: "432-555-1234",
            hoursOfOperation: "24/7",
          },
          services: [
            {
              id: 1,
              name: "Gatekeeping",
              definition: "Vehicle access control",
              rates: [{ unitPrice: 950, unit: "per_day", currency: "USD" }],
            },
          ],
        }),
    );
    vi.stubGlobal("fetch", fetcher);
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <VendorPublicProfileButton
          vendor={
            {
              vendorId: 7,
              vendorName: "MidCon",
              rating: 4.8,
              reviewCount: 12,
            } as MarketplaceRankedVendor
          }
        />
      </QueryClientProvider>,
    );
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "View MidCon public profile" }),
    );
    await screen.findByText("Staffed site access");
    expect(fetcher.mock.calls[0][0]).toBe(
      "/api/service-catalog/vendors/7/profile",
    );
    expect(screen.getByText("Gatekeeping")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("Staffed site access")).toBeNull();
  });
});
