import React, { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import * as Location from "expo-location";
import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import SphereBackButton from "@/components/SphereBackButton";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { AskVSection, AskVSurfaceProvider, type AskVSurfaceSection } from "@/lib/askv-page-surface";
import { changeOverRequest } from "@/lib/change-over-api";
import { useGateSelection } from "@/lib/gate-selection";
import { pageBack } from "@/lib/page-back";
import GateShiftNotesListNative, { type GateShiftNotesGate } from "./GateShiftNotesListNative";
import { thinDarkScrollbar } from "./GateMapToolbar";

type Site = { id: number; name: string; latitude?: number | null; longitude?: number | null };
type Station = { id: string; name: string; active?: boolean; latitude?: number | null; longitude?: number | null; geofenceRadiusM?: number };

export default function GateShiftNotesScreen() {
  const { user, activeMembershipId } = useAuth();
  const colors = useColors();
  const { i18n } = useTranslation();
  const es = i18n.language?.startsWith("es") ?? false;
  const params = useLocalSearchParams<{ stationId?: string }>();
  const scrollRef = useRef<ScrollView>(null);
  const [search, setSearch] = useState("");
  const remembered = useGateSelection(user, activeMembershipId);
  const [gateId, setGateId] = useState(typeof params.stationId === "string" ? params.stationId : remembered.selection?.stationId ?? "");
  useEffect(() => { if (remembered.selection) setGateId(remembered.selection.stationId); }, [remembered.selection]);
  useEffect(() => { if (typeof params.stationId === "string") setGateId(params.stationId); }, [params.stationId]);
  const chooseGate = (siteId: number, stationId: string) => {
    setGateId(stationId);
    if (siteId && stationId) remembered.save(siteId, stationId);
  };
  const [origin, setOrigin] = useState<{ latitude: number; longitude: number } | null>(null);
  useEffect(() => {
    let cancelled = false;
    let subscription: { remove: () => void } | null = null;
    void (async () => {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (cancelled || permission.status !== "granted") return;
        subscription = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, distanceInterval: 8 }, position => {
          if (!cancelled) setOrigin({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        });
      } catch {
        if (!cancelled) setOrigin(null);
      }
    })();
    return () => {
      cancelled = true;
      // In a browser the location watch cannot be removed and throws; that must not take the screen down.
      try { subscription?.remove(); } catch {}
    };
  }, []);
  const identity = JSON.stringify([user?.id, activeMembershipId, user?.vendorId, user?.partnerId]);
  const discovery = useQuery({
    queryKey: ["gate-shift-notes-discovery", identity],
    queryFn: async () => {
      const { sites } = await changeOverRequest<{ sites: Site[] }>("/sites?mode=history");
      const gates: GateShiftNotesGate[] = [];
      for (const site of sites) {
        const { stations } = await changeOverRequest<{ stations: Station[] }>(`/stations?siteId=${site.id}&mode=history`);
        gates.push(...stations.map(gate => ({ ...gate, siteId: site.id, siteName: site.name, siteLatitude: site.latitude, siteLongitude: site.longitude })));
      }
      return gates.sort((a, b) => a.siteName.localeCompare(b.siteName) || a.name.localeCompare(b.name));
    },
    enabled: Boolean(user?.id), retry: false,
  });
  const gates = discovery.data ?? [];
  const selectedGate = gates.find(gate => gate.id === gateId);
  useEffect(() => { if (selectedGate && selectedGate.id === params.stationId) remembered.save(selectedGate.siteId, selectedGate.id); }, [params.stationId, selectedGate?.id]);
  const sites = [...new Map(gates.map(gate => [gate.siteId, { id: gate.siteId, name: gate.siteName }])).values()];
  const allSiteIds = sites.map(site => site.id).join(",");
  // A selected site exports its full 30 days; All combines every displayed site.
  const filters = useMemo(() => selectedGate ? { siteId: selectedGate.siteId, range: "30d", recordType: "all" }
    : allSiteIds ? { siteId: Number(allSiteIds.split(",")[0]), siteIds: allSiteIds.split(",").map(Number), range: "30d", recordType: "all" } : null,
    [selectedGate?.siteId, allSiteIds]);
  const allLabel = es ? "Todos los accesos" : "All gates";
  const gateLabel = (gate: GateShiftNotesGate) => `${gate.siteName} | ${gate.name}`;
  const title = es ? "Notas de turno" : "Shift Notes";
  const notesSection = (): AskVSurfaceSection => ({
    id: "shift-notes", title,
    lines: [
      `Site | Gate: ${selectedGate ? gateLabel(selectedGate) : allLabel}.`,
      `Search: ${search.trim() ? `"${search.trim()}"` : "none"}. Shift notes from the last 30 days.`,
      ...(discovery.isPending ? ["Gates are loading."] : []),
      ...(discovery.isError ? ["Authorized gates could not be loaded."] : []),
      ...(discovery.isSuccess && !gates.length ? ["No authorized gates."] : []),
    ],
    controls: [
      { id: "site-gate", label: "Site | Gate", kind: "choice", value: selectedGate ? gateLabel(selectedGate) : allLabel, options: [allLabel, ...gates.map(gateLabel)], run: value => {
        if (value === undefined) return "Say a gate or All gates.";
        if (value === allLabel) { chooseGate(0, ""); return true; }
        const gate = gates.find(item => gateLabel(item) === value);
        if (!gate) return "Say a gate or All gates.";
        chooseGate(gate.siteId, gate.id); return true;
      } },
      { id: "search", label: "Search notes", kind: "text", value: search, run: value => { setSearch(value ?? ""); return true; } },
      { id: "clear-search", label: "Clear search", kind: "button", disabled: !search, run: () => { setSearch(""); return true; } },
    ],
  });

  if (!user) return null;
  return (
    <AskVSurfaceProvider path="/gate/shift-notes" controlPaths={["/shift-notes", "/gate/shift-notes"]} title={title} scroll={scrollRef}>
      <AskVSection read={() => ({ id: "page", title, lines: [], controls: [{ id: "back", label: es ? "Atrás" : "Back", kind: "button", run: () => { pageBack(); return true; } }] })} />
      <AskVSection read={notesSection} />
      <View testID="gate-shift-notes-page" style={{ flex: 1, padding: 10, paddingHorizontal: 2, gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <SphereBackButton onPress={() => pageBack()} size={40} accessibilityLabel={es ? "Panel" : "Dashboard"} testID="gate-shift-notes-page-back" />
          <Feather name="clipboard" size={20} color={colors.primary} />
          <Text accessibilityRole="header" style={{ flex: 1, color: colors.text, fontSize: 20, fontWeight: "700", fontFamily: "Inter_700Bold" }}>{title}</Text>
        </View>
        <ScrollView ref={scrollRef} style={[{ flex: 1 }, thinDarkScrollbar]} indicatorStyle="black" contentContainerStyle={{ flexGrow: 1, paddingBottom: 10 }} keyboardShouldPersistTaps="handled">
          <GateShiftNotesListNative gates={gates} sites={sites} siteId={selectedGate?.siteId ?? 0} gateId={selectedGate?.id ?? ""} gateName={selectedGate?.name ?? ""}
            filters={filters} search={search} loading={discovery.isPending} error={discovery.isError} origin={origin} onSelect={chooseGate} onSearch={setSearch} />
        </ScrollView>
      </View>
    </AskVSurfaceProvider>
  );
}
