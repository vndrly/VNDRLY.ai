import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { router } from "expo-router";
import React, { useState } from "react";
import { Platform, ScrollView, Switch, Text, View, useWindowDimensions } from "react-native";
import type { EquipmentItem } from "@workspace/api-zod";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { equipmentActivities, equipmentLabel, equipmentTypes } from "@/lib/equipment";
import { personPosition, personStatus, type LiveStaff } from "@/lib/gate-live-map";
import { useAskVSection } from "@/lib/askv-page-surface";

type Panel = "settings" | "staff" | "equipment" | null;
type Icon = React.ComponentProps<typeof Feather>["name"];

/** The website Gate Map's top bar and its Settings, Reveal Staff and Reveal Equipment menus, as native controls. */
export default function GateMapToolbar(p: {
  es: boolean; primary: string; now: number;
  showLinks: boolean; onToggleLinks: () => void;
  showSites: boolean; onToggleSites: () => void;
  satellite: boolean; onToggleSatellite: () => void;
  dark: boolean; onToggleDark: () => void;
  staff: LiveStaff[]; staffVisible: boolean; onToggleStaff: () => void; onRevealStaff: (people: LiveStaff[]) => void;
  equipment: EquipmentItem[]; equipmentVisible: boolean; equipmentError?: string; onRetryEquipment: () => void; onToggleEquipment: () => void; onRevealEquipment: (items: EquipmentItem[]) => void; onEquipmentOpen: () => void;
  onCenterMe: () => void; onFit: () => void; expanded: boolean; onToggleExpanded: () => void;
  canDropGate: boolean; droppingGate: boolean; onDropGate: () => void;
  canDropPin: boolean; droppingPin: boolean; onDropPin: () => void;
  onZoom: (delta: number) => void;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const { width } = useWindowDimensions();
  const c = (en: string, spanish: string) => (p.es ? spanish : en);
  const toggle = (next: Exclude<Panel, null>) => { setPanel(current => (current === next ? null : next)); if (next === "equipment") p.onEquipmentOpen(); };
  const control = (icon: Icon | "map-pinned", label: string, onPress: () => void, pressed?: boolean, mode?: boolean) => (
    <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={pressed === undefined ? undefined : mode ? { selected: pressed } : { expanded: pressed }} onPress={onPress}
      style={{ width: 34, height: 34, alignItems: "center", justifyContent: "center", opacity: pressed === false ? 0.85 : 1, borderRadius: 6, borderWidth: mode && pressed ? 2 : 0, borderColor: p.primary }}>
      {icon === "map-pinned"
        ? <MaterialCommunityIcons name="map-marker-radius-outline" size={24} color={pressed ? p.primary : "#fff"} style={shadow} />
        : <Feather name={icon} size={22} color={pressed ? p.primary : "#fff"} style={shadow} />}
    </Pressable>
  );
  const zoom = (delta: number, icon: Icon, label: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => p.onZoom(delta)}
      style={{ width: 30, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 16 }}>
      <Feather name={icon} size={19} color="#fff" style={shadow} />
    </Pressable>
  );
  const card = { position: "absolute" as const, top: 48, left: 8, width: Math.min(320, width - 32), maxHeight: 350, backgroundColor: "#242426", borderWidth: 2, borderColor: p.primary, borderRadius: 8, padding: 10 };
  const heading = (icon: Icon, title: string, visible: boolean, onToggle: () => void, disabled = false) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28, marginBottom: 4 }}>
      <Feather name={icon} size={16} color={p.primary} />
      <Text style={{ flex: 1, color: "#ececec", fontSize: 14, fontWeight: "700" }}>{title}</Text>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: visible, disabled }} disabled={disabled} onPress={onToggle} style={{ minWidth: 58, minHeight: 28, justifyContent: "center", opacity: disabled ? 0.5 : 1 }}>
        <Text style={{ color: p.primary, fontSize: 11, fontWeight: "700", textAlign: "right" }}>{visible ? c("HIDE", "OCULTAR") : c("SHOW", "MOSTRAR")}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={c(`Close ${title}`, `Cerrar ${title}`)} onPress={() => setPanel(null)} style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center" }}>
        <Feather name="x" size={16} color="#ececec" />
      </Pressable>
    </View>
  );

  const staffAvailable = (rows: LiveStaff[]) => rows.filter(person => personPosition(person));
  const admin = (person: LiveStaff) => person.membershipRole === "admin" || !!person.roles?.includes("Administrative Team");
  const staffGroups = [...new Map(p.staff.flatMap(person => person.groups ?? []).map(group => [group.id, group])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const staffCategory = (key: string, title: string, rows: LiveStaff[]) => (
    <RevealGroup key={key} title={title} count={rows.length} primary={p.primary} revealLabel={c(`Reveal ${title}`, `Mostrar ${title}`)} canReveal={staffAvailable(rows).length > 0}
      onReveal={() => { setPanel(null); p.onRevealStaff(staffAvailable(rows)); }}>
      {rows.map(person => (
        <RevealRow key={person.userId} title={person.name} detail={personStatus(person, p.now, p.es)} disabled={!personPosition(person)} onPress={() => { setPanel(null); p.onRevealStaff([person]); }} />
      ))}
      {!rows.length && <Text style={empty}>{c("No staff in this category", "Sin personal en esta categoría")}</Text>}
    </RevealGroup>
  );

  const trackable = (rows: EquipmentItem[]) => rows.filter(item => item.location && item.profile.trackOnMap);
  const equipmentCategory = (key: string, title: string, rows: EquipmentItem[]) => (
    <RevealGroup key={key} title={title} count={rows.length} primary={p.primary} revealLabel={`${c("Reveal", "Mostrar")} ${title}`} canReveal={trackable(rows).length > 0}
      onReveal={() => { setPanel(null); p.onRevealEquipment(trackable(rows)); }}>
      {rows.map(item => (
        <RevealRow key={item.id} title={item.name} disabled={!trackable([item]).length} onPress={() => { setPanel(null); p.onRevealEquipment([item]); }}
          detail={`${equipmentLabel(item.profile.activity, p.es)} · ${item.location ? item.location.freshness === "last_known" ? c("Last known location", "Última ubicación conocida") : c("Current report", "Informe actual") : c("Location unavailable", "Ubicación no disponible")}`} />
      ))}
    </RevealGroup>
  );

  const staffCategories: [string, string, LiveStaff[]][] = [
    ["all", c("All", "Todos"), p.staff],
    ["admin", c("Administrative Team", "Equipo administrativo"), p.staff.filter(person => admin(person) && !person.vendorManaged)],
    ["office", c("Office Staff", "Personal de oficina"), p.staff.filter(person => !admin(person) && !person.vendorManaged && ["office", "both"].includes(person.role ?? ""))],
    ["gate", c("Gatekeepers", "Guardias"), p.staff.filter(person => !person.vendorManaged && ["gatekeeper", "gate_supervisor"].includes(person.role ?? ""))],
  ];
  const groupCategories: [string, string, LiveStaff[]][] = staffGroups.map(group => [group.id, group.name, p.staff.filter(person => person.groups?.some(row => row.id === group.id))]);
  const managedCategory: [string, string, LiveStaff[]] = ["managed", c("Vendor Managed", "Administrados por proveedor"), p.staff.filter(person => person.vendorManaged)];
  const equipmentCategories: [string, string, EquipmentItem[]][] = [
    ["all", c("All", "Todos"), p.equipment],
    ...equipmentTypes.map((type): [string, string, EquipmentItem[]] => [type, equipmentLabel(type, p.es), p.equipment.filter(item => item.profile.equipmentType === type)]),
    ...equipmentActivities.map((activity): [string, string, EquipmentItem[]] => [activity, equipmentLabel(activity, p.es), p.equipment.filter(item => item.profile.activity === activity)]),
  ];
  const openInventory = () => router.push("/equipment" as never);
  useAskVSection(() => {
    const staffChoices = new Map<string, LiveStaff[]>();
    for (const [, title, rows] of [...staffCategories, ...groupCategories, managedCategory]) if (staffAvailable(rows).length) staffChoices.set(`${title} (staff)`, staffAvailable(rows));
    for (const person of staffAvailable(p.staff)) staffChoices.set(person.name, [person]);
    const equipmentChoices = new Map<string, EquipmentItem[]>();
    for (const [, title, rows] of equipmentCategories) if (trackable(rows).length) equipmentChoices.set(`${title} (equipment)`, trackable(rows));
    for (const item of trackable(p.equipment)) equipmentChoices.set(item.name, [item]);
    const panelToggle = (id: string, label: string, name: Exclude<Panel, null>) => ({ id, label, kind: "toggle" as const, value: panel === name ? "on" : "off", run: (value?: string) => {
      const open = value === undefined ? panel !== name : value === "on";
      if (open && panel !== name) toggle(name); else if (!open && panel === name) setPanel(null);
      return true;
    } });
    return {
      id: "map-toolbar", title: "Map toolbar", lines: [
        `Open menu: ${panel === "settings" ? "Map settings" : panel === "staff" ? "Reveal Staff" : panel === "equipment" ? "Reveal Equipment" : "none"}`,
        ...[...staffCategories, ...groupCategories, managedCategory].map(([, title, rows]) => `Reveal Staff · ${title}: ${rows.length}`),
        ...p.staff.map(person => `Staff ${person.name}: ${personStatus(person, p.now, p.es)}${person.groups?.length ? " · groups " + person.groups.map(group => group.name).join(", ") : ""}`),
        ...(p.equipmentError ? [`Reveal Equipment error: ${p.equipmentError}`] : []),
        ...equipmentCategories.filter(([, , rows]) => rows.length).map(([, title, rows]) => `Reveal Equipment · ${title}: ${rows.length}`),
        ...p.equipment.map(item => `Equipment ${item.name}: ${equipmentLabel(item.profile.activity, p.es)} · ${item.location ? item.location.freshness === "last_known" ? "Last known location" : "Current report" : "Location unavailable"}`),
      ],
      controls: [
        panelToggle("map-settings-menu", "Map settings menu", "settings"),
        panelToggle("reveal-staff-menu", "Reveal Staff menu", "staff"),
        panelToggle("reveal-equipment-menu", "Reveal Equipment menu", "equipment"),
        { id: "reveal-staff", label: "Reveal Staff", kind: "choice", options: [...staffChoices.keys()], disabled: !staffChoices.size,
          run: (value?: string) => { const rows = value ? staffChoices.get(value) : undefined; if (rows) { setPanel(null); p.onRevealStaff(rows); } return true; } },
        { id: "reveal-equipment", label: "Reveal Equipment", kind: "choice", options: [...equipmentChoices.keys()], disabled: !equipmentChoices.size,
          run: (value?: string) => { if (value === undefined) { toggle("equipment"); return true; } const rows = equipmentChoices.get(value); if (rows) { setPanel(null); p.onRevealEquipment(rows); } return true; } },
        { id: "retry-equipment", label: "Retry equipment", kind: "button", disabled: !p.equipmentError, run: () => { p.onRetryEquipment(); return true; } },
        { id: "equipment-inventory", label: "Equipment inventory / Add", kind: "link", run: () => { openInventory(); return true; } },
      ],
    };
  });

  const switchRow = (label: string, value: boolean, onChange: () => void) => (
    <View key={label} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 32, gap: 10 }}>
      <Text style={{ color: "#fff", fontSize: 12 }}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: p.primary, false: "#55585c" }} thumbColor="#fff" />
    </View>
  );

  return (
    <>
      <View testID="gate-map-toolbar" style={{ position: "absolute", top: p.expanded ? 0 : 2, left: 2, right: 2, height: p.expanded ? 36 : 40, overflow: "hidden", borderBottomWidth: 1, borderBottomColor: "#ffffff40", borderTopLeftRadius: 10, borderTopRightRadius: 10 }}>
        <BlurView intensity={20} tint="dark" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: p.dark ? "rgba(23,33,43,.25)" : "rgba(23,33,43,.5)" }} />
        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", paddingHorizontal: 10 }}>
          <View style={{ flex: 1, flexDirection: "row", gap: 2 }}>
            {control("settings", c("Map settings", "Configuración del mapa"), () => toggle("settings"), panel === "settings")}
            {control("users", c("Reveal Staff", "Mostrar personal"), () => toggle("staff"), panel === "staff")}
            {control("package", c("Reveal Equipment", "Mostrar equipos"), () => toggle("equipment"), panel === "equipment")}
          </View>
          <View style={{ flexDirection: "row", gap: 2 }}>
            {p.canDropGate && control("map-pin", c("Drop Gate", "Colocar acceso"), () => { setPanel(null); p.onDropGate(); }, p.droppingGate, true)}
            {control("crosshair", c("Center on me", "Centrar en mí"), p.onCenterMe)}
            {p.canDropPin && control("map-pinned", c("Drop Pin", "Agregar pin"), () => { setPanel(null); p.onDropPin(); }, p.droppingPin, true)}
          </View>
          <View style={{ flex: 1, flexDirection: "row", justifyContent: "flex-end", gap: 2 }}>
            {control(p.expanded ? "minimize-2" : "maximize-2", p.expanded ? c("Close full map", "Cerrar mapa completo") : c("Full map", "Mapa completo"), p.onToggleExpanded)}
            {control("maximize", c("Fit everyone", "Ajustar a todos"), () => { setPanel(null); p.onFit(); })}
          </View>
        </View>
      </View>

      {/* The bar's frosted backdrop smears the map frame's corners, so a crisp copy of the frame sits above it. */}
      {!p.expanded && <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderWidth: 2, borderColor: p.primary, borderRadius: 12 }} />}

      {/* The website's .vndrly-map-zoom: one frosted, rounded column holding + and −. */}
      <View accessibilityRole="toolbar" accessibilityLabel={c("Map zoom", "Zoom del mapa")} style={{ position: "absolute", top: 54, right: 12, width: 38, padding: 3, overflow: "hidden", borderWidth: 1, borderColor: "#ffffff40", borderRadius: 22,
        shadowColor: "#000", shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 3 } }}>
        <BlurView intensity={20} tint="dark" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 21, overflow: "hidden" }} />
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 21, backgroundColor: "rgba(34,42,50,.5)" }} />
        {zoom(1, "plus", c("Zoom in", "Acercar"))}
        {zoom(-1, "minus", c("Zoom out", "Alejar"))}
      </View>

      {panel === "settings" && (
        <View accessibilityLabel={c("Map settings", "Configuración del mapa")} style={[card, { width: Math.min(220, width - 32), padding: 8, borderRadius: 8 }]}>
          {switchRow(c("Links", "Vínculos"), p.showLinks, p.onToggleLinks)}
          {switchRow(c("Site Locations", "Ubicaciones de sitios"), p.showSites, p.onToggleSites)}
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 32 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}><Feather name="map" size={16} color={p.satellite ? "#b3b3b3" : "#fff"} /><Text style={{ color: "#fff", fontSize: 12 }}>{c("Street / Satellite", "Calles / Satélite")}</Text></View>
            <Switch accessibilityLabel={c("Street / Satellite", "Calles / Satélite")} value={p.satellite} onValueChange={p.onToggleSatellite} trackColor={{ true: p.primary, false: p.primary }} thumbColor="#fff" />
          </View>
          {switchRow(c("Dark Mode", "Modo oscuro"), p.dark, p.onToggleDark)}
        </View>
      )}

      {panel === "staff" && (
        <View accessibilityLabel={c("Reveal Staff", "Mostrar personal")} style={card}>
          {heading("users", c("Reveal Staff", "Mostrar personal"), p.staffVisible, p.onToggleStaff)}
          <ScrollView keyboardShouldPersistTaps="handled" indicatorStyle="black" style={thinDarkScrollbar}>
            {staffCategories.map(([key, title, rows]) => staffCategory(key, title, rows))}
            <RevealGroup title={c("Groups", "Grupos")} count={staffGroups.length} primary={p.primary}>
              <View style={{ marginLeft: 12 }}>
                {groupCategories.map(([key, title, rows]) => staffCategory(key, title, rows))}
                {!staffGroups.length && <Text style={empty}>{c("No groups available", "No hay grupos disponibles")}</Text>}
              </View>
            </RevealGroup>
            {staffCategory("individuals", c("Individuals", "Personas"), p.staff)}
            {staffCategory(...managedCategory)}
          </ScrollView>
        </View>
      )}

      {panel === "equipment" && (
        <View accessibilityLabel={c("Reveal Equipment", "Mostrar equipos")} style={card}>
          {heading("package", c("Reveal Equipment", "Mostrar equipos"), p.equipmentVisible, p.onToggleEquipment)}
          {p.equipmentError && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 }}>
              <Text accessibilityRole="alert" style={{ flex: 1, color: "#fca5a5", fontSize: 12 }}>{p.equipmentError}</Text>
              <Pressable accessibilityRole="button" onPress={p.onRetryEquipment} style={{ minHeight: 28, justifyContent: "center" }}><Text style={{ color: p.primary, fontSize: 12, fontWeight: "700" }}>{c("Retry", "Reintentar")}</Text></Pressable>
            </View>
          )}
          <ScrollView keyboardShouldPersistTaps="handled" indicatorStyle="black" style={thinDarkScrollbar}>
            {equipmentCategories.map(([key, title, rows]) => equipmentCategory(key, title, rows))}
            <Pressable accessibilityRole="link" onPress={openInventory} style={{ flexDirection: "row", alignItems: "center", gap: 5, minHeight: 32 }}>
              <Feather name="package" size={13} color={p.primary} />
              <Text style={{ color: p.primary, fontSize: 12 }}>{c("Equipment inventory / Add", "Inventario / Agregar")}</Text>
            </Pressable>
          </ScrollView>
        </View>
      )}
    </>
  );
}

/** The panels' scrollbar: thin and dark like the website's, instead of the browser's wide light default. */
export const thinDarkScrollbar = (Platform.OS === "web" ? { scrollbarWidth: "thin", scrollbarColor: "#4b4f54 transparent" } : {}) as object;
const shadow = { textShadowColor: "rgba(0,0,0,.75)", textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } };
const empty = { marginVertical: 4, marginHorizontal: 12, fontSize: 11, color: "#b3b3b3" } as const;

function RevealGroup({ title, count, primary, revealLabel, canReveal, onReveal, children }: { title: string; count: number; primary: string; revealLabel?: string; canReveal?: boolean; onReveal?: () => void; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: "#ffffff20" }}>
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 34 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${title} (${count})`} accessibilityState={{ expanded: open }} onPress={() => setOpen(value => !value)} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6, minHeight: 34 }}>
          <Feather name={open ? "chevron-down" : "chevron-right"} size={14} color={primary} />
          <Text style={{ color: "#ececec", fontSize: 12 }}>{title} ({count})</Text>
        </Pressable>
        {onReveal && (
          <Pressable accessibilityRole="button" accessibilityLabel={revealLabel} accessibilityState={{ disabled: !canReveal }} disabled={!canReveal} onPress={onReveal} style={{ width: 30, height: 30, alignItems: "center", justifyContent: "center", opacity: canReveal ? 1 : 0.4 }}>
            <Feather name="crosshair" size={16} color={primary} />
          </Pressable>
        )}
      </View>
      {open && children}
    </View>
  );
}

function RevealRow({ title, detail, disabled, onPress }: { title: string; detail: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={{ minHeight: 34, paddingVertical: 4, paddingLeft: 12, justifyContent: "center", opacity: disabled ? 0.6 : 1 }}>
      <Text style={{ color: "#ececec", fontSize: 12 }}>{title}</Text>
      <Text style={{ color: "#b3b3b3", fontSize: 10 }}>{detail}</Text>
    </Pressable>
  );
}
