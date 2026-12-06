import React, { useState } from "react";
import { Platform, ScrollView, Pressable, Text, TextInput, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Feather } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import DismissibleModal from "@/components/DismissibleModal";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { gateDashboardCardTitle, gateDashboardRowTitle, gateDashboardTitleIcon } from "@/components/gate/gate-dashboard-density";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { mobileOwner } from "@/lib/work-hub-mobile";
import { useCalendarAwayReply } from "./useCalendarAwayReply";

type Owner = NonNullable<ReturnType<typeof mobileOwner>>;
const muted = { color: "#b3b3b3", fontSize: 12, lineHeight: 17 } as const;
const localDate = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace("T", " ");

export default function CalendarAwayRepliesCard({ width, onHeight }: { width: number; onHeight: (height: number) => void }) {
  const { user, activeMembershipId } = useAuth();
  const owner = mobileOwner(user);
  if (!user?.id || !owner) return null;
  return <AwayReplies key={JSON.stringify([user.id, activeMembershipId, owner])}
    actorId={user.id} membershipId={activeMembershipId} owner={owner} width={width} onHeight={onHeight} />;
}

function AwayReplies({ actorId, membershipId, owner, width, onHeight }: {
  actorId: number; membershipId: number | null; owner: Owner; width: number; onHeight: (height: number) => void;
}) {
  const { i18n } = useTranslation();
  const es = i18n.language?.startsWith("es") ?? false;
  const c = (en: string, spanish: string) => es ? spanish : en;
  const { primary } = useColors();
  const state = useCalendarAwayReply(actorId, membershipId, owner, es);
  const title = c("Away replies", "Respuestas durante tu ausencia");
  const status = state.snapshot?.rule?.status;
  return <View testID="native-calendar-away" accessibilityLabel={title}
    onLayout={event => onHeight(Math.ceil(event.nativeEvent.layout.height))}
    style={{ width, borderWidth: 2, borderColor: primary, borderRadius: 14, backgroundColor: "#242426", padding: 16, gap: 12 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Feather name="message-square" size={20} color={primary} style={gateDashboardTitleIcon} />
      <Text accessibilityRole="header" style={gateDashboardCardTitle}>{title}</Text>
    </View>
    <View style={{ gap: 6 }}>
      <Text style={gateDashboardRowTitle}>{c("Your away message", "Tu mensaje de ausencia")}</Text>
      <TextInput accessibilityLabel={c("Your away message", "Tu mensaje de ausencia")} multiline maxLength={500}
        editable={!state.locked} value={state.text} onChangeText={state.setText}
        style={{ minHeight: 82, textAlignVertical: "top", color: "#ececec", borderWidth: 1, borderColor: primary,
          borderRadius: 9, backgroundColor: "#303236", padding: 10, fontSize: 14 }} />
    </View>
    <View style={{ flexDirection: width >= 400 ? "row" : "column", gap: 12 }}>
      <AwayDate label={c("Starts", "Inicio")} value={state.starts} disabled={state.locked} onChange={state.setStarts} />
      <AwayDate label={c("Ends", "Fin")} value={state.ends} disabled={state.locked} onChange={state.setEnds} />
    </View>
    <View>
      <Text style={[gateDashboardRowTitle, { marginBottom: 6 }]}>{c("Conversations", "Conversaciones")}</Text>
      {state.channels.map(channel => <CheckRow key={channel.id} label={channel.name} checked={state.selected.includes(channel.id)}
        disabled={state.locked} onPress={() => state.toggle(channel.id)} />)}
      {state.snapshot && !state.channels.length && <Text style={muted}>{c("No conversations are available for away replies.", "No hay conversaciones disponibles para respuestas de ausencia.")}</Text>}
      {state.truncated && <Text style={muted}>{c("Showing the first 100 conversations.", "Se muestran las primeras 100 conversaciones.")}</Text>}
    </View>
    {state.channels.length > 0 && <CheckRow label={c("Send this reply in the selected conversations.", "Enviar esta respuesta en las conversaciones seleccionadas.")}
      checked={state.approved} disabled={state.locked} onPress={() => state.setApproved(!state.approved)} />}
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
      <ProfileMiniCardButton borderColor={primary} disabled={state.locked || !state.approved || !state.text.trim() || state.selected.length < 1 || state.selected.length > 20}
        onPress={state.save}>{c("Save away reply", "Guardar respuesta")}</ProfileMiniCardButton>
      {status === "active" && <ProfileMiniCardButton borderColor={primary} disabled={state.locked}
        onPress={() => state.changeStatus("pause")}>{c("Pause", "Pausar")}</ProfileMiniCardButton>}
      {status && status !== "revoked" && <ProfileMiniCardButton borderColor={primary} disabled={state.locked}
        onPress={() => state.changeStatus("revoke")}>{c("Turn off", "Desactivar")}</ProfileMiniCardButton>}
      {state.pending ? <ProfileMiniCardButton borderColor={primary} disabled={state.busy} onPress={state.retry}>{c("Check last save", "Comprobar último guardado")}</ProfileMiniCardButton>
        : !state.snapshot && !state.busy ? <ProfileMiniCardButton borderColor={primary} onPress={state.refresh}>{c("Retry", "Reintentar")}</ProfileMiniCardButton> : null}
    </View>
    {status && <Text style={muted}>{status === "active" ? c("Configured", "Configurada") : status === "paused" ? c("Paused", "Pausada") : c("Off", "Desactivada")}</Text>}
    {!!state.notice && <Text accessibilityLiveRegion="polite" style={muted}>{state.notice}</Text>}
  </View>;
}

function CheckRow({ label, checked, disabled, onPress }: { label: string; checked: boolean; disabled: boolean; onPress: () => void }) {
  const { primary } = useColors();
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked, disabled }}
    disabled={disabled} onPress={onPress} style={{ minHeight: 32, flexDirection: "row", gap: 9, alignItems: "center", opacity: disabled ? 0.6 : 1 }}>
    <Feather name={checked ? "check-square" : "square"} size={18} color={primary} />
    <Text style={{ flex: 1, color: "#ececec", fontSize: 14 }}>{label}</Text>
  </Pressable>;
}

function AwayDate({ label, value, disabled, onChange }: { label: string; value: Date; disabled: boolean; onChange: (value: Date) => void }) {
  const { primary } = useColors();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date>();
  const [previewText, setPreviewText] = useState<string>();
  const field = { minHeight: 42, borderWidth: 1, borderColor: primary, borderRadius: 9, paddingHorizontal: 10, backgroundColor: "#303236" } as const;
  return <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
    <Text style={gateDashboardRowTitle}>{label}</Text>
    {Platform.OS === "web" ? <TextInput accessibilityLabel={label} placeholder="YYYY-MM-DD HH:mm" editable={!disabled}
      value={previewText ?? localDate(value)}
      onChangeText={text => {
        setPreviewText(text);
        if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(text)) return;
        const parsed = new Date(text.replace(" ", "T"));
        if (Number.isFinite(parsed.getTime()) && localDate(parsed) === text) onChange(parsed);
      }}
      onBlur={() => setPreviewText(undefined)} style={[field, { color: "#ececec" }]} /> :
      <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
        onPress={() => { setDraft(value); setOpen(true); }} style={[field, { alignItems: "center", flexDirection: "row", justifyContent: "space-between" }]}>
        <Text style={{ color: "#ececec", fontSize: 14 }}>{value.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</Text>
        <Feather name="calendar" size={18} color={primary} />
      </Pressable>}
    {open && draft && <DismissibleModal visible transparent dismissLabel="cancel" onRequestClose={() => setOpen(false)}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 16 }}>
        <Text accessibilityRole="header" style={gateDashboardCardTitle}>{label}</Text>
        <DateTimePicker mode="datetime" display="spinner" themeVariant="dark" value={draft}
          onChange={(_, selected) => { if (selected) setDraft(selected); }} />
        <ProfileMiniCardButton borderColor={primary} onPress={() => { onChange(draft); setOpen(false); }}>Done</ProfileMiniCardButton>
      </ScrollView>
    </DismissibleModal>}
  </View>;
}
