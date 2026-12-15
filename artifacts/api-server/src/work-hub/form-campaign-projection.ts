export function publicCampaignState<
  T extends { policyAttachmentSnapshot?: unknown },
>(state: T): Omit<T, "policyAttachmentSnapshot"> {
  const { policyAttachmentSnapshot: _, ...publicState } = state;
  return publicState;
}
export function projectCampaignReceipts(
  config: { kind: string; anonymous: boolean },
  state: { deadline?: string | null; publishedAt?: string | null },
  assigned: { id: string; assigneeUserId: number | null; createdAt?:Date }[],
  people: { userId: number; name: string | null; email: string | null }[],
  latest: Map<string, { submittedAt: Date; values: Record<string, unknown> }>,
  visible: boolean,
  now = new Date(),
) {
  if (config.anonymous) return null;
  return assigned.map((i) => {
    const person = people.find((p) => p.userId === i.assigneeUserId),
      receipt = latest.get(i.id);
    return {
      instanceId: i.id,
      userId: i.assigneeUserId,
      name: person?.name ?? "Excluded employee",
      email: person?.email ?? null,
      excluded: !person,
      submittedAt: receipt?.submittedAt.toISOString() ?? null,
      ...(config.kind === "acknowledgement" ? {
        acceptanceDueAt: policyGraceDeadline(state.publishedAt,i.createdAt)?.toISOString() ?? state.deadline ?? null,
        overdue: !receipt && now.getTime() >= (policyGraceDeadline(state.publishedAt,i.createdAt)?.getTime() ?? (state.deadline ? Date.parse(state.deadline) : Infinity)),
      } : {}),
      late: !!receipt && receipt.submittedAt.getTime() >= (config.kind === "acknowledgement" ? policyGraceDeadline(state.publishedAt,i.createdAt)?.getTime() ?? (state.deadline ? Date.parse(state.deadline) : Infinity) : state.deadline ? Date.parse(state.deadline) : Infinity),
      ...(config.kind === "form" || (config.kind === "poll" && visible)
        ? { values: receipt?.values ?? null }
        : {}),
    };
  });
}
import { policyGraceDeadline } from "./form-campaign-policy";
