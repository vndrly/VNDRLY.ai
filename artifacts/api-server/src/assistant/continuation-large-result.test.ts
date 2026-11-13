import { expect, it } from "vitest";
import { continuationContext } from "./continuation-context";
const rows = [{ id: 1, createdAt: new Date(0), toolCalls: [{ organizationKey: "vendor:2", name: "tasks", input: { status: "open", sort: "due", cursor: "old-cursor" }, output: JSON.stringify({ items: [{ id: "first", title: "First", notes: "x".repeat(14000) }, { id: "second", title: "Second", notes: "y".repeat(14000) }], nextCursor: "exact-next", hasMore: true, total: 12 }) }] }];
it("retains exact filters, cursor and ordered references when detailed list results exceed the context budget", () => {
  const output = continuationContext(rows, new Set(["tasks"]), "vendor:2");
  expect(output.length).toBeLessThanOrEqual(24000);
  const saved = JSON.parse(output);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ arguments: { status: "open", sort: "due", cursor: "old-cursor" }, result: { nextCursor: "exact-next", hasMore: true, items: [{ id: "first", title: "First" }, { id: "second", title: "Second" }] } });
  expect(saved[0].result.items[0].notes).toBeUndefined();
  expect(saved[0].result._continuation).toMatchObject({ partialResult: true, requiresFreshReadForDetails: true });
});
it("never compresses another company's large result or a private personal result into shared history", () => {
  expect(continuationContext(rows, new Set(["tasks"]), "vendor:3")).toBe("[]");
  const privateRows = [{ ...rows[0], toolCalls: [{ ...rows[0].toolCalls[0], output: JSON.stringify({ privatePersonalResult: true, items: [{ id: "private", notes: "x".repeat(14000) }] }) }] }];
  expect(continuationContext(privateRows, new Set(["tasks"]), "vendor:2")).toBe("[]");
});
it("keeps large independent lists separate and never manufactures a next cursor", () => {
  const other = { ...rows[0], id: 2, toolCalls: [{ ...rows[0].toolCalls[0], name: "sites", input: { search: "San Roman" }, output: JSON.stringify({ items: [{ id: 99, name: "San Roman", details: "z".repeat(14000) }], nextCursor: null }) }] };
  const saved = JSON.parse(continuationContext([...rows, other], new Set(["tasks", "sites"]), "vendor:2"));
  expect(saved.map((entry: any) => [entry.tool, entry.result.nextCursor])).toEqual([["tasks", "exact-next"], ["sites", null]]);
});
