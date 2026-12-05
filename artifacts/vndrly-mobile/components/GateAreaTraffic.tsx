import React, { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import * as Crypto from "expo-crypto";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { useGateOperatingContext } from "@/hooks/use-gate-operating-context";
import {
  readGateAreaTraffic,
  recordGateMovement,
  type GateMovementCommand,
  parallelGateGroup,
} from "@/lib/gate-traffic";
import { gatekeeperCheckOut } from "@/lib/gatekeeper";
import { gateActivityVisits, gateLogMatches } from "@/lib/gate-activity-visits";
import GatePulse from "./GatePulse";
import { isPendingOuterCheckout, isPendingInnerArrival, type AreaVisit } from "@workspace/gate-booth";
import { ModalPressable as Pressable } from "./ModalDraft";
import TogglePillButton from "./TogglePillButton";
import GateVisitActions from "./GateVisitActions";
import WorkHubMiniCardButton from "./work-hub/WorkHubMiniCardButton";
import { gateDashboardRowTitle } from "./gate/gate-dashboard-density";
/** Native interaction adapter. Destination is intent; only a confirmed enter changes presence. */
export default function GateAreaTraffic({
  siteId,
  gateId,
  history = false,
  view = "on_site",
  onSiteExit,
  exitAction,
  checkoutReviewIds,
  clearCheckoutReview,
  search = "",
}: {
  siteId: number | null;
  gateId?: string;
  history?: boolean;
  view?: "arrivals" | "on_site" | "departures" | "checked_out";
  /** Records a site check-out with the page's exit photos instead of a bare check-out. */
  onSiteExit?: (visitId: number) => Promise<void>;
  checkoutReviewIds?: number[];
  clearCheckoutReview?: () => void;
  exitAction?: (visitId: number) => React.ReactNode;
  /** Gate log search box text; narrows the live rows. */
  search?: string;
}) {
  const { user, activeMembershipId } = useAuth(),
    { t, i18n } = useTranslation(),
    colors = useColors(),
    cache = useQueryClient(),
    operating = useGateOperatingContext();
  const query = useQuery({
    queryKey: ["gate-area-traffic", user?.id, activeMembershipId, siteId,gateId],
    queryFn: () => readGateAreaTraffic(siteId!,gateId),
    enabled: !!siteId,
    refetchInterval: 15000,
    retry: false,
  });
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [destinations, setDestinations] = useState<Record<number, string>>({});
  const [showAll, setShowAll] = useState(false);
  const [checkoutPending, setCheckoutPending] = useState<number | null>(null);
  const [openHistory, setOpenHistory] = useState<Record<number, boolean>>({});
  const c = (en: string, es: string) => i18n?.language?.startsWith("es") ? es : en;
  const timeLabel = (value: string) => new Date(value).toLocaleString(i18n?.language?.startsWith("es") ? "es-US" : "en-US");
  const lock = useRef(false),
    operation = useRef<{ key: string; id: string } | null>(null);
  useEffect(() => {
    setDestinations({});
    setMessage("");
    setShowAll(false);
    setCheckoutPending(null);
    setOpenHistory({});
  }, [siteId, gateId, activeMembershipId]);
  const gates = query.data?.gates ?? [],
    gate = gates.find((row) => row.id === gateId),
    area = gate?.topology?.area;
  const allowed =
    !busy &&
    !query.isError &&
    operating.canOperate(siteId ?? undefined, gateId) &&
    !!gateId &&
    !!query.data?.movementGateIds.includes(gateId);
  /** Held only by the gate re-check: keep the buttons bright instead of dimming them every refresh. */
  const steady =
    !busy &&
    !query.isError &&
    !!operating.holdsGate?.(siteId ?? undefined, gateId) &&
    !!gateId &&
    !!query.data?.movementGateIds.includes(gateId);
  const siblings = parallelGateGroup(gates, gateId);
  const rows = !history ? [] : (query.data?.visits ?? []).filter(v => {
    if (!gate) return false;
    if (!area && v.entryGateId && !gates.some(item => item.siteId !== gate.siteId)) {
      let anchor = v.entryGateId;
      const seen = new Set<string>();
      while (!seen.has(anchor)) {
        seen.add(anchor);
        const upstream = gates.find(item => item.id === anchor)?.topology?.parentGateId;
        if (!upstream) break;
        anchor = upstream;
      }
      if (!siblings.has(anchor)) return false;
    }
    if (showAll) return !v.checkOutTime;
    return !area || gates.find(item => item.id === v.presence.currentGateId)?.topology?.area === area || v.movements.some(m => m.area === area);
  });
  const inArea = (id: string | null) =>
    !!area && gates.find((g) => g.id === id)?.topology?.area === area;
  async function act(visitId: number, kind: GateMovementCommand["kind"] | "site_exit") {
    if (lock.current || !allowed || !siteId || !gateId) return;
    const destination =
      destinations[visitId] ?? (kind === "leave" ? "site_exit" : "remain");
    const parent =
      gates.find((g) => g.id === gate?.topology?.parentGateId) ?? gate;
    const named = parent?.topology?.destinations ?? [];
    const body = {
      siteId,
      gateId,
      visitId,
      kind,
      ...(kind === "enter"
        ? {}
        : destination === "site_exit" || destination === "remain"
          ? { destination }
          : named.some((d) => d.id === destination)
            ? { destinationId: destination }
            : { destinationGateId: destination }),
    } as Omit<GateMovementCommand, "operationId">;
    const key = JSON.stringify(body);
    if (operation.current?.key !== key)
      operation.current = { key, id: Crypto.randomUUID() };
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (kind === "site_exit") {
        if (onSiteExit) await onSiteExit(visitId);
        else await gatekeeperCheckOut(visitId, undefined, { gateStationId: gateId });
      } else await recordGateMovement({ ...body, operationId: operation.current.id } as GateMovementCommand);
      operation.current = null;
      setMessage(t("gateMovement.saved"));
      await Promise.all(
        [
          "gate-area-traffic",
          "gatekeeper-visits",
          "gatekeeper-departures",
          "gate-history-report",
          "gate-coverage-map",
        ].map((key) => cache.invalidateQueries({ queryKey: [key] })),
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : t("gateMovement.failed"),
      );
      await query.refetch();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (!siteId) return null;
  if (query.isError)
    return (
      <View style={{ gap: 8 }}><Text accessibilityRole="alert" style={{ color: colors.foreground }}>{history ? c("Site movements could not be refreshed. Presence is unknown until refreshed.", "No se pudieron actualizar los movimientos. La presencia es desconocida hasta actualizar.") : t("gateMovement.failed")}</Text>{history && <TogglePillButton onPress={() => void query.refetch()}>{c("Retry", "Reintentar")}</TogglePillButton>}</View>
    );
  if (
    !gate ||
    !gates.some((g) => g.topology?.area || g.topology?.destinations?.length)
  )
    return null;
  const parent =
    gates.find((g) => g.id === gate.topology?.parentGateId) ?? gate;
  const options = (
    parent.topology?.destinations?.length
      ? parent.topology.destinations.map((d) => ({
          id: d.id,
          name: d.name,
          gateId: d.gateId,
        }))
      : gates
          .filter((g) => g.active && g.topology?.area)
          .map((g) => ({ id: g.id, name: g.name, gateId: g.id }))
  ).filter(
    (d) =>
      !area || gates.find((g) => g.id === d.gateId)?.topology?.area !== area,
  );
  const movementLabel = (m: AreaVisit["movements"][number]) => `${timeLabel(m.at)} · ${m.gateName} · ${m.actorName ?? (m.actorId ? `User ${m.actorId}` : c("Gatekeeper", "Portero"))} · ${m.kind === "enter" ? c("Entered", "Entrada") : m.kind === "leave" ? c("Left area", "Salida del área") : m.kind === "route" ? c("Destination updated", "Destino actualizado") : m.kind === "edit" ? c("Edited", "Editado") : m.kind === "undo_site_exit" ? c("Checkout undone", "Salida revertida") : c("Left site", "Salida del sitio")}${m.note ? ` · ${m.note}` : ""}${m.destination !== "remain" ? ` → ${m.destination === "site_exit" ? c("Main Gate", "Acceso principal") : m.destination}` : ""}`;
  if (history) return <View style={{ gap: 12 }}>
    {!!area && <Pressable accessibilityRole="button" accessibilityState={{ selected: showAll }} onPress={() => setShowAll(value => !value)}><Text style={{ color: colors.primary, fontSize: 14 }}>{showAll ? c("Show this gate’s queue", "Mostrar lista de este acceso") : c("Find someone already on site / unexpected arrival", "Buscar persona en el sitio / llegada no prevista")}</Text></Pressable>}
    {!!message && <Text accessibilityRole="alert" style={{ color: "#f4f4f4", fontSize: 14 }}>{message}</Text>}
    {!allowed && <Text style={{ color: "#f4f4f4", fontSize: 14 }}>{c("View only — you cannot record movements at this gate.", "Solo lectura — no puede registrar movimientos en este acceso.")}</Text>}
    {!rows.length && <Text style={{ color: "#aaa", fontSize: 14 }}>{c("No internal movements in this queue.", "No hay movimientos internos en esta lista.")}</Text>}
    {rows.map(v => {
      const isInner = !!area;
      const isIn = inArea(v.presence.currentGateId);
      const canEnter = isInner && !isIn && (v.presence.expectedGateId === gateId || showAll);
      const canLeave = isInner && (isIn || showAll && !gates.find(item => item.id === v.presence.currentGateId)?.topology?.area);
      const canRoute = false;
      const hours = v.checkInTime ? Math.max(0, (Date.now() - Date.parse(v.checkInTime)) / 3_600_000) : 0;
      return <View key={v.id} style={{ borderWidth: 1, borderColor: "#4a4a4a", borderRadius: 8, backgroundColor: "#27272a", padding: 12, gap: 8 }}>
        <Text style={{ color: "#f4f4f4", fontWeight: "700", fontSize: 14 }}>{v.firstName} {v.lastName}</Text>
        <Text style={{ color: "#d8d8d8", fontSize: 14 }}>{[v.company, v.vehiclePlate].filter(Boolean).join(" · ")}</Text>
        <Text style={{ color: "#d8d8d8", fontSize: 14 }}>{v.presence.label}</Text>
        {!v.checkOutTime && <View style={{ gap: 8 }}>
          {canEnter && <TogglePillButton disabled={!allowed} onPress={() => void act(v.id, "enter")}>{c("Confirm arrival", "Confirmar llegada")}</TogglePillButton>}
          {(canLeave || canRoute) && <>
            <Text style={{ color: "#d8d8d8", fontSize: 14 }}>{c("Next destination", "Próximo destino")}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {(isInner ? [{ id: "site_exit", name: c("Leaving site", "Salir del sitio") }, { id: "remain", name: c("Remaining on site", "Permanecer en el sitio") }, ...options] : [{ id: "remain", name: c("Remaining on site", "Permanecer en el sitio") }, ...options]).map(option => <TogglePillButton key={option.id} disabled={!allowed} onPress={() => setDestinations(current => ({ ...current, [v.id]: option.id }))}>{(destinations[v.id] ?? (isInner ? "site_exit" : "remain")) === option.id ? "✓ " : ""}{option.name}</TogglePillButton>)}
            </View>
            <TogglePillButton disabled={!allowed} onPress={() => void act(v.id, isInner ? "leave" : "route")}>{isInner ? c("Check out", "Registrar salida") : c("Set destination", "Establecer destino")}</TogglePillButton>
          </>}
          {!isInner && <TogglePillButton disabled={!allowed} onPress={() => void act(v.id, "site_exit")}>{c("Check out", "Registrar salida")}</TogglePillButton>}
        </View>}
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}><GateVisitActions siteId={siteId} gateId={gate.id} visit={v} disabled={!allowed} allowUndo={!isInner && v.movements.some(m => m.kind === "site_exit")} /></View>
        <Text style={{ color: "#d8d8d8", fontSize: 13, fontWeight: "600" }}>{c("Movement history", "Historial de movimientos")} ({v.movements.length})</Text>
        {v.movements.map(m => <Text key={m.operationId} style={{ color: "#aaa", fontSize: 12 }}>{movementLabel(m)}</Text>)}
        {!!v.checkInTime && <Text style={{ color: "#aaa", fontSize: 12 }}>{c("Time on site", "Tiempo en el sitio")}: {Math.floor(hours)}:{String(Math.floor(hours * 60) % 60).padStart(2, "0")}</Text>}
      </View>;
    })}
  </View>;
  const root = !area;
  const visits = gateActivityVisits(query.data, gateId, view, showAll)
    .filter(v => gateLogMatches(search, [`${v.firstName ?? ""} ${v.lastName ?? ""}`, v.company, v.vehiclePlate]));
  return <View testID="gate-area-traffic" style={{ gap: 8 }}>
    {!!area && view !== "checked_out" && <Pressable accessibilityRole="button" accessibilityState={{ selected: showAll }} onPress={() => setShowAll(value => !value)}><Text style={{ color: colors.primary, fontSize: 13 }}>{showAll ? c("Show this gate’s queue", "Mostrar lista de este acceso") : c("Find someone already on site / unexpected arrival", "Buscar persona en el sitio / llegada no prevista")}</Text></Pressable>}
    {!visits.length && <Text style={{ color: "#aaa", fontSize: 13 }}>{c("No internal movements in this queue.", "No hay movimientos internos en esta lista.")}</Text>}
    {visits.map(v => {
      const awaitingArrival = Boolean(area && gateId && isPendingInnerArrival(v, gateId));
      const readyToCheckOut = root && isPendingOuterCheckout(v);
      const pending = awaitingArrival || readyToCheckOut;
      const hours = v.checkInTime ? Math.max(0, (Date.now() - Date.parse(v.checkInTime)) / 3_600_000) : 0;
      const currentArea = gates.find(item => item.id === v.presence.currentGateId)?.topology?.area;
      const isIn = inArea(v.presence.currentGateId);
      const canEnter = !!area && !isIn && (v.presence.expectedGateId === gateId || showAll);
      const canLeaveArea = !!area && (isIn || (showAll && !currentArea));
      const confirming = checkoutPending === v.id || checkoutReviewIds?.includes(v.id);
      const historyOpen = !!openHistory[v.id];
      const overdue = view === "on_site" && hours >= 48;
      const aged = view === "on_site" && hours >= 24;
      const borderColor = pending ? "#4ade80" : overdue ? "#f87171" : aged ? "#fbbf24" : "rgba(255,255,255,0.2)";
      const visitorDetails = [v.company, v.vehiclePlate].filter(Boolean).join(" · ");
      return <View key={v.id} testID={`gate-area-row-${v.id}`} style={{ borderWidth: 1, borderColor, borderRadius: 14, backgroundColor: "#27272a", paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6, gap: 6 }}>
          <View style={{ minWidth: 0, gap: 2 }}>
            <Text style={gateDashboardRowTitle}>{v.firstName} {v.lastName}</Text>
            <Text style={{ color: "#d8d8d8", fontSize: 12 }}>
              {visitorDetails}{visitorDetails ? " · " : ""}
              {view === "on_site" && !!v.checkInTime && <><Text style={{ color: overdue ? "#f87171" : aged ? "#fbbf24" : "#d8d8d8" }}>{c("Time on site", "Tiempo en el sitio")}: {Math.floor(hours)}:{String(Math.floor(hours * 60) % 60).padStart(2, "0")}</Text>{" · "}</>}
              {!readyToCheckOut && <Text style={{ color: awaitingArrival ? "#4ade80" : "#d8d8d8" }}>
                {awaitingArrival ? c("Pending arrival", "Llegada pendiente") : view === "checked_out" ? c("Checked Out", "Salida registrada") : root && v.presence.expectedGateId ? c("Checked In", "Entrada registrada") : v.presence.label}
              </Text>}
            </Text>
          </View>
          {readyToCheckOut && <GatePulse active>
            <Text style={{ color: "#4ade80", fontWeight: "600" }}>{c("Ready to check out", "Listo para registrar salida")}</Text>
          </GatePulse>}
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            {root && !v.checkOutTime && exitAction?.(v.id)}
            {!v.checkOutTime && canEnter && <WorkHubMiniCardButton disabled={!allowed} inactive={steady} onPress={() => void act(v.id, "enter")}>{c("Confirm arrival", "Confirmar llegada")}</WorkHubMiniCardButton>}
            {!v.checkOutTime && (canLeaveArea || root) && (confirming ? <>
              <WorkHubMiniCardButton testID={`gate-confirm-checkout-${v.id}`} disabled={!allowed} inactive={steady} onPress={() => { setCheckoutPending(null); clearCheckoutReview?.(); void act(v.id, root ? "site_exit" : "leave"); }}>{c("Confirm", "Confirmar")}</WorkHubMiniCardButton>
              <WorkHubMiniCardButton disabled={busy} onPress={() => { setCheckoutPending(null); clearCheckoutReview?.(); }}>{c("Cancel", "Cancelar")}</WorkHubMiniCardButton>
            </> : <WorkHubMiniCardButton testID={`gate-checkout-${v.id}`} disabled={!allowed} inactive={steady} onPress={() => setCheckoutPending(v.id)}>{c("Check out", "Registrar salida")}</WorkHubMiniCardButton>)}
            {!!gateId && <GateVisitActions siteId={siteId} gateId={gateId} visit={v} disabled={!allowed} inactive={steady} allowUndo={root && v.movements.some(m => m.kind === "site_exit")} />}
          </View>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: historyOpen }} style={{ borderTopWidth: 1, borderTopColor: "#414145", paddingTop: 4 }} onPress={() => setOpenHistory(current => ({ ...current, [v.id]: !historyOpen }))}>
          <Text style={gateDashboardRowTitle}>{c("Movement history", "Historial de movimientos")} ({v.movements.length}) {historyOpen ? "⌄" : "›"}</Text>
        </Pressable>
        {historyOpen && v.movements.map(m => <Text key={m.operationId} style={{ color: "#aaa", fontSize: 12 }}>{movementLabel(m)}</Text>)}
      </View>;
    })}
  </View>;
}
