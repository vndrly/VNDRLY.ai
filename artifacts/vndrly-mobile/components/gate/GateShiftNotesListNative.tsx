import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { changeOverRequest } from "@/lib/change-over-api";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import TogglePillButton from "@/components/TogglePillButton";
import { useAskVSection } from "@/lib/askv-page-surface";
import type { ShiftNote, ShiftNotesResponse } from "@workspace/gate-booth";
import GateShiftNoteNativeCard from "./GateShiftNoteNativeCard";
import GateShiftNotesHeaderNative from "./GateShiftNotesHeaderNative";
import GateSiteGateSelect from "@/components/GateSiteGateSelect";
import GateSiteGateCard from "./GateSiteGateCard";
import type { GateLogExportFilters } from "./GateLogExportNative";
import { gateDashboardRowTitle } from "./gate-dashboard-density";

export type GateShiftNotesGate = { id: string; name: string; siteId: number; siteName: string; latitude?: number | null; longitude?: number | null; siteLatitude?: number | null; siteLongitude?: number | null; geofenceRadiusM?: number };
const dateLabel = (value: string, es: boolean) => new Intl.DateTimeFormat(es ? "es-US" : "en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) + " CT";

function Note({ note, gate, es }: { note: ShiftNote; gate: GateShiftNotesGate; es: boolean }) {
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [viewed, setViewed] = useState(Boolean(note.viewed_at));
  const date = note.filed_at ?? note.created_at ?? note.acknowledged_at;
  const toggle = () => {
    setOpen(value => !value);
    if (open || viewed) return;
    setViewed(true);
    void changeOverRequest(`/${gate.id}/notes/${note.id}/viewed`, {}).then(() => cache.invalidateQueries({ queryKey: ["gate-shift-notes-by-gate"] })).catch(() => setViewed(false));
  };
  return <View style={{ borderTopWidth: 1, borderTopColor: "#3a3a3a" }}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={toggle} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 7 }}>
      <View style={{ flex: 1, minWidth: 0 }}><Text style={gateDashboardRowTitle}>{dateLabel(date, es)}</Text><Text style={{ color: "#b3b3b3", fontSize: 12 }}>{note.station_name ? `${note.station_name} · ` : ""}{note.outgoing_name} → {note.incoming_name}</Text></View>
      <Feather name={open ? "chevron-down" : "chevron-right"} size={18} color="#b3b3b3" />
    </Pressable>
    {open && <View style={{ gap: 9, paddingBottom: 12 }}><GateShiftNoteNativeCard note={note} /><Pressable accessibilityRole="link" onPress={() => router.push(`/shift-notes?siteId=${gate.siteId}&stationId=${encodeURIComponent(gate.id)}&handoffId=${encodeURIComponent(note.id)}` as never)}><Text style={{ color: "#08b5d5", fontSize: 13, textDecorationLine: "underline" }}>{es ? "Abrir registro completo del turno" : "Open full shift record"}</Text></Pressable></View>}
  </View>;
}

function Group({ gate, initialOpen, search, identity, es }: { gate: GateShiftNotesGate; initialOpen: boolean; search: string; identity: string; es: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  useEffect(() => { setOpen(initialOpen); }, [initialOpen]);
  const notes = useInfiniteQuery({
    queryKey: ["gate-shift-notes-by-gate", identity, gate.siteId, gate.id, search, 30],
    initialPageParam: null as { before: string; beforeId?: string } | null,
    queryFn: ({ pageParam }) => changeOverRequest<ShiftNotesResponse>(`/${gate.id}/notes?${new URLSearchParams({ days: "30", ...(search ? { search } : {}), ...(pageParam ?? {}) })}`),
    getNextPageParam: page => page.nextBefore ? { before: page.nextBefore, ...(page.nextBeforeId ? { beforeId: page.nextBeforeId } : {}) } : undefined,
    retry: false,
  });
  const rows = [...new Map((notes.data?.pages.flatMap(page => page.rows) ?? []).map(note => [note.id, note])).values()];
  useAskVSection(() => ({
    id: `gate-${gate.id}`, title: `${gate.siteName} | ${gate.name}`,
    lines: [
      `${gate.siteName} | ${gate.name}: ${open ? "open" : "closed"}${notes.isSuccess ? `, ${rows.length}${notes.hasNextPage ? "+" : ""} shift notes` : ""}.`,
      ...(notes.isPending ? ["Notes are loading."] : []),
      ...(notes.isError ? ["Notes could not be loaded."] : []),
      ...(notes.isSuccess && !rows.length ? ["No shift notes in the last 30 days."] : []),
      ...rows.map(note => `${dateLabel(note.filed_at ?? note.created_at ?? note.acknowledged_at, es)} · ${note.station_name ? `${note.station_name} · ` : ""}${note.outgoing_name} → ${note.incoming_name}${note.summary?.facts?.length ? ` · ${note.summary.facts.map(fact => fact.text).join("; ")}` : ""}`),
    ],
    controls: [
      { id: `gate-${gate.id}-open`, label: `Show notes for ${gate.siteName} | ${gate.name}`, kind: "toggle", value: open ? "on" : "off", run: value => { setOpen(value === "on"); return true; } },
      ...(notes.hasNextPage ? [{ id: `gate-${gate.id}-load-more`, label: "Load more from the last 30 days", kind: "button" as const, disabled: notes.isFetchingNextPage, run: () => { void notes.fetchNextPage(); return true as const; } }] : []),
      ...(notes.isError ? [{ id: `gate-${gate.id}-retry`, label: "Retry loading notes", kind: "button" as const, run: () => { void notes.refetch(); return true as const; } }] : []),
    ],
  }));
  return <View style={{ borderTopWidth: 1, borderTopColor: "#3a3a3a" }}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(value => !value)} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Feather name="map-pin" size={19} color="#08b5d5" /><Text style={[gateDashboardRowTitle, { flex: 1 }]}>{gate.siteName} | {gate.name}</Text><Text style={{ color: "#b3b3b3" }}>{notes.isSuccess ? `${rows.length}${notes.hasNextPage ? "+" : ""}` : ""}</Text><Feather name={open ? "chevron-down" : "chevron-right"} size={18} color="#b3b3b3" />
    </Pressable>
    {open && <View style={{ paddingLeft: 16, gap: 8 }}>
      {notes.isPending && <Text style={{ color: "#b3b3b3" }}>{es ? "Cargando notas…" : "Loading notes…"}</Text>}
      {notes.isError && <Pressable accessibilityRole="button" onPress={() => void notes.refetch()}><Text accessibilityRole="alert" style={{ color: "#fca5a5" }}>{es ? "No se pudieron cargar las notas. Reintentar" : "Notes could not be loaded. Retry"}</Text></Pressable>}
      {notes.isSuccess && !rows.length && <Text style={{ color: "#b3b3b3" }}>{es ? "No hay notas de turno en los últimos 30 días." : "No shift notes in the last 30 days."}</Text>}
      {rows.map(note => <Note key={note.id} note={note} gate={gate} es={es} />)}
      {notes.hasNextPage && <TogglePillButton disabled={notes.isFetchingNextPage} onPress={() => void notes.fetchNextPage()}>{es ? "Cargar más de los últimos 30 días" : "Load more from the last 30 days"}</TogglePillButton>}
    </View>}
  </View>;
}

export default function GateShiftNotesListNative({ gates, sites, siteId, gateId, gateName, filters, search, loading, error, origin, onSelect, onSearch }: {
  gates: GateShiftNotesGate[];
  sites: { id: number; name: string }[];
  siteId: number;
  gateId: string;
  gateName: string;
  filters: GateLogExportFilters | null;
  search: string;
  loading: boolean;
  error: boolean;
  origin?: { latitude: number; longitude: number } | null;
  onSelect: (siteId: number, gateId: string) => void;
  onSearch: (search: string) => void;
}) {
  const { i18n } = useTranslation();
  const { user, activeMembershipId } = useAuth();
  const { primary } = useColors();
  const es = i18n.language?.startsWith("es") ?? false;
  const identity = JSON.stringify([user?.id, activeMembershipId, user?.vendorId, user?.partnerId]);
  const shown = gateId ? gates.filter(gate => gate.id === gateId) : gates;
  return <>
    <GateSiteGateCard>
      <GateSiteGateSelect gatePage wide sites={sites} siteId={siteId} gate={gateId ? { id: gateId, name: gateName } : undefined} allOptionLabel={es ? "Todos los accesos" : "All gates"} origin={origin} gpsLabel={!gateId ? es ? "Seleccione un acceso para comparar GPS" : "Choose a gate to compare GPS" : undefined} onChange={onSelect} />
    </GateSiteGateCard>
    <View accessibilityLabel={es ? "Notas de turno" : "Shift Notes"} style={{ borderWidth: 2, borderColor: primary, borderRadius: 14, backgroundColor: "#242426", padding: 16, gap: 10 }}>
    <GateShiftNotesHeaderNative filters={filters} search={search} onSearch={onSearch} />
    {error && <Text accessibilityRole="alert" style={{ color: "#fca5a5" }}>{es ? "No se pudieron cargar los accesos autorizados." : "Authorized gates could not be loaded."}</Text>}
    {!loading && !error && !gates.length && <Text style={{ color: "#b3b3b3" }}>{es ? "No hay accesos autorizados." : "No authorized gates."}</Text>}
    <View>
      {shown.map(gate => <Group key={`${identity}:${gate.id}`} gate={gate} initialOpen={gate.id === gateId} search={search} identity={identity} es={es} />)}
    </View>
    </View>
  </>;
}
