export type PhysicalGate = {id:string;siteId:number;name:string;latitude:number|null;longitude:number|null;version:number;active:boolean;topology?:{kind:'independent'|'series'|'parallel';area:string;parentGateId:string|null;parallelGateId:string|null;destinations?:{id:string;name:string;gateId:string|null;latitude?:number;longitude?:number;active?:boolean}[];defaultDestinationId?:string|null}|null};
export function parallelGateGroup(gates:PhysicalGate[],gateId?:string) {
  const group=new Set<string>(gateId?[gateId]:[]);
  let changed=true;
  while(changed){changed=false;for(const gate of gates){const sibling=gate.topology?.parallelGateId;if(sibling&&(group.has(gate.id)||group.has(sibling))){if(!group.has(gate.id)||!group.has(sibling))changed=true;group.add(gate.id);group.add(sibling);}}}
  return group;
}
export function gateCheckInDestinationDefaults(gates:PhysicalGate[],gateId?:string) {
  const gate=gates.find(g=>g.id===gateId),{named,children}=gateRoutingDestinations(gates,gateId);
  return {destinationId:named.length?(named.find(item=>item.id===gate?.topology?.defaultDestinationId)?.id??(named.length===1?named[0].id:undefined)):undefined,destinationGateId:!named.length&&children.length===1?children[0].id:undefined};
}
export function gateRoutingDestinations(gates:PhysicalGate[],gateId?:string) {
  const peers = parallelGateGroup(gates, gateId);
  const named = [...new Map(gates.filter(gate=>gate.active&&peers.has(gate.id))
    .flatMap(gate=>gate.topology?.destinations??[]).filter(item=>item.active!==false).map(item=>[item.id,item] as const)).values()];
  const children = gates.filter(gate=>gate.active&&peers.has(gate.topology?.parentGateId??""));
  if (named.length) {
    for (const gate of children) {
      if (!named.some(item=>item.gateId===gate.id)) named.push({id:gate.id,name:gate.topology?.area||gate.name,gateId:gate.id});
    }
  }
  return {named,children};
}
export function gateCheckInDestinations(gates: PhysicalGate[], gateId?: string) {
  const { named, children } = gateRoutingDestinations(gates, gateId);
  const routes = named.length ? named
    : children.map(gate => ({ id: gate.id, name: gate.topology?.area || gate.name, gateId: gate.id }));
  return routes.flatMap(route => {
    const station = gates.find(gate => gate.id === route.gateId && gate.active && gate.topology?.area);
    return station ? [{ id: route.id, name: route.name, aliases: [station.name, station.topology!.area] }] : !route.gateId ? [{ id: route.id, name: route.name, aliases: [] }] : [];
  });
}

const spokenNumbers = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
function destinationKey(value: string) {
  return value.trim().normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/^the\s+/, "")
    .replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine)\b/g, word => String(spokenNumbers.indexOf(word)))
    .replace(/[^\p{L}\p{N}]/gu, "");
}

export function matchGateCheckInDestination(value: string, destinations: ReturnType<typeof gateCheckInDestinations>) {
  const key = destinationKey(value);
  if (!key) return undefined;
  const matches = destinations.filter(item => [item.name, ...item.aliases].some(name => destinationKey(name) === key));
  return matches.length === 1 ? matches[0] : undefined;
}

export type Movement={operationId:string;kind:string;gateId:string;gateName:string;area:string;destination:string;destinationGateId?:string|null;at:string;actorName?:string;actorId?:number;note?:string};
export type AreaVisit={id:number;entryGateId?:string|null;firstName:string;lastName:string;company:string|null;vehiclePlate:string|null;plateState?:string|null;checkInTime?:string;checkOutTime:string|null;movements:Movement[];presence:{currentGateId:string|null;expectedGateId:string|null;expectedSiteExit:boolean;label:string;lastConfirmedGateId?:string|null;lastConfirmedLocation?:string;intendedDestination?:string|null}};
export type GateAreaTrafficResponse = {gates:PhysicalGate[];visits:AreaVisit[];canManage:boolean;movementGateIds:string[]};

/** An outer-gate route can queue a visit at its assigned inner gate. */
export function isPendingInnerArrival(visit: AreaVisit, gateId: string): boolean {
  const latest = visit.movements.filter(movement =>
    movement.kind === "route" || movement.kind === "enter" || movement.kind === "leave" || movement.kind === "site_exit").at(-1);
  return !visit.checkOutTime && visit.presence.expectedGateId === gateId &&
    latest?.kind === "route" && !latest.area && latest.gateId !== gateId && latest.destinationGateId === gateId;
}

/** Only a recorded secure-area departure can queue the final property checkout. */
export function isPendingOuterCheckout(visit: AreaVisit): boolean {
  return !visit.checkOutTime && visit.presence.expectedSiteExit &&
    visit.movements.some(movement => movement.kind === "leave" && !!movement.area &&
      movement.destination === "site_exit" && movement.gateId === visit.presence.lastConfirmedGateId);
}
