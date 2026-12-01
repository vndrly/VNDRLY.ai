import { Navigation, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { formatMetersAsMiles, haversineMeters, METERS_PER_MILE } from "@workspace/map-utils";

type Coordinates = { latitude: number; longitude: number };
function CurrentDistance({ latitude, longitude, origin, es }: Coordinates & { origin?: Coordinates | null; es: boolean }) {
  const [position, setPosition] = useState<Coordinates | null>(null);
  const hasOrigin = Boolean(origin);
  useEffect(() => {
    if (hasOrigin || !navigator.geolocation?.getCurrentPosition) return;
    let current = true;
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (current) setPosition({ latitude: coords.latitude, longitude: coords.longitude });
    }, undefined, { maximumAge: 30_000, timeout: 10_000 });
    return () => { current = false; };
  }, [hasOrigin]);

  const from = origin ?? position;
  if (!from) return null;
  const meters = haversineMeters(from.latitude, from.longitude, latitude, longitude);
  if (!Number.isFinite(meters)) return null;
  const distance = meters < METERS_PER_MILE / 10 ? `${Math.round(meters / 0.3048)} ft` : `${formatMetersAsMiles(meters)} mi`;
  return <p className="tabular-nums">{es ? "Distancia en línea recta" : "Straight-line distance"}: {distance}</p>;
}

/** Native map apps choose the user's starting point; coordinates remain the destination. */
export function GateMapDirections({ latitude, longitude, origin, es = false, presentation = "disclosure", onSaveLocation, onRemoveLocation, removing = false }: { latitude?: number | null; longitude?: number | null; origin?: Coordinates | null; es?: boolean; presentation?: "disclosure" | "popup"; onSaveLocation?: () => void; onRemoveLocation?: () => void; removing?: boolean }) {
  if (typeof latitude !== "number" || typeof longitude !== "number" || !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude)>90 || Math.abs(longitude)>180) return null;
  const destination = encodeURIComponent(`${latitude},${longitude}`);
  const title = <><Navigation aria-hidden="true" />{es ? "Cómo llegar" : "Get Directions"}</>;
  const links = <div>
    <a href={`https://maps.apple.com/?daddr=${destination}&dirflg=d`} target="_blank" rel="noopener noreferrer">Apple Maps</a><span aria-hidden="true"> | </span>
    <a href={`https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`} target="_blank" rel="noopener noreferrer">Google Maps</a>
  </div>;
  if (presentation === "popup") return <div className="gate-map-directions">
    <div className="gate-map-directions-heading">
      <h3>{title}</h3>
      {onRemoveLocation ? <button type="button" aria-label={es ? "Eliminar pin" : "Remove pin"} onClick={onRemoveLocation} disabled={removing}><X aria-hidden="true" /></button> :
        onSaveLocation && <button type="button" aria-label={es ? "Guardar ubicación" : "Save location"} onClick={onSaveLocation}><Plus aria-hidden="true" /></button>}
    </div>
    <p className="tabular-nums">Lat {latitude.toFixed(6)} · {es ? "Lon" : "Long"} {longitude.toFixed(6)}</p>
    <CurrentDistance latitude={latitude} longitude={longitude} origin={origin} es={es} />
    {links}
  </div>;
  return <details className="gate-map-directions"><summary>{title}</summary>{links}</details>;
}

