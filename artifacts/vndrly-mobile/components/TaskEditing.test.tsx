import { createHash } from "node:crypto";
import React from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import TaskEditing from "./TaskEditing";
const m = vi.hoisted(() => ({
  api: vi.fn(),
  current: true,
  storage: new Map<string, string>(),
  user: { id: 4, vendorId: 8, role: "vendor", activeMembershipId: 2 },
}));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: m.user }) }));
vi.mock("@/lib/auth", () => ({
  captureAuthScope: () => ({ generation: 1 }),
  isAuthScopeCurrent: () => m.current,
  subscribeToken: () => () => {},
  subscribeUser: () => () => {},
}));
vi.mock("@/lib/api", () => ({ apiFetch: (...a: unknown[]) => m.api(...a) }));
vi.mock("expo-crypto", () => ({
  randomUUID: () => "22222222-2222-4222-8222-222222222222",
  CryptoDigestAlgorithm: { SHA256: "sha256" },
  digestStringAsync: async (_: string, s: string) =>
    createHash("sha256").update(s).digest("hex"),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => m.storage.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      m.storage.set(k, v);
    },
    removeItem: async (k: string) => {
      m.storage.delete(k);
    },
  },
}));
vi.mock("./TogglePillButton", () => ({
  default: ({ children, onPress, disabled }: any) => (
    <button disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));
const id = "11111111-1111-4111-8111-111111111111";
let row: any, receipt: any, lost: boolean;
beforeEach(() => {
  m.storage.clear();
  m.current = true;
  m.user.id = 4;
  m.api.mockReset();
  lost = false;
  receipt = null;
  row = {
    id,
    title: "Original",
    description: null,
    assigneeUserId: 4,
    dueAt: null,
    priority: "normal",
    status: "open",
    version: 2,
    ownerOrgType: "vendor",
    ownerOrgId: 8,
  };
  m.api.mockImplementation(async (p: string, init: any) => {
    if (p.endsWith("/people"))
      return [
        { id: 4, displayName: "Own worker", sameCompany: true },
        { id: 9, displayName: "Foreign", sameCompany: false },
      ];
    if (p.endsWith("/edit")) return { task: row, canEdit: true };
    if (p.includes("/operations/")) return { receipt };
    const b = JSON.parse(init.body);
    receipt = {
      operationId: b.operationId,
      appliedAt: "2026-10-07T10:00:00Z",
      replayed: false,
      resource: { ...row, ...b.payload, version: 3 },
    };
    row = receipt.resource;
    if (lost) throw Error("Lost");
    return receipt;
  });
});
afterEach(cleanup);
it("reviews a retained nonnull missing assignee truthfully without changing its ID", async () => {
  row.assigneeUserId = 7;
  render(<TaskEditing taskId={id} />);
  fireEvent.click(screen.getByText("taskEditing.heading"));
  await screen.findByText("Own worker");
  fireEvent.click(screen.getByText("taskEditing.review"));
  await screen.findByText("taskEditing.save");
  expect(screen.getByText(/taskEditing.savedAssigneeUnavailable/)).toBeTruthy();
  fireEvent.click(screen.getByText("taskEditing.save"));
  await screen.findByText("taskEditing.saved");
  expect(JSON.parse(m.api.mock.calls.find(c => c[1]?.method === "PATCH")![1].body).payload.assigneeUserId).toBe(7);
});
it("requires review and saves exact ordinary task edits with authorized named choices", async () => {
  render(<TaskEditing taskId={id} />);
  fireEvent.click(screen.getByText("taskEditing.heading"));
  await screen.findByText("Own worker");
  expect(screen.queryByText("Foreign")).toBeNull();
  fireEvent.change(screen.getByLabelText("taskEditing.title"), {
    target: { value: "Changed" },
  });
  fireEvent.click(screen.getByText("taskEditing.review"));
  await screen.findByText("taskEditing.save");
  expect(m.api.mock.calls.some((c) => c[1]?.method === "PATCH")).toBe(false);
  fireEvent.click(screen.getByText("taskEditing.save"));
  await screen.findByText("taskEditing.saved");
  expect(
    JSON.parse(m.api.mock.calls.find((c) => c[1]?.method === "PATCH")![1].body),
  ).toMatchObject({
    expectedVersion: 2,
    payload: { title: "Changed", assigneeUserId: 4, status: "open" },
  });
});
it("lost response retains original request and reads receipt without repeating PATCH", async () => {
  lost = true;
  render(<TaskEditing taskId={id} />);
  fireEvent.click(screen.getByText("taskEditing.heading"));
  await screen.findByText("Own worker");
  fireEvent.click(screen.getByText("taskEditing.review"));
  await screen.findByText("taskEditing.save");
  fireEvent.click(screen.getByText("taskEditing.save"));
  await screen.findByText("taskEditing.unknown");
  await waitFor(() =>
    expect(
      (screen.getByText("taskEditing.retry") as HTMLButtonElement).disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByText("taskEditing.retry"));
  await screen.findByText("taskEditing.saved");
  expect(m.api.mock.calls.filter((c) => c[1]?.method === "PATCH")).toHaveLength(
    1,
  );
  expect(m.storage.size).toBe(0);
});
it("denied current authority exposes no editable controls", async () => {
  m.api.mockRejectedValue(Error("403"));
  render(<TaskEditing taskId={id} />);
  fireEvent.click(screen.getByText("taskEditing.heading"));
  await screen.findByText("taskEditing.unavailable");
  expect(screen.queryByText("taskEditing.review")).toBeNull();
  expect(m.api.mock.calls.some((c) => c[1]?.method === "PATCH")).toBe(false);
});
it("verified save remains saved when the parent refresh rejects", async () => {
  render(
    <TaskEditing
      taskId={id}
      onSaved={() => Promise.reject(Error("refresh"))}
    />,
  );
  fireEvent.click(screen.getByText("taskEditing.heading"));
  await screen.findByText("Own worker");
  fireEvent.click(screen.getByText("taskEditing.review"));
  await screen.findByText("taskEditing.save");
  fireEvent.click(screen.getByText("taskEditing.save"));
  await screen.findByText("taskEditing.savedRefresh");
  expect(screen.queryByText("taskEditing.retry")).toBeNull();
  expect(m.api.mock.calls.filter((c) => c[1]?.method === "PATCH")).toHaveLength(
    1,
  );
});
it("late old-account snapshot does not display or write the previous task", async () => {
  let resolve!: (v: unknown) => void;
  m.api.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const view = render(<TaskEditing taskId={id} />);
  fireEvent.click(screen.getByText("taskEditing.heading"));
  await waitFor(() => expect(m.api).toHaveBeenCalledTimes(1));
  m.current = false;
  m.user.id = 9;
  view.rerender(<TaskEditing taskId={id} />);
  resolve({ task: row, canEdit: true });
  await waitFor(() =>
    expect(screen.queryByText("taskEditing.review")).toBeNull(),
  );
  expect(m.api.mock.calls.some((c) => c[1]?.method === "PATCH")).toBe(false);
});
