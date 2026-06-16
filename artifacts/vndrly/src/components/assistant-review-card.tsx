import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { ClipboardList, ExternalLink } from "lucide-react";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

interface SummaryResponse {
  days: number;
  openCount: number;
  byCategory: Array<{ category: string; label: string; count: number }>;
  recent: Array<{
    id: number;
    category: string;
    source: string;
    userPrompt: string;
    userRole: string | null;
    createdAt: string;
    autoRule: string | null;
  }>;
}

function snippet(text: string, max = 72): string {
  const t = text.trim().replace(/\s+/g, " ");
  if (t.length <= max) return t;
  return `${t.slice(0, max)}…`;
}

function categoryLabel(id: string): string {
  const labels: Record<string, string> = {
    wrong_fact_or_number: "Wrong fact",
    navigation_not_data: "Nav not data",
    no_tool_when_needed: "No tool",
    tool_error_or_empty: "Tool error",
    unhelpful_vague: "Vague",
    wrong_scope_or_refusal: "Refusal",
    language_or_tone: "Tone",
    stream_or_truncated: "Truncated",
    other: "Other",
  };
  return labels[id] ?? id;
}

/**
 * Admin dashboard card — open AskV quality review queue (half width beside metrics).
 */
export function AssistantReviewCard() {
  const [data, setData] = useState<SummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${BASE}/api/admin/assistant-reviews/summary?days=30`, { credentials: "include" })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()) as SummaryResponse;
      })
      .then((d) => {
        if (!cancelled) {
          setData(d);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(String(e?.message ?? e));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Card data-testid="card-assistant-review">
      <CardHeader className="pb-2">
        <CardTitle className="text-lg flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-primary" />
            AskV review queue
          </span>
          <Link
            href="/admin/assistant-reviews"
            className="text-xs font-normal text-primary inline-flex items-center gap-1 hover:underline"
          >
            View all
            <ExternalLink className="w-3 h-3" />
          </Link>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-24 w-full" />
        ) : error ? (
          <p className="text-sm text-muted-foreground">Couldn&apos;t load review queue: {error}</p>
        ) : data ? (
          <div className="space-y-3">
            <div className="flex items-baseline gap-2">
              <p className="text-3xl font-bold leading-none" data-testid="metric-review-open">
                {data.openCount}
              </p>
              <p className="text-sm text-muted-foreground">open items (30d)</p>
            </div>
            {data.byCategory.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {data.byCategory.slice(0, 4).map((b) => (
                  <Badge key={b.category} variant="secondary" className="text-[11px]">
                    {categoryLabel(b.category)} · {b.count}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No open items — auto flags and user reports appear here.</p>
            )}
            {data.recent.length > 0 ? (
              <ul className="space-y-2 border-t pt-2">
                {data.recent.map((item) => (
                  <li key={item.id} className="text-xs">
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Badge variant="outline" className="text-[10px] px-1 py-0">
                        {item.source === "user_report" ? "User" : "Auto"}
                      </Badge>
                      <span>{categoryLabel(item.category)}</span>
                      {item.userRole ? <span>· {item.userRole}</span> : null}
                    </div>
                    <p className="mt-0.5 text-foreground/90">{snippet(item.userPrompt)}</p>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
