import WorkdayStatusSwitch from "./workday-status-switch";

type Props = {
  id?: string; es: boolean;
  showLinks: boolean; onToggleLinks: () => void;
  showSiteLocations: boolean; onToggleSiteLocations: () => void;
  satellite: boolean; onToggleSatellite: () => void;
  dark: boolean; onToggleDark: () => void;
  equipmentOnly?: boolean;
};

/** Shared map settings for Mapping and ticket views. */
export function MapLayerControls(p: Props) {
  const street = p.es ? "Calles" : "Street", satellite = p.es ? "Satélite" : "Satellite";
  return <div data-overlay-tool id={p.id} className="gate-map-layer-controls" role="group" aria-label={p.es ? "Configuración del mapa" : "Map settings"}>
    <div className="gate-map-layer-toggles">
      {!p.equipmentOnly && <WorkdayStatusSwitch active={p.showLinks} label={p.es ? "Vínculos" : "Links"} onClick={p.onToggleLinks} />}
      {!p.equipmentOnly && <WorkdayStatusSwitch active={p.showSiteLocations} label={p.es ? "Ubicaciones de sitios" : "Site Locations"} onClick={p.onToggleSiteLocations} />}
      <WorkdayStatusSwitch active={p.satellite} label={p.satellite ? satellite : street} accessibilityLabel={`${street} / ${satellite}`} onClick={p.onToggleSatellite} />
      <WorkdayStatusSwitch active={p.dark} label={p.es ? "Modo oscuro" : "Dark Mode"} onClick={p.onToggleDark} />
    </div>
  </div>;
}
