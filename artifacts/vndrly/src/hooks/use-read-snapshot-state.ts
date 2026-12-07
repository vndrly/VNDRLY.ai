import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";

/** Bridges legacy read loaders to the same scoped cache without persisting form inputs. */
export function useReadSnapshotState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>, boolean] {
  const client = useQueryClient();
  const initialRef = useRef(initial);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const query = useQuery<T>({ queryKey: ["page-state", key], queryFn: skipToken, enabled: false });
  const set = useCallback<Dispatch<SetStateAction<T>>>(value => {
    if (!mounted.current) return;
    client.setQueryData<T>(["page-state", key], previous => typeof value === "function" ? (value as (previous: T) => T)(previous === undefined ? initialRef.current : previous) : value);
  }, [client, key]);
  return [query.data === undefined ? initial : query.data, set, query.data !== undefined];
}
