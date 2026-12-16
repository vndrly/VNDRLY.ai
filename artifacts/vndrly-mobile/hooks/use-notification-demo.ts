import {useSyncExternalStore} from "react";
import {getApiBase} from "@/lib/api";
import {createPreviewNotifications} from "../../vndrly/src/components/work-hub/notification-preview-data";
import type {NotificationRow} from "@/lib/notifications-ui";
let generation=-1,rows:NotificationRow[]=[];
const listeners=new Set<()=>void>();
const subscribe=(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};};
const snapshot=()=>rows;
/** Local development examples only; shared between native bell and Communications. */
export function useNativeNotificationDemo(authGeneration:number){
 const enabled=__DEV__&&process.env.NODE_ENV!=="test"&&/^(https?:\/\/)(localhost|127\.0\.0\.1|\[::1\])(?=[:/]|$)/.test(getApiBase());
 if(generation!==authGeneration){generation=authGeneration;rows=enabled?createPreviewNotifications():[];}
 const current=useSyncExternalStore(subscribe,snapshot,snapshot);
 const change=(update:(items:NotificationRow[])=>NotificationRow[])=>{if(enabled&&generation===authGeneration){rows=update(rows);listeners.forEach(listener=>listener());}};
 return {rows:enabled?current:[],patch:(id:number,patch:Partial<NotificationRow>)=>change(items=>items.map(row=>row.id===id?{...row,...patch}:row)),update:(id:number,read:boolean)=>change(items=>items.map(row=>row.id===id?{...row,isRead:read}:row)),remove:(id:number)=>change(items=>items.filter(row=>row.id!==id))};
}
