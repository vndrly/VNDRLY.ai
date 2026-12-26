import { oweSignOut, requestSession, signOutOwed } from "@/lib/session-startup";
import {readWebFleetOfflineAuth,deactivateWebFleetOffline} from "@/lib/fleet-offline-bootstrap";
import { confirmGateSignIn, forgetGatePassword, heldGateSignIn, isGateOffline, offlineGateSignIn, releaseGateSignIn, rememberGateSignIn, retainedGateSignIn } from "@/lib/gate-offline-store";
import { createContext, useContext, useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import i18n, { embeddedLanguage } from "@/lib/i18n";
import { normalizeManagedSubcontractor } from "@/lib/managed-subcontractor-access";
import { notifyVWinSessionChange } from "@/lib/v-win";

type AuthErrorBody = { error?: string; code?: string; message?: string };

class AuthApiError extends Error {
  status: number;
  data: AuthErrorBody | null;
  constructor(status: number, data: AuthErrorBody | null, fallbackMessage: string) {
    const msg =
      (data && typeof data.message === "string" && data.message) ||
      (data && typeof data.error === "string" && data.error) ||
      fallbackMessage;
    super(msg);
    this.name = "AuthApiError";
    this.status = status;
    this.data = data;
  }
}

async function readAuthErrorBody(res: Response): Promise<AuthErrorBody | null> {
  try {
    const body = await res.json();
    if (body && typeof body === "object") return body as AuthErrorBody;
    return null;
  } catch {
    return null;
  }
}

export interface MembershipSummary {
  id: number;
  orgType: "partner" | "vendor";
  orgId: number;
  orgName: string;
  orgLogoUrl: string | null;
  role: string;
  vendorPeopleId: number | null;
}

interface AuthUser {
  iat?: number;
  sv?: number;
  offlineOnly?: boolean;
  managedSubcontractor?: import("@/lib/managed-subcontractor-access").ManagedSubcontractor;
  userId: number;
  username?: string;
  role: "admin" | "vendor" | "partner" | "field_employee";
  displayName: string;
  partnerId: number | null;
  vendorId: number | null;
  /** vendor_people.id for field_employee sessions — used to pre-select self in foreman scheduling. */
  vendorPeopleId: number | null;
  // For vendor sessions: vendor_people.vendor_role of the active membership
  // ('field' | 'foreman' | 'office' | 'both' | 'gatekeeper' | null). Used by the UI to
  // decide whether to surface office-only affordances like phone intake.
  vendorRole: "field" | "foreman" | "office" | "both" | "gatekeeper" | "gate_supervisor" | null;
  preferredLanguage: "en" | "es" | null;
  needsLanguageChoice?: boolean;
  activeMembershipId: number | null;
  availableMemberships: MembershipSummary[];
  requiresContextChoice: boolean;
  mustChangePassword: boolean;
}

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  login: (username: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  setPreferredLanguage: (lng: "en" | "es") => void;
  switchContext: (membershipId: number) => Promise<void>;
  clearMustChangePassword: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

function applyLanguage(preference: string | null | undefined) {
  const lng = embeddedLanguage ?? preference ?? "en";
  if (lng === "en" || lng === "es") {
    if (i18n.language !== lng) {
      void i18n.changeLanguage(lng);
    }
  }
}

type RawMembership = {
  id?: unknown;
  orgType?: unknown;
  orgId?: unknown;
  orgName?: unknown;
  orgLogoUrl?: unknown;
  role?: unknown;
  vendorPeopleId?: unknown;
};

type RawAuthResponse = {
  iat?: unknown;
  sv?: unknown;
  managedSubcontractor?: unknown;
  userId?: unknown;
  username?: unknown;
  id?: unknown;
  role?: unknown;
  displayName?: unknown;
  partnerId?: unknown;
  vendorId?: unknown;
  vendorRole?: unknown;
  vendorPeopleId?: unknown;
  preferredLanguage?: unknown;
  needsLanguageChoice?: unknown;
  activeMembershipId?: unknown;
  availableMemberships?: unknown;
  requiresContextChoice?: unknown;
  mustChangePassword?: unknown;
};

function normalizeMembership(input: unknown): MembershipSummary | null {
  if (!input || typeof input !== "object") return null;
  const m = input as RawMembership;
  if (m.orgType !== "partner" && m.orgType !== "vendor") return null;
  const id = Number(m.id);
  const orgId = Number(m.orgId);
  if (!Number.isFinite(id) || !Number.isFinite(orgId)) return null;
  return {
    id,
    orgType: m.orgType,
    orgId,
    orgName: typeof m.orgName === "string" ? m.orgName : "",
    orgLogoUrl: typeof m.orgLogoUrl === "string" ? m.orgLogoUrl : null,
    role: typeof m.role === "string" ? m.role : "member",
    vendorPeopleId:
      typeof m.vendorPeopleId === "number" ? m.vendorPeopleId : null,
  };
}

function fromResponse(input: unknown): AuthUser {
  const data = (input ?? {}) as RawAuthResponse;
  const memberships: MembershipSummary[] = Array.isArray(data.availableMemberships)
    ? data.availableMemberships
        .map(normalizeMembership)
        .filter((m): m is MembershipSummary => m !== null)
    : [];
  const role: AuthUser["role"] =
    data.role === "admin" ||
    data.role === "vendor" ||
    data.role === "partner" ||
    data.role === "field_employee"
      ? data.role
      : "field_employee";
  const vendorRole: AuthUser["vendorRole"] =
    data.vendorRole === "field" ||
    data.vendorRole === "foreman" ||
    data.vendorRole === "office" ||
    data.vendorRole === "both" ||
    data.vendorRole === "gatekeeper" ||
    data.vendorRole === "gate_supervisor"
      ? data.vendorRole
      : null;
  return {
    userId: Number(data.userId ?? data.id ?? 0),
    username: typeof data.username === "string" ? data.username : undefined,
    sv: typeof data.sv === "number" && Number.isFinite(data.sv) ? data.sv : undefined,
    iat: typeof data.iat === "number" && Number.isFinite(data.iat) ? data.iat : undefined,
    role,
    displayName: typeof data.displayName === "string" ? data.displayName : "",
    partnerId: typeof data.partnerId === "number" ? data.partnerId : null,
    vendorId: typeof data.vendorId === "number" ? data.vendorId : null,
    vendorPeopleId:
      typeof data.vendorPeopleId === "number" ? data.vendorPeopleId : null,
    vendorRole,
    managedSubcontractor: normalizeManagedSubcontractor(data.managedSubcontractor),
    needsLanguageChoice: data.needsLanguageChoice === true,
    preferredLanguage:
      data.preferredLanguage === "en" || data.preferredLanguage === "es"
        ? data.preferredLanguage
        : null,
    activeMembershipId:
      typeof data.activeMembershipId === "number" ? data.activeMembershipId : null,
    availableMemberships: memberships,
    requiresContextChoice: Boolean(data.requiresContextChoice),
    mustChangePassword: Boolean(data.mustChangePassword),
  };
}

type AuthHmrData = {
  user?: AuthUser | null;
  authChecked?: boolean;
};

function readAuthHmrState(): { user: AuthUser | null; authChecked: boolean } {
  const data = import.meta.hot?.data as AuthHmrData | undefined;
  if (data?.authChecked) {
    // A previous unresolved bootstrap must never become a durable signed-out result.
    return { user: data.user ?? null, authChecked: Boolean(data.user) };
  }
  return { user: null, authChecked: false };
}



/** Signs in with the server. A failure to reach it is thrown as it was, so the caller can tell it from a refusal. */
async function serverLogin(username: string, password: string): Promise<AuthUser> {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    const body = await readAuthErrorBody(res);
    throw new AuthApiError(res.status, body, "Login failed");
  }
  const next = fromResponse(await res.json());
  // The session is this sign-in's now: nothing older is left to end.
  oweSignOut(false);
  forgetGatePassword();
  // This computer may repeat a gate company's sign-in with no connection for 30 days.
  if (next.vendorId) void rememberGateSignIn(username, password, next).catch(() => undefined);
  return next;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const authGeneration=useRef(0);
  const recheckSession = useRef(() => {});
  const initialAuthRef = useRef(readAuthHmrState());
  const [user, setUser] = useState<AuthUser | null>(() => initialAuthRef.current.user);
  const [isLoading, setIsLoading] = useState(() => !initialAuthRef.current.authChecked);

  useEffect(() => {
    if (!import.meta.hot) return;
    import.meta.hot.dispose((data: AuthHmrData) => {
      data.user = user;
      data.authChecked = !isLoading;
    });
  }, [user, isLoading]);

  useEffect(() => {
    let active = true;
    let checking = false;
    let recheck = false;
    let confirmedAt = 0;
    let lastVerifiedAt = 0;
    let retryDelay = 1000;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let activeController: AbortController | undefined;
    const checkSession = () => {
      if (!active || checking) return;
      clearTimeout(retryTimer);
      checking = true;
      let retry = false;
      const generation=authGeneration.current;
      const controller = new AbortController();
      activeController = controller;
      // Session verification can include several authorized-context reads on a remote DB.
      // Allow that response to finish before treating it as a transient outage.
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const deadline = new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => {
          controller.abort();
          reject(new DOMException("Session verification timed out", "TimeoutError"));
        }, 20000);
      });
      // A sign-out made with no connection reaches the server before its session is trusted again.
      const settled = signOutOwed()
        ? fetch(`${BASE}/api/auth/logout`, { method: "POST", credentials: "include", signal: controller.signal }).then((r) => {
            if (!r.ok && r.status !== 401) throw new Error("The sign-out is still owed");
            oweSignOut(false);
          })
        : Promise.resolve();
      const verification = settled.then(() => {
        const request = requestSession(controller.signal);
        startArmedWorkHubHomeReads();
        return request;
      })
      .then(async (r) => {
        // A sign-in made here with no connection is confirmed by a real sign-in, never by a session left in this browser.
        if (r.ok && !heldGateSignIn()) return r.json();
        const body = r.ok ? {} : await readAuthErrorBody(r);
        throw new AuthApiError(r.ok ? 401 : r.status, body, "Not authenticated");
      });
      // Bound the promise as well as the network request: a transport wrapper
      // or stalled body reader may never reject when its signal is aborted.
      void Promise.race([verification, deadline]).then((data) => {
        if(!active || authGeneration.current!==generation)return;
        const next = fromResponse(data);
        lastVerifiedAt = Date.now();
        retryDelay = 1000;
        setUser(next);
        setIsLoading(false);
        applyLanguage(next.preferredLanguage);
        forgetGatePassword();
        // The server confirmed this session: the 30 days for an offline sign-in on this computer start over.
        if (Date.now() - confirmedAt > 10 * 60_000) { confirmedAt = Date.now(); void confirmGateSignIn(next).catch(() => undefined); }
      })
      .catch(async error=>{
        if(!active || authGeneration.current!==generation)return;
        if(error instanceof AuthApiError&&(error.status===401||error.status===403)){
          const offline = heldGateSignIn();
          let refused = false;
          if (offline) {
            // Signed in on this computer with no connection, and the connection is back: sign in for real.
            try {
              const next = await serverLogin(offline.username, offline.password);
              if(!active || authGeneration.current!==generation)return;
              lastVerifiedAt = Date.now();
              retryDelay = 1000;
              setUser(next);
              setIsLoading(false);
              applyLanguage(next.preferredLanguage);
              return;
            } catch (failure) {
              if(!active || authGeneration.current!==generation)return;
              if (isGateOffline(failure)) { retry = true; return; }
              refused = failure instanceof AuthApiError && failure.status === 401;
            }
          }
          // A server refusal is final even if this browser's encrypted storage
          // is blocked. Clear the in-memory offline password synchronously and
          // let persistence finish without keeping the router in bootstrap.
          void releaseGateSignIn(refused).catch(() => undefined);
          if(!active || authGeneration.current!==generation)return;
          deactivateWebFleetOffline();setUser(null);setIsLoading(false);retryDelay=1000;return;
        }
        retry = true;
        const retained=/^\/fleet(?:\/|$)/.test(window.location.pathname)?await readWebFleetOfflineAuth():null;
        // The Gate keeps working with no connection for whoever was signed in on this computer.
        const gateKeeper=!retained&&/^\/gate(?:\/|$)/.test(window.location.pathname)?await retainedGateSignIn<AuthUser>().catch(()=>null):null;
        if(!active || authGeneration.current!==generation)return;
        setUser(current => retained ? {...fromResponse(retained),offlineOnly:true} : current ?? (gateKeeper ? {...gateKeeper,offlineOnly:true} : null));
        // The Gate and sign-in pages open with no connection: the sign-in form shows instead of waiting for the server.
        if (retained || gateKeeper || /^\/(?:gate|login)(?:\/|$)/.test(window.location.pathname)) setIsLoading(false);
      })
      .finally(() => {
        clearTimeout(timeout);
        checking = false;
        if (active && recheck) { recheck = false; checkSession(); return; }
        if(active && authGeneration.current===generation && retry){
          // An unavailable session service is neither an authenticated session nor a logout.
          // Keep first-load permission checks unresolved and retry without trusting cached office roles.
          retryTimer=setTimeout(checkSession,retryDelay);
          retryDelay=Math.min(retryDelay*2,15000);
        }
      });
    };
    // A late failed request must not sign out a newer valid session. Re-read
    // the canonical session before changing the authenticated UI.
    const checkVisibleSession = () => {
      if (document.visibilityState === "visible" && Date.now() - lastVerifiedAt >= 15000) checkSession();
    };
    // A sign-in made with no connection keeps asking the server, so the real sign-in happens when it answers.
    recheckSession.current = () => { if (checking) recheck = true; else checkSession(); };
    window.addEventListener("vndrly:authentication-required", checkSession);
    window.addEventListener("online", checkSession);
    window.addEventListener("focus", checkVisibleSession);
    document.addEventListener("visibilitychange", checkVisibleSession);
    checkSession();
    return () => {
      active = false;
      clearTimeout(retryTimer);
      activeController?.abort();
      window.removeEventListener("vndrly:authentication-required", checkSession);
      window.removeEventListener("online", checkSession);
      window.removeEventListener("focus", checkVisibleSession);
      document.removeEventListener("visibilitychange", checkVisibleSession);
    };
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    authGeneration.current++;deactivateWebFleetOffline();
    let next: AuthUser;
    try {
      next = await serverLogin(username, password);
    } catch (error) {
      if (!isGateOffline(error)) throw error;
      // No connection: a username and password the server accepted on this computer in the last 30 days sign in here.
      const kept = await offlineGateSignIn<AuthUser>(username, password).catch(() => null);
      if (!kept) throw new AuthApiError(0, { code: "network.offline_sign_in" }, "No connection. This device can only sign in offline with a username and password that signed in here in the last 30 days.");
      next = { ...kept, offlineOnly: true };
      recheckSession.current();
    }
    setUser(next);
    setIsLoading(false);
    applyLanguage(next.preferredLanguage);
    notifyVWinSessionChange();
    return next;
  }, []);

  const logout = useCallback(async () => {
    authGeneration.current++;deactivateWebFleetOffline();
    let loginBrandQuery: string | null = null;
    try {
      const res = await fetch(`${BASE}/api/auth/logout`, {
        method: "POST",
        credentials: "include",
      });
      if (res.ok) {
        const data = (await res.json()) as { loginBrandQuery?: unknown };
        loginBrandQuery =
          typeof data.loginBrandQuery === "string" && data.loginBrandQuery.trim()
            ? data.loginBrandQuery.trim()
            : null;
      }
    } catch {
      // No connection: the server still holds this session. It is told as soon as it can be reached.
      oweSignOut(true);
    }
    // Signed out: nobody is restored on this computer without the password.
    await releaseGateSignIn().catch(() => undefined);
    setUser(null);
    notifyVWinSessionChange();
    const qs = loginBrandQuery ? `?${loginBrandQuery}` : "";
    // Hard navigate to the login page. A full reload is intentional here:
    // it tears down react-query caches, SSE streams (notifications/tickets
    // events), and any in-memory subscribers that would otherwise keep
    // serving stale authenticated data after the cookie is gone. The org id
    // in the query string tells the login page which Supabase-backed brand
    // to load — no extra cookies or localStorage.
    window.location.replace(`${BASE}/login${qs}`);
  }, []);

  const setPreferredLanguage = useCallback((lng: "en" | "es") => {
    setUser((prev) => (prev ? { ...prev, preferredLanguage: lng, needsLanguageChoice: false } : prev));
  }, []);

  const clearMustChangePassword = useCallback(() => {
    setUser((prev) => (prev ? { ...prev, mustChangePassword: false } : prev));
  }, []);

  const switchContext = useCallback(async (membershipId: number) => {
    authGeneration.current++;deactivateWebFleetOffline();
    const res = await fetch(`${BASE}/api/auth/switch-context`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ membershipId }),
    });
    if (!res.ok) {
      const body = await readAuthErrorBody(res);
      throw new AuthApiError(res.status, body, "Failed to switch context");
    }
    const data = await res.json();
    const next = fromResponse(data);
    setUser(next);
    setIsLoading(false);
    applyLanguage(next.preferredLanguage);
    void confirmGateSignIn(next).catch(() => undefined);
    notifyVWinSessionChange();
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, isLoading, login, logout, setPreferredLanguage, switchContext, clearMustChangePassword }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// Stable fallback used when `useAuth` is called outside an `AuthProvider`.
// This happens during Vite HMR: editing `use-auth.tsx` creates a fresh
// `AuthContext` instance, but consumers like `BrandProvider` may still hold
// the previous reference for one render and would otherwise see `null` and
// crash. It also lets `BrandProvider` and similar UI render safely from
// tests, Storybook, or any future surface that doesn't mount auth (e.g. a
// public landing page).
//
// The shape mirrors `AuthContextType` exactly so callers don't need to
// branch. Mutating methods are no-ops; they should never run in practice
// because the only legitimate caller of this fallback is a render that
// hasn't been re-wrapped in an `AuthProvider` yet. If it does run, the
// rejection makes the misuse loud without crashing the React subtree.
const FALLBACK_AUTH: AuthContextType = {
  user: null,
  isLoading: false,
  login: async () => {
    throw new Error("useAuth: login called outside AuthProvider");
  },
  logout: async () => {
    // HMR can detach AuthProvider briefly; still force a hard reset to login.
    window.location.replace(`${import.meta.env.BASE_URL.replace(/\/$/, "")}/login`);
  },
  setPreferredLanguage: () => {},
  switchContext: async () => {
    throw new Error("useAuth: switchContext called outside AuthProvider");
  },
  clearMustChangePassword: () => {},
};

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  return ctx ?? FALLBACK_AUTH;
}

// Strict variant for code paths that genuinely require an authenticated
// provider (e.g. action handlers behind login walls). Most UI should use
// the lenient `useAuth` above.
export function useAuthStrict(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuthStrict must be used within AuthProvider");
  return ctx;
}

export const __authTest = {
  fromResponse,
};
import { startArmedWorkHubHomeReads } from "@/lib/work-hub-startup-reads";
