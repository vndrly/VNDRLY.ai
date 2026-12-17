import React, { createContext, useContext, useEffect, useState } from "react";
import { useWindowDimensions } from "react-native";
import { useGateHeaderActions } from "@/components/gate/GateHeaderActions";

type Card = "comms" | "calendar" | "awareness";
const Context = createContext<{ active: Card | null; setActive: (card: Card | null) => void; height: number; unread: number | null; setUnread: (count: number) => void } | null>(null);
export const useWorkHubFullscreen = () => useContext(Context);
export function WorkHubFullscreenProvider({ children }: React.PropsWithChildren) {
  const [active, setActive] = useState<Card | null>(null);
  const [unread, setUnread] = useState<number | null>(null);
  const { height } = useWindowDimensions();
  const shell = useGateHeaderActions()?.setMapFullscreen;
  useEffect(() => { if (!active) return; shell?.(true, true); return () => shell?.(false); }, [active, shell]);
  return <Context.Provider value={{ active, setActive, height, unread, setUnread }}>{children}</Context.Provider>;
}
