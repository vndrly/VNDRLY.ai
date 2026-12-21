import { fetch as expoFetch } from "expo/fetch";
import { Platform } from "react-native";
import { useCallback, useEffect, useRef, useState } from "react";

import { getApiBase } from "@/lib/api";
import { getToken, setToken, setUser } from "@/lib/auth";
import type { AskVClientIntent, AskVClientResult } from "@/lib/askv-client-tools";
import {
  readAssistantErrorMessage,
  readAssistantStreamResponse,
} from "@/lib/assistant-sse";
import * as Location from "expo-location";
import {
  readAskVCurrentLocationForMessage,
} from "@/lib/assistant-location-context";
import { createAssistantClientIntentQueue } from "@/lib/assistant-client-intent-queue";
import { postAssistantClientReceipts, type AssistantClientReceipt } from "@/lib/assistant-client-receipts";
import { getDeviceId } from "@/lib/deviceId";
import { readGateVoiceDraft, notifyGateVoiceSaved, type GateSetupProgressHint, type GateWorkflowOffer } from "@workspace/gate-booth";
import { captureAuthScope, isAuthScopeCurrent, type AuthScope } from "@/lib/auth";
import { readVoicePageContext } from "@workspace/gate-booth";
export type VConnectionSelection = { connectionId: string; scope: "company" | "personal"; personalPermission: boolean; savePersonalContentToCompany: boolean };

export type AssistantFeedbackRating = "helpful" | "unhelpful";

export interface AssistantMessage {
  confirmationReference?: string;
  id: string;
  role: "user" | "assistant";
  content: string;
  pending?: boolean;
  serverId?: number;
  feedbackRating?: AssistantFeedbackRating | null;
  recovery?: { completed: string[]; remaining: string[]; needed: string[]; taskId: string | null };
  providers?: string[];
  toolCalls?: Array<{ name: string; input: unknown; output: string }>;
  gateSetupProgress?: GateSetupProgressHint;
  gateWorkflowOffer?: GateWorkflowOffer;
}

export interface ConversationSummary {
  id: number;
  title: string;
  updatedAt: string;
}

const SESSION_DEAD_CODES = new Set([
  "auth.unauthenticated",
  "auth.not_authenticated",
  "auth.session_invalid",
  "auth.session_expired",
  "auth.session_invalidated",
  "auth.token_invalid",
]);

async function clearAuthIfSessionDead(res: Response, data: { code?: string } | null): Promise<void> {
  if (res.status !== 401 || !data?.code || !SESSION_DEAD_CODES.has(data.code)) return;
  try {
    await setToken(null);
    await setUser(null);
  } catch {
    // best effort
  }
}

async function assistantFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const token = await getToken();
  const headers = new Headers(init.headers as HeadersInit | undefined);
  if (!headers.has("content-type") && init.body) {
    headers.set("content-type", "application/json");
  }
  if (token) headers.set("authorization", `Bearer ${token}`);
  const url = `${getApiBase()}${path}`;
  if (Platform.OS !== "web" && path === "/api/assistant/chat") {
    return expoFetch(url, { ...init, body: init.body ?? undefined, signal: init.signal ?? undefined, headers });
  }
  return fetch(url, { ...init, headers });
}

export interface UseAssistantOptions {
  /** Called when a streamed assistant reply finishes (for TTS). */
  onAssistantReply?: (text: string) => void;
  onConfirmation?: (reference: string, toolName?: string, preparedArguments?: Record<string, unknown>) => void;
  onClientIntent?: (intent: AskVClientIntent) => Promise<AskVClientResult>;
  onMutation?: () => void;
  /** Current native route, normalized for the server's page-aware tool pack. */
  pagePath?: string;
}

export function useAssistant(opts: UseAssistantOptions = {}) {
  const [contextEpoch, setContextEpoch] = useState(0);
  const selectedConnection = useRef<{ value: VConnectionSelection; auth: AuthScope } | null>(null);
  const savedTask = useRef<{ id: string; auth: AuthScope } | null>(null);
  const [selectionRevision, setSelectionRevision] = useState(0);
  const selectSavedTask = useCallback((id: string | null) => { savedTask.current = id && /^[0-9a-f-]{36}$/i.test(id) ? { id, auth: captureAuthScope() } : null; setSelectionRevision(value => value + 1); }, []);
  const selectConnection = useCallback((value: VConnectionSelection | null) => {
    selectedConnection.current = value ? { value, auth: captureAuthScope() } : null;
    setSelectionRevision(value => value + 1);
  }, []);
  const getApplicationContext = useCallback(() => ({
    selectedConnection: selectedConnection.current && isAuthScopeCurrent(selectedConnection.current.auth) ? selectedConnection.current.value : null,
    taskId: savedTask.current && isAuthScopeCurrent(savedTask.current.auth) ? savedTask.current.id : null,
  }), []);
  const onAssistantReplyRef = useRef(opts.onAssistantReply);
  onAssistantReplyRef.current = opts.onAssistantReply;
  const onConfirmationRef = useRef(opts.onConfirmation);
  onConfirmationRef.current = opts.onConfirmation;
  const onClientIntentRef = useRef(opts.onClientIntent);
  onClientIntentRef.current = opts.onClientIntent;
  const onMutationRef = useRef(opts.onMutation); onMutationRef.current = opts.onMutation;
  const pagePathRef = useRef(opts.pagePath ?? "/mobile/askv");
  pagePathRef.current = opts.pagePath ?? "/mobile/askv";
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const hasRestoredRef = useRef(false);
  const restoreVersionRef = useRef(0);
  const streamingRef = useRef(false);
  const sendQueueRef = useRef<Promise<void> | null>(null);
  const conversationIdRef = useRef<number | null>(null);
  const pendingClientReceiptRef = useRef<{ messageId: number; receipts: AssistantClientReceipt[]; auth: AuthScope } | null>(null);

  const restoreConversation = useCallback((id: number, restored: AssistantMessage[], expectedVersion?: number) => {
    // A delayed voice open must not replace a turn submitted while it connected.
    if (expectedVersion !== undefined && expectedVersion !== restoreVersionRef.current) return;
    restoreVersionRef.current += 1;
    hasRestoredRef.current = true;
    conversationIdRef.current = id;
    setConversationId(id);
    setMessages(restored);
  }, []);

  const upsertMessage = useCallback((message: AssistantMessage) => {
    hasRestoredRef.current = true;
    setMessages(previous => {
      const index = previous.findIndex(item => item.id === message.id);
      if (index < 0) return [...previous, message];
      return previous.map((item, i) => i === index ? { ...item, ...message } : item);
    });
  }, []);

  const getConversationId = useCallback(() => conversationIdRef.current, []);
  const getConversationVersion = useCallback(() => streamingRef.current ? -1 : restoreVersionRef.current, []);

  useEffect(() => {
    conversationIdRef.current = conversationId;
  }, [conversationId]);

  const startNew = useCallback(() => {
    setContextEpoch(value => value + 1);
    selectedConnection.current = null;
    savedTask.current = null;
    abortRef.current?.abort();
    abortRef.current = null;
    restoreVersionRef.current += 1;
    hasRestoredRef.current = true;
    conversationIdRef.current = null;
    setConversationId(null);
    setMessages([]);
    setStreaming(false);
    streamingRef.current = false;
    setActiveTool(null);
    setError(null);
  }, []);

  const loadLatest = useCallback(async () => {
    if (hasRestoredRef.current || streamingRef.current) return;
    const myVersion = restoreVersionRef.current;
    try {
      const listRes = await assistantFetch("/api/assistant/conversations");
      if (!listRes.ok || myVersion !== restoreVersionRef.current || streamingRef.current) {
        return;
      }
      const list = (await listRes.json()) as { conversations?: ConversationSummary[] };
      const latest = list.conversations?.[0];
      if (!latest) {
        hasRestoredRef.current = true;
        return;
      }
      const detailRes = await assistantFetch(`/api/assistant/conversations/${latest.id}`);
      if (!detailRes.ok || myVersion !== restoreVersionRef.current || streamingRef.current) {
        return;
      }
      const detail = (await detailRes.json()) as {
        id: number;
        messages: Array<{
          id: number;
          role: "user" | "assistant";
          content: string;
          feedbackRating?: AssistantFeedbackRating | null; confirmationReference?: string;
          gateSetupProgress?: GateSetupProgressHint; gateWorkflowOffer?: GateWorkflowOffer;
          toolCalls?: Array<{ name: string; input: unknown; output: string }>;
        }>;
      };
      if (myVersion !== restoreVersionRef.current || streamingRef.current) return;

      const restored: AssistantMessage[] = detail.messages
        .filter((m) => m.role === "user" || m.content.trim().length > 0)
        .map((m) => ({
          id: `db-${m.id}`,
          serverId: m.id,
          role: m.role,
          content: m.content,
          feedbackRating: m.feedbackRating ?? null, confirmationReference: m.confirmationReference ?? undefined,
          gateSetupProgress: m.gateSetupProgress, gateWorkflowOffer: m.gateWorkflowOffer,
          toolCalls: m.toolCalls?.filter(call => call.name === "query_revenue_summary"),
        }));
      conversationIdRef.current = detail.id;
      setConversationId(detail.id);
      setMessages(restored);
      hasRestoredRef.current = true;
    } catch {
      hasRestoredRef.current = true;
    }
  }, []);

  const clear = useCallback(async () => {
    const id = conversationIdRef.current;
    startNew();
    if (id !== null) {
      try {
        await assistantFetch(`/api/assistant/conversations/${id}`, { method: "DELETE" });
      } catch {
        // best-effort
      }
    }
  }, [startNew]);

  const send = useCallback(
    async (text: string, inputMode: "ios_text" | "ios_voice" = "ios_text", confirmationReference?: string, focusMode = false) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const previousSend = sendQueueRef.current;
      let releaseSend!: () => void;
      const queuedSend = new Promise<void>(resolve => { releaseSend = resolve; });
      sendQueueRef.current = queuedSend;
      if (previousSend) await previousSend;
      const sendScope = captureAuthScope();
      const gateDraftAtSend = /\/gate(?:\/|$)/.test(pagePathRef.current) ? readGateVoiceDraft() : undefined;

      restoreVersionRef.current += 1;
      const sendVersion = restoreVersionRef.current;
      hasRestoredRef.current = true;
      setError(null);

      const userId = `user-${Date.now()}`;
      const assistantId = `asst-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        { id: userId, role: "user", content: trimmed },
        { id: assistantId, role: "assistant", content: "", pending: true },
      ]);
      setStreaming(true);
      streamingRef.current = true;

      const ac = new AbortController();
      abortRef.current = ac;

      try {
        const pendingReceipt = pendingClientReceiptRef.current;
        if (pendingReceipt) {
          if (!isAuthScopeCurrent(pendingReceipt.auth)) pendingClientReceiptRef.current = null;
          else if (await postAssistantClientReceipts(pendingReceipt.messageId, pendingReceipt.receipts, assistantFetch)) {
            if (pendingClientReceiptRef.current === pendingReceipt) pendingClientReceiptRef.current = null;
          }
        }
        if (!isAuthScopeCurrent(sendScope) || ac.signal.aborted) return;
        const postChat = (convId: number | null) =>
          readAskVCurrentLocationForMessage(
            trimmed,
            Location,
            Location.Accuracy.Balanced,
          ).then(async (currentLocation) => {
            const sourceDeviceId = await getDeviceId();
            return assistantFetch("/api/assistant/chat", {
              method: "POST",
              headers: { accept: "text/event-stream" },
              body: JSON.stringify({
                message: trimmed,
                ...(confirmationReference ? { confirmationReference } : {}),
                ...(convId !== null ? { conversationId: convId } : {}),
                deviceContext: { sourceDeviceId },
                ...(savedTask.current && isAuthScopeCurrent(savedTask.current.auth) ? { taskId: savedTask.current.id } : {}),
                ...(selectedConnection.current && isAuthScopeCurrent(selectedConnection.current.auth) ? { selectedConnection: selectedConnection.current.value } : {}),
                pageContext: {
                  page: readVoicePageContext(pagePathRef.current),
                  path: pagePathRef.current,
                  inputMode,
                  ...(focusMode ? { focusMode: true } : {}),
                  ...(/\/gate(?:\/|$)/.test(pagePathRef.current) ? { gateDraft: readGateVoiceDraft() } : {}),
                  ...(currentLocation ? { currentLocation } : {}),
                },
              }),
              signal: ac.signal,
            });
          });

        let res = await postChat(conversationIdRef.current);
        if (ac.signal.aborted || sendVersion !== restoreVersionRef.current) return;
        if (res.status === 404 && conversationIdRef.current !== null) {
          conversationIdRef.current = null;
          setConversationId(null);
          res = await postChat(null);
        }

        const newConvHeader = res.headers.get("X-Conversation-Id");
        if (newConvHeader) {
          const parsedId = Number(newConvHeader);
          if (Number.isFinite(parsedId)) {
            conversationIdRef.current = parsedId;
            setConversationId(parsedId);
          }
        }

        if (!res.ok) {
          let errData: { code?: string; message?: string; error?: string } | null = null;
          try {
            errData = (await res.clone().json()) as typeof errData;
          } catch {
            // ignore
          }
          await clearAuthIfSessionDead(res, errData);
          throw new Error(await readAssistantErrorMessage(res));
        }

        let sawDone = false;
        let serverMessageId: number | undefined;
        let sawError = false;
        let accumulatedContent = "";
        let completedText = "";
        const clientIntents = createAssistantClientIntentQueue<AskVClientResult>();

        const streamResult = await readAssistantStreamResponse(res, ac.signal, (evt) => {
          if (ac.signal.aborted || sendVersion !== restoreVersionRef.current) return;
          if (evt.type === "token") {
            accumulatedContent += evt.delta;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + evt.delta, pending: true }
                  : m,
              ),
            );
          } else if (evt.type === "confirmation") {
            setMessages(previous => previous.map(message => message.id === assistantId ? { ...message, confirmationReference: evt.reference } : message));
            onConfirmationRef.current?.(evt.reference, evt.toolName, evt.arguments);
          } else if (evt.type === "tool") {
            setActiveTool(evt.status === "start" ? evt.name : null);
          } else if (evt.type === "client_intent") {
            clientIntents.enqueue(() => {
              const execute = onClientIntentRef.current;
              return execute ? execute(evt.intent) : Promise.resolve({ ok: false, message: "This device cannot open that workflow." });
            });
          } else if (evt.type === "mutation") {
            if (evt.mutation?.name === "confirm_visitor_check_in" && gateDraftAtSend) notifyGateVoiceSaved(gateDraftAtSend);
            if (evt.mutation?.name === "confirm_visitor_check_out") notifyGateVoiceSaved({ checkoutCompleted: true });
            onMutationRef.current?.();
          } else if (evt.type === "recovery") {
            setMessages(previous => previous.map(message => message.id === assistantId ? { ...message, recovery: evt } : message));
          } else if (evt.type === "provider_usage") {
            setMessages(previous => previous.map(message => message.id === assistantId ? { ...message, providers: [...new Set([...(message.providers ?? []), evt.provider])] } : message));
          } else if (evt.type === "done") {
            sawDone = true;
            serverMessageId = evt.assistantMessageId;
            accumulatedContent = evt.content || accumulatedContent;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      id: evt.assistantMessageId ? `db-${evt.assistantMessageId}` : m.id,
                      serverId: evt.assistantMessageId,
                      content: evt.content || m.content,
                      toolCalls: evt.toolCalls,
                      pending: false,
                    }
                  : m,
              ),
            );
            setActiveTool(null);
            completedText = (evt.content || accumulatedContent).trim();
          } else if (evt.type === "error") {
            sawError = true;
            setError(evt.message);
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, pending: false } : m)),
            );
            setActiveTool(null);
          }
        });

        const clientResults = await clientIntents.results();
        if (ac.signal.aborted || sendVersion !== restoreVersionRef.current) return;
        if (clientResults.length) {
          if (serverMessageId && isAuthScopeCurrent(sendScope)) {
            const pendingReceipt = { messageId: serverMessageId, receipts: clientResults.map(({ ok, message }) => ({ ok, message })), auth: sendScope };
            pendingClientReceiptRef.current = pendingReceipt;
            if (await postAssistantClientReceipts(pendingReceipt.messageId, pendingReceipt.receipts, assistantFetch)) {
              if (pendingClientReceiptRef.current === pendingReceipt) pendingClientReceiptRef.current = null;
            }
          }
          const notices = clientResults.filter(result => !result.ok || result.responseMode !== "silent");
          if (notices.length) {
            completedText = notices.map(result => result.message).join(" ");
            setMessages(previous => previous.map(message => message.id === assistantId || message === previous[previous.length - 1]
              ? { ...message, content: completedText, pending: false } : message));
          }
        }
        if (completedText && sawDone && !sawError) onAssistantReplyRef.current?.(completedText);

        if (!sawDone && !sawError && !streamResult.receivedDone && !streamResult.receivedError) {
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== assistantId) return m;
              if (accumulatedContent.trim().length > 0) {
                return { ...m, pending: false };
              }
              return m;
            }),
          );
          if (accumulatedContent.trim().length === 0) {
            setError("askv.errorGeneric");
          }
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        const message = err instanceof Error ? err.message : "";
        setError(message && !message.startsWith("HTTP ") ? message : "askv.errorGeneric");
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, pending: false } : m)),
        );
      } finally {
        releaseSend();
        if (sendQueueRef.current === queuedSend) sendQueueRef.current = null;
        if (abortRef.current !== ac) return;
        setStreaming(false);
        streamingRef.current = false;
        setActiveTool(null);
        abortRef.current = null;
      }
    },
    [],
  );

  useEffect(() => () => abortRef.current?.abort(), []);

  // React Native does not provide the browser EventSource API consistently.
  // While Ask V is mounted, poll only the active canonical conversation and
  // never overwrite an in-flight local turn. The composer draft lives outside
  // this hook, so refreshing messages cannot erase unsent text.
  useEffect(() => {
    if (conversationId === null) return;
    let stopped = false;
    const refresh = async () => {
      if (streamingRef.current) return;
      const activeId = conversationIdRef.current;
      if (activeId === null) return;
      const myVersion = restoreVersionRef.current;
      try {
        const response = await assistantFetch(`/api/assistant/conversations/${activeId}`);
        if (!response.ok || stopped || streamingRef.current || myVersion !== restoreVersionRef.current) return;
        const detail = await response.json() as { id: number; messages: Array<{ id: number; role: "user" | "assistant"; content: string; confirmationReference?: string | null; feedbackRating?: AssistantFeedbackRating | null; gateSetupProgress?: GateSetupProgressHint; gateWorkflowOffer?: GateWorkflowOffer }> };
        if (stopped || streamingRef.current || myVersion !== restoreVersionRef.current || detail.id !== conversationIdRef.current) return;
        setMessages(detail.messages.filter(message => message.role === "user" || message.content.trim()).map(message => ({
          id: `db-${message.id}`,
          serverId: message.id,
          role: message.role,
          content: message.content,
          feedbackRating: message.feedbackRating ?? null, confirmationReference: message.confirmationReference ?? undefined,
          gateSetupProgress: message.gateSetupProgress, gateWorkflowOffer: message.gateWorkflowOffer,
        })));
      } catch {
        // Keep the local conversation intact while the other device is offline.
      }
    };
    const timer = setInterval(() => { void refresh(); }, 2500);
    void refresh();
    return () => { stopped = true; clearInterval(timer); };
  }, [conversationId]);

  const submitFeedback = useCallback(
    async (messageId: number, rating: AssistantFeedbackRating): Promise<boolean> => {
      try {
        const res = await assistantFetch(`/api/assistant/messages/${messageId}/feedback`, {
          method: "POST",
          body: JSON.stringify({ rating }),
        });
        if (!res.ok) return false;
        setMessages((prev) =>
          prev.map((m) =>
            m.serverId === messageId ? { ...m, feedbackRating: rating } : m,
          ),
        );
        return true;
      } catch {
        return false;
      }
    },
    [],
  );

  return {
    // Free the composer at once: a request stalled before it reached the network ignores the abort.
    stopGeneration: () => { abortRef.current?.abort(); setStreaming(false); streamingRef.current = false; setActiveTool(null); },
    conversationId,
    messages,
    streaming,
    activeTool,
    error,
    send,
    clear,
    startNew,
    loadLatest,
    submitFeedback,
    getConversationId,
    getConversationVersion,
    restoreConversation,
    upsertMessage,
    selectConnection,
    selectSavedTask,
    getApplicationContext, selectionRevision,
    contextEpoch,
  };
}
