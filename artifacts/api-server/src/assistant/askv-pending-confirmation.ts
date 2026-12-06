import { classifyConfirmation } from "./action-classifier";
import { classifyToolResult } from "./tool-result";
import { classifyGateIntent, isGateMutationTool } from "./gate-intent";
import type { SessionPayload } from "../lib/session";
import { publishAskVDeviceEvent } from "./device-context";
import { findAskVTool } from "./tool-registry";
import {
  stableArguments,
  mutationIdempotencyKey,
  runPersistentAskVMutation,
} from "./askv-idempotency";
export interface AskVPendingConfirmation {
  userId: number;
  organizationKey: string;
  sessionId: string;
  voiceSessionId?: string;
  contextKey: string;
  toolName: string;
  arguments: unknown;
  idempotencyKey: string;
}
export function askVConfirmationScopeId(conversationId: number | null | undefined, fallbackSessionId: string): string {
  return Number.isSafeInteger(conversationId) && Number(conversationId) > 0
    ? `conversation:${conversationId}`
    : fallbackSessionId;
}
export function organizationKeyFromSession(session: {
  role?: string;
  partnerId?: number | null;
  vendorId?: number | null;
  activeMembershipId?: number | null;
  vendorPeopleId?: number | null;
}): string {
  return stableArguments([
    session.role ?? "none",
    session.partnerId ?? null,
    session.vendorId ?? null,
    session.activeMembershipId ?? null,
    session.vendorPeopleId ?? null,
  ]);
}
export class AskVPendingConfirmationStore {
  private readonly pending = new Map<
    string,
    { value: AskVPendingConfirmation; expiresAt: number }
  >();
  constructor(private readonly now = () => Date.now()) {}
  private key(
    userId: number,
    organizationKey: string,
    sessionId: string,
  ): string {
    return stableArguments([userId, organizationKey, sessionId]);
  }
  set(value: AskVPendingConfirmation): void {
    for (const [key, entry] of this.pending)
      if (entry.expiresAt <= this.now()) this.pending.delete(key);
    const prior = this.pending.get(
      this.key(value.userId, value.organizationKey, value.sessionId),
    );
    if (prior && stableArguments(prior.value) === stableArguments(value))
      return;
    this.pending.set(
      this.key(value.userId, value.organizationKey, value.sessionId),
      {
        value: JSON.parse(JSON.stringify(value)) as AskVPendingConfirmation,
        expiresAt: this.now() + 300_000,
      },
    );
  }
  createdAt(
    userId: number,
    organizationKey: string,
    sessionId: string,
  ): number | null {
    if (!this.peek(userId, organizationKey, sessionId)) return null;
    return (
      this.pending.get(this.key(userId, organizationKey, sessionId))!
        .expiresAt - 300_000
    );
  }
  peek(
    userId: number,
    organizationKey: string,
    sessionId: string,
  ): AskVPendingConfirmation | null {
    const key = this.key(userId, organizationKey, sessionId);
    const entry = this.pending.get(key);
    if (!entry || entry.expiresAt <= this.now()) {
      this.pending.delete(key);
      return null;
    }
    return JSON.parse(JSON.stringify(entry.value)) as AskVPendingConfirmation;
  }
  clear(userId: number, organizationKey: string, sessionId: string): void {
    this.pending.delete(this.key(userId, organizationKey, sessionId));
  }
  consume(
    phrase: string,
    identity: AskVPendingConfirmation,
  ): AskVPendingConfirmation | null {
    if (classifyConfirmation(phrase) !== "confirm") return null;
    const key = this.key(
      identity.userId,
      identity.organizationKey,
      identity.sessionId,
    );
    const entry = this.pending.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) {
      this.pending.delete(key);
      return null;
    }
    if (stableArguments(entry.value) !== stableArguments(identity)) return null;
    this.pending.delete(key);
    return entry.value;
  }
}
export const askvPendingConfirmations = new AskVPendingConfirmationStore();

/** Supply the exact prepared values on the next turn, without granting approval. */
export function typedAskVPendingAction(session: SessionPayload, conversationId: number, contextKey: string) {
  if (!session.userId) return null;
  const pending = askvPendingConfirmations.peek(session.userId, organizationKeyFromSession(session),
    askVConfirmationScopeId(conversationId, `typed:${conversationId}`));
  if (!pending || pending.contextKey !== contextKey) return null;
  return { name: pending.toolName, arguments: pending.arguments, confirmationReference: pending.idempotencyKey };
}

/** Display reference only; execution still requires current context and exact arguments. */
export function typedAskVPreviewReference(session: SessionPayload, conversationId: number, calls: unknown) {
  if (!session.userId) return null;
  const reference = askvPendingConfirmations.peek(session.userId, organizationKeyFromSession(session), askVConfirmationScopeId(conversationId, `typed:${conversationId}`))?.idempotencyKey;
  if (!reference || !Array.isArray(calls)) return null;
  return calls.some(call => { try { const result = JSON.parse(call.output); return result.requiresConfirmation === true && result.confirmationReference === reference; } catch { return false; } }) ? reference : null;
}

const typedTurnApprovals = new Map<
  string,
  { key: string; expiresAt: number }
>();
const typedOrganizations = new Map<string, string>();
export function synchronizeTypedAskVContext(
  session: SessionPayload,
  conversationId: number,
  contextKey: string,
  phrase: string,
): void {
  const organizationKey = organizationKeyFromSession(session);
  const sessionId = askVConfirmationScopeId(conversationId, `typed:${conversationId}`);
  const ownerKey = `${session.userId}:${conversationId}`;
  const previousOrganization = typedOrganizations.get(ownerKey);
  if (previousOrganization && previousOrganization !== organizationKey)
    askvPendingConfirmations.clear(
      session.userId!,
      previousOrganization,
      sessionId,
    );
  typedOrganizations.set(ownerKey, organizationKey);
  const pending = askvPendingConfirmations.peek(
    session.userId!,
    organizationKey,
    sessionId,
  );
  if (
    pending &&
    (pending.contextKey !== contextKey ||
      classifyConfirmation(phrase) === "cancel")
  ) {
    askvPendingConfirmations.clear(session.userId!, organizationKey, sessionId);
  }
}
// Fingerprints are concurrency tokens, not model-authored profile fields. Keep the
// actual authorized read scoped to this actor, company, session and screen. Domain
// save still checks that exact snapshot against current database state.
const typedStaffBaselines = new Map<string, {fingerprint:string;expiresAt:number}>();
type StaffReviewScope={session:SessionPayload;conversationId:number|string;contextKey:string};
function staffBaselineKey(args:StaffReviewScope, input:Record<string,unknown>):string {
 return stableArguments([args.session.userId,organizationKeyFromSession(args.session),args.session.activeMembershipId??null,args.session.sv,args.session.role,args.session.membershipRole??null,args.conversationId,args.contextKey,args.session.role==='admin'?input.vendorId:args.session.vendorId,input.profileId]);
}
function withoutStaffFingerprint(input:Record<string,unknown>){const {expectedFingerprint:_fingerprint,...fields}=input;return fields;}
export function rememberStaffProfileBaseline(args:StaffReviewScope,raw:unknown,output:string):void {
 if(!args.session.userId || !raw || typeof raw!=='object' || Array.isArray(raw))return;
 const input=raw as Record<string,unknown>;
 try {const result=JSON.parse(output);if(result.ok!==true || result.profileId!==input.profileId || !/^[a-f0-9]{64}$/.test(result.fingerprint) || result.vendorId!==(args.session.role==='admin'?input.vendorId:args.session.vendorId))return;
  for(const [key,value] of typedStaffBaselines)if(value.expiresAt<=Date.now())typedStaffBaselines.delete(key);
  const key=staffBaselineKey(args,input);typedStaffBaselines.delete(key);typedStaffBaselines.set(key,{fingerprint:result.fingerprint,expiresAt:Date.now()+300_000});
  while(typedStaffBaselines.size>256)typedStaffBaselines.delete(typedStaffBaselines.keys().next().value!);
 } catch { /* A failed/unstructured read is never a baseline. */ }
}
export function bindStaffProfileBaseline(args:StaffReviewScope,input:Record<string,unknown>,reviewed?:Record<string,unknown>):void {
 if(reviewed && stableArguments(withoutStaffFingerprint(reviewed))===stableArguments(withoutStaffFingerprint(input)))input.expectedFingerprint=reviewed.expectedFingerprint;
 else {const baseline=typedStaffBaselines.get(staffBaselineKey(args,input));if(baseline && baseline.expiresAt>Date.now())input.expectedFingerprint=baseline.fingerprint;}
}
/** Typed requests use the same server-owned confirmation and replay rules as voice. */
export async function runBoundTypedAskVTool(args: {
  name: string;
  input: unknown;
  session: SessionPayload;
  conversationId: number;
  turnId: number;
  contextKey: string;
  phrase: string;
  execute: (input: unknown) => Promise<string>;
}): Promise<string> {
  const tool = findAskVTool(args.name);
  if (!tool?.mutating) {
    const output=await args.execute(args.input);
    if(args.name==='query_staff_profiles')rememberStaffProfileBaseline(args,args.input,output);
    return output;
  }
  if (!args.session.userId)
    return JSON.stringify({ ok: false, error: "Sign in first." });
  const {
    confirmed: _confirmed,
    idempotencyKey: _key,
    voiceSessionId: _session,
    ...input
  } = args.input && typeof args.input === "object" && !Array.isArray(args.input)
    ? (args.input as Record<string, unknown>)
    : {};
  const userId = args.session.userId;
  const organizationKey = organizationKeyFromSession(args.session);
  const sessionId = askVConfirmationScopeId(args.conversationId, `typed:${args.conversationId}`);
  if(args.name==='save_staff_profile') {
    const pending=askvPendingConfirmations.peek(userId,organizationKey,sessionId);
    bindStaffProfileBaseline(args,input,pending?.toolName===args.name && pending.contextKey===args.contextKey ? pending.arguments as Record<string,unknown> : undefined);
  }
  const fingerprint = mutationIdempotencyKey(userId, args.name, input);
  const turnKey = stableArguments([
    userId,
    organizationKey,
    sessionId,
    args.turnId,
    fingerprint,
  ]);
  for (const [key, value] of typedTurnApprovals)
    if (value.expiresAt <= Date.now()) typedTurnApprovals.delete(key);
  synchronizeTypedAskVContext(
    args.session,
    args.conversationId,
    args.contextKey,
    args.phrase,
  );
  if (classifyConfirmation(args.phrase) === "cancel")
    {
      void publishAskVDeviceEvent(args.session, "work_hub.askv.confirmation_changed", args.conversationId, { state: "cancelled" }).catch(() => undefined);
      return JSON.stringify({ ok: false, cancelled: true });
    }
  const pending = askvPendingConfirmations.peek(
    userId,
    organizationKey,
    sessionId,
  );
  const exactPending =
    pending?.toolName === args.name &&
    pending.contextKey === args.contextKey &&
    stableArguments(pending.arguments) === stableArguments(input);
  let key = exactPending
    ? pending.idempotencyKey
    : `typed:${args.turnId}:${fingerprint}`;
  let confirmed = false;
  if (tool.confirmation === "required") {
    const approved = typedTurnApprovals.get(turnKey);
    if (approved) {
      key = approved.key;
      confirmed = true;
    } else if (
      exactPending &&
      askvPendingConfirmations.consume(args.phrase, {
        ...pending,
        arguments: input,
      })
    )
      confirmed = true;
    if (
      !confirmed &&
      isGateMutationTool(args.name) &&
      classifyGateIntent({
        utterance: args.phrase,
        toolName: args.name,
        toolArguments: input,
      })
        .authorization === "submit"
    ) {
      confirmed = true;
    }
    if (!confirmed) {
      askvPendingConfirmations.set({
        userId,
        organizationKey,
        sessionId,
        contextKey: args.contextKey,
        toolName: args.name,
        arguments: input,
        idempotencyKey: key,
      });
      void publishAskVDeviceEvent(args.session, "work_hub.askv.confirmation_changed", args.conversationId, { state: "pending", toolName: args.name, actionFingerprint: fingerprint }).catch(() => undefined);
      return JSON.stringify({
        ok: false,
        requiresConfirmation: true,
        confirmationReference: key,
        expiresInSeconds: 300,
        message: "This exact action is prepared, not executed. Summarize it and ask the user to reply Confirm or Cancel. Stop this turn; do not retry with invented confirmation fields or changed operation IDs.",
        name: args.name,
        arguments: input,
      });
    }
    typedTurnApprovals.set(turnKey, { key, expiresAt: Date.now() + 300_000 });
  }
  const result = await runPersistentAskVMutation(
    { userId, organizationKey, sessionId, key, fingerprint },
    () =>
      args.execute({
        ...input,
        idempotencyKey: key,
        voiceSessionId: sessionId,
        ...(confirmed ? { confirmed: true } : {}),
      }),
  );
  void publishAskVDeviceEvent(args.session, "work_hub.askv.action_changed", args.conversationId, { state: classifyToolResult(result.value, true) === "success" ? "completed" : "needs_review", toolName: args.name, actionFingerprint: fingerprint }).catch(() => undefined);
  return result.value;
}

