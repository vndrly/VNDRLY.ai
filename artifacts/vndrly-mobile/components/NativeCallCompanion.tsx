import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { nativeWorkHubDeviceIdentity } from "@/hooks/use-work-hub-device-presence";
import WorkHubMiniCardButton from "@/components/work-hub/WorkHubMiniCardButton";
import WorkHubAudioRoom from "@/components/WorkHubAudioRoom";
import WorkHubCallTranscript from "@/components/WorkHubCallTranscript";
import { apiFetch } from "@/lib/api";
import { closeInternalCallAudio } from "@/lib/call-audio-control";
import { startIncomingCallRing, stopIncomingCallRing } from "@/lib/notificationSounds";
import type { WorkHubCall } from "@/lib/notification-destination";

type CallAction = "accept" | "decline" | "end";
type CallCompanion = {
  trackedId: string | null;
  track: (call: WorkHubCall) => void;
  respond: (call: WorkHubCall, action: CallAction) => void;
};
const CallContext = createContext<CallCompanion | null>(null);
type BoundCompanion = { scope: string; value: CallCompanion };

export function useNativeCallCompanion() { return useContext(CallContext); }

export function NativeCallCompanionProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [companion, setCompanion] = useState<BoundCompanion | null>(null);
  const scope = user && (user.vendorId || user.partnerId)
    ? [user.id, user.activeMembershipId, user.vendorId, user.partnerId].join(":") : null;
  // AuthGate owns the root navigator. Never reparent it when authentication or
  // company changes; only the account-bound call controller should remount.
  return <CallContext.Provider value={scope !== null && companion?.scope === scope ? companion.value : null}>
    {children}
    {scope !== null && user && <SignedInCallCompanion key={scope} scope={scope} userId={user.id} publish={setCompanion} />}
  </CallContext.Provider>;
}

function SignedInCallCompanion({ scope, userId, publish }: { scope: string; userId: number; publish: React.Dispatch<React.SetStateAction<BoundCompanion | null>> }) {
  const colors = useColors();
  const safeArea = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const key = useMemo(() => ["native-live-calls", scope], [scope]);
  const [trackedId, setTrackedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [contacts, setContacts] = useState<{ id: number; displayName: string }[]>([]);
  const [addError, setAddError] = useState("");
  const calls = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      if (AppState.currentState && AppState.currentState !== "active") return queryClient.getQueryData<WorkHubCall[]>(key) ?? [];
      return apiFetch<WorkHubCall[]>("/api/work-hub/calls?filter=live", { signal });
    },
    refetchInterval: 2_500,
    retry: false,
  });
  const tracked = calls.data?.find(call => call.id === trackedId);
  const incoming = calls.data?.find(call => call.incoming && call.status === "ringing");
  const outgoingRinging = tracked?.status === "ringing" && !tracked.incoming;
  const ringing = Boolean(incoming) || Boolean(outgoingRinging);
  useEffect(() => {
    if (calls.data === undefined) return;
    if (ringing) startIncomingCallRing();
    else stopIncomingCallRing();
  }, [ringing, calls.data]);
  useEffect(() => () => stopIncomingCallRing(), []);
  const open = tracked ?? incoming;
  const connected = tracked?.status === "active";
  const captionPolicy = useQuery({
    queryKey: ["native-call-transcription", scope, trackedId],
    queryFn: ({ signal }) => apiFetch<{ enabled: boolean }>(`/api/work-hub/calls/${trackedId}/transcription-state`, { signal }),
    enabled: connected,
    refetchInterval: 5_000,
    retry: false,
  });
  const track = useCallback((call: WorkHubCall) => {
    if (call.status !== "active" && call.status !== "ringing") return;
    setTrackedId(call.id);
    queryClient.setQueryData<WorkHubCall[]>(key, rows => [call, ...(rows ?? []).filter(row => row.id !== call.id)]);
  }, [key, queryClient]);
  const response = useMutation({
    mutationFn: async ({ call, action }: { call: WorkHubCall; action: CallAction }) => {
      const identity = action === "accept" ? await nativeWorkHubDeviceIdentity() : null;
      if (action === "accept" && !identity) throw new Error("Audio device is unavailable. Try again.");
      if (action === "end") await closeInternalCallAudio(call.id);
      return apiFetch<{ selectedAudioOwner?: boolean }>(`/api/work-hub/calls/${call.id}/respond`, {
        method: "POST", body: JSON.stringify({ action, ...identity }),
      });
    },
    onMutate: () => stopIncomingCallRing(),
    onSuccess: (result, { call, action }) => {
      if (action === "accept" && result.selectedAudioOwner) track({ ...call, status: "active" });
      else queryClient.setQueryData<WorkHubCall[]>(key, rows => rows?.filter(row => row.id !== call.id));
      if (action === "end") setTrackedId(null);
    },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: key }); },
  });
  const respond = useCallback((call: WorkHubCall, action: CallAction) => response.mutate({ call, action }), [response.mutate]);
  const companion = useMemo(() => ({ trackedId, track, respond }), [trackedId, track, respond]);
  useEffect(() => {
    publish({ scope, value: companion });
    return () => publish(current => current?.scope === scope ? null : current);
  }, [scope, companion, publish]);
  const name = open ? (open.incoming ? open.callerName : open.recipientName) : "";
  const error = response.error;
  const openAdd = () => {
    setAdding(true);
    setAddError("");
    void apiFetch<{ id: number; displayName: string }[]>("/api/work-hub/people?directory=calls")
      .then(rows => setContacts(rows))
      .catch(cause => setAddError(cause instanceof Error ? cause.message : "Contacts could not load."));
  };
  const invite = (recipientUserId: number) => {
    if (!open) return;
    setAddError("");
    void apiFetch(`/api/work-hub/calls/${open.id}/invite`, { method: "POST", body: JSON.stringify({ recipientUserId }) })
      .then(() => setAdding(false))
      .catch(cause => setAddError(cause instanceof Error ? cause.message : "That person could not be added."));
  };
  return (
    <>
      {open && !connected && (
        <View accessibilityLabel={incoming ? "Incoming call" : "Outgoing call"}
          style={{ position: "absolute", right: 12, top: safeArea.top + 52, width: "92%", maxWidth: 420, zIndex: 110, padding: 12, gap: 8, borderRadius: 14, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.card }}>
          <Text accessibilityLiveRegion="polite" style={{ color: colors.text, fontWeight: "700" }}>
            {tracked ? "Calling " + name + "…" : open.guest ? name + " added you to a call" : name + " is calling"}
          </Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {tracked
              ? <WorkHubMiniCardButton color="red" disabled={response.isPending} onPress={() => respond(open, "end")}>End call</WorkHubMiniCardButton>
              : <>
                <WorkHubMiniCardButton color="brand" disabled={response.isPending} onPress={() => respond(open, "accept")}>Accept</WorkHubMiniCardButton>
                <WorkHubMiniCardButton color="red" disabled={response.isPending} onPress={() => respond(open, "decline")}>Decline</WorkHubMiniCardButton>
              </>}
          </View>
          {error && <Text accessibilityRole="alert" style={{ color: colors.destructive }}>{error.message}</Text>}
        </View>
      )}
      {open && connected && (
        <View accessibilityLabel="Active call"
          style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 200, padding: 16, paddingTop: safeArea.top + 16, gap: 12, backgroundColor: "#111" }}>
          <Text accessibilityLiveRegion="polite" style={{ color: "white", fontWeight: "700", fontSize: 22 }}>{name || "On a call"}</Text>
          <View style={{ flex: 1, gap: 8 }}>
            <WorkHubAudioRoom key={open.id} occurrenceId={open.occurrenceId} callId={open.id} autoStartCall onAdd={openAdd} onEndCall={() => respond(open, "end")} />
            {captionPolicy.data?.enabled && <WorkHubCallTranscript key={"captions-" + open.id} callId={open.id} viewerId={userId} live />}
            {captionPolicy.data?.enabled === false && <Text style={{ color: colors.mutedForeground }}>Live captions are unavailable for this call.</Text>}
          </View>
          {adding && <View style={{ maxHeight: 280, gap: 8 }}>
            <ScrollView>
              {contacts.filter(person => person.id !== userId && person.id !== open.callerUserId && person.id !== open.recipientUserId).map(person => (
                <Pressable key={person.id} accessibilityRole="button" onPress={() => invite(person.id)} style={{ minHeight: 44, justifyContent: "center" }}>
                  <Text style={{ color: "white", fontSize: 16 }}>{person.displayName}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable accessibilityRole="button" onPress={() => setAdding(false)} style={{ minHeight: 44, justifyContent: "center" }}>
              <Text style={{ color: colors.primary }}>Close</Text>
            </Pressable>
          </View>}
          {!!addError && <Text accessibilityRole="alert" style={{ color: colors.destructive }}>{addError}</Text>}
          {error && <Text accessibilityRole="alert" style={{ color: colors.destructive }}>{error.message}</Text>}
        </View>
      )}
    </>
  );
}
