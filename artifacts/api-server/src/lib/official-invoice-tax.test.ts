import { afterEach, expect, it, vi } from "vitest";
import { resolveOfficialInvoiceTax } from "./official-invoice-tax";

afterEach(() => vi.unstubAllGlobals());
function responses(get: (url: URL) => Record<string, unknown>[]) {
  const fetcher = vi.fn(async (input: string) => ({ ok: true, json: async () => ({ features: get(new URL(input)).map(attributes => ({ attributes })) }) }));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
it("combines official Oklahoma state, county, and exact fractional city rates", async () => {
  responses(url => url.pathname.includes("County_Boundaries") ? [{ COUNTYFP10: "109", NAME10: "Oklahoma" }] : [{ FIPS: "55000", CO_FIPS: 109, CITYNAME: "Oklahoma City" }]);
  const result = await resolveOfficialInvoiceTax({ state: "OK", latitude: 35.492, longitude: -97.503 }, "2026-12-26");
  expect(result).toMatchObject({ available: true, rate: "0.08625", label: "Oklahoma County / Oklahoma City", provider: "official_jurisdiction" });
  expect(result.components).toHaveLength(3);
});
it("uses county and state rates outside Oklahoma municipal boundaries", async () => {
  responses(url => url.pathname.includes("County_Boundaries") ? [{ COUNTYFP10: "109", NAME10: "Oklahoma" }] : []);
  expect(await resolveOfficialInvoiceTax({ state: "OK", latitude: 35.60001, longitude: -97.20001 }, "2026-12-26")).toMatchObject({ available: true, rate: "0.045" });
});
it("combines the applicable Texas city and transit jurisdictions", async () => {
  responses(url => url.pathname.endsWith("/1/query") ? [{ TAID: 2227016 }] : url.pathname.endsWith("/3/query") ? [{ TAID: 3227999 }] : url.pathname.endsWith("/5/query") ? [{ FIPS_ST_CNTY_CD: "48453", CNTY_NM: "Travis", Collects_Tax: "No" }] : []);
  const result = await resolveOfficialInvoiceTax({ state: "TX", latitude: 30.2747, longitude: -97.7404 }, "2026-12-26");
  expect(result).toMatchObject({ available: true, rate: "0.0825" });
  expect(result.components?.map(item => item.code)).toEqual(["TX", "2227016", "3227999"]);
});
it("does not add the ordinary city allocation again inside a Texas combined area", async () => {
  responses(url => url.pathname.endsWith("/1/query") ? [{ TAID: 2227016 }] : url.pathname.endsWith("/2/query") ? [{ TAID: 6105031 }] : url.pathname.endsWith("/5/query") ? [{ FIPS_ST_CNTY_CD: "48209", CNTY_NM: "Hays", Collects_Tax: "No" }] : []);
  const result = await resolveOfficialInvoiceTax({ state: "TX", latitude: 29.99001, longitude: -97.88001 }, "2026-12-26");
  expect(result.available).toBe(true);
  expect(result.components?.map(item => item.code)).toEqual(["TX", "6105031"]);
});
it("does not silently use a state-only rate when an official service fails", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => { throw Error("Unavailable"); }));
  const result = await resolveOfficialInvoiceTax({ state: "TX", latitude: 31.90001, longitude: -102.20001 }, "2026-12-26");
  expect(result.available).toBe(false);
  expect(result.rate).toBeUndefined();
});
it("does not apply the imported quarter to a different tax period", async () => {
  const fetcher = responses(() => []);
  const result = await resolveOfficialInvoiceTax({ state: "OK", latitude: 35.49, longitude: -97.5 }, "2027-01-01");
  expect(result.available).toBe(false);
  expect(fetcher).not.toHaveBeenCalled();
});
