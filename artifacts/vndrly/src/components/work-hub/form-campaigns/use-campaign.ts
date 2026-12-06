import { useEffect, useRef, useState } from "react";
import { queryOptions, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod/v4";
import { workHubCommandResultSchema } from "@workspace/api-zod";
import { useAuth } from "@/hooks/use-auth";
import {
  workHubRequest,
  commandEnvelope,
  type WorkHubOwner,
} from "@/lib/work-hub-client";

export function campaignReadOptions(path: string, identity: string) {
  return queryOptions({
    queryKey: ["form-campaign", path, identity],
    queryFn: () => workHubRequest<unknown>(path),
    staleTime: path === "/form-campaigns" ? 15_000 : 0,
    retry: false,
  });
}

export function campaignReadIdentity(user?: { userId?: number; activeMembershipId?: number | null; vendorId?: number | null; partnerId?: number | null } | null) {
  return [user?.userId, user?.activeMembershipId, user?.partnerId ? "partner" : user?.vendorId ? "vendor" : undefined, user?.partnerId || user?.vendorId || undefined].join(":");
}

export function useCampaign<T>(path: string, parse: (value: unknown) => T, enabled = true, backgroundReads = false) {
  const queryClient = useQueryClient();
  const [,setCheckpointVersion] = useState(0);
  const { user } = useAuth(),
    owner: WorkHubOwner | null = user?.partnerId
      ? { type: "partner", id: user.partnerId }
      : user?.vendorId
        ? { type: "vendor", id: user.vendorId }
        : null,
    recoveryIdentity = JSON.stringify([campaignReadIdentity(user),user?.role,user?.sv]),
    identity = JSON.stringify([recoveryIdentity,user?.iat]),
    current = useRef(identity);
  current.current = identity;
  const view = `${identity}:${path}`,
    currentView = useRef(view);
  currentView.current = view;
  const attempt = useRef<{
    path: string;
    method: string;
    body: string;
    identity: string;
    view: string;
    durable?: boolean;
    recoveryView?: string;
  } | null>(null);
  const recoveryView = `${recoveryIdentity}:${path}`;
  const checkpointKey = `askv:campaign-operation:v1:${recoveryView}`;
  const restoreAttempt = () => {
    try {const raw=localStorage.getItem(checkpointKey);if(!raw)return null;const saved=JSON.parse(raw);
      if(saved.recoveryView!==recoveryView || !saved.durable || typeof saved.body!=="string" || !JSON.parse(saved.body).operationId)throw Error("Invalid campaign checkpoint");
      return {...saved,identity,view} as NonNullable<typeof attempt.current>;
    } catch { throw Error("Campaign recovery checkpoint cannot be read. Resolve it before creating another poll."); }
  };
  useEffect(() => {
    attempt.current = restoreAttempt();
    completion.current = undefined;
    return () => {
      completion.current = undefined;
    };
  }, [identity, path]);
  const query = useQuery({
    ...campaignReadOptions(path, identity),
    // Observers may validate different projections of the same endpoint.
    // Cache the response intact; one view must not strip another view's fields.
    select: parse,
    enabled: !!owner && enabled,
    refetchInterval: () =>
      document.visibilityState === "visible" ? 15000 : false,
  });
  const completion = useRef<((result: any) => void) | undefined>(undefined);
  const mutation = useMutation({
    mutationFn: async (q: {
      path: string;
      payload: unknown;
      version?: number;
      method?: string;
      durable?: boolean;
    }) => {
      if (!owner) throw Error("Current company required");
      if(q.durable && !attempt.current)attempt.current=restoreAttempt();
      if (
        attempt.current &&
        (attempt.current.path !== q.path ||
          attempt.current.method !== (q.method ?? "POST") ||
          JSON.stringify(JSON.parse(attempt.current.body).payload) !==
            JSON.stringify(q.payload))
      )
        throw Error("Retry original unconfirmed request first.");
      if (!attempt.current)
        attempt.current = {
          path: q.path,
          method: q.method ?? "POST",
          body: JSON.stringify(
            commandEnvelope(owner, q.payload, undefined, q.version),
          ),
          identity,
          view,
          durable:q.durable,
          recoveryView,
        };
      const request = attempt.current;
      if(request.identity!==identity || request.view!==view)throw Error("Account or form changed");
      try {
        if(request.durable)localStorage.setItem(checkpointKey,JSON.stringify(request));
        const result = workHubCommandResultSchema(
          z.record(z.string(), z.unknown()),
        ).parse(
          await workHubRequest(request.path, {
            method: request.method,
            body: request.body,
          }),
        );
        if (
          request.identity !== current.current ||
          request.view !== currentView.current
        )
          throw Error("Account changed");
        if (result.operationId !== JSON.parse(request.body).operationId)
          throw Error("Saved operation could not be verified");
        if(!request.durable)attempt.current = null;
        const refresh = query.refetch();
        if (!backgroundReads) await refresh;
        if (request.path.startsWith("/library/"))
          await queryClient.invalidateQueries({ queryKey: ["training-progress"] });
        if (request.view !== currentView.current) throw Error("Page changed");
        return result;
      } catch (e) {
        if (request.identity === current.current) {
          const status = (e as { status?: number }).status;
          if (!request.durable && status && status >= 400 && status < 500) attempt.current = null;
        }
        throw e;
      }
    },
  });
  const send = (
    q: Parameters<typeof mutation.mutate>[0],
    options?: { onSuccess?: (result: any) => void },
  ) => {
    if (!attempt.current) completion.current = options?.onSuccess;
    mutation.mutate(q, {
      onSuccess: (result) => {
        const callback = completion.current;
        completion.current = undefined;
        callback?.(result);
      },
    });
  };
  const readStatus = (query.error as { status?: number } | null)?.status;
  const discardReadData = query.isError && (!backgroundReads || readStatus === 401 || readStatus === 403 || readStatus === 404);
  return {
    pendingRequest: attempt.current ? {...attempt.current,payload:JSON.parse(attempt.current.body).payload} : null,
    acknowledge: () => {if(attempt.current?.durable)localStorage.removeItem(checkpointKey);attempt.current=null;setCheckpointVersion(value=>value+1);},
    send,
    sendAsync: (request: Parameters<typeof mutation.mutate>[0]) =>
      mutation.mutateAsync(request),
    retryAsync: () => {
      const request = attempt.current;
      if (!request) return Promise.reject(Error("No pending request"));
      const body = JSON.parse(request.body);
      return mutation.mutateAsync({
        path: request.path,
        payload: body.payload,
        version: body.expectedVersion,
        method: request.method,
      });
    },
    query,
    data: discardReadData ? undefined : query.data,
    owner,
    user,
    identity,
    isCurrent: (value: string) => current.current === value,
    mutation,
    uncertain: !!attempt.current,
    retry: () => {
      const request = attempt.current;
      if (!request) return;
      const body = JSON.parse(request.body);
      send({
        path: request.path,
        payload: body.payload,
        version: body.expectedVersion ?? undefined,
        method: request.method,
      });
    },
  };
}
