import type { ReactNode } from "react";
import { ChevronRight, Vote } from "lucide-react";
import type { PollSummary } from "./use-poll-campaigns";
import { WorkspacePanel } from "./workspace-panel";

export function SavedPollsCard({ polls, search, onSearch, onSelect, children }: {
  polls: readonly PollSummary[];
  search: string;
  onSearch: (value: string) => void;
  onSelect?: (campaignId: string) => void;
  children?: ReactNode;
}) {
  const orderedPolls = [...polls].sort((a, b) => Number(b.state.status === "published") - Number(a.state.status === "published"));
  return (
    <>
      <h2>Saved polls and policies</h2>
      <input
        className="hub-saved-polls-search"
        aria-label="Search polls and policies"
        placeholder="Search polls and policies"
        value={search}
        onChange={event => onSearch(event.target.value)}
      />
      {children}
      {orderedPolls.map(poll => {
        const kind = poll.kind === "acknowledgement" ? "Policy" : "Poll";
        const status = poll.completed ? "Response saved" : poll.state.status === "published" ? "Active" : "Inactive";
        return (
          <WorkspacePanel
            key={poll.campaignId}
            title={poll.title}
            subtitle={`${kind} · ${status}`}
            icon={Vote}
            className="hub-saved-poll-card"
            actions={<ChevronRight className="hub-chevron" aria-hidden="true" />}
          >
            {onSelect && (
              <button
                type="button"
                className="hub-saved-poll-open"
                aria-label={poll.title}
                onClick={() => onSelect(poll.campaignId)}
              />
            )}
          </WorkspacePanel>
        );
      })}
    </>
  );
}
