import { List, ListChecks } from "lucide-react";
import "./hotlist-catalog-filter-bar.css";
import { SiteComMiniButton } from "./sitecom-mini-button";

export default function HotlistCatalogFilterBar({
  includeAll, filteredCount, onShowAll, onFilter,
}: {
  includeAll: boolean;
  filteredCount: number;
  onShowAll: () => void;
  onFilter: () => void;
}) {
  return (
    <div className="hotlist-catalog-controls flex flex-wrap items-center justify-end gap-2 text-xs" data-testid="hotlist-catalog-filter-bar">
      <SiteComMiniButton icon={<ListChecks aria-hidden="true" />} active={!includeAll} aria-pressed={!includeAll}
        aria-label={includeAll ? "Filter to my services" : "Filtered by your services"}
        title={includeAll ? "Filter to my services" : "Filtered by your services"}
        onClick={onFilter} data-testid="button-filter-by-catalog" />
      {!includeAll && filteredCount > 0 ? (
        <span className="text-muted-foreground" data-testid="text-catalog-filtered-count">{filteredCount} hidden</span>
      ) : null}
      <SiteComMiniButton icon={<List aria-hidden="true" />} active={includeAll} aria-pressed={includeAll}
        aria-label={includeAll ? "Showing all jobs" : "Show all"} title={includeAll ? "Showing all jobs" : "Show all"}
        onClick={onShowAll} data-testid="button-show-all-jobs" />
    </div>
  );
}
