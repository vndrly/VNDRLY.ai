import React, { useEffect, useState } from "react";
import { View, Text } from "react-native";
import { Feather } from "@expo/vector-icons";
import SphereBackButton from "@/components/SphereBackButton";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { readNativeJournal, subscribeNativeJournalSync } from "@/lib/native-operation-journal-runtime";

export default function GateConnectionIndicator() {
  const { user }=useAuth();
  const [reachable,setReachable]=useState<boolean|null>(null),[pending,setPending]=useState(0),[syncing,setSyncing]=useState(false);
  useEffect(()=>{
    if(!user)return;
    let disposed=false,running=false;
    const probe=async()=>{
      if(running)return;running=true;
      try {
        const rows=await readNativeJournal(user).catch(()=>[]);
        if(!disposed)setPending(rows.filter(entry=>entry.state!=='synced').length);
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4000);
        try { const data=await apiFetch<{id?:number;userId?:number}>('/api/auth/me',{signal:controller.signal}); if(!data || !(data.id || data.userId))throw Error('Invalid response');if(!disposed)setReachable(true); }
        finally {clearTimeout(timer);}
      } catch {if(!disposed)setReachable(false);}
      finally {running=false;}
    };
    const unsubscribe=subscribeNativeJournalSync(active=>{if(!disposed){setSyncing(active);if(!active)void probe();}});
    void probe();const timer=setInterval(()=>void probe(),15000);
    return()=>{disposed=true;clearInterval(timer);unsubscribe();};
  },[user?.id,user?.activeMembershipId]);
  const state=reachable===false?'offline':reachable===true&&syncing&&pending?'reconciling':pending?'pending':reachable?'online':'checking';
  const label=state==='offline'?'Offline — working on this device':state==='reconciling'?'Reconnected — reconciling updates':state==='pending'?`${pending} updates awaiting reconciliation`:state==='online'?'Connected — live processing':'Checking connection';
  const icon=state==='offline'||state==='pending'?'wifi-off':state==='reconciling'?'refresh-cw':'radio';
  return <View testID="gate-connection-indicator" accessibilityLabel={label} style={{width:33,height:33,marginLeft:'auto'}}>
    <SphereBackButton color={state==='offline'||state==='pending'?'#dc2626':state==='reconciling'?'#16a34a':undefined} size={33} accessibilityLabel={label} overlay={<Feather name={icon} color="white" size={16.5}/>} />
    {(state==='offline'||state==='pending'||state==='reconciling')&&<View pointerEvents="none" style={{position:'absolute',top:0,bottom:0,left:0,right:0,borderRadius:17,borderWidth:3,borderColor:state==='reconciling'?'#16a34a':'#dc2626'}}/>}
    <Text accessibilityLiveRegion="polite" style={{position:'absolute',width:1,height:1,opacity:0}}>{label}</Text>
  </View>;
}
