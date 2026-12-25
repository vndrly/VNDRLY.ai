import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import PublicHome from "./public-home";

const state = vi.hoisted(() => ({ user: null as null | { userId: number }, loads: 0 }));
vi.mock("./hooks/use-auth", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => ({ user: state.user, isLoading: !state.user }),
}));
vi.mock("./pages/marketing-home", () => ({ default: () => <button>Get started</button> }));
vi.mock("./App", () => {
  state.loads++;
  return { default: ({ sessionProvided }: { sessionProvided: boolean }) => <div>Workspace session: {String(sessionProvided)}</div> };
});

beforeEach(() => { state.user = null; });

it("renders usable public content while the session is pending without loading the workspace", () => {
  render(<PublicHome />);
  expect((screen.getByRole("button", { name: "Get started" }) as HTMLButtonElement).disabled).toBe(false);
  expect(state.loads).toBe(0);
});

it("loads the workspace with the existing verified session", async () => {
  state.user = { userId: 1 };
  render(<PublicHome />);
  expect(await screen.findByText("Workspace session: true")).toBeTruthy();
});
