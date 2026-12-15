import { afterEach, expect, it, vi } from "vitest";
import { calendarEvents } from "./calendar";
import { graph, json } from "./providers";
vi.mock("./providers", async importOriginal => ({ ...await importOriginal<typeof import("./providers")>(), graph: vi.fn(), json: vi.fn() }));
afterEach(() => vi.clearAllMocks());
it("reads recurring Outlook instances across pages, skips cancellations and normalizes UTC", async () => {
  vi.mocked(graph).mockResolvedValueOnce({ value: [{id:"one", subject:"Appointment", start:{dateTime:"2026-12-14T15:00:00"}, end:{dateTime:"2026-12-14T16:00:00"}}, {id:"cancelled",isCancelled:true}], "@odata.nextLink":"https://graph.microsoft.com/v1.0/me/calendarView?$skiptoken=next" }).mockResolvedValueOnce({value:[]});
  const result = await calendarEvents("outlook", "token", "2026-12-01T00:00:00Z", "2027-01-01T00:00:00Z");
  expect(result.events).toHaveLength(1);
  expect(result.events[0].startsAt).toBe("2026-12-14T15:00:00Z");
  expect(graph).toHaveBeenCalledTimes(2);
});
it("preserves Google's all-day dates and reads subsequent pages", async () => {
  vi.mocked(json).mockResolvedValueOnce({items:[{id:"day",summary:"Holiday",start:{date:"2026-12-25"},end:{date:"2026-12-26"}}],nextPageToken:"next"}).mockResolvedValueOnce({items:[]});
  const result = await calendarEvents("gmail", "token", "2026-12-01T00:00:00Z", "2027-01-01T00:00:00Z");
  expect(result.events[0]).toMatchObject({startsAt:"2026-12-25",endsAt:"2026-12-26",allDay:true});
  expect(vi.mocked(json).mock.calls[1][0]).toContain("pageToken=next");
});
it("rejects pagination to an unexpected host", async () => {
  vi.mocked(graph).mockResolvedValueOnce({value:[],"@odata.nextLink":"https://example.com/leak"});
  await expect(calendarEvents("outlook","token","2026-12-01T00:00:00Z","2027-01-01T00:00:00Z")).rejects.toThrow("invalid calendar cursor");
  expect(graph).toHaveBeenCalledTimes(1);
});
