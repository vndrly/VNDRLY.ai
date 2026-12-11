import React, { lazy, Suspense, useState } from "react";
import { Feather } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import DismissibleModal from "@/components/DismissibleModal";
import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";

const NewConversation = lazy(() => import("./NewConversation"));
const FormCampaignEditor = lazy(() => import("./FormCampaignEditor"));

const sections = [
  ["polls", "check-square", "Polls", "Encuestas"],
  ["channels", "hash", "Channels", "Canales"],
  ["chat", "message-square", "Chats", "Chats"],
  ["calls", "phone-incoming", "Calls", "Llamadas"],
  ["meetings", "calendar", "Meetings", "Reuniones"],
  ["notifications", "bell", "Notifications", "Notificaciones"],
  ["connected", "mail", "Emails", "Correos"],
  ["attention", "alert-circle", "Needs Attention", "Requiere atención"],
] as const;

type Icon = React.ComponentProps<typeof Feather>["name"];
type Creation = "poll" | "channel" | "chat";
const iconButton = { width: 36, height: 40, alignItems: "center", justifyContent: "center" } as const;

export default function CommunicationsDrawer({ open, onHome, fullscreen, onFullscreen, search, onSearch }: {
  open: (href: string) => void;
  onHome: () => void;
  fullscreen: boolean;
  onFullscreen: () => void;
  search: string;
  onSearch: (value: string) => void;
}) {
  const { i18n } = useTranslation();
  const { primary } = useColors();
  const { user, activeMembership } = useAuth();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(true);
  const [searching, setSearching] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<Creation>();
  const c = (en: string, es: string) => i18n.language.startsWith("es") ? es : en;
  const openSection = (view: string) => open(`/work-hub/chat?view=${view}`);
  const clearSearch = () => { setSearching(false); onSearch(""); };
  const closeForm = () => setForm(undefined);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["work-hub"] });
  const canCreateChannel = user?.role === "admin" || activeMembership?.role === "admin"
    || user?.vendorRole === "office" || user?.vendorRole === "both";

  function tool(icon: Icon, label: string, onPress: () => void, openState?: boolean) {
    return <Pressable key={icon} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={openState === undefined ? undefined : { expanded: openState }} onPress={onPress} style={iconButton}>
      <Feather name={icon} size={20} color={primary} />
    </Pressable>;
  }

  return <View testID="communications-drawer" style={{ paddingBottom: 8, gap: 8 }}>
    <View style={[{ flexDirection: "row", alignItems: "center", minHeight: 40, gap: 4 },
      fullscreen && { marginHorizontal: -16, paddingHorizontal: 16, borderBottomWidth: 2, borderBottomColor: primary }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={expanded ? c("Collapse conversation controls", "Contraer controles") : c("Expand conversation controls", "Expandir controles")}
        accessibilityState={{ expanded }} onPress={() => { setExpanded(!expanded); if (expanded) { clearSearch(); setCreating(false); } }}
        style={{ ...iconButton, height: 36, borderRadius: 18, backgroundColor: primary }}>
        <Feather name="layers" size={20} color="#fff" />
      </Pressable>
      {expanded ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1, minWidth: 0 }} keyboardShouldPersistTaps="handled">
        <View accessibilityRole="toolbar" accessibilityLabel={c("Conversation controls drawer", "Controles de conversación")} style={{ flexDirection: "row", gap: 4 }}>
          {tool("home", c("Home", "Inicio"), () => { clearSearch(); setCreating(false); onHome(); })}
          {sections.map(([view, icon, en, es]) => tool(icon, c(en, es), () => { clearSearch(); setCreating(false); openSection(view); }))}
          {tool("plus", c("Create new", "Crear nuevo"), () => { clearSearch(); setCreating(!creating); }, creating)}
          {tool("search", searching ? c("Hide conversation search", "Ocultar búsqueda") : c("Show conversation search", "Mostrar búsqueda"), () => {
            setCreating(false);
            if (searching) clearSearch();
            else setSearching(true);
          }, searching)}
        </View>
      </ScrollView> : <View style={{ flex: 1 }} />}
      <Pressable accessibilityRole="button" accessibilityLabel={fullscreen ? c("Exit full screen", "Salir de pantalla completa") : c("Expand Communications to full screen", "Ampliar Comunicaciones a pantalla completa")}
        accessibilityState={{ selected: fullscreen }} onPress={onFullscreen} style={iconButton}>
        <Feather name={fullscreen ? "minimize-2" : "maximize-2"} size={20} color="#b3b3b3" />
      </Pressable>
    </View>
    {searching && <TextInput accessibilityLabel={c("Find conversations", "Buscar conversaciones")} placeholder={c("Find a conversation", "Buscar una conversación")}
      placeholderTextColor="#b3b3b3" value={search} onChangeText={onSearch} autoFocus
      style={{ borderWidth: 1, borderColor: primary, borderRadius: 8, color: "#ececec", paddingHorizontal: 12, minHeight: 40 }} />}
    {creating && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      <ProfileMiniCardButton inHeader borderColor={primary} onPress={() => setForm("poll")}>{c("Poll", "Encuesta")}</ProfileMiniCardButton>
      <ProfileMiniCardButton inHeader borderColor={primary} disabled={!canCreateChannel} onPress={() => setForm("channel")}>{c("Channel", "Canal")}</ProfileMiniCardButton>
      <ProfileMiniCardButton inHeader borderColor={primary} onPress={() => setForm("chat")}>Chat</ProfileMiniCardButton>
      <ProfileMiniCardButton inHeader borderColor={primary} onPress={() => openSection("calls")}>{c("Call", "Llamada")}</ProfileMiniCardButton>
    </View>}
    {form && <Suspense fallback={<Text accessibilityLiveRegion="polite" style={{ color: "#b3b3b3" }}>{c("Loading…", "Cargando…")}</Text>}>
      {form === "poll" ? <FormCampaignEditor visible initialKind="poll" onClose={closeForm} onSaved={refresh} /> :
        <DismissibleModal visible animationType="fade" onRequestClose={closeForm} dismissLabel="close">
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16 }}>
            <NewConversation kind={form} onCancel={closeForm} onCreated={id => {
              closeForm();
              refresh();
              open(`/work-hub/chat?view=${form === "channel" ? "channels" : "chat"}&channel=${encodeURIComponent(id)}`);
            }} />
          </ScrollView>
        </DismissibleModal>}
    </Suspense>}
  </View>;
}
