import BrandedCheckbox from '../BrandedCheckbox';
import GateSelectField from '../GateSelectField';
import React, { useEffect, useState } from "react";
import { Text, View, ScrollView } from "react-native";
import * as Crypto from "expo-crypto";
import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope, isAuthScopeCurrent } from "@/lib/auth";
import { mobileOwner, mobileCommandEnvelope } from "@/lib/work-hub-mobile";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";

type Person = { id: number; displayName: string };
export default function NewConversation({ kind, onCreated, onCancel }: { kind: "chat" | "channel"; onCreated: (id: string) => void; onCancel: () => void }) {
  const colors = useColors(), { user } = useAuth();
  const [directoryWidth,setDirectoryWidth]=useState(0);
  const [name, setName] = useState(""), [search, setSearch] = useState("");
  const [people, setPeople] = useState<Person[]>([]), [selected, setSelected] = useState<Person[]>([]);
  const [visibility, setVisibility] = useState<"organization" | "private">("organization");
  const [operationId, setOperationId] = useState(Crypto.randomUUID);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""),[loadingPeople,setLoadingPeople]=useState(true);
  useEffect(() => {
    let active = true;
    const scope = captureAuthScope();
    setLoadingPeople(true);setPeople([]);
    void apiFetch<Person[]>(`/api/work-hub/people?search=${encodeURIComponent(search)}`, undefined, scope)
      .then(rows => { if (active && isAuthScopeCurrent(scope)) setPeople(kind==='channel'?rows:rows.filter(person => person.id !== user?.id)); })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "Could not load people"); }).finally(()=>{if(active)setLoadingPeople(false);});
    return () => { active = false; };
  }, [search, user?.id, user?.activeMembershipId]);
  const changed = () => { setOperationId(Crypto.randomUUID()); setError(""); };
  const create = async () => {
    if (busy) return;
    setBusy(true); setError("");
    const scope = captureAuthScope();
    try {
      const owner = mobileOwner(user);
      if (!owner) throw new Error("Select a company first.");
      const participantUserIds = selected.map(person => person.id);
      const result = await apiFetch<{ channel?: { id: string }; resource?: { id: string } }>(
        kind === "channel" ? "/api/work-hub/channels" : "/api/work-hub/channels/start-chat",
        { method: "POST", body: JSON.stringify(kind === "channel"
          ? mobileCommandEnvelope(owner, { name: name.trim(), visibility, participantUserIds }, undefined, { kind: "organization", id: owner.id }, operationId)
          : { name: name.trim() || undefined, participantUserIds, operationId }) }, scope);
      if (!isAuthScopeCurrent(scope)) return;
      const id = result.channel?.id ?? result.resource?.id;
      if (!id) throw new Error("The conversation was not returned. Retry to recover it.");
      onCreated(id);
    } catch (cause) { if (isAuthScopeCurrent(scope)) setError(cause instanceof Error ? cause.message : "Could not create conversation"); }
    finally { setBusy(false); }
  };
  const directoryColumns=directoryWidth>=540?2:1;
  const input = { color: colors.text, borderWidth: 1, borderColor: colors.primary, borderRadius: 999, paddingHorizontal:12,paddingVertical:6,height:36,minHeight:36,fontFamily:'Inter_400Regular',fontSize:14,backgroundColor:'#303034' };
  return <View style={{ gap: 12 }}>
    <Text accessibilityRole="header" style={{ color: colors.text, fontFamily: "Inter_700Bold", fontSize: 17, lineHeight: 22, fontWeight: "700" }}>{kind === "channel" ? "Start channel" : "Start chat"}</Text>
    <TextInput accessibilityLabel={kind === "channel" ? "New channel name" : "Chat name (optional)"} maxLength={120} placeholder={kind === "channel" ? "Channel name" : "Chat name (optional)"} value={name} editable={!busy} onChangeText={value => { setName(value); changed(); }} style={input} />
    {kind==='channel'&&<GateSelectField label="New channel visibility" value={visibility} options={[{value:'organization',label:'Everyone in the company'},{value:'private',label:'Private channel'}]} disabled={busy} onChange={value=>{setVisibility(value as 'organization'|'private');changed();}}/>}
    <TextInput accessibilityLabel={kind==='chat'?'Find chat participants':'Find channel participants'} editable={!busy} placeholder="Search people by name or email" value={search} onChangeText={setSearch} style={input} />
    {kind==='chat'&&selected.length > 0 && <View accessibilityLabel="Selected chat participants" style={{ flexDirection: "row", flexWrap: "wrap", columnGap:12,rowGap:4 }}>{selected.map(person => <View key={person.id} style={{flexDirection:'row',alignItems:'center',gap:8}}><Text style={{color:'#ececec',fontFamily:'Inter_400Regular',fontSize:14}}>{person.displayName}</Text><Pressable accessibilityRole="button" accessibilityLabel={`Remove ${person.displayName}`} disabled={busy} onPress={()=>{setSelected(rows=>rows.filter(row=>row.id!==person.id));changed();}}><Text style={{color:'#b3b3b3',fontSize:14,paddingHorizontal:4}}>×</Text></Pressable></View>)}</View>}
    <ScrollView onLayout={event=>setDirectoryWidth(event.nativeEvent.layout.width)} accessibilityLabel={kind==='chat'?'Choose chat participants':'Choose channel participants'} style={{height:192,borderWidth:2,borderColor:colors.primary,borderRadius:12,backgroundColor:'#242426'}} contentContainerStyle={{flexDirection:'row',flexWrap:'wrap',columnGap:16,rowGap:4,padding:12}}>{people.filter(person=>kind==='channel'||!selected.some(row=>row.id===person.id)).map(person=><View key={person.id} style={{width:directoryWidth?Math.max(0,(directoryWidth-24-16*(directoryColumns-1))/directoryColumns):'100%',minWidth:0}}><BrandedCheckbox label={person.displayName} checked={selected.some(row=>row.id===person.id)} disabled={busy||(kind==='chat'&&selected.length>=100)} onChange={()=>{setSelected(rows=>rows.some(row=>row.id===person.id)?rows.filter(row=>row.id!==person.id):[...rows,person]);changed();}}/></View>)}{loadingPeople&&<Text style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:13}}>Loading people…</Text>}{!loadingPeople&&people.length===0&&kind==='chat'&&<Text style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:13}}>No people found.</Text>}</ScrollView>
    {!!error && <Text accessibilityRole="alert" style={{ color: colors.destructive }}>{error}</Text>}
    <View style={{ flexDirection: "row", justifyContent: "flex-start", gap: 8 }}>
      <ProfileMiniCardButton inHeader borderColor={colors.primary} disabled={busy||(kind === "channel" ? !name.trim() : !selected.length)} onPress={() => void create()}>{busy?(kind==='channel'?'Creating…':'Starting…'):kind === "channel" ? "Create Channel" : "Start Chat"}</ProfileMiniCardButton>
      <ProfileMiniCardButton inHeader borderColor={colors.primary} disabled={busy} onPress={onCancel}>Cancel</ProfileMiniCardButton>
    </View>
  </View>;
}
