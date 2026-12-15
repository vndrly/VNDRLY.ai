import type { Coverage } from "./gate-coverage-map";
import type { StaffSort } from "@/lib/gate-map-staff-sort";
import { Phone } from "lucide-react";
import { deviceStaffPointId } from "@workspace/gate-booth";
import { GateSurfaceNotice } from "./gate-surface-notice";
import { hasMapLocation } from "./gate-map-reveal-staff";

export function GateOnCallRow({es,callSort,sortOnCall,ready,locationError,onCallPeople,focusStaff}:{es?:boolean;callSort:StaffSort;sortOnCall:(value:StaffSort)=>void;ready:boolean;locationError:string;onCallPeople:Coverage["staff"];focusStaff:(person:Coverage["staff"][number])=>void}) {
  return (
    <details className="gate-panel-disclosure gate-map-staff-group">
      <summary>
        <Phone aria-hidden="true" />
        <span>{es ? "Disponible" : "On Call"}</span>
        <select
          aria-label={es ? "Ordenar disponibles" : "Sort On Call"}
          value={callSort}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          onChange={(event) => sortOnCall(event.target.value as StaffSort)}
        >
          <option value="nearest">{es ? "Más cercano" : "Nearest"}</option>
          <option value="name">{es ? "Nombre" : "Name"}</option>
        </select>
        <small>{ready ? onCallPeople.length : ""}</small>
      </summary>
      <div className="gate-panel-detail">
        {locationError && <GateSurfaceNotice><p role="status">{locationError}</p></GateSurfaceNotice>}
        {onCallPeople.map((person) => (
          <div key={deviceStaffPointId(person)} className="gate-map-person">
            <button
              type="button"
              className="gate-map-staff-link"
              disabled={!hasMapLocation(person)}
              onClick={() => focusStaff(person)}
            >
              {person.name}
            </button>
            <div className="gate-map-person-contact">
              {person.phone && (
                <a href={`tel:${person.phone.replace(/[^+0-9]/g, "")}`}>
                  {person.phone}
                </a>
              )}
              {person.email && (
                <a href={`mailto:${person.email}`}>{person.email}</a>
              )}
            </div>
            <p>{person.assignment}</p>
          </div>
        ))}
      </div>
    </details>
  );
}