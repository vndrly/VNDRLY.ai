/** Shared page help for SiteCom. These are tool instructions, never proof of completed work. */
export const SITE_COM_WORKFLOWS = [
 {id:"map-show-gate",title:"Find a gate on the map",es:"Buscar un acceso en el mapa",prompt:"Show the selected gate on this map. Use its current offered controls and wait for the result."},
 {id:"gate-staff-visibility",title:"Find a staff member",es:"Buscar una persona",prompt:"Help me find a staff member on the map. Ask who, read authorized coverage, choose the newest permitted report, reveal and zoom to it. State when it was recorded; do not invent live GPS."},
 {id:"map-equipment",title:"Find equipment",es:"Buscar equipos",prompt:"Help me find tracked equipment. Use current authorized map data and the offered reveal control; distinguish unavailable and last-known positions."},
 {id:"map-controls",title:"Use map layers, zoom and fullscreen",es:"Usar capas, zoom y pantalla completa",prompt:"Help me use this map. Its current pageControls are the available tools: map style, staff/equipment visibility, zoom, fit, center and fullscreen. Perform the requested control and report its actual result."},
 {id:"map-earlier-time",title:"Review an earlier map",es:"Revisar el mapa anterior",prompt:"Help me set the map time using its offered time controls. Ask which time; historical positions are recorded facts, not live positions."},
 {id:"map-drop-pin",title:"Place a map pin",es:"Agregar un pin",prompt:"Help me place a map pin using the offered placement and pin form controls. Clarify location and details. Review the exact save and ask for confirmation before saving."},
 {id:"gate-watch-handoff",title:"Watch and shift notes",es:"Guardia y notas de turno",prompt:"Help me with watch, saved shift notes and handoff on this page. Read the actual current watch first. Never sign for the operator or end a watch just by navigating."},
 {id:"sitecom-incident",title:"Report an incident",es:"Reportar un incidente",prompt:"Help me report an incident using the current report form and authorized safety tools. Ask for missing details, review and get confirmation before submitting. Do not claim a safety action or saved report without its receipt."},
 {id:"gate-station-management",title:"Create or edit a gate",es:"Crear o editar un acceso",admin:true,prompt:"Open Administrative functions and guide me through creating or editing a gate using the offered form controls. Review exact changes and confirm before saving. Emergency startup must not be blocked by missing partner paperwork; retain its startup ticket and pending approval."},
] as const;
export function siteComWorkflows(admin: boolean, es = false) {
 return SITE_COM_WORKFLOWS.filter(workflow => !("admin" in workflow) || admin).map(workflow => ({id:workflow.id,title:es?workflow.es:workflow.title,prompt:workflow.prompt}));
}
