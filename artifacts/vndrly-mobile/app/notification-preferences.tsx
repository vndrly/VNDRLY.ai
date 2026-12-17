import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import { pageSideInset } from "@/lib/screen-insets";
import { useBrand } from "@/hooks/use-brand";
import {} from "react-native";
import ProfileNotificationDateField from "@/components/ProfileNotificationDateField";
import {usePathname} from "expo-router";
import MeetingDateTimeField from "@/components/MeetingDateTimeField";
import { Redirect, Stack } from "expo-router";
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
} from "react-native";

import AmberButton from "@/components/AmberButton";
import PortalPageHeader from "@/components/PortalPageHeader";
import WorkHubAwaySettings from "@/components/work-hub/WorkHubAwaySettings";
import EmployeeDialogContent from "@/components/EmployeeDialogContent";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope, isAuthScopeCurrent, subscribeToken, subscribeUser } from "@/lib/auth";

type SharedPrefs = {
  pushEnabled: boolean;
  dndStartHour: number | null;
  dndEndHour: number | null;
};
type GatePrefs = SharedPrefs & {
  mode: "gate";
  scheduleEnabled: boolean;
  gateCrewEnabled: boolean;
  messagesEnabled: boolean;
  handoffsEnabled: boolean;
  tasksEnabled: boolean;
  complianceEnabled: boolean;
  alertsEnabled: boolean;
  alertsEmailEnabled: boolean;
  alertsSmsEnabled: boolean;
  alertsSmsAvailable: boolean;
};
type OfficePrefs = SharedPrefs & {
  mode?: "office";
  ticketsEnabled: boolean;
  hotlistEnabled: boolean;
  complianceEnabled: boolean;
  crewEnabled: boolean;
  systemEnabled: boolean;
  workHubMessagesEnabled?: boolean;
  // Task #50 — comments thread fan-out. The mobile app shows a single
  // toggle per channel-group: `commentsEnabled` covers in-app + push for
  // both @mention and reply notifications, the mention-email and
  // reply-digest-email toggles cover their respective email paths.
  commentsEnabled: boolean;
  commentMentionEmailEnabled: boolean;
  commentReplyEmailEnabled: boolean;
};
type DndSchedule = { startDay: string; endDay: string; allDay: boolean; startTime: string; endTime: string; startsAt: string; endsAt: string };
type Prefs = (GatePrefs | OfficePrefs) & { dndImmediate?: boolean; dndSchedule?: DndSchedule | null };
type SwitchKey = Exclude<keyof GatePrefs | keyof OfficePrefs, "mode" | "dndStartHour" | "dndEndHour" | "alertsSmsAvailable">;
const GATE_ROWS = [
  ["scheduleEnabled", "schedule"], ["gateCrewEnabled", "gate_crew"],
  ["messagesEnabled", "messages"], ["handoffsEnabled", "handoffs"],
  ["tasksEnabled", "tasks"], ["complianceEnabled", "compliance"], ["alertsEnabled", "alerts"],
] as const;
const OFFICE_SWITCHES = [
  "ticketsEnabled", "hotlistEnabled", "complianceEnabled", "crewEnabled", "systemEnabled",
  "commentsEnabled", "commentMentionEmailEnabled", "commentReplyEmailEnabled",
] as const;
function parsePreferences(value: unknown): Prefs {
  if (!value || typeof value !== "object") throw new Error("Invalid preferences response");
  const row = value as Record<string, unknown>;
  const keys = row.mode === "gate" ? GATE_ROWS.map(([key]) => key) : OFFICE_SWITCHES;
  if ((row.mode != null && row.mode !== "gate" && row.mode !== "office") ||
    (row.workHubMessagesEnabled != null && typeof row.workHubMessagesEnabled !== "boolean") ||
    [...keys, "pushEnabled"].some((key) => typeof row[key] !== "boolean") ||
    [row.dndStartHour, row.dndEndHour].some((hour) => hour !== null &&
      (typeof hour !== "number" || !Number.isInteger(hour) || hour < 0 || hour > 23))) {
    throw new Error("Invalid preferences response");
  }
  return row.mode === "gate" ? { ...row, alertsEmailEnabled: row.alertsEmailEnabled !== false,
    alertsSmsEnabled: row.alertsSmsEnabled === true, alertsSmsAvailable: row.alertsSmsAvailable === true } as GatePrefs : { ...row, workHubMessagesEnabled: row.workHubMessagesEnabled !== false } as OfficePrefs;
}
function subscribeAuth(listener: () => void) {
  const user = subscribeUser(listener);
  const token = subscribeToken(listener);
  return () => { user(); token(); };
}
const authGeneration = () => captureAuthScope().generation;

export default function NotificationPreferencesScreen() {
  return <Redirect href="/work-hub/profile?section=notifications" />;
}

export function NotificationPreferences({ inline = false, onSaved, panelHeader }: { inline?: boolean; onSaved?:()=>void; panelHeader?:React.ReactNode }) {
  const generation = useSyncExternalStore(subscribeAuth, authGeneration);
  // Remount on account/role changes so the old account's draft is never rendered.
  return <NotificationPreferencesForm key={generation} inline={inline} onSaved={onSaved} panelHeader={panelHeader} />;
}

function NotificationPreferencesForm({ inline, onSaved, panelHeader }: { inline: boolean; onSaved?:()=>void; panelHeader?:React.ReactNode }) {
  const scope = useRef(captureAuthScope()).current;
  const {width}=useWindowDimensions(),pathname=usePathname();
  const brand = useBrand();
  const colors = useColors();
  const { t, i18n } = useTranslation();
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [schedule, setSchedule] = useState({ startDay: "", endDay: "", allDay: true, startTime: "09:00", endTime: "17:00" });
  const [changingDnd, setChangingDnd] = useState(false);
  const es = i18n?.language?.startsWith("es");
  const dndTitle = es ? "No molestar / Vacaciones" : "Do Not Disturb / Vacation";
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const [awayOpen, setAwayOpen] = useState(false);
  const [retry, setRetry] = useState(0);
  const requestController = useRef<AbortController | null>(null);
  const savingRef = useRef(false);
  const smsChanged = useRef(false);
  const gateMode = prefs?.mode === "gate";
  const ROWS = useMemo<{ key: SwitchKey; label: string; desc: string }[]>(
    () => [
      ...(gateMode ? GATE_ROWS.map(([key, category]) => ({
        key, label: t(`notifications.categories.${category}`), desc: t(`notifications.gateDescriptions.${category}`),
      })) : [
      { key: "ticketsEnabled", label: t("notifications.rows.tickets"), desc: t("notifications.rows.ticketsDesc") },
      { key: "hotlistEnabled", label: t("notifications.rows.hotlist"), desc: t("notifications.rows.hotlistDesc") },
      { key: "complianceEnabled", label: t("notifications.rows.compliance"), desc: t("notifications.rows.complianceDesc") },
      { key: "crewEnabled", label: t("notifications.rows.crew"), desc: t("notifications.rows.crewDesc") },
      { key: "systemEnabled", label: t("notifications.rows.system"), desc: t("notifications.rows.systemDesc") },
      // Task #50 — comments fan-out toggles. Three rows because the
      // user wants independent control over (a) in-app/push for the
      // category, (b) instant @mention emails, and (c) the every-few-
      // minutes reply digest email.
      { key: "commentsEnabled", label: t("notifications.rows.comments"), desc: t("notifications.rows.commentsDesc") },
      { key: "commentMentionEmailEnabled", label: t("notifications.rows.commentMentionEmail"), desc: t("notifications.rows.commentMentionEmailDesc") },
      { key: "commentReplyEmailEnabled", label: t("notifications.rows.commentReplyEmail"), desc: t("notifications.rows.commentReplyEmailDesc") },
      { key: "workHubMessagesEnabled", label: i18n?.language?.startsWith("es") ? "Mensajes de Work Hub" : "Work Hub messages", desc: i18n?.language?.startsWith("es") ? "Avisos y sonido de mensajes con notificaciones permitidas. El dispositivo controla el sonido en segundo plano." : "Message notices and sound when notifications are permitted. Your device controls background sound." },
      ] satisfies { key: SwitchKey; label: string; desc: string }[]),
      ...(gateMode ? [
        { key: "alertsEmailEnabled" as const, label: t("notifications.alertChannels.email"), desc: t("notifications.alertChannels.emailDesc") },
        { key: "alertsSmsEnabled" as const, label: t("notifications.alertChannels.sms"), desc: t("notifications.alertChannels.smsDisclosure") },
      ] : []),
      { key: "pushEnabled", label: t("notifications.rows.push"), desc: t("notifications.rows.pushDesc") },
    ],
    [t, gateMode, i18n?.language],
  );

  useEffect(() => {
    const controller = new AbortController();
    requestController.current = controller;
    setLoadError(false);
    (async () => {
      try {
        const p = parsePreferences(await apiFetch<unknown>("/api/notifications/preferences", { signal: controller.signal }, scope));
        if (p.dndSchedule && !controller.signal.aborted && isAuthScopeCurrent(scope)) {
          setSchedule(p.dndSchedule);

        }
        if (!controller.signal.aborted && isAuthScopeCurrent(scope)) setPrefs(p);
      } catch {
        if (!controller.signal.aborted && isAuthScopeCurrent(scope)) setLoadError(true);
      }
    })();
    return () => { controller.abort(); requestController.current?.abort(); };
  }, [retry, scope]);

  const update = (patch: Partial<SharedPrefs & Record<SwitchKey, boolean>>) => {
    if (!prefs || savingRef.current || changingDnd || !isAuthScopeCurrent(scope)) return;
    if ("alertsSmsEnabled" in patch) smsChanged.current = true;
    setPrefs({ ...prefs, ...patch });
    setSaveError("");
    setSaved(false);
  };

  const save = async () => {
    if (!prefs || savingRef.current || changingDnd || !isAuthScopeCurrent(scope)) return;
    const controller = new AbortController();
    requestController.current = controller;
    const valid = () => !controller.signal.aborted && isAuthScopeCurrent(scope);
    savingRef.current = true;
    setSaving(true);
    setSaveError("");
    // Only submit the fields shown in this mode; never round-trip hidden office settings.
    const body = Object.fromEntries(ROWS.filter(({ key }) => key !== "alertsSmsEnabled" || smsChanged.current)
      .map(({ key }) => [key, (prefs as unknown as Record<SwitchKey, boolean>)[key]]));
    try {
      let dndSchedule: DndSchedule | null = null;
      if (inline && (schedule.startDay || schedule.endDay)) {
        const startsAt = new Date(schedule.startDay + "T" + (schedule.allDay ? "00:00" : schedule.startTime));
        const endsAt = new Date(schedule.endDay + "T" + (schedule.allDay ? "00:00" : schedule.endTime));
        if (schedule.allDay) endsAt.setDate(endsAt.getDate() + 1);
        if (!(startsAt.getTime() < endsAt.getTime())) throw new Error("Choose a valid start and end for Do Not Disturb.");
        dndSchedule = { ...schedule, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() };
      }
      const next = parsePreferences(await apiFetch<unknown>("/api/notifications/preferences", {
        method: "PATCH",
        body: JSON.stringify({ ...body, dndStartHour: prefs.dndStartHour, dndEndHour: prefs.dndEndHour, ...(inline && (dndSchedule || prefs.dndSchedule) ? { dndSchedule, dndStartHour: null, dndEndHour: null } : {}) }),
        signal: controller.signal,
      }, scope));
      if (valid()) { setPrefs(next); smsChanged.current = false; setSaved(true); onSaved?.(); }
    } catch (cause) {
      if (valid()) setSaveError(cause instanceof Error ? cause.message : (es ? "No se pudieron guardar las preferencias." : "Could not save preferences."));
    } finally {
      if (valid()) { savingRef.current = false; setSaving(false); }
    }
  };

  async function setImmediateDnd(enabled: boolean) {
    if(saving || changingDnd) return;
    setSaved(false);
    setChangingDnd(true);
    setSaveError("");
    try {
      const next = parsePreferences(await apiFetch("/api/notifications/preferences", {
        method: "PATCH",
        body: JSON.stringify({ dndImmediate: enabled }),
      }, scope));
      if (isAuthScopeCurrent(scope)) setPrefs(current => current && { ...current, dndImmediate: next.dndImmediate });
    } catch (cause) {
      if (isAuthScopeCurrent(scope)) setSaveError(cause instanceof Error ? cause.message : "Could not save.");
    } finally {
      if (isAuthScopeCurrent(scope)) setChangingDnd(false);
    }
  }

  const header = inline ? null : (<>
    <Stack.Screen options={{ headerShown: false }} />
    <PortalPageHeader title={t("notifications.preferencesTitle")} testIdPrefix="notification-preferences" />
  </>);
  if (!prefs && !(inline&&/^\/work-hub\/profile\/?$/.test(pathname))) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, justifyContent: "center" }]}>
        {header}
        <Text accessibilityRole={loadError ? "alert" : "text"} style={{color:colors.text}}>{loadError ? (es ? "No se pudieron cargar las preferencias." : "Could not load preferences.") : (es ? "Cargando…" : "Loading…")}</Text>
        {loadError && <ProfileMiniCardButton inHeader borderColor={brand.primary} onPress={()=>setRetry(value=>value+1)}>{es ? "Reintentar" : "Retry"}</ProfileMiniCardButton>}
      </View>
    );
  }

  if(inline){
    const displayPrefs:Prefs=prefs??{pushEnabled:false,dndStartHour:null,dndEndHour:null,ticketsEnabled:false,hotlistEnabled:false,complianceEnabled:false,crewEnabled:false,systemEnabled:false,commentsEnabled:false,commentMentionEmailEnabled:false,commentReplyEmailEnabled:false,workHubMessagesEnabled:true};
    const busy=saving||changingDnd||!prefs||loadError, immediateProfile=/^\/work-hub\/profile\/?$/.test(pathname);
    const toggle=(label:string,value:boolean,onChange:(value:boolean)=>void,disabled=busy)=><Pressable accessibilityRole="switch" aria-checked={value} accessibilityLabel={label} accessibilityState={{checked:value,disabled}} disabled={disabled} onPress={()=>onChange(!value)} style={{width:36,height:20,padding:2,borderRadius:999,backgroundColor:value?brand.primary:'#64676c',opacity:disabled?0.5:1,alignItems:value?'flex-end':'flex-start'}}><View style={{width:16,height:16,borderRadius:8,backgroundColor:'#fff'}}/></Pressable>;
    const field=(key:'startDay'|'endDay'|'startTime'|'endTime',label:string,mode:'date'|'time')=><View style={{flex:1,minWidth:0}}><ProfileNotificationDateField label={label} mode={mode} value={schedule[key]} disabled={busy} onChange={value=>{setSchedule(current=>({...current,[key]:value}));setSaved(false);}}/></View>;
    return <View style={{gap:24}}><View style={{borderWidth:1,borderColor:brand.primary,borderRadius:12,overflow:'hidden',backgroundColor:'#242426',...(panelHeader?{padding:12,gap:8}:{})}}>{panelHeader}{ROWS.map((r,idx)=><View key={r.key} style={{flexDirection:'row',alignItems:'center',gap:12,padding:14,...(idx?{borderTopWidth:1,borderTopColor:'#ffffff1a'}:{})}}><View style={{flex:1,minWidth:0}}><Text style={{fontFamily:'Inter_600SemiBold',fontSize:14,color:'#ececec'}}>{r.label}</Text><Text style={{fontFamily:'Inter_400Regular',fontSize:12,lineHeight:16,marginTop:4,color:colors.mutedForeground}}>{r.desc}</Text>{r.key==='alertsSmsEnabled'&&displayPrefs.mode==='gate'&&!displayPrefs.alertsSmsAvailable&&<Text style={{fontSize:12,color:colors.mutedForeground}}>{t('notifications.alertChannels.phoneRequired')}</Text>}</View>{toggle(r.label,Boolean((displayPrefs as unknown as Record<SwitchKey,boolean>)[r.key]),value=>update({[r.key]:value}),busy||(r.key==='alertsSmsEnabled'&&displayPrefs.mode==='gate'&&!displayPrefs.alertsSmsAvailable&&!displayPrefs.alertsSmsEnabled))}</View>)}</View>
    <View testID="profile-dnd" style={{padding:12,gap:10,borderWidth:1,borderColor:brand.primary,borderRadius:12,backgroundColor:'#242426'}}><View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12}}><Text style={{fontFamily:'Inter_600SemiBold',fontSize:14,lineHeight:20,color:'#ececec'}}>{dndTitle}</Text>{toggle(dndTitle,Boolean(displayPrefs.dndImmediate),setImmediateDnd)}</View><View style={{flexDirection:'row',alignItems:'center',gap:12}}><Text style={{flex:1,minWidth:0,fontFamily:'Inter_400Regular',fontSize:12,lineHeight:16,color:colors.mutedForeground}}>{es?'Silencia las notificaciones push durante el período seleccionado.':'Mute push notifications during the selected dates and times.'}</Text><View style={{flexDirection:'row',alignItems:'center',gap:8}}><Text style={{fontFamily:'Inter_400Regular',fontSize:13,color:'#ececec'}}>{es?'Todo el día':'All day'}</Text>{toggle(es?'Todo el día':'All day',schedule.allDay,allDay=>{setSchedule(current=>({...current,allDay}));setSaved(false);})}</View></View><View style={{flexDirection:width<640?'column':'row',gap:12}}>{field('startDay',es?'Día de inicio':'Start day','date')}{field('endDay',es?'Día de fin':'End day','date')}</View>{!schedule.allDay&&<View style={{flexDirection:width<640?'column':'row',gap:12}}>{field('startTime',es?'Hora de inicio':'Start time','time')}{field('endTime',es?'Hora de fin':'End time','time')}</View>}{!immediateProfile&&!!saveError&&<Text accessibilityRole="alert" style={{color:'#ececec'}}>{saveError}</Text>}{!immediateProfile&&saved&&<Text accessibilityLiveRegion="polite" style={{color:'#ececec'}}>{es?'Preferencias guardadas.':'Preferences saved.'}</Text>}<View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:12}}><ProfileMiniCardButton inHeader borderColor={brand.primary} onPress={()=>setAwayOpen(true)}>{es?'Respuestas durante tu ausencia':'Away replies'}</ProfileMiniCardButton><ProfileMiniCardButton inHeader borderColor={brand.primary} onPress={save} disabled={busy}>{es?'Guardar preferencias':'Save preferences'}</ProfileMiniCardButton></View></View><EmployeeDialogContent visible={awayOpen} title={es?'Respuestas durante tu ausencia':'Away replies'} description={es?'Elige cuándo y dónde usar tu respuesta de ausencia.':'Choose when and where to use your away reply.'} onClose={()=>setAwayOpen(false)}><WorkHubAwaySettings inline/></EmployeeDialogContent></View>;
  }
  if(!prefs)return null;
  const notificationList = (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: inline ? colors.primary : colors.border }]}>
          {ROWS.map((r, idx) => (
            <View
              key={r.key}
              style={[
                styles.row,
                idx < ROWS.length - 1 ? { borderBottomColor: colors.border, borderBottomWidth: 1 } : null,
              ]}
            >
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[styles.rowLabel, { color: colors.foreground }]}>{r.label}</Text>
                <Text style={[styles.rowDesc, { color: colors.mutedForeground }]}>{r.desc}</Text>
                {r.key === "alertsSmsEnabled" && prefs.mode === "gate" && !prefs.alertsSmsAvailable &&
                  <Text style={[styles.rowDesc, { color: colors.mutedForeground }]}>{t("notifications.alertChannels.phoneRequired")}</Text>}
              </View>
              <Switch
                accessibilityLabel={r.label}
                accessibilityHint={r.desc}
                disabled={saving || changingDnd || (r.key === "alertsSmsEnabled" && prefs.mode === "gate" && !prefs.alertsSmsAvailable && !prefs.alertsSmsEnabled)}
                value={(prefs as unknown as Record<SwitchKey, boolean>)[r.key]}
                onValueChange={(v) => update({ [r.key]: v })}
              />
            </View>
          ))}
        </View>
  );
  const settings = (<>


        {!inline && <>
        <Text style={[styles.sectionTitle, { color: colors.foreground }]}>{t("notifications.dnd")}</Text>
        <Text style={[styles.sectionDesc, { color: colors.mutedForeground }]}>
          {t("notifications.dndDesc")}
        </Text>
        </>}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: inline ? colors.primary : colors.border, padding: 14 }]}>
          {inline && <>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>{dndTitle}</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Switch accessibilityLabel={dndTitle}
                  value={Boolean(prefs.dndImmediate)} disabled={saving || changingDnd} onValueChange={setImmediateDnd} trackColor={{ false: "#6b7280", true: brand.primary }} ios_backgroundColor="#6b7280" />
              </View>
            </View>
            <Text style={[styles.sectionDesc, { color: colors.mutedForeground }]}>
              {es ? "Silencia las notificaciones push durante el período seleccionado." : "Mute push notifications during the selected dates and times."}
            </Text>
          </>}
          {inline ? <>
            <View style={{ flexDirection: "row", gap: 12 }}>
              <MeetingDateTimeField mode="date" label={es ? "Día de inicio" : "Start day"} value={schedule.startDay}
                onChange={(startDay) => setSchedule((value) => ({ ...value, startDay }))} />
              <MeetingDateTimeField mode="date" label={es ? "Día de fin" : "End day"} value={schedule.endDay}
                onChange={(endDay) => setSchedule((value) => ({ ...value, endDay }))} />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 8 }}>
              <Text style={{ color: colors.foreground }}>{es ? "Todo el día" : "All day"}</Text>
              <Switch accessibilityLabel={es ? "Todo el día" : "All day"} value={schedule.allDay}
                onValueChange={(allDay) => setSchedule((value) => ({ ...value, allDay }))}
                trackColor={{ false: "#6b7280", true: brand.primary }} ios_backgroundColor="#6b7280" />
            </View>
            {!schedule.allDay && <View style={{ flexDirection: "row", gap: 12 }}>
              <MeetingDateTimeField mode="time" label={es ? "Hora de inicio" : "Start time"} value={schedule.startTime}
                onChange={(startTime) => setSchedule((value) => ({ ...value, startTime }))} />
              <MeetingDateTimeField mode="time" label={es ? "Hora de fin" : "End time"} value={schedule.endTime}
                onChange={(endTime) => setSchedule((value) => ({ ...value, endTime }))} />
            </View>}
          </> : (
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ flex: 1 }}>
                            <Text style={[styles.rowDesc, { color: colors.mutedForeground }]}>{t("notifications.dndStart")}</Text>
              <TextInput
                accessibilityLabel={t("notifications.dndStart")}
                editable={!saving && !changingDnd}
                value={prefs.dndStartHour == null ? "" : String(prefs.dndStartHour)}
                onChangeText={(v) =>
                  update({ dndStartHour: v === "" ? null : Math.max(0, Math.min(23, parseInt(v) || 0)) })
                }
                keyboardType="number-pad"
                style={[styles.input, { color: colors.foreground, borderColor: colors.border }]}
              />
            </View>
            <View style={{ flex: 1 }}>
                            <Text style={[styles.rowDesc, { color: colors.mutedForeground }]}>{t("notifications.dndEnd")}</Text>
              <TextInput
                accessibilityLabel={t("notifications.dndEnd")}
                editable={!saving && !changingDnd}
                value={prefs.dndEndHour == null ? "" : String(prefs.dndEndHour)}
                onChangeText={(v) =>
                  update({ dndEndHour: v === "" ? null : Math.max(0, Math.min(23, parseInt(v) || 0)) })
                }
                keyboardType="number-pad"
                style={[styles.input, { color: colors.foreground, borderColor: colors.border }]}
              />
            </View>
          </View>
          )}
          {inline && <>
            {saveError && <Text accessibilityRole="alert" style={{color:colors.text}}>{saveError}</Text>}
            {saved && <Text accessibilityLiveRegion="polite" style={{color:colors.text}}>{es ? "Preferencias guardadas." : "Preferences saved."}</Text>}
            <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", justifyContent: "space-between", gap: 8, marginTop: 8 }} testID="notification-preferences-save-row">
              <ProfileMiniCardButton inHeader borderColor={brand.primary} onPress={()=>setAwayOpen(true)}>{es ? "Respuestas durante tu ausencia" : "Away replies"}</ProfileMiniCardButton>
              <ProfileMiniCardButton inHeader borderColor={brand.primary} onPress={save} disabled={saving || changingDnd}>{t("notifications.save")}</ProfileMiniCardButton>
            </View>
            <EmployeeDialogContent visible={awayOpen} title={es ? "Respuestas durante tu ausencia" : "Away replies"} description={es ? "Elige cuándo y dónde usar tu respuesta de ausencia." : "Choose when and where to use your away reply."} onClose={()=>setAwayOpen(false)}><WorkHubAwaySettings inline showSetup /></EmployeeDialogContent>
          </>}
        </View>

        {!inline && <>
        
        <View style={styles.saveRow} testID="notification-preferences-save-row">
          <AmberButton
            onPress={save}
            disabled={saving}
            style={styles.saveBtn}
            textStyle={styles.saveText}
          >
            {t("notifications.save")}
          </AmberButton>
        </View>
        <WorkHubAwaySettings />
        </>}
    </>
  );
  if (inline) return <>
    {notificationList}
    {settings}
  </>;
  return (
    <View style={styles.container}>
      {header}
      <ScrollView contentContainerStyle={{ padding: 16, paddingHorizontal: pageSideInset(16) }}>{notificationList}{settings}</ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  card: { borderWidth: 1, borderRadius: 12, marginBottom: 16 },
  row: { flexDirection: "row", alignItems: "center", padding: 14 },
  rowLabel: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
  rowDesc: { fontFamily: "Inter_400Regular", fontSize: 12, marginTop: 2 },
  sectionTitle: { fontFamily: "Inter_600SemiBold", fontSize: 14, marginBottom: 4, marginTop: 4 },
  sectionDesc: { fontFamily: "Inter_400Regular", fontSize: 12, marginBottom: 8 },
  input: { borderWidth: 1, borderRadius: 8, padding: 10, marginTop: 4, fontFamily: "Inter_400Regular" },
  saveRow: { alignItems: "flex-end", marginTop: 8 },
  saveBtn: { alignSelf: "flex-end", minWidth: 180 },
  saveText: { fontFamily: "Inter_600SemiBold", fontSize: 14 },
});

