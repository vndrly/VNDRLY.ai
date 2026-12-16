import {nativeUuid} from '@/lib/native-uuid';
import {ModalPressable as Pressable} from './ModalDraft';
import WorkHubIcon,{type WorkHubIconName} from './work-hub/WorkHubIcon';
import {useColors} from '@/hooks/useColors';
import React, { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import TogglePillButton from "@/components/TogglePillButton";
import { apiFetch } from "@/lib/api";
import { captureAuthScope, isAuthScopeCurrent } from "@/lib/auth";
import { useAuth } from "@/hooks/use-auth";

type Row = Record<string, any>;
export default function WorkHubMessageReactions({ channel, message, onSaved }: { channel: Row; message: Row; onSaved: () => Promise<unknown> }) {
  const { user } = useAuth();
  const identity = JSON.stringify([captureAuthScope().generation, user?.id, user?.activeMembershipId, user?.vendorId, user?.partnerId, channel.id, message.id]);
  return <Reactions key={identity} channel={channel} message={message} actorUserId={user?.id ?? 0} onSaved={onSaved} />;
}

function Reactions({ channel, message, actorUserId, onSaved }: { channel: Row; message: Row; actorUserId: number; onSaved: () => Promise<unknown> }) {
  const { i18n } = useTranslation();
  const {primary}=useColors();
  const es = i18n.language.startsWith("es");
  const scope = useRef(captureAuthScope()).current, alive = useRef(true), lock = useRef(false);
  const current = () => alive.current && isAuthScopeCurrent(scope);
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
  const [blocked, setBlocked] = useState<Row | null>(null);
  const [attempt, setAttempt] = useState<{ operationId: string; payloadVersion: number; expectedVersion: number; owner: { type: string; id: number }; context: { kind: string; id: string | number }; payload: { emoji: string; action: "add" | "remove" } } | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const run = async (emoji?: string) => {
    if (lock.current || !current() || !actorUserId || (blocked === message && !attempt)) return;
    lock.current = true; setBusy(true); setNotice("");
    const own = message.reactions?.some((row: Row) => row.userId === actorUserId && row.emoji === emoji);
    const original = attempt ?? { operationId: nativeUuid(), payloadVersion: 1, expectedVersion: message.version, owner: { type: channel.ownerOrgType, id: channel.ownerOrgId }, context: { kind: channel.contextKind ?? "organization", id: channel.contextId ?? channel.ownerOrgId }, payload: { emoji: emoji!, action: own ? "remove" as const : "add" as const } };
    setAttempt(original);
    try {
      const result = await apiFetch<Row>(`/api/work-hub/channels/${channel.id}/messages/${message.id}/reactions`, { method: "POST", body: JSON.stringify(original) }, scope);
      if (!current()) return;
      const saved = result.resource;
      if (result.operationId !== original.operationId || saved?.actorUserId !== actorUserId || saved?.channelId !== channel.id || saved?.messageId !== message.id || saved?.expectedVersion !== original.expectedVersion || saved?.emoji !== original.payload.emoji || saved?.action !== original.payload.action || saved?.active !== (original.payload.action === "add")) throw Error("Unverified reaction receipt");
      setAttempt(null); setBlocked(message); setNotice("");
      try { await onSaved(); } catch { if (current()) setNotice(es ? "Guardada. Actualiza la conversación." : "Saved. Refresh the conversation."); }
    } catch (error: any) {
      if (!current()) return;
      if ([400, 409].includes(error.status)) { setAttempt(null); setBlocked(message); setNotice(es ? "Actualiza la conversación antes de volver a intentarlo." : "Refresh the conversation before trying again."); try { await onSaved(); } catch {} }
      else setNotice(es ? "Resultado sin confirmar. Reintenta la solicitud original." : "Result unresolved. Retry the original request.");
    } finally { lock.current = false; if (current()) setBusy(false); }
  };
  const control=(label:string,icon:WorkHubIconName,onPress:()=>void,disabled:boolean,selected=false,count:number=0)=><Pressable key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected,disabled}} disabled={disabled} onPress={onPress} style={{minWidth:24,height:24,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:4,opacity:disabled?0.5:1}}><WorkHubIcon name={icon} size={16} color={selected?primary:'#e2e2e2'}/>{!!count&&<Text style={{color:'#e2e2e2',fontFamily:'Inter_400Regular',fontSize:12}}>{count}</Text>}</Pressable>;
  return <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:4}}>{([{emoji:'👍',icon:'thumbs-up'},{emoji:'❤️',icon:'heart'},{emoji:'✅',icon:'check'},{emoji:'❓',icon:'circle-help',label:es?'Pregunta':'Question'},{emoji:'⚠️',icon:'triangle-alert',label:es?'Necesita atención':'Needs attention'}] as const).map(item=>control(('label' in item?item.label:undefined)??`${es?'Reaccionar':'React'} ${item.emoji}`,item.icon,()=>void run(item.emoji),busy||!!attempt||blocked===message,!!message.reactions?.some((row:Row)=>row.userId===actorUserId&&row.emoji===item.emoji),message.reactions?.filter((row:Row)=>row.emoji===item.emoji).length??0))}{attempt&&control(es?'Reintentar solicitud original':'Retry original request','rotate-ccw',()=>void run(),busy)}{!!notice&&<Text accessibilityLiveRegion="polite" style={{color:'#e2e2e2',fontFamily:'Inter_400Regular',fontSize:12}}>{notice}</Text>}</View>;
}
