// The host reads these from the same brushes used by V/Win's market bulletin.
export interface AdminSurfaceTheme {cardBackground?:string;cardBorder?:string}
export const DEFAULT_BULLETIN_BACKGROUND='#19273baf'; // WindowControlsBackground #AF19273B
function nativeColor(value:string|undefined){return value&&/^#[\da-f]{6}([\da-f]{2})?$/i.test(value)?value.toLowerCase():undefined;}
export function darkerRecordBackground(color:string){
 const rgb=[1,3,5].map(offset=>Math.round(parseInt(color.slice(offset,offset+2),16)*.9).toString(16).padStart(2,'0')).join('');
 return '#'+rgb+color.slice(7);
}
export function adminCardSurfaces(theme?:AdminSurfaceTheme){
 const card=nativeColor(theme?.cardBackground)??DEFAULT_BULLETIN_BACKGROUND;
 const record=darkerRecordBackground(card);
 return {card,record,miniCard:record,border:nativeColor(theme?.cardBorder)};
}
