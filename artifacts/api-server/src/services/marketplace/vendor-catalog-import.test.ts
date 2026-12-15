import { beforeEach, expect, it, vi } from "vitest";
import { getTableName } from "drizzle-orm";
const state = vi.hoisted(() => ({ existing: [] as any[], previous: [] as any[], inserts: [] as { table: string; value: any }[], classify: vi.fn(), conflict: false }));
vi.mock("../service-matching/catalog-classification", () => ({ classifySavedWorkType: state.classify }));
vi.mock("@workspace/db", async (original) => {
  const actual = await original<Record<string, unknown>>();
  const tx = {
    execute: vi.fn(async () => {}),
    select: () => {
      let table: string;
      const query: any = { from(value: any) { table = getTableName(value); return query; }, where() { return query; }, limit() { return query; },
        then(resolve: any, reject: any) { return Promise.resolve(table === "vendor_capabilities" ? state.existing : state.previous).then(resolve, reject); } };
      return query;
    },
    insert(table: any) {
      const name = getTableName(table);
      const query = { values(value: any) { state.inserts.push({ table: name, value }); return query; }, onConflictDoNothing() { return query; },
        async returning() { return name === "vendor_capabilities" && state.conflict ? [] : [{ id: name === "vendor_capabilities" ? 101 : 901 }]; } };
      return query;
    },
  };
  return { ...actual, db: { transaction: async (run: any) => run(tx) } };
});
import { importVendorCatalog } from "./vendor-catalog-import";
const encode = (text: string) => Buffer.from(text).toString("base64");
const input = { fileName: "supplier.csv", sourceBase64: encode('Service Description,Part #,Purchase Category,Description,Units\nGas monitoring,00012,BUY-9,Portable monitoring,DAY'), mode: "preview" as "preview" | "import" };
beforeEach(() => { state.existing = []; state.previous = []; state.inserts = []; state.classify.mockReset(); });
it("previews supplier identity without creating capabilities or assuming buyer codes", async () => {
 const report = await importVendorCatalog(3, 7, input, state.classify);
 expect(report.rows[0]).toMatchObject({ code: "00012", name: "Gas monitoring", identifiers: { purchaseCategory: "BUY-9" }, outcome: "new" });
 expect(state.inserts).toEqual([]); expect(state.classify).not.toHaveBeenCalled();
});
it("preserves supplier identifiers, unit and original bytes atomically without inventing prices", async () => {
 const report = await importVendorCatalog(3, 7, { ...input, mode: "import" }, state.classify);
 expect(report).toMatchObject({ created: 1, importId: 901, rows: [{ capabilityId: 101 }] });
 expect(state.inserts[0]).toMatchObject({ table: "vendor_capabilities", value: { vendorId: 3, defaultUnit: "DAY", evidence: { catalogSource: { code: "00012", identifiers: { supplierPartNumber: "00012", purchaseCategory: "BUY-9" } } } } });
 expect(state.inserts[0].value).not.toHaveProperty("unitPrice");
 expect(state.inserts[1].value.toolInput.sourceBase64).toBe(input.sourceBase64);
 expect(state.classify).toHaveBeenCalledWith(101);
});
it("keeps a conflicting existing supplier item untouched", async () => {
 state.existing = [{ id: 8, name: "Welding", description: "Weld repair", defaultUnit: "HR", evidence: { catalogSource: { code: "00012" } } }];
 const report = await importVendorCatalog(3, 7, { ...input, mode: "import" }, state.classify);
 expect(report).toMatchObject({ created: 0, conflicts: 1 });
 expect(state.inserts.map(row => row.table)).toEqual(["assistant_action_audit"]);
 expect(state.classify).not.toHaveBeenCalled();
});
it("replays an imported supplier source without duplicate capabilities", async () => {
 state.previous = [{ id: 901, output: { rows: [{ capabilityId: 101, outcome: "created" }], created: 1 } }];
 expect(await importVendorCatalog(3, 7, { ...input, mode: "import" }, state.classify)).toMatchObject({ importId: 901, replayed: true });
 expect(state.inserts).toEqual([]); expect(state.classify).not.toHaveBeenCalled();
});
it("retains oversized source rows for review without creating uneditable capabilities", async () => {
 const report = await importVendorCatalog(3, 7, { ...input, sourceBase64: encode('name,description\nMonitoring,'+'x'.repeat(2001)), mode: "import" }, state.classify);
 expect(report).toMatchObject({ created: 0, conflicts: 1 });
 expect(state.inserts.map(row => row.table)).toEqual(["assistant_action_audit"]);
});
