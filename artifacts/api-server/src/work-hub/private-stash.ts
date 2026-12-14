/** John-only workspace for shelved surfaces. Permission roles never bypass identity. */
export function canViewPrivateStash(identity: { email?: string | null; username?: string | null }, session: { realm?: string; publicDemo?: boolean; managedSubcontractor?: unknown }): boolean {
  if (session.realm === "demo" || session.publicDemo || session.managedSubcontractor) return false;
  return [identity.email, identity.username].some(value => value?.trim().toLowerCase() === "john@elerick.com");
}
