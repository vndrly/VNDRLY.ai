import AskVPttButton from "@/components/AskVPttButton";
import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import React, { useEffect, useState } from "react";
import { plainGateError, readGateVoiceDraft, subscribeGateVoiceDraft } from "@workspace/gate-booth";
import { Linking, Pressable as WindowPressable, Text, View } from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import { useBrand } from "@/hooks/use-brand";
import { useGateCopy } from "./GateChrome";
import { askVWindowClosed, closeAskVWindow, subscribeAskVWindow } from "./askv-window";

/** Compact native readback shared by every workspace page; Gate keeps its check-in controls. */
export default function GateAskVStatus({ hidden = false, gatePage = true, pagePath = "", topInset = 0, onCollapse, fullscreenDrawer = false, hidePtt = false }: { hidden?: boolean; gatePage?: boolean; pagePath?: string; topInset?: number; onCollapse?: () => void; fullscreenDrawer?: boolean; hidePtt?: boolean }) {
  const voice = useAskVVoiceSession(), brand = useBrand(), c = useGateCopy(), { t, i18n } = useTranslation();
  const active = !voice.muted && ["connecting", "greeting", "listening", "thinking", "speaking"].includes(voice.state);
  const message = [...voice.assistant.messages].reverse().find(item => item.role === "assistant");
  const [closed, setClosed] = useState(askVWindowClosed);
  useEffect(() => subscribeAskVWindow(() => setClosed(askVWindowClosed())), []);
  const [details, setDetails] = useState("");
  const [request, setRequest] = useState("");
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<string | null>(null);
  const last = voice.assistant.messages.at(-1);
  const thinking = c("V is sending your request", "V está enviando tu solicitud");
  // Why V is not available, in plain words: her own reason when she gave one.
  const errorText = !voice.error ? "" : i18n.exists(voice.error) ? t(voice.error) : plainGateError(voice.error, gatePage ? c("V could not connect. Your Gate form is still available. Tap AskV to retry.", "V no pudo conectarse. El formulario sigue disponible. Toca AskV para reintentar.") : c("V could not connect. Tap AskV to retry.", "V no pudo conectarse. Toca AskV para reintentar."));
  const shiftNote = voice.shiftNoteDraft;
  const close = () => {
    closeAskVWindow();
    setClosed(true);
    onCollapse?.();
  };
  const openAskV = () => router.push((pagePath.includes("/work-hub") ? "/work-hub/askv" : "/(tabs)/askv") as never);
  const [gateDraft, setGateDraft] = useState(readGateVoiceDraft);
  useEffect(() => subscribeGateVoiceDraft(() => queueMicrotask(() => setGateDraft(readGateVoiceDraft()))), []);
  const checkout = gateDraft?.checkoutReview as { firstName?: string; lastName?: string; company?: string; plateState?: string; vehiclePlate?: string } | undefined;
  const review = checkout ? { key: "checkout", firstName: checkout.firstName ?? "", lastName: checkout.lastName ?? "", company: checkout.company ?? "", plateState: checkout.plateState ?? "", vehiclePlate: checkout.vehiclePlate ?? "", ready: true, missing: [] } : voice.checkInReview;
  // Away from the Gate page the entry belongs to the operator's own watch; name that gate.
  const watchForm = gateDraft?.watchForm === true;
  const watchGate = watchForm && typeof gateDraft?.gateStationName === "string" ? gateDraft.gateStationName : "";
  const notSaved = voice.checkInError ?? "";
  const sendFocused = async () => {
    const text = request.trim();
    if (!text || sending || voice.assistant.streaming) return;
    setSending(true);
    try {
      if (shiftNote) await voice.sendShiftNoteText(text);
      else await voice.assistant.send(text, "ios_text", undefined, true);
      setRequest("");
    } finally { setSending(false); }
  };
  const closeButton = <View style={{ flexDirection: "row", gap: 8, marginLeft: "auto", alignSelf: "flex-end", justifyContent: "flex-end" }}><WindowPressable accessibilityRole="button" accessibilityLabel={c("More", "Más")} onPress={openAskV} style={{ height: 32, minHeight:32, justifyContent: "center" }}><Text style={{ color: brand.primary, fontFamily:"Inter_400Regular",fontSize:12,fontWeight:"400" }}>{c("More", "Más")}</Text></WindowPressable><WindowPressable accessibilityRole="button" accessibilityLabel={c("Close", "Cerrar")} testID="askv-window-close" onPress={close} style={{ height: 32, minHeight:32, justifyContent: "center", flexShrink: 0 }}><Text style={{ color: brand.primary, fontFamily:"Inter_400Regular",fontSize:12,fontWeight:"400" }}>{c("Close", "Cerrar")}</Text></WindowPressable></View>;
  if (hidden || closed) return null;
  // The entry shows once "check in" was said, before any detail is in it; an untouched Gate form shows nothing.
  const entryOpen = review && (checkout || voice.paused || notSaved || gateDraft?.silentCheckIn === true || [review.firstName, review.lastName, review.company, review.plateState, review.vehiclePlate].some(value => value.trim()));

  if (!voice.asleep && review && entryOpen && (!fullscreenDrawer || active || !!notSaved)) {
    const lines = [
      [review.firstName, review.lastName].filter(Boolean).join(" "),
      review.company,
      [review.plateState, review.vehiclePlate].filter(Boolean).join(" "),
    ].filter(Boolean);
    // What V said about the last attempt, or what a save now would be flagged for. Only a gate that is not chosen holds a save.
    const needed = { firstName: c("first name", "nombre"), lastName: c("last name", "apellido"), company: c("company", "empresa"), vehiclePlate: c("tag", "placa"), plateState: c("state", "estado") };
    const missing = (review.missing ?? []).flatMap(field => field === "gate" ? [] : [needed[field]]);
    const status = voice.checkInSaving ? c("Saving…", "Guardando…") : voice.checkInError || [
      (review.missing ?? []).some(field => field === "gate") ? c("Gate not chosen.", "Acceso no elegido.") : "",
      missing.length ? c("Missing: ", "Falta: ") + missing.join(", ") + "." : "",
    ].filter(Boolean).join(" ");
    const where = watchGate ? c(` at ${watchGate}`, ` en ${watchGate}`) : "";
    return (
      <><View testID="gate-askv-check-in" style={{ backgroundColor: "#242426", paddingHorizontal: 8, paddingTop: topInset + 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: brand.primary, gap: 4 }}>
        {!fullscreenDrawer && !hidePtt && <AskVPttButton logo layout="spread" />}
        <Text style={{ color: "#f5f5f5", fontSize: 14, fontWeight: "600" }}>{checkout ? c(`Check out${where}:`, `Registrar salida${where}:`) : c(`Check in${where}:`, `Registrar entrada${where}:`)}</Text>
        <View accessibilityLiveRegion="polite" style={{ gap: 2 }}>
          {lines.map((line, index) => <Text key={index} style={{ color: "#f5f5f5", fontSize: 14 }}>{line}</Text>)}
          {status ? <Text testID="gate-askv-check-in-status" style={{ color: "#f5f5f5", fontSize: 14 }}>{status}</Text> : null}
        </View>
        {voice.recording && review.ready && <Text accessibilityLiveRegion="polite" style={{color:brand.primary,fontFamily:"Inter_400Regular",fontSize:12}}>{c("Listening for confirmation…", "Escuchando confirmación…")}</Text>}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            disabled={voice.checkInSaving}
            onPress={() => checkout ? void voice.assistant.send("Confirm", "ios_text", watchForm ? undefined : message?.confirmationReference, true) : void voice.confirmCheckIn(review.key)}
            style={{ height: 32, minHeight:32, justifyContent: "center", opacity: voice.checkInSaving ? 0.5 : 1 }}
          >
            <Text style={{ color: brand.primary, fontFamily:"Inter_400Regular",fontSize:12,fontWeight:"400" }}>{c("Confirm?", "¿Confirmar?")}</Text>
          </Pressable>
          {closeButton}
        </View>
      </View></>
    );
  }


  const confirm = !shiftNote && last === message && message?.confirmationReference && !message.pending && !voice.assistant.streaming && submitted !== message.confirmationReference;
  const submit = async () => {
    if (!confirm || submitting || !message?.confirmationReference) return;
    setSubmitting(true);
    setSubmitted(message.confirmationReference);
    try {
      if (details.trim()) {
        await voice.assistant.send((gatePage ? c("Update this pending crossing with these additional details: ", "Actualiza este cruce pendiente con estos detalles: ") : c("Update this pending request with these additional details: ", "Actualiza esta solicitud pendiente con estos detalles: ")) + details.trim(), "ios_text", undefined, true);
        setDetails("");
      } else await voice.assistant.send(c("Confirmed", "Confirmado"), "ios_text", message.confirmationReference, true);
    } finally { setSubmitting(false); }
  };
  const composer = !confirm && <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 }}>
    <TextInput accessibilityLabel={c("Ask V on this page", "Preguntar a V en esta página")} placeholder={c("Ask V…", "Pregunta a V…")} placeholderTextColor="#b8b8b8" value={request} onChangeText={setRequest} onSubmitEditing={() => void sendFocused()} returnKeyType="send" editable={!sending} style={{ flex: 1, minWidth: 0, minHeight: 40, color: "#f5f5f5", borderWidth: 1, borderColor: brand.primary, borderRadius: 8, paddingHorizontal: 10 }} />
    <Pressable accessibilityRole="button" accessibilityLabel={c("Send to V", "Enviar a V")} disabled={!request.trim() || sending || voice.assistant.streaming} onPress={() => void sendFocused()} style={{ minHeight: 40, justifyContent: "center", paddingHorizontal: 8, opacity: !request.trim() || sending || voice.assistant.streaming ? 0.5 : 1 }}><Text style={{ color: brand.primary, fontFamily:"Inter_400Regular",fontSize:12,fontWeight:"400" }}>{c("Send", "Enviar")}</Text></Pressable>
  </View>;
  const listening = voice.recording ? c("V is listening", "V está escuchando") : "";
  const dialogueText = [
        voice.finishingUtterance || voice.state === "thinking" ? thinking : "",
        "",
        shiftNote ? (voice.error || `Shift note: ${shiftNote.text || "What should the note say?"}${shiftNote.status === "ready" ? " Confirm?" : shiftNote.status === "submitting" ? " Saving…" : shiftNote.status === "collecting" ? "" : " Preparing…"}`) : notSaved || errorText || message?.content || "",
      ].filter(Boolean).join("\n");
  const listeningText = listening ? <Text pointerEvents="none" accessibilityLiveRegion="polite" numberOfLines={1} style={{ color: "#f5f5f5", fontSize: 14, lineHeight: 20, flexShrink: 1 }}>{listening}</Text> : null;
  if (hidePtt && !dialogueText && !confirm && !listening && voice.error !== "askv.microphoneDenied") return null;
  return <><View testID="gate-askv-status" style={{ backgroundColor: "#242426", paddingHorizontal: 12, paddingTop: topInset + 8, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: brand.primary }}>
    {!fullscreenDrawer && !hidePtt && <AskVPttButton logo layout="spread" />}
    {!!dialogueText && <Text testID="askv-compact-dialogue" numberOfLines={4} accessibilityLiveRegion="polite" style={{ color: "#f5f5f5", fontSize: 14, lineHeight: 20 }}>{dialogueText}</Text>}

    {confirm && <View style={{ gap: 6 }}>
      {fullscreenDrawer && <TextInput accessibilityLabel={c("Any other details?", "¿Otros detalles?")} placeholder={c("Any other details? (optional)", "¿Otros detalles? (opcional)")} placeholderTextColor="#b8b8b8" value={details} onChangeText={setDetails} style={{ color: "#f5f5f5", borderWidth: 1, borderColor: brand.primary, borderRadius: 8, minHeight: 44, paddingHorizontal: 10 }} />}
      <Pressable accessibilityRole="button" disabled={submitting} onPress={() => void submit()} style={{ height: 32, minHeight:32, justifyContent: "center", alignSelf: "flex-end" }}><Text style={{ color: brand.primary, fontFamily:"Inter_400Regular",fontSize:12,fontWeight:"400" }}>{details.trim() ? c("Review details", "Revisar detalles") : c("Submit", "Enviar")}</Text></Pressable>
    </View>}
    {fullscreenDrawer && composer}
    {voice.error === "askv.microphoneDenied" && <Pressable accessibilityRole="button" testID="gate-askv-open-settings" onPress={() => void Linking.openSettings()} style={{ height: 32, minHeight:32, justifyContent: "center", alignSelf: "flex-start" }}><Text style={{ color: brand.primary, textDecorationLine: "underline" }}>{c("Open Settings", "Abrir Ajustes")}</Text></Pressable>}
    {(listening || !!dialogueText) && <View style={{ flexDirection: "row", alignItems: "center" }}>{listeningText}{!!dialogueText && closeButton}</View>}
  </View></>;
}
