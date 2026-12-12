import React from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { useAdminQuery } from "../lib/admin-query";

const auth = vi.hoisted(() => ({
  generation: 1,
  listeners: new Set<() => void>(),
}));
vi.mock("../lib/auth", () => ({
  captureAuthScope: () => ({ generation: auth.generation }),
  subscribeUser: (listener: () => void) => {
    auth.listeners.add(listener);
    return () => auth.listeners.delete(listener);
  },
  subscribeToken: () => () => {},
}));
afterEach(() => {
  cleanup();
  auth.listeners.clear();
  auth.generation = 1;
});
function fixture() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    client,
    wrapper: ({ children }: React.PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  };
}
it("immediately paints cached Admin data when reopening in the same session", async () => {
  const { wrapper } = fixture(),
    load = vi.fn(async () => ["Current staff"]);
  const query = () => useAdminQuery({ queryKey: ["staff", 7], queryFn: load });
  const first = renderHook(query, { wrapper });
  await waitFor(() =>
    expect(first.result.current.data).toEqual(["Current staff"]),
  );
  first.unmount();
  const reopened = renderHook(query, { wrapper });
  expect(reopened.result.current.data).toEqual(["Current staff"]);
});
it("does not display another session's cached data for the same company", async () => {
  const { wrapper } = fixture();
  const load = vi
    .fn<() => Promise<string[]>>()
    .mockResolvedValueOnce(["Prior authorized staff"])
    .mockImplementation(() => new Promise(() => {}));
  const query = renderHook(
    () => useAdminQuery({ queryKey: ["staff", 7], queryFn: load }),
    { wrapper },
  );
  await waitFor(() =>
    expect(query.result.current.data).toEqual(["Prior authorized staff"]),
  );
  act(() => {
    auth.generation++;
    auth.listeners.forEach((listener) => listener());
  });
  expect(query.result.current.data).toBeUndefined();
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
});
it("keeps a late response from an old session out of the new session", async () => {
  const { wrapper } = fixture();
  let finishOld!: (data: string[]) => void;
  const load = vi
    .fn<() => Promise<string[]>>()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOld = resolve;
        }),
    )
    .mockResolvedValue(["New session staff"]);
  const query = renderHook(
    () => useAdminQuery({ queryKey: ["staff", 7], queryFn: load }),
    { wrapper },
  );
  act(() => {
    auth.generation++;
    auth.listeners.forEach((listener) => listener());
  });
  await waitFor(() =>
    expect(query.result.current.data).toEqual(["New session staff"]),
  );
  await act(async () => finishOld(["Old session staff"]));
  expect(query.result.current.data).toEqual(["New session staff"]);
});
