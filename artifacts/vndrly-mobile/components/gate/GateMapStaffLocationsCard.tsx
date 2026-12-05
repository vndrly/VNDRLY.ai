import { deviceStaffPointId } from "@workspace/gate-booth";
import { gateDashboardCardTitle, gateDashboardRowTitle, gateDashboardTitleIcon } from "./gate-dashboard-density";
import React, { useState } from "react";
import { Linking, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useColors } from "@/hooks/useColors";
import { useAskVSection } from "@/lib/askv-page-surface";

export type MapStaffPerson = {
  deviceId?: string;
  userId: number;
  name: string;
  assignment: string;
  locationReason: string;
  onShift?: boolean;
  phone?: string | null;
  email?: string | null;
  location?: { latitude: number; longitude: number; capturedAt: string } | null;
  fresh?: boolean;
  demonstration?: boolean;
};
export type MapStaffGroup = { id: "watch" | "call" | "other"; title: string; people: MapStaffPerson[] };
type StaffSort = "name" | "nearest" | "first" | "latest";

export default function GateMapStaffLocationsCard({ groups, loading = false, locationError, sort, onSort, onFocus, onExpandedChange }: {
  groups: MapStaffGroup[];
  loading?: boolean;
  locationError: string;
  sort: StaffSort;
  onSort: (sort: StaffSort) => void;
  onFocus: (userId: number, deviceId?:string) => void;
  onExpandedChange: (group: MapStaffGroup["id"], open: boolean) => void;
}) {
  const { i18n } = useTranslation();
  const { primary } = useColors();
  const es = i18n.language?.startsWith("es");
  const c = (en: string, spanish: string) => es ? spanish : en;
  const [open, setOpen] = useState<Record<string, boolean>>({ watch: true });
  const [sortOpen, setSortOpen] = useState(false);

  const muted = { color: "#b3b3b3", fontSize: 12 };
  const sortOptions: { key: StaffSort; en: string; spanish: string }[] = [
    { key: "name", en: "Name", spanish: "Nombre" },
    { key: "nearest", en: "Nearest", spanish: "Más cercano" },
    { key: "first", en: "First on call", spanish: "Primero disponible" },
    { key: "latest", en: "Latest on call", spanish: "Último disponible" },
  ];
  const count = groups.reduce((total, group) => total + group.people.length, 0);
  const setGroup = (id: MapStaffGroup["id"], next: boolean) => { setOpen(value => ({ ...value, [id]: next })); onExpandedChange(id, next); };
  const showable = (person: MapStaffPerson) => !!person.location && (!!person.fresh || !!person.demonstration);
  const callPeople = groups.find(group => group.id === "call")?.people ?? [];
  const sortLabel = (key: StaffSort) => { const option = sortOptions.find(row => row.key === key)!; return c(option.en, option.spanish); };
  useAskVSection(() => ({
    id: "staff-locations", title: c("Staff locations", "Ubicaciones del personal"), lines: [
      ...groups.flatMap(group => [
        `${group.title}: ${group.people.length}${open[group.id] ? "" : " (collapsed)"}${group.id === "call" ? ` · sorted by ${sortLabel(sort)}` : ""}`,
        ...(group.id === "call" && locationError ? [locationError] : []),
        ...group.people.map(person => `${group.title} · ${person.name} · ${person.assignment} · ${person.locationReason.replaceAll("_", " ")}${group.id === "call" && person.location ? ` · ${new Date(person.location.capturedAt).toLocaleString()}` : ""}${group.id === "call" ? ` · phone ${person.phone ?? "none"} · email ${person.email ?? "none"}` : ""}`),
      ]),
      ...(!count ? [loading ? c("Loading…", "Cargando…") : c("No app-enabled employees returned.", "No se devolvieron empleados con la app.")] : []),
    ], controls: [
      ...groups.map(group => ({ id: `staff-group-${group.id}`, label: group.title, kind: "toggle" as const, value: open[group.id] ? "on" : "off",
        run: (value?: string) => { setGroup(group.id, value === undefined ? !open[group.id] : value === "on"); return true; } })),
      { id: "sort-on-call", label: c("Sort On Call", "Ordenar disponibles"), kind: "choice", value: sortLabel(sort), options: sortOptions.map(option => sortLabel(option.key)), disabled: !groups.some(group => group.id === "call"),
        run: (value?: string) => { const option = sortOptions.find(row => sortLabel(row.key) === value); if (option) onSort(option.key); else setSortOpen(open => !open); return true; } },
      { id: "show-staff-location", label: c("Show location for", "Mostrar ubicación de"), kind: "choice", options: [...new Set(groups.flatMap(group => group.people.filter(showable).map(person => person.name)))],
        run: (value?: string) => { const person = groups.flatMap(group => group.people).find(row => row.name === value && showable(row)); if (person) onFocus(person.userId,person.deviceId); return true; } },
      { id: "call-on-call", label: c("Call an On Call person", "Llamar a una persona disponible"), kind: "choice", options: callPeople.filter(person => person.phone).map(person => person.name),
        run: (value?: string) => { const person = callPeople.find(row => row.name === value && row.phone); if (person) void Linking.openURL(`tel:${person.phone!.replace(/[^+0-9]/g, "")}`); return true; } },
      { id: "email-on-call", label: c("Email an On Call person", "Enviar correo a una persona disponible"), kind: "choice", options: callPeople.filter(person => person.email).map(person => person.name),
        run: (value?: string) => { const person = callPeople.find(row => row.name === value && row.email); if (person) void Linking.openURL(`mailto:${person.email}`); return true; } },
    ],
  }));
  return <View accessibilityLabel={c("Staff locations", "Ubicaciones del personal")} style={{ backgroundColor: "#242426", borderColor: primary, borderWidth: 2, borderRadius: 14, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4, zIndex: sortOpen ? 20 : 0 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 9, paddingBottom: 10 }}><Feather name="users" size={20} color={primary} style={gateDashboardTitleIcon} /><Text accessibilityRole="header" style={gateDashboardCardTitle}>{c("Staff locations", "Ubicaciones del personal")}</Text></View>
    {groups.map(group => <View key={group.id} style={{ borderTopColor: "#3b3b3b", borderTopWidth: 1, zIndex: group.id === "call" && sortOpen ? 10 : 0 }}>
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 42, gap: 8, zIndex: 1 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={group.title} accessibilityState={{ expanded: !!open[group.id] }} onPress={() => setGroup(group.id, !open[group.id])} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 42 }}>
          <Feather name={group.id === "watch" ? "shield" : group.id === "call" ? "phone" : "users"} size={19} color={primary} /><Text style={[gateDashboardRowTitle, { flex: 1 }]}>{group.title}</Text>
        </Pressable>
        {group.id === "call" && <View>
          {/* The website's .gate-map-call-sort select: a 108px brand-outlined pill with a floating list. */}
          <Pressable accessibilityRole="button" accessibilityLabel={c("Sort On Call", "Ordenar disponibles")} accessibilityState={{ expanded: sortOpen }} onPress={() => setSortOpen(value => !value)}
            style={{ width: 108, minHeight: 28, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderColor: primary, borderRadius: 14, backgroundColor: "#303236", paddingHorizontal: 12 }}>
            <Text numberOfLines={1} style={{ color: "#dedede", fontSize: 11 }}>{sortOptions.find(option => option.key === sort)?.[es ? "spanish" : "en"]}</Text>
            <Feather name="chevron-down" size={12} color="#dedede" />
          </Pressable>
          {sortOpen && <View accessibilityRole="menu" style={{ position: "absolute", top: 31, left: 0, width: 108, paddingVertical: 3, backgroundColor: "#303236", borderWidth: 1, borderColor: "#4a4c50", borderRadius: 6, shadowColor: "#000", shadowOpacity: 0.45, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 8 }}>
            {sortOptions.map(option => <Pressable key={option.key} accessibilityRole="menuitem" accessibilityLabel={c(option.en, option.spanish)} accessibilityState={{ selected: option.key === sort }} onPress={() => { onSort(option.key); setSortOpen(false); }}
              style={{ minHeight: 26, justifyContent: "center", paddingHorizontal: 10, backgroundColor: option.key === sort ? "#3f4247" : "transparent" }}>
              <Text numberOfLines={1} style={{ color: "#dedede", fontSize: 11 }}>{c(option.en, option.spanish)}</Text>
            </Pressable>)}
          </View>}
        </View>}
        <Text style={muted}>{group.people.length}</Text><Feather name={open[group.id] ? "chevron-down" : "chevron-right"} size={16} color="#aaa" />
      </View>
      {open[group.id] && <View style={{ paddingLeft: 26, paddingBottom: 8 }}>
        {group.id === "call" && !!locationError && <></>}
        {group.people.map(person => <View key={deviceStaffPointId(person)} style={{ paddingVertical: 8, borderTopColor: "#383838", borderTopWidth: 1, gap: 3 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${c("Show location for", "Mostrar ubicación de")} ${person.name}`} disabled={!showable(person)} onPress={() => onFocus(person.userId,person.deviceId)} style={{ opacity: showable(person) ? 1 : 0.7 }}><Text style={gateDashboardRowTitle}>{person.name}</Text><Text style={muted}>{person.assignment} · {person.locationReason.replaceAll("_", " ")}{group.id === "call" && person.location ? ` · ${new Date(person.location.capturedAt).toLocaleString()}` : ""}</Text></Pressable>
          {group.id === "call" && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}><Pressable accessibilityRole="link" disabled={!person.phone} onPress={() => void Linking.openURL(`tel:${person.phone?.replace(/[^+0-9]/g, "")}`)}><Text style={person.phone ? { color: primary, fontSize: 12 } : muted}>{person.phone ?? c("No phone", "Sin teléfono")}</Text></Pressable><Pressable accessibilityRole="link" disabled={!person.email} onPress={() => void Linking.openURL(`mailto:${person.email}`)}><Text style={person.email ? { color: primary, fontSize: 12 } : muted}>{person.email ?? c("No email", "Sin correo")}</Text></Pressable></View>}
        </View>)}
        {!group.people.length && <Text style={muted}>{c("No employees", "Ningún empleado")}</Text>}
      </View>}
    </View>)}
    {!count && <></>}
  </View>;
}
