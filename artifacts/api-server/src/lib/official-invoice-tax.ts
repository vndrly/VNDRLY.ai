import snapshot from "./data/official-invoice-tax-rates.json";
import { addExact, formatExact, parseExactDecimal } from "@workspace/db/format";

type Component = { code: string; name: string; rate: string };
export type OfficialInvoiceTax = {
  available: boolean; state: string; label: string; rate?: string;
  provider: "official_jurisdiction"; period: string;
  components?: Component[]; reason?: string;
};
type Point = { latitude: number; longitude: number; state: string | null };
type Attributes = Record<string, string | number | null>;
const texasService = "https://services.arcgis.com/8BKVd7DzccTE7TwW/arcgis/rest/services/Sales_Tax_Boundaries/FeatureServer";
const oklahomaMunicipal = "https://services.arcgis.com/3xOwF6p0r7IHIjfn/arcgis/rest/services/Municipal_Boundaries/FeatureServer/0";
const oklahomaCounty = "https://services.arcgis.com/3xOwF6p0r7IHIjfn/arcgis/rest/services/County_Boundaries/FeatureServer/0";
const cache = new Map<string, { until: number; value: Promise<OfficialInvoiceTax> }>();

function unavailable(state: string, reason: string): OfficialInvoiceTax {
  return { available: false, state, label: "Tax jurisdiction unavailable", provider: "official_jurisdiction", period: snapshot.period, reason };
}
function sum(components: Component[]) {
  return formatExact(components.reduce((total, item) => addExact(total, parseExactDecimal(item.rate)), parseExactDecimal("0")));
}
async function intersect(service: string, point: Point, fields: string, where = "1=1"): Promise<Attributes[]> {
  const parameters = new URLSearchParams({ f: "json", where, geometry: JSON.stringify({ x: point.longitude, y: point.latitude, spatialReference: { wkid: 4326 } }), geometryType: "esriGeometryPoint", inSR: "4326", spatialRel: "esriSpatialRelIntersects", outFields: fields, returnGeometry: "false" });
  const response = await fetch(`${service}/query?${parameters}`, { signal: AbortSignal.timeout(10000), headers: { Accept: "application/json" } });
  if (!response.ok) throw Error("Official boundary lookup unavailable");
  const body = await response.json() as { error?: unknown; exceededTransferLimit?: boolean; features?: { attributes: Attributes }[] };
  if (body.error || body.exceededTransferLimit || !Array.isArray(body.features)) throw Error("Official boundary result is incomplete");
  return body.features.map(feature => feature.attributes);
}
function unique(rows: Attributes[], field: string) {
  return [...new Map(rows.map(row => [String(row[field]), row])).values()];
}
async function texas(point: Point): Promise<OfficialInvoiceTax> {
  const [year, quarter] = snapshot.period.split("-Q");
  const layers = await Promise.all([1, 2, 3, 4, 5].map(layer => intersect(`${texasService}/${layer}`, point, "*", `Year=${year} AND Quarter=${quarter}`)));
  const counties = unique(layers[4], "FIPS_ST_CNTY_CD");
  if (counties.length !== 1) return unavailable("TX", "The work location does not resolve to one county.");
  const combined = unique(layers[1], "TAID");
  const cities = unique(layers[0], "TAID");
  if (combined.length > 1 || cities.length > 1) return unavailable("TX", "The work location intersects multiple tax boundaries.");
  const components: Component[] = [{ code: "TX", name: "Texas", rate: snapshot.texas.stateRate }];
  // A combined-area code replaces the ordinary city allocation; it is not an additional city tax.
  const selected = [...(combined.length ? combined : cities), ...layers[2], ...layers[3], ...counties.filter(row => String(row.Collects_Tax).toLowerCase() === "yes")];
  const rates = snapshot.texas.rates as Record<string, { name: string; rate: string }>;
  for (const row of unique(selected, "TAID")) {
    const code = String(row.TAID);
    const rate = rates[code];
    if (!rate) return unavailable("TX", "An official jurisdiction rate is missing from the current rate table.");
    components.push({ code, name: rate.name, rate: rate.rate });
  }
  const rate = sum(components);
  if (Number(rate) > 0.0825) return unavailable("TX", "The intersecting district allocations need reconciliation.");
  const names = [String(counties[0].CNTY_NM), ...components.slice(1).map(item => item.name)];
  return { available: true, state: "TX", label: [...new Set(names)].join(" / "), rate, provider: "official_jurisdiction", period: snapshot.period, components };
}
async function oklahoma(point: Point): Promise<OfficialInvoiceTax> {
  const [countyRows, cityRows] = await Promise.all([
    intersect(oklahomaCounty, point, "COUNTYFP10,NAME10", "STATEFP10='40'"),
    intersect(oklahomaMunicipal, point, "FIPS,CO_FIPS,CITYNAME"),
  ]);
  const counties = unique(countyRows, "COUNTYFP10");
  if (counties.length !== 1) return unavailable("OK", "The work location does not resolve to one county.");
  const countyCode = String(counties[0].COUNTYFP10).padStart(3, "0");
  const county = (snapshot.oklahoma.counties as Record<string, { code: string; name: string; rate: string }>)[countyCode];
  if (!county) return unavailable("OK", "The county is missing from the official rate table.");
  const cities = unique(cityRows.filter(row => String(row.CO_FIPS).padStart(3, "0") === countyCode), "FIPS");
  if (cities.length > 1) return unavailable("OK", "The work location intersects multiple municipal boundaries.");
  const components: Component[] = [{ code: "OK", name: "Oklahoma", rate: snapshot.oklahoma.stateRate }, { code: county.code, name: `${counties[0].NAME10} County`, rate: county.rate }];
  if (cities.length) {
    const placeCode = String(Number(cities[0].FIPS)).padStart(5, "0");
    const city = (snapshot.oklahoma.cities as Record<string, { code: string; name: string; rate: string }>)[`${countyCode}:${placeCode}`];
    if (!city) return unavailable("OK", "The municipality is missing from the official rate table.");
    components.push({ code: city.code || `${countyCode}:${placeCode}`, name: String(cities[0].CITYNAME), rate: city.rate });
  }
  return { available: true, state: "OK", label: components.slice(1).map(item => item.name).join(" / "), rate: sum(components), provider: "official_jurisdiction", period: snapshot.period, components };
}
export async function resolveOfficialInvoiceTax(point: Point, asOfDate = new Date().toISOString().slice(0, 10)): Promise<OfficialInvoiceTax> {
  const state = point.state?.trim().toUpperCase() || "";
  if (!["TX", "OK"].includes(state)) return unavailable(state, "This state is not in the official Oklahoma and Texas rate tables.");
  if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude) || Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180) return unavailable(state, "The ticket work location has no valid coordinates.");
  if (asOfDate < snapshot.validFrom || asOfDate > snapshot.validThrough) return unavailable(state, "Official rates for this date have not been imported.");
  const key = `${state}:${point.latitude}:${point.longitude}:${snapshot.period}`;
  const previous = cache.get(key);
  if (previous && previous.until > Date.now()) return previous.value;
  const value = (state === "TX" ? texas(point) : oklahoma(point)).catch(() => {
    cache.delete(key);
    return unavailable(state, "The official jurisdiction service is unavailable.");
  });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  cache.set(key, { until: Date.now() + 300000, value });
  return value;
}
