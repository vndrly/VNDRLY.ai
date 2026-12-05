import { isPendingInnerArrival, isPendingOuterCheckout, parallelGateGroup, type AreaVisit, type GateAreaTrafficResponse } from "@workspace/gate-booth";
import { plateMatchesSearch } from "@workspace/plate-state";

export function gateVisitMatchesSearch(
  visit: Pick<AreaVisit, "firstName" | "lastName" | "company" | "vehiclePlate" | "plateState">,
  search: string,
): boolean {
  const query = search.toLowerCase();
  const name = `${visit.firstName} ${visit.lastName}`.toLowerCase();
  return name.includes(query) || Boolean(visit.company?.toLowerCase().includes(query)) ||
    plateMatchesSearch(visit.plateState, visit.vehiclePlate, query);
}

/** A later movement by the same visitor is new activity even if totals are unchanged. */
export function gateActivityEventKey(visit: AreaVisit, view: "arrivals" | "on_site" | "departures", gateId?: string): string {
  const relevant = visit.movements.filter(movement => view === "departures"
    ? movement.kind === "leave" && movement.gateId === gateId || movement.kind === "site_exit"
    : view === "arrivals"
      ? (visit.presence.expectedGateId === gateId && (movement.kind === "route" || movement.kind === "leave")) || movement.kind === "enter" && movement.gateId === gateId
      : movement.kind === "enter");
  const latest = relevant.reduce<typeof relevant[number] | undefined>((last, movement) =>
    !last || Date.parse(movement.at) >= Date.parse(last.at) ? movement : last, undefined);
  return `visit:${visit.id}:${view === "departures" ? visit.checkOutTime ?? "" : ""}:${latest?.operationId ?? ""}`;
}

/** Shared by the movement list and its counters so both use the same gate scope. */
export function gateActivityVisits(
  data: GateAreaTrafficResponse | undefined,
  gateId: string | undefined,
  view: "arrivals" | "on_site" | "departures" | "checked_out" | "all",
  showAll = false,
): AreaVisit[] {
  const gates = data?.gates ?? [];
  const gate = gates.find(row => row.id === gateId);
  if (!gate || !gates.some(row => row.topology?.area || row.topology?.destinations?.length)) return [];
  const area = gate.topology?.area;
  const root = !area;
  const rootGates = parallelGateGroup(gates, gateId);
  const visits = (data?.visits ?? []).filter(visit => {
    if (root && visit.entryGateId && !gates.some(g=>g.siteId!==gate.siteId)) {
      let anchor = visit.entryGateId;
      const seen = new Set<string>();
      while (!seen.has(anchor)) {
        seen.add(anchor);
        const upstream = gates.find(item => item.id === anchor)?.topology?.parentGateId;
        if (!upstream) break;
        anchor = upstream;
      }
      if (!rootGates.has(anchor)) return false;
    }
    if (view === "checked_out") {
      return root
        ? Boolean(visit.checkOutTime || isPendingOuterCheckout(visit))
        : Boolean(visit.checkOutTime && visit.movements.some(movement => movement.area === area || movement.gateId === gateId));
    }
    if (view === "on_site") {
      if (visit.checkOutTime) return false;
      if (root) return !isPendingOuterCheckout(visit);
      return showAll || gates.find(row => row.id === visit.presence.currentGateId)?.topology?.area === area || isPendingInnerArrival(visit, gate.id);
    }
    if (showAll) return !visit.checkOutTime;
    if (view === "arrivals") return (root && visit.entryGateId === gateId) || visit.presence.expectedGateId === gateId || visit.movements.some(movement => movement.gateId === gateId && movement.kind === "enter");
    if (view === "departures") return root ? visit.presence.expectedSiteExit || !!visit.checkOutTime : visit.movements.some(movement => movement.gateId === gateId && movement.kind === "leave");
    const inside = gates.find(row => row.id === visit.presence.currentGateId)?.topology?.area === area;
    return root || inside || visit.movements.some(movement => movement.area === area);
  });
  // Keep the vehicles that need action above completed checkouts.
  return view === "checked_out"
    ? visits.sort((a, b) => Number(Boolean(a.checkOutTime)) - Number(Boolean(b.checkOutTime)))
    : visits;
}
