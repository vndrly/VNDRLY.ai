import { GateSurfaceNotice } from "@/components/gate-surface-notice";
import { useGateSelectorOptions } from "@/hooks/use-gate-selector-options";
import { CardHeading } from "@/components/ui/card-heading";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearch } from "wouter";
import { ClipboardList, MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import { evaluateGpsFence, type ShiftNote, type ShiftNotesResponse } from "@workspace/gate-booth";
import { useAuth } from "@/hooks/use-auth";
import { changeOverRequest as request } from "@/lib/change-over-api";
import ContentPaneBackLink from "./content-pane-back-link";
import { FIELD_OPS_PAGE_CLASS } from "@/lib/field-ops-content-pane";
import { embeddedIosGatePage } from "@/lib/gate-dashboard-session";
import { gateDashboardSelectorLabel } from "@/lib/warwick-gate-label";
import { BrandedInput } from "./work-hub/chrome";
import GateSiteGateSelect from "./gate-site-gate-select";
import { GateShiftNoteContent } from "./gate-shift-note-content";
import { GateReportToolbar } from "./gate-report-toolbar";
import "./gate-dashboard.css";
import "./workday-controls.css";

type Gate = { id: string; name: string; siteId: number; siteName: string; active?: boolean; latitude?: number | null; longitude?: number | null; siteLatitude?: number | null; siteLongitude?: number | null; geofenceRadiusM?: number };
const noteTime = (value: string, es: boolean) => new Intl.DateTimeFormat(es ? "es-US" : "en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) + " CT";
function NoteRow({ note, gate, es, renderSnapshot }: { note: ShiftNote; gate: Gate; es: boolean; renderSnapshot?: (note: ShiftNote) => ReactNode }) {
  const cache = useQueryClient(), [viewed, setViewed] = useState(Boolean(note.viewed_at));
  return <details className="gate-panel-disclosure gate-note-list-record" onToggle={event => {
    if (!event.currentTarget.open || viewed) return;
    setViewed(true);
    void request(`/${gate.id}/notes/${note.id}/viewed`, {}).then(() => cache.invalidateQueries({ queryKey: ["gate-recent-shift-notes"] })).catch(() => setViewed(false));
  }}>
    <summary><span className="min-w-0 flex-1"><strong>{noteTime(note.filed_at ?? note.created_at ?? note.acknowledged_at, es)}</strong><small>{note.station_name?`${note.station_name} · `:''}{note.outgoing_name} → {note.incoming_name}</small></span></summary>
    <div className="gate-panel-detail">
      <GateShiftNoteContent note={note} />
      {renderSnapshot && <details><summary>{es ? "Registro guardado" : "Saved shift record"}</summary><ul>{note.summary.facts.map(fact => <li key={fact.id}>{fact.text}</li>)}</ul>{renderSnapshot(note)}</details>}
      <Link className="underline" style={{ color: "var(--brand-primary)" }} href={`/gate/shift-notes?${new URLSearchParams({ siteId: String(gate.siteId), stationId: gate.id, handoffId: note.id })}`}>{es ? "Abrir registro completo del turno" : "Open full shift record"}</Link>
    </div>
  </details>;
}
function GateNotesGroup({ gate, initialOpen, search, es, identity, linkedNote, renderSnapshot }: { gate: Gate; initialOpen: boolean; search: string; es: boolean; identity: string; linkedNote?: string | null; renderSnapshot?: (note: ShiftNote) => ReactNode }) {
  const [open, setOpen] = useState(initialOpen);
  useEffect(() => { if (initialOpen) setOpen(true); }, [initialOpen]);
  const notes = useInfiniteQuery({
    queryKey: ["gate-shift-notes-by-gate", identity, gate.siteId, gate.id, search, 30, linkedNote],
    initialPageParam: null as { before: string; beforeId?: string } | null,
    queryFn: ({ pageParam }) => request<ShiftNotesResponse>(`/${gate.id}/notes?${new URLSearchParams({ ...(linkedNote ? { handoffId: linkedNote } : { days: "30" }), ...(search ? { search } : {}), ...(pageParam ?? {}) })}`),
    getNextPageParam: page => page.nextBefore ? { before: page.nextBefore, ...(page.nextBeforeId ? { beforeId: page.nextBeforeId } : {}) } : undefined,
    enabled: open || initialOpen,
    retry: false,
  });
  const rows = [...new Map((notes.data?.pages.flatMap(page => page.rows) ?? []).filter(note => (note as ShiftNote & { station_id?: string }).station_id === gate.id).map(note => [note.id, note])).values()];
  return <details className="gate-panel-disclosure gate-notes-gate-group" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><MapPin aria-hidden="true" /><span className="min-w-0 flex-1">{gate.siteName} | {gate.name}</span><small>{notes.isSuccess ? `${rows.length}${notes.hasNextPage ? "+" : ""}` : ""}</small></summary>
    {open && <div className="gate-notes-gate-content">
      {notes.isPending && <></>}
      {notes.isError && <GateSurfaceNotice><p role="alert">{es ? "No se pudieron cargar las notas. Cierra y vuelve a abrir para reintentar." : "Shift notes could not be loaded. Close and reopen to retry."}</p></GateSurfaceNotice>}
      {notes.isSuccess && !rows.length && <></>}
      {rows.map(note => <NoteRow key={note.id} note={note} gate={gate} es={es} renderSnapshot={linkedNote ? renderSnapshot : undefined} />)}
      {notes.hasNextPage && <button type="button" className="gate-history-filter mt-2" disabled={notes.isFetchingNextPage} onClick={() => void notes.fetchNextPage()}>{es ? "Cargar más de los últimos 30 días" : "Load more from the last 30 days"}</button>}
    </div>}
  </details>;
}
export default function GateShiftNotesList({ renderSnapshot, embedded = false, stationId, hideHeading = false }: { hideHeading?: boolean; renderSnapshot?: (note: ShiftNote) => ReactNode; embedded?: boolean; stationId?: string }) {
  const { user } = useAuth(), { i18n } = useTranslation();
  const es = i18n.language?.startsWith("es") ?? false, params = new URLSearchParams(useSearch());
  const linkedNote = params.get("handoffId");
  const [search, setSearch] = useState("");
  const [selectedGateId, setSelectedGateId] = useState(stationId ?? params.get("stationId") ?? "");
  useEffect(() => {
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<{ field?: string; value?: string }>).detail;
      if (!detail || typeof detail.value !== "string") return;
      if (detail.field === "gate") setSelectedGateId(detail.value);
      if (detail.field === "search") setSearch(detail.value);
    };
    window.addEventListener("gate-native-shift-notes-header", receive);
    return () => window.removeEventListener("gate-native-shift-notes-header", receive);
  }, []);
  const [gpsPosition, setGpsPosition] = useState<{ latitude: number; longitude: number } | null>(null);
  useEffect(() => {
    if (!user || !navigator.geolocation) return;
    const watch = navigator.geolocation.watchPosition(position => setGpsPosition({ latitude: position.coords.latitude, longitude: position.coords.longitude }), () => setGpsPosition(null), { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
    return () => navigator.geolocation.clearWatch(watch);
  }, [user?.userId]);
  const identity = JSON.stringify([user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId]);
  const choices = useGateSelectorOptions();
  const mapDetails = useQuery({ queryKey: ["gate-shift-note-map-details", identity],
    queryFn: async () => {
      const result = await request<{ gates: Gate[] }>("/map?includeInactive=true");
      if (!Array.isArray(result.gates)) throw new Error("Invalid gate map details");
      return result;
    }, enabled: Boolean(user?.userId), retry: false, staleTime: 60_000 });
  const discovery = { ...choices, data: choices.data?.gates.map(gate => {
    const site = choices.data!.sites.find(site => site.id === gate.siteId)!;
    const details = mapDetails.data?.gates.find(row => row.id === gate.id);
    return { ...gate, ...details, siteName: site.name, siteLatitude: site.latitude, siteLongitude: site.longitude };
  }).sort((a, b) => a.siteName.localeCompare(b.siteName) || Number(b.active !== false) - Number(a.active !== false) || a.name.localeCompare(b.name)) };
  const activeGates = (discovery.data ?? []).filter(gate => gate.active !== false);
  const gates = embeddedIosGatePage ? activeGates : discovery.data ?? [];
  const selectedGate = gates.find(gate => gate.id === selectedGateId);
  const sites = [...new Map(gates.map(gate => [gate.siteId, { id: gate.siteId, name: gate.siteName }])).values()];
  const allSiteIds = [...new Set(activeGates.map(gate => gate.siteId))].join(",");
  // A selected site exports its full 30 days; All combines every displayed site.
  const filters = useMemo(() => selectedGate ? ({ siteId: selectedGate.siteId, range: "30d" as const, recordType: "all" as const })
    : allSiteIds ? ({ siteId: Number(allSiteIds.split(",")[0]), siteIds: allSiteIds.split(",").map(Number), range: "30d" as const, recordType: "all" as const }) : null,
    [selectedGate?.siteId, allSiteIds]);
  const shownGates = selectedGate ? [selectedGate] : activeGates;
  const initialGate = selectedGate?.id;
  const latitude = selectedGate?.latitude ?? selectedGate?.siteLatitude, longitude = selectedGate?.longitude ?? selectedGate?.siteLongitude;
  const fence = evaluateGpsFence({ gps: gpsPosition ? "locked" : "unavailable", origin: gpsPosition,
    site: latitude != null && longitude != null ? { latitude, longitude, siteRadiusMeters: selectedGate?.geofenceRadiusM ?? 500 } : null });
  const gpsStatus = fence.milesToSite == null ? "unavailable" : fence.insideFence ? "verified" : "mismatch";
  const gateSelector = <GateSiteGateSelect sites={sites} siteId={selectedGate?.siteId ?? 0} gate={selectedGate}
    gateOptions={gates} history allOptionLabel={embeddedIosGatePage ? es ? "Todos" : "All" : es ? "Todos los accesos" : "All gates"} testId="select-shift-notes-location"
    showGateStatus={!embeddedIosGatePage} formatOptionLabel={embeddedIosGatePage ? undefined : gateDashboardSelectorLabel}
    gpsStatus={gpsStatus} onChange={(_siteId, gateId) => setSelectedGateId(gateId)} />;
  return <div className={embedded ? "space-y-3" : `${FIELD_OPS_PAGE_CLASS} space-y-5`}>
    {!embedded && <div id="gate-shift-notes-page-header-native-slot" className="gate-page-heading flex items-center gap-3"><ContentPaneBackLink href={selectedGate ? `/site-security?${new URLSearchParams({ siteId: String(selectedGate.siteId), stationId: selectedGate.id })}` : "/site-security"} ariaLabel={es ? "Panel" : "Dashboard"} vectorArrow /><ClipboardList aria-hidden="true" className="h-5 w-5 shrink-0 text-[var(--brand-primary)]" /><h1 className="text-2xl font-bold tracking-tight">{es ? "Notas de turno" : "Shift Notes"}</h1></div>}
    {!embedded && !embeddedIosGatePage && <section aria-label={es ? "Sitio | Acceso" : "Site | Gate"} className="shift-card shift-card--selector-only">
      <div className="shift-card-center">{gateSelector}</div>
      <div className="shift-card-feedback" />
    </section>}
    <section id="gate-shift-notes-header-native-slot" data-sites={JSON.stringify(sites)} data-gates={JSON.stringify(gates.map(gate => ({ id: gate.id, name: gate.name, siteId: gate.siteId, siteName: gate.siteName })))} data-site-id={selectedGate?.siteId ?? 0} data-gate-id={selectedGate?.id ?? ""} data-gate-name={selectedGate?.name ?? ""} data-filters={JSON.stringify(filters)} data-search={search} data-loading={discovery.isPending ? "1" : "0"} data-error={discovery.isError ? "1" : "0"} data-card-layout className="hub-home-card gate-shift-notes-card" aria-label={es ? "Notas de turno" : "Shift Notes"}>
      <header data-card-header-row className="gate-shift-notes-header">
        {!hideHeading && <CardHeading as="h2" className="flex items-center gap-2"><ClipboardList aria-hidden="true" className="h-5 w-5 text-[var(--brand-primary)]" />{es ? "Notas de turno" : "Shift Notes"}</CardHeading>}
        {embeddedIosGatePage && gateSelector}
        <div className="gate-shift-notes-export" title={selectedGate ? `${es ? "Exportar" : "Export"}: ${selectedGate.siteName} · ${es ? "Todos los accesos · Últimos 30 días" : "All gates · Last 30 days"}` : es ? "Exportar todos los sitios · Últimos 30 días" : "Export all sites · Last 30 days"}>
          <GateReportToolbar showNotices={false} dropdown reportKind="shift_notes" filters={filters} disabled={!filters} />
        </div>
      </header>
      <div className="gate-shift-notes-search-export">
        <BrandedInput aria-label={es ? "Buscar notas" : "Search notes"} placeholder={es ? "Buscar notas" : "Search notes"} className="gate-shift-notes-search min-w-0 flex-1" value={search} onChange={event => setSearch(event.target.value)} />

      </div>
      {discovery.isError && <GateSurfaceNotice><p role="alert">{es ? "No se pudieron cargar los accesos para buscar notas." : "Gates could not be loaded for the shift-note search."}</p></GateSurfaceNotice>}
      
      <div className="gate-shift-notes-list">{shownGates.map(gate => <GateNotesGroup key={`${identity}:${gate.id}`} gate={gate} initialOpen={gate.id === initialGate} search={search} es={es} identity={identity} linkedNote={gate.id === selectedGateId ? linkedNote : null} renderSnapshot={renderSnapshot} />)}</div>
    </section>
  </div>;
}
