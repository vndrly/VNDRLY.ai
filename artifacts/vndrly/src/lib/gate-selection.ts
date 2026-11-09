type GateSelectionScope = {
  userId?: number | string | null;
  activeMembershipId?: number | null;
  vendorId?: number | null;
  partnerId?: number | null;
};

function selectionKey(user?: GateSelectionScope | null) {
  if (user?.userId == null) return null;
  return `vndrly:gate-selection:${JSON.stringify([user.userId, user.activeMembershipId, user.vendorId, user.partnerId])}`;
}

export function readGateSelection(user?: GateSelectionScope | null): { siteId: number; gateId: string } | undefined {
  const key = selectionKey(user);
  if (!key) return;
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    if (value && Number.isSafeInteger(value.siteId) && typeof value.gateId === "string") return value;
  } catch {
    // Storage may be unavailable.
  }
}

export function rememberGateSelection(user: GateSelectionScope | null | undefined, siteId: number, gateId: string) {
  const key = selectionKey(user);
  if (!key || !siteId || !gateId) return;
  try {
    localStorage.setItem(key, JSON.stringify({ siteId, gateId }));
  } catch {
    // The selector still works when storage is unavailable.
  }
}
