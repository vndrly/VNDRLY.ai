import { useEffect, useState } from "react";
import { Radio, WifiOff, RefreshCw } from "lucide-react";
import SphereBackButton from "./sphere-back-button";
import { useAuth } from "@/hooks/use-auth";
import { useGateOfflineEntries } from "./gate-offline-saved";

/** Network availability alone cannot confirm the authenticated API is reachable. */
export default function GateConnectionIndicator() {
  const { user } = useAuth();
  const entries = useGateOfflineEntries(user);
  const [reachable, setReachable] = useState<boolean | null>(null);
  const [syncing, setSyncing] = useState(false);
  useEffect(() => {
    if (!user) return;
    let disposed=false, running=false;
    const probe=async () => {
      if(running)return; running=true;
      try {
        if(!navigator.onLine) throw new Error("offline");
        const response=await fetch('/api/auth/me', {credentials:'include',signal:AbortSignal.timeout(4000)});
        if(!response.ok)throw new Error("unavailable");
        const body=await response.json(); if(!body || typeof body!=="object" || !(body.userId || body.id))throw new Error("invalid response");
        if(!disposed)setReachable(true);
      } catch { if(!disposed)setReachable(false); }
      finally {running=false;}
    };
    const changed=(event:Event)=>{setSyncing(Boolean((event as CustomEvent).detail?.active));};
    const offline=()=>setReachable(false);
    void probe();const timer=window.setInterval(()=>void probe(),15000);
    window.addEventListener('online',probe);window.addEventListener('offline',offline);window.addEventListener('vndrly:gate-sync',changed);
    return()=>{disposed=true;clearInterval(timer);window.removeEventListener('online',probe);window.removeEventListener('offline',offline);window.removeEventListener('vndrly:gate-sync',changed);};
  },[user?.userId,user?.activeMembershipId]);
  const pending=entries.filter(entry=>entry.state!=='synced').length;
  const state=reachable===false?'offline':reachable===true&&syncing&&pending?'reconciling':pending?'pending':reachable?'online':'checking';
  const label=state==='offline'?'Offline — working on this device':state==='reconciling'?'Reconnected — reconciling updates':state==='pending'?`${pending} saved updates awaiting reconciliation`:state==='online'?'Connected — live processing':'Checking connection';
  const Icon=state==='offline'||state==='pending'?WifiOff:state==='reconciling'?RefreshCw:Radio;
  return <button type="button" className="gate-connection-indicator" aria-label={label} title={label} data-state={state} style={{'--brand-primary':state==='offline'||state==='pending'?'#dc2626':state==='reconciling'?'#16a34a':undefined} as React.CSSProperties}>
    <SphereBackButton size={33} backStyle overlay={<Icon size={16.5}/>} />
  </button>;
}
