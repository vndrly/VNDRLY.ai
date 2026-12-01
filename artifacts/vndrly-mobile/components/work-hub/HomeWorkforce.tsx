import React, { useEffect, useRef, useState } from "react";
import { gateDashboardCardTitle, gateDashboardRowTitle, gateDashboardTitleIcon, useGateDashboardRow } from "@/components/gate/gate-dashboard-density";
import { Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { WorkforceIncomingOffersSchema, WorkforceRosterSchema, type WorkforceRoster } from "@workspace/api-zod";
import { useRouter } from "expo-router";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { useGateCopy } from "@/components/gate/GateChrome";
import { apiFetch } from "@/lib/api";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import DismissibleModal from "@/components/DismissibleModal";
import {
  createShiftOfferAttempt,
  ShiftOfferAttemptSchema,
  submitShiftOfferAttempt,
  type ShiftOfferAttempt,
  type ShiftOfferCommand,
} from "@/lib/work-hub-shift-offer";
import { ShiftCoverageGap, type ShiftGap, type ShiftEmployee } from "./ShiftCoverageGap";

type Copy = ReturnType<typeof useGateCopy>;
type Filter = "active" | "inactive" | "unknown";
type Row = "coverage" | "shift" | "call" | "offers";
const ink = "#ececec";
const muted = "#b3b3b3";
type EmployeePath = `/field-employees/${number}`;
const FullEmployeeProfile = React.lazy(() => import("@/components/GateWebPage"));

export default function HomeWorkforce({ enabled = true, admin = false }: { enabled?: boolean; admin?: boolean } = {}) {
  const { user, activeMembershipId } = useAuth();
  const identity = JSON.stringify([user?.id, activeMembershipId, user?.role, user?.vendorRole, user?.vendorId, user?.partnerId]);
  return <Workforce key={`${identity}:${enabled}:${admin}`} identity={identity} actor={user?.id} vendor={user?.vendorId ?? undefined}
    membership={activeMembershipId ?? 0} enabled={enabled && Boolean(user?.id && user.vendorId)} admin={admin} />;
}

function Workforce({ actor, vendor, membership, identity, enabled, admin }: {
  actor?: number; vendor?: number; membership: number; identity: string; enabled: boolean; admin: boolean;
}) {
  const { primary } = useColors();
  const disclosureRow = useGateDashboardRow();
  const c = useGateCopy();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState<Row | null>(null);
  const [shiftFilter, setShiftFilter] = useState<Filter>("active");
  const [callFilter, setCallFilter] = useState<Filter>("active");
  const [profile, setProfile] = useState<ShiftEmployee | null>(null);
  const [employeePage, setEmployeePage] = useState<EmployeePath | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [journal, setJournal] = useState<ShiftOfferAttempt | "loading" | "invalid" | null>("loading");
  const current = useRef(false);
  const locked = useRef(false);
  const headers = {
    "X-VNDRLY-Actor-User": String(actor ?? ""),
    "X-VNDRLY-Vendor": String(vendor ?? ""),
    "X-VNDRLY-Membership": String(membership),
  };
  const canRequest = enabled && actor !== undefined && vendor !== undefined;
  const journalKey = `${admin ? "workforce-admin-offer" : "workforce-offer"}:${identity}`;
  const roster = useQuery({
    queryKey: ["work-hub", "workforce-roster", identity],
    queryFn: async ({ signal }) => {
      const result = WorkforceRosterSchema.parse(await apiFetch("/api/work-hub/workforce/roster", { headers, signal }));
      if (result.owner.id !== vendor) throw new Error("workforce.context_changed");
      return result;
    },
    enabled: canRequest,
    retry: false,
    refetchInterval: 15000,
  });
  const gaps = useQuery({
    queryKey: ["work-hub", "workforce-gaps", identity],
    queryFn: async ({ signal }) => {
      const result = await apiFetch<{ coverage: ShiftGap[] }>("/api/implementation-a/workforce/coverage", { headers, signal });
      if (!Array.isArray(result.coverage)) throw new Error("coverage_unavailable");
      return result.coverage.filter(gap => gap.state !== "covered" && gap.assignedCount < gap.requiredCount);
    },
    enabled: canRequest,
    retry: false,
    refetchInterval: 30000,
  });
  const incoming = useQuery({
    queryKey: ["work-hub", "workforce-incoming", identity],
    queryFn: async ({ signal }) => WorkforceIncomingOffersSchema.parse(
      await apiFetch("/api/work-hub/workforce/offers", { headers, signal }),
    ),
    enabled: admin && canRequest,
    retry: false,
    refetchInterval: 15000,
  });

  useEffect(() => {
    current.current = canRequest;
    return () => { current.current = false; };
  }, [canRequest]);

  const canOffer = canRequest && roster.isSuccess && roster.data.canManageOffers;
  useEffect(() => {
    if (!(admin ? canRequest : canOffer && expanded === "coverage") || journal !== "loading") return;
    let mounted = true;
    void AsyncStorage.getItem(journalKey).then(raw => {
      if (!mounted) return;
      const saved = raw ? ShiftOfferAttemptSchema.parse(JSON.parse(raw)) : null;
      if (saved && (saved.actorUserId !== actor || saved.vendorId !== vendor)) throw new Error("workforce.context_changed");
      setJournal(saved);
    }).catch(() => {
      if (mounted) setJournal("invalid");
    });
    return () => { mounted = false; };
  }, [admin, canRequest, canOffer, expanded, journal, actor, vendor, journalKey]);

  const assertCurrent = () => {
    if (!current.current) throw new Error("workforce.context_changed");
  };
  async function offer(command?: ShiftOfferCommand) {
    if (!canRequest || (!admin && !canOffer) || (command && !("decision" in command) && !canOffer) ||
        locked.current || journal === "loading" || journal === "invalid" || (command ? journal !== null : !journal)) return;
    locked.current = true;
    setBusy(true);
    setMessage("");
    try {
      assertCurrent();
      let saved = journal;
      if (!saved && command && actor !== undefined && vendor !== undefined) {
        saved = await createShiftOfferAttempt(actor, vendor, command);
        assertCurrent();
        await AsyncStorage.setItem(journalKey, JSON.stringify(saved));
        assertCurrent();
        setJournal(saved);
      }
      if (!saved) return;
      const receipt = await submitShiftOfferAttempt(saved, headers, assertCurrent);
      await AsyncStorage.removeItem(journalKey);
      assertCurrent();
      setJournal(null);
      setMessage(receipt.status === "pending"
        ? c("Offer saved. Awaiting the employee’s response.", "Oferta guardada. En espera de la respuesta del empleado.")
        : receipt.status === "accepted"
          ? c("Offer accepted. Assignment saved.", "Oferta aceptada. Asignación guardada.")
          : c("Offer declined.", "Oferta rechazada."));
      await queryClient.invalidateQueries({ queryKey: ["work-hub"] });
    } catch (error) {
      if (!current.current) return;
      if ((error as { rejected?: boolean } | null)?.rejected) {
        try {
          await AsyncStorage.removeItem(journalKey);
          assertCurrent();
          setJournal(null);
          setMessage(c("This request was not applied. Review the refreshed shift and employee eligibility.", "No se aplicó esta solicitud. Revise el turno actualizado y la elegibilidad del empleado."));
          await queryClient.invalidateQueries({ queryKey: ["work-hub"] });
          return;
        } catch {
          if (!current.current) return;
        }
      }
      setMessage(c("The result could not be verified. Check the saved request before trying another offer.", "No se pudo verificar el resultado. Consulte la solicitud guardada antes de otra oferta."));
    } finally {
      locked.current = false;
      if (current.current) setBusy(false);
    }
  }

  async function openChat(person: ShiftEmployee) {
    if (!canRequest || !person.canMessage || locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage("");
    try {
      assertCurrent();
      const result = await apiFetch<{ channel?: { id: string } }>("/api/work-hub/chats", {
        method: "POST", headers, body: JSON.stringify({ recipientUserId: person.userId }),
      });
      assertCurrent();
      if (!result.channel?.id) throw new Error("chat_unavailable");
      setProfile(null);
      router.push({ pathname: "/work-hub/[module]", params: { module: "chat", channel: result.channel.id } });
    } catch {
      if (current.current) setMessage(c("The conversation could not be opened. Try again.", "No se pudo abrir la conversación. Inténtelo de nuevo."));
    } finally {
      locked.current = false;
      if (current.current) setBusy(false);
    }
  }

  const staff = canRequest && roster.isSuccess ? roster.data.employees : undefined;
  const shift = {
    active: staff?.filter(person => person.onShift === true),
    inactive: staff?.filter(person => person.onShift === false),
    unknown: staff?.filter(person => person.onShift === null),
  };
  const call = {
    active: staff?.filter(person => person.onCall === "active"),
    inactive: staff?.filter(person => person.onCall === "inactive"),
    unknown: staff?.filter(person => person.onCall === "unknown"),
  };
  const coverage = canRequest && gaps.isSuccess ? gaps.data : undefined;
  const missing = c("Unavailable", "No disponible");
  const unknown = c("Unknown", "Sin verificar");
  const pending = incoming.isSuccess ? incoming.data.offers.filter(offer => offer.status === "pending") : [];
  const rows = [
    { key: "coverage", icon: "alert-triangle", label: c("Coverage Gaps", "Brechas de cobertura"), value: coverage ? `${coverage.length} ${c("open", "abiertas")}` : missing },
    { key: "shift", icon: "user-check", label: c("On Shift Now", "En turno ahora"), value: shift.active ? `${shift.active.length} ${c("on shift", "en turno")}` : missing },
    { key: "call", icon: "bell", label: c("On Call", "Guardia"), value: call.active ? `${call.active.length} ${c("on call", "de guardia")} · ${call.inactive?.length} ${c("unavailable", "no disponibles")}` : missing },
    ...(admin && pending.length ? [{ key: "offers", icon: "clock", label: c("My Shift Offers", "Mis ofertas de turno"), value: String(pending.length) } as const] : []),
  ] as const;
  const profileHref = profile?.profileHref;
  const title = admin ? c("Workforce", "Personal") : c("Shifts", "Turnos");

  return <View testID={admin ? "work-hub-native-admin-workforce" : "work-hub-native-shifts"} accessibilityLabel={title}
    style={{ backgroundColor: "#242426", borderColor: primary, borderWidth: 2, borderRadius: admin ? 14 : 16,
      paddingHorizontal: 16, paddingTop: admin ? 14 : 16, paddingBottom: admin ? 12 : 0 }}>
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, paddingBottom: 12 }}>
      <Feather name="users" size={20} color={primary} style={[gateDashboardTitleIcon, admin && { marginTop: 1 }]} />
      <View style={{ flex: 1 }}>
        <Text accessibilityRole="header" style={gateDashboardCardTitle}>{title}</Text>
        <Text style={{ color: "#a3a3a3", fontFamily: "Inter_400Regular", fontSize: 12, lineHeight: 18, marginTop: 2 }}>
          {admin ? c("Coverage, shifts, and availability", "Cobertura, turnos y disponibilidad")
            : c("A shift is a ticketed work product assignment.", "Un turno es una asignación de trabajo con ticket.")}
        </Text>
      </View>
    </View>
    {rows.map(row => <React.Fragment key={row.key}>
      <Pressable accessibilityRole="button" accessibilityLabel={row.label} accessibilityState={{ expanded: expanded === row.key }}
        onPress={() => { setMessage(""); setExpanded(value => value === row.key ? null : row.key); }}
        style={{ ...(admin ? { height: 24, paddingBottom: 1 } : disclosureRow), borderTopWidth: 1,
          borderTopColor: "#3a3a3a", flexDirection: "row", alignItems: "center", gap: 11 }}>
        <Feather name={row.icon} size={19} color={primary} />
        <Text numberOfLines={admin ? 1 : undefined} style={[gateDashboardRowTitle, { flex: 1 }]}>{row.label}</Text>
        <Text numberOfLines={admin ? 1 : undefined} style={{ color: muted, fontSize: 13, textAlign: "right", maxWidth: "45%" }}>{row.value}</Text>
        <Feather name="chevron-right" size={18} color="#a3a3a3" style={expanded === row.key ? { transform: [{ rotate: "90deg" }] } : undefined} />
      </Pressable>
      {expanded === row.key && <View style={{ paddingLeft: 30, paddingBottom: 8 }}>
        {row.key === "coverage" && (!coverage?.length
          ? <Text accessibilityRole="text" style={{ color: muted, paddingVertical: 9 }}>{coverage ? c("No recorded coverage gaps.", "No hay brechas de cobertura registradas.") : missing}</Text>
          : coverage.map(gap => <ShiftCoverageGap key={gap.id} gap={gap} headers={headers} identity={identity}
            staff={staff ?? []} canOffer={canOffer} disabled={busy || journal !== null} onSelect={setProfile} onOffer={offer}
            onOpenShift={() => router.push({ pathname: "/work-hub/[module]", params: { module: "calendar", shift: gap.shiftId } })}
            c={c} />))}
        {!admin && row.key === "coverage" && canOffer && journal === "invalid" && <Text accessibilityRole="alert" style={{ color: muted }}>{c("A saved request could not be verified. Do not create a replacement request.", "No se pudo verificar una solicitud guardada. No cree otra solicitud.")}</Text>}
        {!admin && row.key === "coverage" && canOffer && journal && typeof journal === "object" &&
          <ShiftAction disabled={busy} label={c("Check saved offer request", "Consultar solicitud de oferta guardada")} onPress={() => void offer()} />}
        {!admin && row.key === "coverage" && message && !profile && <Text accessibilityLiveRegion="polite" style={{ color: muted, paddingVertical: 9 }}>{message}</Text>}
        {row.key === "shift" && <EmployeeFilters people={shift} value={shiftFilter} setValue={setShiftFilter} labels={[c("On Shift", "En turno"), c("Off Shift", "Fuera de turno")]} onSelect={setProfile} c={c} />}
        {row.key === "call" && <EmployeeFilters people={call} value={callFilter} setValue={setCallFilter} labels={[c("Available", "Disponibles"), c("Unavailable", "No disponibles")]} onSelect={setProfile} c={c} />}
        {row.key === "offers" && pending.map(item => <View key={item.id} style={{ borderTopWidth: 1, borderColor: "#3a3a3a", paddingVertical: 8 }}>
          <Text style={gateDashboardRowTitle}>{item.shiftTitle}</Text>
          <Text style={{ color: muted, fontSize: 12 }}>{new Date(item.startsAt).toLocaleString()} – {new Date(item.endsAt).toLocaleString()}</Text>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <ShiftAction disabled={busy || journal !== null} label={c("Accept", "Aceptar")}
              onPress={() => void offer({ shiftId: item.shiftId, offerId: item.id, expectedVersion: item.shiftVersion, decision: "accepted" })} />
            <ShiftAction disabled={busy || journal !== null} label={c("Decline", "Rechazar")}
              onPress={() => void offer({ shiftId: item.shiftId, offerId: item.id, expectedVersion: item.shiftVersion, decision: "declined" })} />
          </View>
        </View>)}
      </View>}
    </React.Fragment>)}
    {admin && staff && <Text style={{ color: muted, fontSize: 12, marginTop: 8 }}>
      {roster.data?.scope === "self" ? c("Your record", "Su registro")
        : roster.data?.scope === "managed_sites" ? c("Employees at your managed sites", "Empleados de sus sitios administrados")
          : c("Company gatekeepers", "Personal de acceso de la empresa")}
      {!!call.unknown?.length && ` · ${call.unknown.length} ${unknown.toLowerCase()}`}
    </Text>}
    {admin && incoming.isError && <Text style={{ color: muted, fontSize: 12 }}>{c("Shift offers are unavailable.", "Las ofertas de turno no están disponibles.")}</Text>}
    {admin && journal === "invalid" && <Text accessibilityRole="alert" style={{ color: muted }}>
      {c("A saved request could not be verified. Do not create a replacement request.", "No se pudo verificar una solicitud guardada. No cree otra solicitud.")}
    </Text>}
    {admin && journal && typeof journal === "object" &&
      <ShiftAction disabled={busy} label={c("Check saved offer request", "Consultar solicitud de oferta guardada")} onPress={() => void offer()} />}
    {admin && message && !profile && <Text accessibilityLiveRegion="polite" style={{ color: muted }}>{message}</Text>}
    {profile && <DismissibleModal visible dismissLabel="close" onRequestClose={() => {
      if (employeePage) setEmployeePage(null);
      else { setProfile(null); setMessage(""); }
    }}>
      {employeePage ? <React.Suspense fallback={<Text style={{ color: muted }}>{c("Loading employee profile…", "Cargando perfil del empleado…")}</Text>}>
        <FullEmployeeProfile path={employeePage} />
      </React.Suspense> : <View style={{ padding: 20, gap: 12 }}>
        <Text accessibilityRole="header" style={{ color: ink, fontSize: 20, fontWeight: "700" }}>{profile.name}</Text>
        <Text style={{ color: muted }}>{c("Employee work profile", "Perfil laboral del empleado")}</Text>
        <Text style={{ color: ink }}>{c("Shift", "Turno")} · {profile.onShift === null ? unknown : profile.onShift ? c("On Shift", "En turno") : c("Off Shift", "Fuera de turno")}</Text>
        <Text style={{ color: ink }}>{c("On Call", "Guardia")} · {profile.onCall === "unknown" ? unknown : profile.onCall === "active" ? c("Available", "Disponible") : missing}</Text>
        {profile.assignment && <Text style={{ color: ink }}>{c("Assignment", "Asignación")} · {profile.assignment}</Text>}
        {profileHref && /^\/field-employees\/[1-9]\d*$/.test(profileHref) &&
          <ShiftAction label={c("Open employee profile", "Abrir perfil del empleado")} onPress={() => {
            if (admin) {
              setProfile(null);
              router.push({ pathname: "/employee/[id]", params: { id: profileHref.split("/").at(-1)! } });
            } else setEmployeePage(profileHref as EmployeePath);
          }} />}
        {profile.canMessage && <ShiftAction disabled={busy} label={c("Message employee", "Enviar mensaje al empleado")} onPress={() => void openChat(profile)} />}
        {message && <Text accessibilityLiveRegion="polite" style={{ color: muted }}>{message}</Text>}
      </View>}
    </DismissibleModal>}
  </View>;
}

function ShiftAction({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
    style={{ minHeight: 44, justifyContent: "center", opacity: disabled ? 0.5 : 1 }}>
    <Text style={{ color: ink, fontWeight: "600" }}>{label}</Text>
  </Pressable>;
}

function EmployeeFilters({ people, value, setValue, labels, onSelect, c }: {
  people: Record<Filter, WorkforceRoster["employees"] | undefined>;
  value: Filter; setValue: (filter: Filter) => void; labels: [string, string]; onSelect: (employee: ShiftEmployee) => void; c: Copy;
}) {
  const filters = [
    { key: "active", label: labels[0] },
    { key: "inactive", label: labels[1] },
    { key: "unknown", label: c("Unknown", "Sin verificar") },
  ] as const;
  const selected = people[value];
  return <>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingVertical: 6 }}>
      {filters.filter(filter => filter.key !== "unknown" || !!people.unknown?.length).map(filter => (
        <Pressable key={filter.key} accessibilityRole="button" accessibilityState={{ selected: value === filter.key }}
          onPress={() => setValue(filter.key)} style={{ borderColor: value === filter.key ? "#a3a3a3" : "#3a3a3a",
            borderWidth: 1, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6 }}>
          <Text style={{ color: ink }}>{filter.label} · {people[filter.key]?.length ?? "—"}</Text>
        </Pressable>
      ))}
    </View>
    {selected?.length ? selected.map(person => (
      <Pressable key={person.userId} accessibilityRole="button" accessibilityLabel={person.name} onPress={() => onSelect(person)}
        style={{ borderTopWidth: 1, borderTopColor: "#3a3a3a", paddingVertical: 9, flexDirection: "row", alignItems: "center" }}>
        <View style={{ flex: 1 }}><Text style={{ color: ink, fontWeight: "600" }}>{person.name}</Text>
          {person.assignment && <Text style={{ color: muted, fontSize: 12 }}>{person.assignment}</Text>}</View>
        <Feather name="chevron-right" size={18} color="#a3a3a3" />
      </Pressable>
    )) : <Text style={{ color: muted, paddingVertical: 9 }}>{selected ? c("No employees in this list.", "No hay empleados en esta lista.") : c("Unavailable", "No disponible")}</Text>}
  </>;
}
