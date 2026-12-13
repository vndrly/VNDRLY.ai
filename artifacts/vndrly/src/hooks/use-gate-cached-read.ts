import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "./use-auth";
import { OFFLINE_SIGN_IN_MS, readGatePreviousRead } from "@/lib/gate-offline-store";

/** Fill a scoped page from its encrypted last read while the live query continues. */
export function useGateCachedRead(subject:string|null,key:readonly unknown[]) {
  const {user}=useAuth(),client=useQueryClient(),identity=JSON.stringify(key);
  useEffect(()=>{
    if(!user?.userId || !subject)return;
    let current=true;
    const queryKey=JSON.parse(identity) as unknown[];
    void readGatePreviousRead(user,subject,OFFLINE_SIGN_IN_MS).then(value=>{
      if(current && value!==undefined && client.getQueryData(queryKey)===undefined && client.getQueryState(queryKey)?.status!=="error")client.setQueryData(queryKey,value,{updatedAt:0});
    });
    return()=>{current=false;};
  },[subject,identity,user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId,client]);
}
