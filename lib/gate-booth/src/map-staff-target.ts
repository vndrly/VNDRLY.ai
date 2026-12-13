/** Choose only among reports already returned by the caller's authorized map read.
 * The surface supplies its own location/consent predicate; no coordinates or IDs are invented. */
export function selectMapStaffTarget<T extends {userId:number;deviceId?:string;fresh?:boolean;demonstration?:boolean;location?:{capturedAt:string}|null;lastKnownLocation?:{capturedAt:string}|null}>(people:readonly T[],userId:number,canLocate:(person:T)=>boolean):T|undefined {
  const stamp=(person:T)=>{const value=Date.parse(person.location?.capturedAt??person.lastKnownLocation?.capturedAt??"");return Number.isFinite(value)?value:-Infinity;};
  return people.filter(person=>person.userId===userId&&canLocate(person)).sort((a,b)=>Number(Boolean(a.demonstration))-Number(Boolean(b.demonstration))||Number(Boolean(b.fresh))-Number(Boolean(a.fresh))||stamp(b)-stamp(a)||String(a.deviceId??"").localeCompare(String(b.deviceId??"")))[0];
}

export function mapControlOption(label:string,id:string){const suffix=` [${id.slice(0,100)}]`;return label.replace(/[\r\n]/g," ").slice(0,120-suffix.length)+suffix;}
export function mapCameraAt(camera:readonly number[]|null|undefined,position:{longitude:number;latitude:number}|null|undefined){return !!camera&&!!position&&Math.abs(camera[0]-position.longitude)<0.0002&&Math.abs(camera[1]-position.latitude)<0.0002;}
