import { expect, it, vi } from "vitest";
import { workHubRequest } from "./work-hub-client";
import { changeOverRequest } from "./change-over-api";
import { armWorkHubHomeReads, readWorkHubGateSites, readWorkHubHome, startArmedWorkHubHomeReads, startWorkHubHomeReads } from "./work-hub-startup-reads";

vi.mock("./work-hub-client", () => ({ workHubRequest: vi.fn() }));
vi.mock("./change-over-api", () => ({ changeOverRequest: vi.fn() }));

it("uses each startup request once and makes a fresh request on refetch", async () => {
  const request = vi.mocked(workHubRequest);
  request.mockResolvedValueOnce({ tasks: [1] }).mockResolvedValueOnce({ tasks: [2] });
  startWorkHubHomeReads();

  await expect(readWorkHubHome("/home")).resolves.toEqual({ tasks: [1] });
  await expect(readWorkHubHome("/home?workOrder=assigned")).resolves.toEqual({ tasks: [2] });
  expect(request.mock.calls).toEqual([["/home"], ["/home?workOrder=assigned"]]);

  request.mockResolvedValueOnce({ tasks: [3] });
  await expect(readWorkHubHome("/home")).resolves.toEqual({ tasks: [3] });
  expect(request).toHaveBeenCalledTimes(3);
});

it("starts gate sites once when armed and leaves later refreshes live", async () => {
  vi.mocked(workHubRequest).mockResolvedValue({});
  const request = vi.mocked(changeOverRequest);
  request.mockResolvedValueOnce({ sites: [1] }).mockResolvedValueOnce({ sites: [2] });
  armWorkHubHomeReads([], true);
  expect(request).not.toHaveBeenCalled();
  startArmedWorkHubHomeReads();
  startArmedWorkHubHomeReads();
  await expect(readWorkHubGateSites()).resolves.toEqual({ sites: [1] });
  expect(request).toHaveBeenCalledTimes(1);
  await expect(readWorkHubGateSites()).resolves.toEqual({ sites: [2] });
});
