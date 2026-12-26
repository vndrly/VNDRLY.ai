export function canAccessWorkflows(user: { username?: string | null } | null | undefined): boolean {
  const username = user?.username?.trim().toLowerCase();
  return username === "v@vndrly.ai" || username === "john@elerick.com";
}
