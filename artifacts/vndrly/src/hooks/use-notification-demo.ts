import {useCallback,useMemo} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {useSearch} from "wouter";
import type {NotificationRow} from "@/lib/notifications-api";
import {createPreviewNotifications} from "@/components/work-hub/notification-preview-data";
export function useNotificationDemo(user: {userId?:number;activeMembershipId?:number|null;vendorId?:number|null;partnerId?:number|null}|null|undefined) {
 const search=useSearch(),cache=useQueryClient();
 const local=import.meta.env.DEV&&!!user&&["localhost","127.0.0.1","[::1]"].includes(window.location.hostname);
 const parameter=new URLSearchParams(search).get("notificationPreview");
 const showSamples=local&&(parameter==="1"||(import.meta.env.MODE!=="test"&&parameter==null));
 const scope=[user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId].join(":");
 const key=useMemo(()=>["notification-demo",scope],[scope]);
 const query=useQuery({queryKey:key,queryFn:createPreviewNotifications,initialData:createPreviewNotifications,enabled:false,staleTime:Infinity,gcTime:Infinity});
 const setRows=useCallback((rows:NotificationRow[])=>cache.setQueryData<NotificationRow[]>(key,previous=>JSON.stringify(previous)===JSON.stringify(rows)?previous:rows),[cache,key]);
 const update=useCallback((id:number,read:boolean)=>cache.setQueryData<NotificationRow[]>(key,previous=>(previous??[]).map(row=>row.id===id?{...row,isRead:read}:row)),[cache,key]);
 const remove=useCallback((id:number)=>cache.setQueryData<NotificationRow[]>(key,previous=>(previous??[]).filter(row=>row.id!==id)),[cache,key]);
 return {showSamples,rows:query.data,setRows,update,remove};
}
