import GateFormNotice from "./GateFormNotice";
import { gateDashboardCardTitle } from "./gate-dashboard-density";
import { Feather } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { fleetInstantToWallTime, fleetWallTimeToInstant } from "@workspace/api-zod";
import GateHistoryCalendar from "@/components/GateHistoryCalendar";
import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import SphereBackButton from "@/components/SphereBackButton";
import { useAskVSection } from "@/lib/askv-page-surface";

const CENTRAL = "America/Chicago";
const clockFormat = new Intl.DateTimeFormat("en-US", { timeZone: CENTRAL, month: "2-digit", day: "2-digit", year: "2-digit", hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true });
export const formatGateMapTime = (instant: string | number) => `${clockFormat.format(new Date(instant))} CT`;

/** The website Gate Map's Live / Day of / clock / refresh row, in Central Time like the website. */
export default function GateMapTimeControlNative({ instant, onChange, liveConnected, onRefresh, refreshing, es, primary, showMapTitle = false, hideRefresh = false }: {
  instant: string | null; onChange: (instant: string | null) => void; liveConnected: boolean;
  onRefresh: () => void; refreshing: boolean; es: boolean; primary: string; showMapTitle?: boolean; hideRefresh?:boolean;
}) {
  const c = (en: string, spanish: string) => (es ? spanish : en);
  const [now, setNow] = useState(Date.now);
  const [open, setOpen] = useState(false), [day, setDay] = useState(""), [time, setTime] = useState("");
  const [error, setError] = useState(""), [candidates, setCandidates] = useState<string[]>([]);
  useEffect(() => {
    if (instant) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [instant]);
  const openPicker = () => {
    const wall = fleetInstantToWallTime(instant ?? new Date(Math.floor(Date.now() / 1000) * 1000).toISOString(), CENTRAL) ?? "";
    setDay(wall.slice(0, 10)); setTime(wall.slice(11, 19) || "12:00"); setError(""); setCandidates([]); setOpen(value => !value);
  };
  /** Returns the problem shown under the picker, or "" once the map moves to that time. */
  const apply = (wall = `${day}T${time}`) => {
    setCandidates([]); setError("");
    const parsed = fleetWallTimeToInstant(wall, CENTRAL);
    const fail = (message: string) => { setError(message); return message; };
    if (parsed.status === "resolved") {
      if (Date.parse(parsed.instant) > Date.now()) return fail(c("Choose a time that has already happened.", "Elija una hora que ya haya pasado."));
      onChange(parsed.instant); setOpen(false); return "";
    }
    if (parsed.status === "ambiguous") { setCandidates(parsed.candidates); return c("This time occurs twice. Choose which one.", "Esta hora ocurre dos veces. Elija una."); }
    return fail(parsed.status === "nonexistent"
      ? c("This Central time does not exist because of the daylight saving change.", "Esta hora no existe debido al cambio de horario de verano.")
      : c("Choose a valid date and time.", "Seleccione una fecha y hora válidas."));
  };
  const reset = () => { setNow(Date.now()); onChange(null); setError(""); setCandidates([]); setOpen(false); };
  const candidateLabel = (value: string) => new Date(value).toLocaleTimeString("en-US", { timeZone: CENTRAL, timeZoneName: "short", hour12: true });
  useAskVSection(() => ({
    id: "map-time", title: "Map time", lines: [
      instant ? `Showing the map as of ${formatGateMapTime(instant)}` : `Live${liveConnected ? "" : " (not connected)"} · the clock shows the current Central Time`,
      ...(open ? [`Day of picker open: ${day} ${time} Central Time`] : []),
      ...(candidates.length ? [`That time occurs twice: ${candidates.map(candidateLabel).join(" or ")}`] : []),
      ...(error ? [error] : []),
    ], controls: [
      { id: "live", label: "Live", kind: "button", value: instant ? "off" : "on", run: () => { reset(); return true; } },
      { id: "day-of", label: "Day of picker", kind: "toggle", value: open ? "on" : "off", run: value => { if ((value === "on") !== open || value === undefined) openPicker(); return true; } },
      { id: "view-time", label: "View the map at a Central Time (YYYY-MM-DDTHH:mm)", kind: "text", run: value => {
        if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value.trim())) return "Send the Central Time as YYYY-MM-DDTHH:mm.";
        const [nextDay, nextTime] = value.trim().split("T");
        setDay(nextDay); setTime(nextTime); setOpen(true);
        return apply(value.trim()) || true;
      } },
      { id: "choose-time", label: "Choose which repeated time", kind: "choice", options: candidates.map(candidateLabel), disabled: !candidates.length,
        run: value => { const chosen = candidates.find(row => candidateLabel(row) === value); if (chosen) { onChange(chosen); setOpen(false); } return true; } },
      { id: "reset-time", label: "Reset", kind: "button", disabled: !instant && !open, run: () => { reset(); return true; } },
      { id: "refresh-map", label: "Refresh", kind: "button", run: () => { onRefresh(); return true; } },
    ],
  }));
  const live = !instant && liveConnected;
  const link = (label: string, onPress: () => void, children: React.ReactNode, pressed: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: pressed }} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: 5, minHeight: 32, paddingHorizontal: 2 }}>
      {children}
      <Text style={{ color: pressed ? primary : "#ececec", fontSize: 12, fontWeight: pressed ? "600" : "400" }}>{label}</Text>
    </Pressable>
  );
  return (
    <View accessibilityLabel={c("Coverage time controls", "Controles de hora de cobertura")} style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", flexWrap: "nowrap", alignItems: "center", gap: showMapTitle ? 6 : 8, paddingHorizontal: showMapTitle || hideRefresh ? 0 : 8 }}>
        {showMapTitle&&<><Feather name="eye" size={20} color={primary}/><Text accessibilityRole="header" style={gateDashboardCardTitle}>{c("Map","Mapa")}</Text></>}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{flex:1,minWidth:0}} contentContainerStyle={{flexDirection:"row",alignItems:"center",gap:8}}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={c("Live", "En vivo")} accessibilityState={{ selected: !instant }} onPress={reset}
            style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 26, minWidth: 64, paddingHorizontal: 10, borderRadius: 999, backgroundColor: !instant ? "rgba(34,197,94,0.28)" : "rgba(255,255,255,.055)" }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: live ? "#22c55e" : "#ececec", opacity: live ? 1 : 0.4 }} />
            <Text style={{ color: !instant ? "#22c55e" : "#ececec", fontSize: 12, fontWeight: !instant ? "600" : "400" }}>{c("Live", "En vivo")}</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {link(c("Day of", "Día de"), openPicker, <Feather name="calendar" size={14} color={instant ? primary : "#ececec"} />, !!instant)}
          {instant && (
            <Pressable accessibilityRole="button" accessibilityLabel={c("RESET", "RESTABLECER")} onPress={reset} style={{ minHeight: 32, justifyContent: "center" }}>
              <Feather name="rotate-ccw" size={14} color="#ececec" />
            </Pressable>
          )}
          <Text accessibilityLabel={c("Coverage clock", "Reloj de cobertura")} style={{ color: "#ececec", fontSize: 12, fontWeight: "500", fontVariant: ["tabular-nums"] }}>{formatGateMapTime(instant ?? now)}</Text>
          </View>
        </ScrollView>
          {!hideRefresh && <SphereBackButton
            size={33}
            appearance="askv"
            accessibilityLabel={c("Refresh", "Actualizar")}
            style={{marginLeft:"auto",flexShrink:0}}
            overlay={<Feather name="refresh-cw" size={16.5} color="#fff" />}
            onPress={onRefresh}
          />}
      </View>
      {open && (
        <View style={{ gap: 8, padding: 10, borderWidth: 1, borderColor: primary, borderRadius: 8, backgroundColor: "#303236" }}>
          <Text style={{ color: "#ececec", fontSize: 13 }}>{c("Date and time (Central Time)", "Fecha y hora (hora central)")}</Text>
          <GateHistoryCalendar value={day} onChange={setDay} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <TextInput accessibilityLabel={c("Time (Central Time)", "Hora (hora central)")} placeholder="HH:mm" placeholderTextColor="#8a8a8a" value={time} onChangeText={setTime}
              style={{ width: 110, minHeight: 36, borderWidth: 1, borderColor: primary, borderRadius: 8, paddingHorizontal: 10, color: "#ececec" }} />
            <Pressable accessibilityRole="button" accessibilityLabel={c("View this time", "Ver esta hora")} onPress={() => apply()} style={{ minHeight: 36, paddingHorizontal: 12, justifyContent: "center", borderRadius: 18, borderWidth: 1.5, borderColor: primary }}>
              <Text style={{ color: primary, fontSize: 13, fontWeight: "700" }}>{c("View", "Ver")}</Text>
            </Pressable>
          </View>
          <Text style={{ color: "#b3b3b3", fontSize: 11 }}>America/Chicago · {c("Central Time, including daylight saving.", "Hora central, con horario de verano.")}</Text>
          {!!candidates.length && (
            <View style={{ gap: 4 }}>
              <Text style={{ color: "#ececec", fontSize: 12 }}>{c("This time occurs twice. Choose which one.", "Esta hora ocurre dos veces. Elija una.")}</Text>
              {candidates.map(value => (
                <Pressable key={value} accessibilityRole="button" onPress={() => { onChange(value); setOpen(false); }} style={{ minHeight: 32, justifyContent: "center" }}>
                  <Text style={{ color: primary, fontSize: 12 }}>{new Date(value).toLocaleTimeString("en-US", { timeZone: CENTRAL, timeZoneName: "short", hour12: true })}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {!!error && <GateFormNotice message={error} />}
          <Pressable accessibilityRole="button" onPress={reset} style={{ alignSelf: "flex-start", minHeight: 28, justifyContent: "center" }}>
            <Text style={{ color: "#ececec", fontSize: 12, textDecorationLine: "underline" }}>{c("Reset", "Restablecer")}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
