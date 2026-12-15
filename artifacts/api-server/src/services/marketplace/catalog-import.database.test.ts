import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { assertFreshLocalTestDatabaseEnvironment } from "../../../../../scripts/fresh-test-database.mjs";
import { importVendorCatalog } from "./vendor-catalog-import";
import { importPartnerCatalog } from "./partner-catalog-import";

const isolated = process.env.VNDRLY_TEST_DB_MODE === "fresh-local" && process.env.VNDRLY_ISOLATED_TEST_DB === "1";
describe.skipIf(!isolated)("Catalog source ownership in isolated PostgreSQL", () => {
  let pool: typeof import("@workspace/db").pool;
  beforeAll(async () => {
    assertFreshLocalTestDatabaseEnvironment(process.env);
    ({ pool } = await import("@workspace/db"));
  });
  async function fixture() {
    const key = randomUUID();
    const vendor = (await pool.query("insert into vendors(name,contact_name,contact_email) values($1,'Fixture','fixture@example.invalid') returning id", [key])).rows[0].id;
    const partner = (await pool.query("insert into partners(name,contact_name,contact_email) values($1,'Fixture','fixture@example.invalid') returning id", [key])).rows[0].id;
    const user = (await pool.query("insert into users(username,password_hash,role,display_name) values($1,'unusable-fixture','admin','Catalog fixture') returning id", [key])).rows[0].id;
    return { vendor, partner, user };
  }
  const sourceBase64 = Buffer.from('Service Description,Part #,Purchase Category,Description,Units\nMonitoring,00012,BUY-01,Portable monitoring,DAY\n').toString("base64");
  it("serializes supplier retries, retains units and source IDs, and leaves prices and buyer catalog alone", async () => {
    const f = await fixture(), classify = vi.fn(async () => {});
    const input = { fileName: "supplier.csv", sourceBase64, mode: "import" as const };
    const results = await Promise.all([importVendorCatalog(f.vendor, f.user, input, classify, "admin"), importVendorCatalog(f.vendor, f.user, input, classify, "admin")]);
    expect(results.map(result => result.importId)).toEqual([results[0].importId, results[0].importId]);
    const capabilities = (await pool.query("select * from vendor_capabilities where vendor_id=$1", [f.vendor])).rows;
    expect(capabilities).toHaveLength(1);
    expect(capabilities[0]).toMatchObject({ default_unit: "DAY", default_rate_card: null, evidence: { catalogSource: { code: "00012", identifiers: { purchaseCategory: "BUY-01" } } } });
    expect((await pool.query("select id from work_types where partner_id=$1", [f.partner])).rows).toHaveLength(0);
    expect((await pool.query("select id from vendor_partner_service_offers where vendor_capability_id=$1", [capabilities[0].id])).rows).toHaveLength(0);
    expect(classify).toHaveBeenCalledTimes(1);
  });
  it("keeps buyer code separate from supplier code and preserves an existing coded service", async () => {
    const f = await fixture();
    const preview = await importPartnerCatalog(f.partner, f.user, "admin", { fileName: "buyer.csv", sourceBase64, mode: "preview" });
    expect(preview.rows[0]).toMatchObject({ code: "BUY-01", outcome: "new", identifiers: { supplierPartNumber: "00012" } });
    expect((await pool.query("select id from work_types where partner_id=$1", [f.partner])).rows).toHaveLength(0);
    await pool.query("insert into work_types(partner_id,name,category,partner_catalog_code) values($1,'Existing service','Safety','BUY-01')", [f.partner]);
    const imported = await importPartnerCatalog(f.partner, f.user, "admin", { fileName: "buyer.csv", sourceBase64, mode: "import" });
    expect(imported).toMatchObject({ created: 0, conflicts: 1 });
    expect((await pool.query("select name from work_types where partner_id=$1", [f.partner])).rows).toEqual([{ name: "Existing service" }]);
  });
});
