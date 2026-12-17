import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";

import {
  getToken,
  getUser,
  subscribeToken,
  subscribeUser,
  type MembershipSummary,
  type StoredUser,
} from "@/lib/auth";
import { refreshAuthMe, switchContext as apiSwitchContext } from "@/lib/api";

// Restore an existing signed-in account without asking for credentials again.
// A token without its user identity must recover that identity or show login.

interface AuthContextValue {
  user: StoredUser | null;
  isLoading: boolean;
  availableMemberships: MembershipSummary[];
  activeMembershipId: number | null;
  activeMembership: MembershipSummary | null;
  requiresContextChoice: boolean;
  switchContext: (membershipId: number) => Promise<StoredUser>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<StoredUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    let mounted = true;
    let revision = 0;
    let savedSessionRefreshed = false;
    let recovery: { token: string; request: ReturnType<typeof refreshAuthMe> } | null = null;
    const restore = async (restoringRevision: number, knownToken?: string) => {
      const current = () => mounted && restoringRevision === revision;
      try {
        const [u, token] = await Promise.all([
          getUser().catch(() => null),
          knownToken === undefined ? getToken() : Promise.resolve(knownToken),
        ]);
        if (!current()) return;
        if (!token) {
          setUser(null);
          return;
        }
        if (u && Number.isInteger(u.id) && u.id > 0 && u.username && u.role) {
          setUser(u);
          if (!savedSessionRefreshed) {
            savedSessionRefreshed = true;
            void refreshAuthMe();
          }
        } else {
          // Recover an interrupted user-record write through the existing API.
          // Initial SecureStore hydration can notify multiple token readers.
          // Share the recovery request instead of racing duplicate identities.
          if (!recovery || recovery.token !== token) {
            recovery = { token, request: refreshAuthMe() };
          }
          const pending = recovery;
          const restored = await pending.request;
          if (current()) setUser(restored);
        }
      } catch {
        if (current()) setUser(null);
      } finally {
        if (current()) {
          setIsLoading(false);
        }
      }
    };
    void restore(revision);

    const unsubUser = subscribeUser((next) => {
      revision += 1;
      setUser(next);
      setIsLoading(false);
    });

    // When the token changes (login, logout, switch), reload the stored
    // user so the context state mirrors what's persisted.
    const unsubToken = subscribeToken((t) => {
      const tokenRevision = ++revision;
      if (!t) {
        recovery = null;
        setUser(null);
        setIsLoading(false);
        return;
      }
      void restore(tokenRevision, t);
    });

    return () => {
      mounted = false;
      unsubUser();
      unsubToken();
    };
  }, []);

  const switchContext = useCallback(
    async (membershipId: number) => {
      const next = await apiSwitchContext(membershipId);
      // The bearer token now embeds a different active membership, so any
      // cached React Query data (tickets, jobs, hotlist, dashboard summary,
      // etc.) belongs to the previous org. Drop it entirely so visible
      // screens don't flash the previous org's data under the new org's
      // header before their next scheduled refetch — mounted observers will
      // immediately refetch with the rotated token.
      await queryClient.cancelQueries();
      queryClient.clear();
      setUser(next);
      return next;
    },
    [queryClient],
  );

  const refresh = useCallback(async () => {
    await refreshAuthMe();
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const memberships = user?.availableMemberships ?? [];
    const activeMembershipId = user?.activeMembershipId ?? null;
    const activeMembership =
      memberships.find((m) => m.id === activeMembershipId) ??
      memberships[0] ??
      null;
    return {
      user,
      isLoading,
      availableMemberships: memberships,
      activeMembershipId,
      activeMembership,
      requiresContextChoice: Boolean(user?.requiresContextChoice),
      switchContext,
      refresh,
    };
  }, [user, isLoading, switchContext, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
