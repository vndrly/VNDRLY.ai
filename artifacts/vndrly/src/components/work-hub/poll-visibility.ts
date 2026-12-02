export function activeOverviewPoll(poll: { kind: string; completed: boolean; state: { status: string; archived?: boolean; deadline?: string | null; publishedAt?: string | null; closedAt?: string | null } }, now = Date.now()) {
  if (poll.state.archived) return false;
  if (poll.state.status === "published") return true;
  if (poll.state.status !== "closed" || !poll.state.closedAt) return false;
  const closedAt = Date.parse(poll.state.closedAt);
  return Number.isFinite(closedAt) && closedAt <= now && now - closedAt <= 7 * 86400000;
}
