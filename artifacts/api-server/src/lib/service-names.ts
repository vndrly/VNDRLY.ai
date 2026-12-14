/** Display/service terminology; legacy codes and existing record identities stay stable. */
export function siteSecurityServiceNames<T extends { name?: string; category?: string | null }>(row: T): T {
  if (!row || typeof row !== "object") return row;
  const name = typeof row.name === "string" ? row.name.trim().toLowerCase() : undefined;
  const category = typeof row.category === "string" ? row.category.trim().toLowerCase() : undefined;
  return { ...row, ...(name === "gatekeeping" ? { name: "Site Security" } : {}),
    ...(category === "gate operations" || (["gatekeeping", "site security"].includes(name ?? "") && category === "gate") ? { category: "Site Security" } : {}) };
}
