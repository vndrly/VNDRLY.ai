import type {SessionPayload} from "../lib/session";
import {ChangeOverError,changeOverTransaction,requireChangeOverAccess,gateTrafficSnapshot} from "./gate-change-over";
const fail=(status:number,code:string,message:string):never=>{throw new ChangeOverError(status,`change_over.${code}`,message);};

/** Note changes append an audit event and a new unsigned preparation; originals remain intact. */
export async function reviseGateShiftNote(session:SessionPayload,input:{stationId:string;expectedWatchId:string;expectedPreparationId:string|null;noteId:string;expectedVersion:string;operationId:string;action:"edit"|"delete";text?:string}) {
  const text=input.action==="delete" ? "" : (input.text??"").trim();
  if(input.action==="edit"&&(!text||text.length>2000))return fail(400,"invalid_note","Enter a note of up to 2,000 characters.");
  return changeOverTransaction(async c=>{
    const station=(await c.query("SELECT * FROM gate_stations WHERE id=$1",[input.stationId])).rows[0];
    if(!station)return fail(404,"not_found","Gate not found.");
    const access=await requireChangeOverAccess(c,session,station.site_id,{stationId:input.stationId});
    const locked=(await c.query("SELECT id,active FROM gate_stations WHERE id=$1 FOR UPDATE",[input.stationId])).rows[0];
    if(!locked?.active)return fail(409,"gate_closed","This gate is no longer active.");
    const kind=input.action==="delete"?"shift_note_delete":"shift_note_edit";
    const prior=(await c.query("SELECT a.*,p.shift_id,p.summary FROM gate_shift_actions a JOIN gate_preparations p ON p.id=a.id WHERE a.id=$1",[input.operationId])).rows[0];
    if(prior){if(prior.station_id!==input.stationId||prior.actor_id!==session.userId||prior.item_id!==input.noteId||prior.kind!==kind||prior.text!==text||prior.shift_id!==input.expectedWatchId||prior.summary?.noteMutation?.expectedVersion!==input.expectedVersion||prior.summary?.noteMutation?.expectedPreparationId!==input.expectedPreparationId)return fail(409,"operation_conflict","This request belongs to another note change.");return {id:input.noteId,version:input.operationId};}
    const shift=(await c.query("SELECT * FROM gate_shifts WHERE station_id=$1 AND ended_at IS NULL",[input.stationId])).rows[0];
    if(!shift||shift.id!==input.expectedWatchId||(shift.preparation_id??null)!==input.expectedPreparationId)return fail(409,"shift_changed","The watch or handoff changed. Refresh before editing.");
    if(shift.operator_id!==session.userId&&!access.supervisor)return fail(403,"owner_required","Only the current gatekeeper or supervisor can edit handoff notes.");
    const original=(await c.query("SELECT a.*,u.display_name AS author_name FROM gate_shift_actions a JOIN users u ON u.id=a.actor_id WHERE a.id=$1 AND a.station_id=$2 AND a.item_id=$3 AND a.kind='shift_note'",[input.noteId,input.stationId,shift.id])).rows[0];
    if(!original)return fail(404,"note_not_found","Note not found in this watch.");
    const latest=(await c.query("SELECT id,kind,text FROM gate_shift_actions WHERE station_id=$1 AND item_id=$2 AND kind IN ('shift_note_edit','shift_note_delete') ORDER BY created_at DESC,id DESC LIMIT 1",[input.stationId,input.noteId])).rows[0];
    if((latest?.id??original.id)!==input.expectedVersion||latest?.kind==="shift_note_delete")return fail(409,"note_changed","This note changed. Refresh before editing.");
    const previous=shift.preparation_id?(await c.query("SELECT notes FROM gate_preparations WHERE id=$1 AND shift_id=$2",[shift.preparation_id,shift.id])).rows[0]?.notes??"":"";
    const prefix=`${new Date(original.created_at).toISOString()} · ${original.author_name??"Gatekeeper"}\n`;
    const entry=prefix+(latest?.text??original.text),replacement=input.action==="delete"?"":prefix+text;
    const notes=previous.replace(entry,replacement).replace(/\n{3,}/g,"\n\n").trim();
    if(notes.length>8000)return fail(400,"notes_full","These shift notes have reached the 8,000-character limit.");
    const live=await gateTrafficSnapshot(c,session,station.site_id,input.stationId,shift.started_at);
    await c.query("INSERT INTO gate_preparations(id,shift_id,prepared_by,snapshot,notes,summary) VALUES($1,$2,$3,$4,$5,$6)",[input.operationId,shift.id,session.userId,JSON.stringify(live),notes,JSON.stringify({source:"structured_facts",facts:live.facts,noteMutation:{noteId:input.noteId,action:input.action,expectedVersion:input.expectedVersion,expectedPreparationId:input.expectedPreparationId}})]);
    await c.query("INSERT INTO gate_shift_actions(id,station_id,actor_id,item_id,kind,text,created_at) VALUES($1,$2,$3,$4,$5,$6,clock_timestamp())",[input.operationId,input.stationId,session.userId,input.noteId,kind,text]);
    await c.query("UPDATE gate_shifts SET preparation_id=$2 WHERE id=$1",[shift.id,input.operationId]);
    return {id:input.noteId,version:input.operationId,notes};
  });
}
