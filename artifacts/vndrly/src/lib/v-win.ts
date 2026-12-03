export const V_WIN_PATH = "/v-win";
export const V_WIN_SESSION_CHANGE = "vndrly:v-win:session-change";

export function notifyVWinSessionChange() {
  try {
    localStorage.setItem(V_WIN_SESSION_CHANGE, crypto.randomUUID());
  } catch {
    // The existing focus check still verifies the session when storage is unavailable.
  }
}
