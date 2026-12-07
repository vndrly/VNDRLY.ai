import { useEffect, useState } from "react";
import { onboardingApi, type OnboardingProgressRow } from "@/lib/onboarding-api";
import { useQuery } from "@tanstack/react-query";

/** Refresh local wizard state only for committed onboarding changes. */
export function useOnboardingRefresh() {
  const [change, setChange] = useState({ revision: 0, followSavedStep: false, finalized: false });
  useEffect(() => {
    const refresh = (event: Event) => {
      const detail = (event as CustomEvent<{ name?: string; refresh?: unknown }>).detail;
      if (!Array.isArray(detail?.refresh) || !detail.refresh.includes("onboarding")) return;
      setChange((previous) => ({
        revision: previous.revision + 1,
        followSavedStep: previous.followSavedStep || detail.name === "complete_onboarding_step",
        finalized: detail.name === "finalize_onboarding",
      }));
    };
    window.addEventListener("askv:data-changed", refresh);
    return () => window.removeEventListener("askv:data-changed", refresh);
  }, []);
  return change;
}

export function useOnboardingProgress(): {
  progress: OnboardingProgressRow | null;
  loading: boolean;
  refresh: () => void;
} {
  const { revision } = useOnboardingRefresh();
  const query = useQuery({ queryKey: ["onboarding-progress"], queryFn: () => onboardingApi.getMine(), staleTime: 0 });
  useEffect(() => { if (revision) void query.refetch(); }, [revision, query.refetch]);

  return {
    progress: query.data?.progress ?? null,
    loading: query.isPending && query.isFetching,
    refresh: () => { void query.refetch(); },
  };
}
