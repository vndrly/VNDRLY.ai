import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "./use-auth";
import { readAssignedCache } from "@/lib/native-assigned-cache";
import { OFFLINE_SIGN_IN_MS } from "@/lib/offline-sign-in";

export function useGateCachedRead(subject:string|null,key:readonly unknown[]) {
  const {user,activeMembershipId}=useAuth(),client=useQueryClient(),identity=JSON.stringify(key);
  useEffect(()=>{
    if(!user || !subject)return;
    let current=true;
    const queryKey=JSON.parse(identity) as unknown[];
    void readAssignedCache(user,subject,OFFLINE_SIGN_IN_MS).then(saved=>{
      if(current && saved && client.getQueryData(queryKey)===undefined && client.getQueryState(queryKey)?.status!=="error")client.setQueryData(queryKey,saved.value,{updatedAt:saved.capturedAt});
    }).catch(()=>undefined);
    return()=>{current=false;};
  },[subject,identity,user?.id,activeMembershipId,user?.vendorId,user?.partnerId,client]);
}
