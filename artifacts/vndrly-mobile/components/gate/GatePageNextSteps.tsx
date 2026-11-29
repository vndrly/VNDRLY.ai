import { ModalPressable as Pressable } from "@/components/ModalDraft";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import { useBrand } from "@/hooks/use-brand";
import { useGateHeaderActions } from "./GateHeaderActions";
import { useGateCopy } from "./GateChrome";

/** `prompt` is what V receives, so check-in/out choices reach her specialized Gate check-in behaviour. */
export type GatePageWorkflow = { id: string; title: string; prompt: string };

/** The header's Next Steps button opens this page's askV workflow helpers from the top edge. */
export default function GatePageNextSteps({ workflows }: { workflows: GatePageWorkflow[] }) {
  const header = useGateHeaderActions();
  return header ? <NextStepsPanel header={header} workflows={workflows} /> : null;
}

function NextStepsPanel({ header, workflows }: { header: NonNullable<ReturnType<typeof useGateHeaderActions>>; workflows: GatePageWorkflow[] }) {
  const voice = useAskVVoiceSession();
  const brand = useBrand();
  const c = useGateCopy();
  const [open, setOpen] = useState(false);
  const { register, update } = header;
  const count = workflows.length;
  const focused = useRef(false);
  useFocusEffect(useCallback(() => {
    if (!register) return;
    focused.current = true;
    const unregister = register(mode => { if (mode !== "askv") setOpen(value => !value); });
    return () => { focused.current = false; setOpen(false); unregister(); };
  }, [register]));
  useEffect(() => {
    if (focused.current) update?.({ enabled: count > 0, count, open });
  }, [update, count, open]);
  if (!open || !count) return null;
  const engage = (workflow: GatePageWorkflow) => {
    setOpen(false);
    if (voice.asleep) voice.setPaused(false);
    if (voice.muted) { voice.setMuted(false); void voice.startConversation(); }
    void voice.assistant.send(workflow.prompt, "ios_text", undefined, true);
  };
  return <View testID="gate-page-next-steps" style={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 50, backgroundColor: "#242426", borderBottomWidth: 1, borderBottomColor: brand.primary, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 }}>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <Text accessibilityRole="header" style={{ color: "#f5f5f5", fontSize: 15, fontWeight: "700" }}>{c("Next Steps", "Próximos pasos")}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={c("Close Next Steps", "Cerrar próximos pasos")} onPress={() => setOpen(false)} style={{ minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" }}>
        <Feather name="x" size={20} color={brand.primary} />
      </Pressable>
    </View>
    <Text style={{ color: "#b3b3b3", fontSize: 13, marginBottom: 4 }}>{c("Workflows with askV on this page.", "Flujos con askV en esta página.")}</Text>
    {workflows.map(workflow => <Pressable key={workflow.id} accessibilityRole="button" testID={`gate-next-step-${workflow.id}`} onPress={() => engage(workflow)}
      style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1, borderTopColor: "#3a3a3a" }}>
      <Text style={{ flex: 1, color: "#ececec", fontSize: 14, fontWeight: "600" }}>{workflow.title}</Text>
      <Feather name="arrow-right" size={18} color={brand.primary} />
    </Pressable>)}
  </View>;
}
