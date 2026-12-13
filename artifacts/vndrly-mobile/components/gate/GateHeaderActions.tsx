import AskVPttButton from "@/components/AskVPttButton";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useBrand } from "@/hooks/use-brand";
import NotificationBell from "@/components/NotificationBell";

export type HeaderState = { enabled: boolean; count: number; open: boolean; pending?: boolean; error?: boolean };
const empty: HeaderState = { enabled: false, count: 0, open: false };
const Context = createContext<{
  state: HeaderState;
  setMapFullscreen: (expanded: boolean, bare?: boolean) => void;
  update: (state: HeaderState) => void;
  register: (open: (mode?: "askv") => void) => () => void;
  toggle: () => void;
  showAskV: () => void;
  sharedCompanion: boolean;
  mapFullscreen: boolean;
} | null>(null);
export const useGateHeaderActions = () => useContext(Context);

export function GateHeaderActionsProvider({ children, onMapFullscreenChange = () => {}, mapFullscreen = false }: { children: React.ReactNode; mapFullscreen?: boolean; onMapFullscreenChange?: (expanded: boolean, bare?: boolean) => void }) {
  const [state, update] = useState(empty);
  const action = useRef<((mode?: "askv") => void) | null>(null);
  const [sharedCompanion, setSharedCompanion] = useState(false);
  const register = useCallback((open: (mode?: "askv") => void) => {
    setSharedCompanion(true);
    action.current = open;
    return () => { if (action.current === open) { action.current = null; update(empty); setSharedCompanion(false); } };
  }, []);
  const toggle = useCallback(() => action.current?.(), []);
  const showAskV = useCallback(() => action.current?.("askv"), []);
  const value = useMemo(() => ({ state, update, register, toggle, showAskV, sharedCompanion, mapFullscreen, setMapFullscreen: onMapFullscreenChange }), [state, register, toggle, showAskV, sharedCompanion, mapFullscreen, onMapFullscreenChange]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export default function GateHeaderActions({ count, onNotifications, voiceOnly = false }: { count: number; onNotifications?: () => void; voiceOnly?: boolean }) {
  const header = useGateHeaderActions();
  const brand = useBrand();
  return <View testID="gate-header-actions" style={{ flexDirection: "row", alignItems: "center", flexShrink: 0, gap: 8 }}>
    {voiceOnly && <AskVPttButton logo testID="gate-header-askv" />}
    {!voiceOnly && header?.state.enabled && <Pressable accessibilityRole="button" accessibilityLabel="Next Steps"
      accessibilityState={{ expanded: header.state.open }} onPress={header.toggle} testID="gate-header-next-steps"
      style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
      <Feather name="list" size={25} color={brand.primary} />
      <Text style={{ position: "absolute", right: 0, top: 0, color: brand.primary, fontSize: 11, borderWidth: 1, borderColor: brand.primary, borderRadius: 4, paddingHorizontal: 3 }}>{header.state.pending ? "…" : header.state.error ? "?" : header.state.count}</Text>
    </Pressable>}
    {!voiceOnly && <NotificationBell count={count} onPress={onNotifications} />}
  </View>;
}
