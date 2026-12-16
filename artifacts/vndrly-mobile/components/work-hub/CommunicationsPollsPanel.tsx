import React, { useState } from "react";
import { Text, View } from "react-native";
import { type UseQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { ModalTextInput as TextInput } from "@/components/ModalDraft";
import { useColors } from "@/hooks/useColors";
import FormCampaignProgress from "./FormCampaignProgress";
import FormCampaignResponse from "./FormCampaignResponse";
import { type CommunicationsPoll } from "./NativeWorkHubCommunications";
import { WorkspaceRow } from "./WorkspacePanel";
import { useAuth } from "@/hooks/use-auth";
import { useCommsSeen } from "@/lib/comms-seen";

export default function CommunicationsPollsPanel({ polls, search, onSearch }: { polls: UseQueryResult<CommunicationsPoll[]>; search: string; onSearch: (value: string) => void }) {
  const { i18n } = useTranslation();
  const { user } = useAuth();
  const seen = useCommsSeen(`${user?.id}:${user?.activeMembershipId}`, "polls");
  const { primary } = useColors();
  const [selectedId, setSelectedId] = useState<string>();
  const [results, setResults] = useState(false);
  const spanish = i18n.language.startsWith("es");
  const c = (en: string, es: string) => spanish ? es : en;
  const selected = polls.data?.find(poll => poll.campaignId === selectedId);
  const query = search.trim().toLowerCase();
  const list = (polls.data ?? []).filter(poll => poll.title.toLowerCase().includes(query))
    .sort((a, b) => Number(b.state.status === "published") - Number(a.state.status === "published"));
  const detail = (poll: CommunicationsPoll) => `${poll.kind === "acknowledgement" ? c("Policy", "Política") : c("Poll", "Encuesta")} · ${poll.completed ? c("Response saved", "Respuesta guardada") : poll.state.status === "published" ? c("Active", "Activa") : c("Inactive", "Inactiva")}`;
  return <View testID="communications-polls-panel" style={{ gap: 12, padding: 8, paddingBottom: 16, borderTopWidth: 1, borderTopColor: "#3a3a3a" }}>
    <Text accessibilityRole="header" style={{ color: "#ececec", fontSize: 17, fontWeight: "700" }}>{selected?.title ?? c("Saved polls and policies", "Encuestas y políticas guardadas")}</Text>
    {selected ? <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      <ProfileMiniCardButton inHeader borderColor={primary} onPress={() => {
        setSelectedId(undefined);
        void polls.refetch();
      }}>{c("Back to polls", "Volver a encuestas")}</ProfileMiniCardButton>
      {selected.instanceId && selected.canManage && <ProfileMiniCardButton inHeader borderColor={primary} onPress={() => setResults(value => !value)}>
        {results ? c("My response", "Mi respuesta") : c("Progress", "Progreso")}
      </ProfileMiniCardButton>}
      </View>
      {results && selected.canManage ? <FormCampaignProgress campaignId={selected.campaignId} />
        : selected.instanceId ? <FormCampaignResponse instanceId={selected.instanceId} />
        : <Text style={{ color: "#b3b3b3" }}>{detail(selected)}</Text>}
    </> : <>
      <TextInput accessibilityLabel={c("Search polls and policies", "Buscar encuestas y políticas")}
        placeholder={c("Search polls and policies", "Buscar encuestas y políticas")} placeholderTextColor="#b3b3b3" value={search} onChangeText={onSearch}
        style={{ borderWidth: 2, borderColor: primary, borderRadius: 8, color: "#ececec", paddingHorizontal: 12, minHeight: 40 }} />
      {list.map(poll => <WorkspaceRow key={poll.campaignId} icon="check-square" label={poll.title} detail={detail(poll)} onPress={() => {
        setResults(!poll.instanceId && poll.canManage);
        setSelectedId(poll.campaignId);
        seen.markSeen(poll.campaignId);
      }} />)}
      {polls.isError && <ProfileMiniCardButton inHeader borderColor={primary} onPress={() => void polls.refetch()}>{c("Could not load polls. Retry", "No se pudieron cargar las encuestas. Reintentar")}</ProfileMiniCardButton>}
      {!list.length && !polls.isError && <Text accessibilityLiveRegion="polite" style={{ color: "#b3b3b3" }}>
        {polls.isFetching ? c("Loading polls…", "Cargando encuestas…") : c("No saved polls or policies in this view.", "No hay encuestas ni políticas en esta vista.")}
      </Text>}
    </>}
  </View>;
}
