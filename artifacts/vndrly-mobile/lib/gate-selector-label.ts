const namedSites = ["Cactus 152", "Longhorn Superior 420", "Precision 550", "San Roman Completions"];

export function formatGateSelectorLabel(siteName: string, stationName: string) {
  const rawSite = siteName.trim();
  const namedSite = namedSites.find(site => site.toLowerCase() === rawSite.replace(/^Warwick\s+/i, "").toLowerCase());
  const site = namedSite ?? rawSite;
  let station = stationName.trim();
  if (namedSite) {
    const withoutCompany = station.replace(/^Warwick\s+/i, "");
    if (withoutCompany.toLowerCase().startsWith(`${site.toLowerCase()} `)) {
      station = withoutCompany.slice(site.length).replace(/^\s*[|>–-]?\s*/, "");
    }
  }
  if (site === "San Roman Completions") station = station.replace(/^Gate\s+([12])$/i, "$1");
  if (site === "Cactus 152" || site === "Precision 550") station = /^main gate$/i.test(station) ? "Main Gate" : station;
  if (site === "Longhorn Superior 420") {
    station = ["Outer Circle", "Inner Circle"].find(name => name.toLowerCase() === station.toLowerCase()) ?? station;
  }
  return `${site} | ${station}`;
}
