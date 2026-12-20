import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Partners from "./partners";
import Vendors from "./vendors";
const env = vi.hoisted(() => ({ failed: true, retry: vi.fn() }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 1, role: "admin", availableMemberships: [] } }) }));
vi.mock("@workspace/api-client-react", async original => ({
  ...await original<any>(),
  useListPartners: () => ({ data: [], isLoading: false, isError: env.failed, refetch: env.retry }),
  useListVendors: () => ({ data: [], isLoading: false, isError: env.failed, refetch: env.retry }),
  useCreatePartner: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateVendor: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateVendor: () => ({ mutate: vi.fn(), isPending: false }),
}));
afterEach(() => { env.failed = true; vi.clearAllMocks(); });
function mount(node: React.ReactNode) { render(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>); }
it.each([["partners", Partners], ["vendors", Vendors]] as const)("keeps a failed %s read distinct from an empty list", (name, Page) => {
  mount(<Page />);
  expect(screen.getByRole("alert").textContent).toContain("could not be loaded");
  fireEvent.click(screen.getByRole("button", { name: `Retry ${name}` }));
  expect(env.retry).toHaveBeenCalledOnce();
});
it.each([["Partner", Partners], ["Vendor", Vendors]] as const)("labels the %s creation form", (name, Page) => {
  env.failed = false; mount(<Page />);
  fireEvent.click(screen.getByRole("button", { name: `Add ${name}` }));
  expect(screen.getByLabelText("Company Name")).toBeTruthy();
  expect(screen.getByLabelText("Contact Email")).toBeTruthy();
});
