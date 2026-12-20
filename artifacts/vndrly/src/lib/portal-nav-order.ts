/** Reorders only existing links; permissions and destinations remain with the caller. */
export function orderPortalNavigation<T extends { key: string }>(items: T[], role?: string): T[] {
  if (!items.some((item) => item.key === "dashboard")) return items;
  const priority = ["work-hub", "gate-mode", "dashboard", ...(role === "vendor" || !items.some(item => item.key === "finance") ? ["analytics"] : []), ...(role === "vendor" ? ["vendors", "partners"] : role === "partner" ? ["partners", "vendors"] : [])];
  const ordered = [...priority.flatMap((key) => items.filter((item) => item.key === key)), ...items.filter((item) => !priority.includes(item.key))];
  const financeAnchor = ordered.some((item) => item.key === "payroll") ? "payroll" : "finance";
  for (const [key, anchor] of [["analytics", role === "vendor" ? "dashboard" : financeAnchor], ["vendor-catalog", "vendors"]]) {
    if (!ordered.some(item => item.key === anchor)) continue;
    const index = ordered.findIndex(item => item.key === key);
    if (index < 0) continue;
    const [item] = ordered.splice(index, 1);
    ordered.splice(ordered.findIndex(item => item.key === anchor) + 1, 0, item);
  }
  return ordered;
}
