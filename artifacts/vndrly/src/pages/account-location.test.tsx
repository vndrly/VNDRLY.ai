import { afterEach, describe, expect, it, vi } from "vitest";

// The page is mounted inside the field/foreman portal shells. Rendering the
// office <Layout> inside those shells froze the browser tab, so the page must
// never pull it in again.
vi.mock("@/components/layout", () => ({
  default: () => {
    throw new Error("AccountLocationPage must not render the office Layout");
  },
}));
vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({ user: { role: "field_employee", userId: 1 }, isLoading: false }),
}));
vi.mock("@/components/page-history-link", () => ({
  default: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import AccountLocationPage from "./account-location";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AccountLocationPage", () => {
  it("renders inside the portal shell without the office layout", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ consents: [] }), { status: 200 })),
    );
    render(<AccountLocationPage />);
    expect(screen.getByTestId("account-location")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("accountLocation.loading")).toBeNull());
  });
});
