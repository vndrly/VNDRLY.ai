export type PolicySummary = { kind: string; instanceId: string | null; completed: boolean; assignedAt?: string | null; state: {status:string;archived?:boolean;publishedAt?:string|null;deadline?:string|null} };
export function sortCompanyPolicies<T extends PolicySummary & {createdAt?:string}>(policies:T[]) {
  const pending=(p:T)=>Boolean(p.instanceId&&!p.completed&&["published","closed"].includes(p.state.status));
  const latest=(p:T)=>Math.max(...[p.assignedAt,p.state.publishedAt,p.createdAt].filter(Boolean).map(d=>Date.parse(d!)).filter(Number.isFinite),0);
  return [...policies].sort((a,b)=>Number(pending(b))-Number(pending(a))||Number(a.completed)-Number(b.completed)||latest(b)-latest(a));
}
export function policyDueAt(policy: PolicySummary) {
  const dates = [policy.assignedAt, policy.state.publishedAt].filter(Boolean).map(value => Date.parse(value!)).filter(Number.isFinite);
  return dates.length ? Math.max(...dates) + 30 * 86400000 : policy.state.deadline ? Date.parse(policy.state.deadline) : null;
}
export function companyPolicyAttention(policies: PolicySummary[], now = Date.now()) {
  const pending = policies.filter(p => p.kind === "acknowledgement" && p.instanceId && !p.completed && !p.state.archived && ["published","closed"].includes(p.state.status));
  return { pending: pending.length, tone: pending.some(p => {const due=policyDueAt(p);return due !== null && now >= due;}) ? "red" : pending.length ? "amber" : "brand" } as const;
}
