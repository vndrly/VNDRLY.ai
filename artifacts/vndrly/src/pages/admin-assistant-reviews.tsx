import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PillButton } from "@/components/pill";
import { ClipboardList, RefreshCcw } from "lucide-react";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

type ReviewItem = {
  id: number;
  assistantMessageId: number;
  conversationId: number;
  source: string;
  category: string;
  categoryLabel: string;
  autoRule: string | null;
  status: string;
  userComment: string | null;
  adminNotes: string | null;
  userPrompt: string;
  assistantReply: string;
  userRole: string | null;
  reportedByName: string | null;
  createdAt: string;
};

const DAY_OPTIONS = [7, 14, 30, 60, 90];
const STATUS_OPTIONS = ["open", "reviewed", "incorporated", "dismissed"] as const;

function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

function preview(text: string, max = 120): string {
  const t = text.trim().replace(/\s+/g, " ");
  return t.length <= max ? t : `${t.slice(0, max)}…`;
}

export default function AdminAssistantReviews() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [days, setDays] = useState(30);
  const [status, setStatus] = useState<(typeof STATUS_OPTIONS)[number]>("open");
  const [notesDraft, setNotesDraft] = useState<Record<number, string>>({});

  const isAdmin = user?.role === "admin";

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["admin-assistant-reviews", days, status],
    enabled: isAdmin,
    queryFn: async () => {
      const r = await fetch(
        `${BASE}/api/admin/assistant-reviews?days=${days}&status=${status}&limit=50`,
        { credentials: "include" },
      );
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return (await r.json()) as { items: ReviewItem[] };
    },
  });

  const patchMutation = useMutation({
    mutationFn: async (args: { id: number; status: string; adminNotes?: string }) => {
      const r = await fetch(`${BASE}/api/admin/assistant-reviews/${args.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: args.status, adminNotes: args.adminNotes }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-assistant-reviews"] });
      qc.invalidateQueries({ queryKey: ["admin-assistant-review-summary"] });
    },
  });

  const items = useMemo(() => data?.items ?? [], [data]);

  if (!isAdmin) {
    return (
      <div className="p-6">
        <p className="text-muted-foreground">Admin access required.</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-4 max-w-6xl">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ClipboardList className="w-6 h-6" />
            AskV quality review
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            User reports and auto-detected answer issues. Mark incorporated when you update prompts or tools.
          </p>
        </div>
        <PillButton color="blue" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCcw className={`w-4 h-4 mr-2 ${isFetching ? "animate-spin" : ""}`} />
          Refresh
        </PillButton>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <CardTitle className="text-lg">Queue</CardTitle>
          <div className="flex gap-2">
            <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
              <SelectTrigger className="w-[100px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DAY_OPTIONS.map((d) => (
                  <SelectItem key={d} value={String(d)}>
                    {d}d
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
              <SelectTrigger className="w-[140px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">No items in this queue.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>User asked</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="text-xs whitespace-nowrap">{formatWhen(row.createdAt)}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{row.source === "user_report" ? "User" : "Auto"}</Badge>
                      {row.userRole ? (
                        <span className="block text-[10px] text-muted-foreground mt-1">{row.userRole}</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-xs">
                      <span className="font-medium">{row.categoryLabel}</span>
                      {row.autoRule ? (
                        <span className="block text-muted-foreground">{row.autoRule}</span>
                      ) : null}
                      {row.userComment ? (
                        <span className="block text-muted-foreground mt-1">&ldquo;{preview(row.userComment, 80)}&rdquo;</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-xs max-w-md">
                      <p>{preview(row.userPrompt, 100)}</p>
                      <p className="text-muted-foreground mt-1">{preview(row.assistantReply, 100)}</p>
                    </TableCell>
                    <TableCell className="align-top min-w-[200px]">
                      <Textarea
                        className="text-xs min-h-[60px] mb-2"
                        placeholder="Admin notes…"
                        value={notesDraft[row.id] ?? row.adminNotes ?? ""}
                        onChange={(e) =>
                          setNotesDraft((prev) => ({ ...prev, [row.id]: e.target.value }))
                        }
                      />
                      <div className="flex flex-wrap gap-1">
                        {(["reviewed", "incorporated", "dismissed"] as const).map((s) => (
                          <PillButton
                            key={s}
                            color={s === "incorporated" ? "green" : s === "dismissed" ? "amber" : "blue"}
                            className="!text-[10px] !px-2 !py-1"
                            onClick={() =>
                              patchMutation.mutate({
                                id: row.id,
                                status: s,
                                adminNotes: notesDraft[row.id] ?? row.adminNotes ?? "",
                              })
                            }
                          >
                            {s}
                          </PillButton>
                        ))}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Rubric categories: wrong fact, navigation not data, missing tool, tool error/empty, vague, wrong
        refusal, language/tone, truncated, other. Auto rules fire on refusals, navigation-only data answers,
        tool errors, and stream failures.
      </p>
      <Link href="/" className="text-sm text-primary hover:underline">
        ← Back to dashboard
      </Link>
    </div>
  );
}
