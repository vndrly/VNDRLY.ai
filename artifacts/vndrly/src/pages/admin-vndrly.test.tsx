import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import AdminVndrly from "./admin-vndrly";

const env = vi.hoisted(() => ({ failed: false, save: vi.fn(), retry: vi.fn() }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { role: "admin", userId: 1 } }) }));
vi.mock("@workspace/api-client-react", async original => ({
  ...await original<any>(),
  useGetPlatformSettings: () => ({ data: env.failed ? undefined : { name: "VNDRLY", brandPrimaryColor: "#efb81f" }, isLoading: false, isError: env.failed, refetch: env.retry }),
  useListAdminUsers: () => ({ data: [], isLoading: false, isError: env.failed, refetch: env.retry }),
  useListDemoUserLabels: () => ({ data: env.failed ? undefined : { locales: [], entries: [] }, isLoading: false, isError: env.failed, refetch: env.retry }),
  useUpdatePlatformSettings: () => ({ mutate: env.save, isPending: false }),
  useCreateAdminUser: () => ({ mutate: vi.fn(), isPending: false }),
  useUpsertDemoUserLabel: () => ({ mutate: vi.fn(), isPending: false }),
}));
afterEach(() => { env.failed = false; vi.clearAllMocks(); });
function mount() { render(<QueryClientProvider client={new QueryClient()}><AdminVndrly /></QueryClientProvider>); }
it("labels the settings and employee fields and submits the displayed company values", () => {
  mount();
  fireEvent.change(screen.getByLabelText("Company Name"), { target: { value: "Updated name" } });
  fireEvent.change(screen.getByLabelText("Primary Contact Email"), { target: { value: "office@example.invalid" } });
  fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
  expect(env.save.mock.calls[0][0].data).toMatchObject({ name: "Updated name", contactEmail: "office@example.invalid" });
  fireEvent.click(screen.getByRole("button", { name: "Add Employee" }));
  expect(screen.getByLabelText("Display Name")).toBeTruthy();
  expect(screen.getByLabelText("Email")).toBeTruthy();
});
it("shows retryable failures instead of editable blank settings and endless skeletons", () => {
  env.failed = true; mount();
  expect(screen.getAllByRole("alert")).toHaveLength(3);
  expect(screen.queryByRole("button", { name: "Save Changes" })).toBeNull();
  fireEvent.click(screen.getAllByRole("button", { name: "Retry" })[0]);
  expect(env.retry).toHaveBeenCalledOnce();
  expect(env.save).not.toHaveBeenCalled();
});
