import { expect, it } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Dispatch, SetStateAction } from "react";
import { useReadSnapshotState } from "./use-read-snapshot-state";

it("shows a legacy loader's saved state and ignores its late response after unmount", async () => {
  const client = new QueryClient();
  client.setQueryData(["page-state", "crew"], { count: 8 });
  let finish!: Dispatch<SetStateAction<{ count: number }>>;
  function Page() {
    const [data, setData] = useReadSnapshotState("crew", { count: 0 });
    finish = setData;
    return <div>{data.count}</div>;
  }
  const mounted = render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
  expect(screen.getByText("8")).toBeTruthy();
  act(() => finish({ count: 9 }));
  expect(await screen.findByText("9")).toBeTruthy();
  mounted.unmount();
  client.clear();
  finish({ count: 100 });
  expect(client.getQueryData(["page-state", "crew"])).toBeUndefined();
});
