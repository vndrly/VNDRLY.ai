import { useState } from "react";
import { Link } from "wouter";
import { z } from "zod/v4";
import type { CertificationProgram } from "@workspace/api-zod/certification-program-links";
import { useAuth } from "@/hooks/use-auth";
import { catalogTitle } from "@/lib/catalog-title";
import { isWorkHubAdmin, workHubRequest } from "@/lib/work-hub-client";
import { WorkHubMiniCardButton } from "../chrome";
import { VndrlyUWordmark } from "../vndrly-u-wordmark";
import { useLibrary } from "./use-library";

const enrollmentSchema = z.object({
  canManage: z.boolean(),
  programs: z.array(z.object({ id: z.string() })),
  requests: z.array(z.object({ targetId: z.string(), status: z.string() })),
});

export function CredentialTrainingOption({ program, preview }: { program: CertificationProgram; preview: boolean }) {
  const { user } = useAuth();
  const training = useLibrary("/api/work-hub/catalog/training/state", (data) => enrollmentSchema.parse(data), !preview);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [sampleAssigned, setSampleAssigned] = useState(false);
  const [error, setError] = useState("");
  const assigned = sampleAssigned || training.data?.programs.some((entry) => entry.id === program.id);
  const pending = sent || training.data?.requests.some((entry) => entry.targetId === program.id && entry.status === "pending");
  const canEnroll = preview ? isWorkHubAdmin(user) : training.data?.canManage === true;
  const href = `/work-hub/bundle/${encodeURIComponent(program.id)}`;
  return (
    <section className="credential-training-option" aria-label="VNDRLY/U training option">
      <h4 className="credential-training-wordmark"><VndrlyUWordmark /></h4>
      <Link className="text-sm underline" href={href}>{catalogTitle(program.title)}</Link>
      <p>Check whether your employer or site accepts this VNDRLY/U credential.</p>
      {assigned ? <p>{preview ? "Sample training assigned" : "Training assigned"}</p> : pending ? (
        <p role="status">{preview ? "Sample request pending office approval" : "Request pending office approval"}</p>
      ) : user && (preview || training.data) ? (
        <WorkHubMiniCardButton disabled={busy} onClick={async () => {
          if (preview) {
            if (canEnroll) setSampleAssigned(true);
            else setSent(true);
            return;
          }
          setBusy(true);
          setError("");
          try {
            if (canEnroll && user) {
              await workHubRequest("/catalog/training/assign", { method: "POST",
                body: JSON.stringify({ targetId: program.id, audience: { mode: "selected", userIds: [user.userId], groupIds: [] } }) });
            } else {
              await workHubRequest("/catalog/training/requests", { method: "POST", body: JSON.stringify({ targetId: program.id }) });
              setSent(true);
            }
            await training.reload();
          } catch {
            setError("Could not update training enrollment. Try again.");
          } finally {
            setBusy(false);
          }
        }}>{canEnroll ? "Enroll in VNDRLY/U" : "Request VNDRLY/U"}</WorkHubMiniCardButton>
      ) : null}
      {!preview && (error || training.error) && <p role="alert">{error || "Training options are unavailable."}</p>}
    </section>
  );
}

const requestsSchema = z.object({ items: z.array(z.object({
  id: z.string(), name: z.string().nullable(), targetId: z.string(), status: z.string(),
})) });

export function CatalogTrainingRequestReview({ programId }: { programId: string }) {
  const { user } = useAuth();
  const canManage = isWorkHubAdmin(user);
  const requests = useLibrary("/api/work-hub/catalog/training/requests", (data) => requestsSchema.parse(data), canManage);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [error, setError] = useState("");
  const pending = requests.data?.items.filter((item) => item.targetId === programId && item.status === "pending");
  if (!canManage || (!pending?.length && !error && !requests.error)) return null;
  return (
    <section className="space-y-2" aria-label="Training requests">
      <h3 className="font-semibold">Training requests</h3>
      {pending?.map((item) => (
        <div className="flex flex-wrap items-center gap-2" key={item.id}>
          <span>{item.name ?? "Employee"}</span>
          {(["approve", "decline"] as const).map((action) => (
            <WorkHubMiniCardButton key={action} disabled={!!reviewing} onClick={async () => {
              setReviewing(item.id);
              setError("");
              try {
                await workHubRequest(`/catalog/training/requests/${encodeURIComponent(item.id)}`, {
                  method: "POST", body: JSON.stringify({ action }),
                });
                await requests.reload();
              } catch {
                setError("Could not review the request. Try again.");
              } finally {
                setReviewing(null);
              }
            }}>{action === "approve" ? "Approve and assign" : "Decline"}</WorkHubMiniCardButton>
          ))}
        </div>
      ))}
      {(error || requests.error) && <p role="alert">{error || "Training requests are unavailable."}</p>}
    </section>
  );
}
