import { CardHeading } from "@/components/ui/card-heading";
import { useEffect, useState } from "react";
import { workHubItemDestination } from "@workspace/api-client-react/work-hub-destinations";

export function WorkHubExactItem({ subjectType, itemId, enabled = true }: { subjectType: string; itemId: string; enabled?: boolean }) {
  const [state, setState] = useState<{ key: string; item?: Record<string, unknown>; error?: string } | null>(null);
  const key = `${subjectType}:${itemId}`;
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const destination = workHubItemDestination(subjectType, itemId);
    if (!destination) { setState({ key, error: "This item is unavailable." }); return; }
    void fetch(`/api${destination.readPath}`, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("This item is unavailable or your access has changed.");
        const item = await response.json();
        if (!controller.signal.aborted) setState({ key, item });
      }).catch(() => { if (!controller.signal.aborted) setState({ key, error: "This item is unavailable or your access has changed." }); });
    return () => controller.abort();
  }, [key, subjectType, itemId, enabled]);
  const current = enabled && state?.key === key ? state : null;
  const item = current?.item ?? {};
  return <article data-card-layout className="rounded-lg border p-4 space-y-3">
    <CardHeading as="h2" className="font-semibold">{String(item.title ?? item.name ?? "Record")}</CardHeading>
    {!current && <p role="status">Loading record…</p>}
    {current?.error && <p role="alert">{current.error}</p>}
    {typeof item.body === "string" && <p className="whitespace-pre-wrap">{item.body}</p>}
    {typeof item.status === "string" && <p>{item.status}</p>}
    {subjectType === "asset" && <dl>{["category", "legalOwner", "condition", "holderUserId", "version"].map(field => <div key={field}><dt>{field}</dt><dd>{item[field] != null ? String(item[field]) : ""}</dd></div>)}</dl>}
  </article>;
}
