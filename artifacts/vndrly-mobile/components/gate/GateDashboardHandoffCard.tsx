import AskVPttButton from "@/components/AskVPttButton";
import SphereBackButton from "@/components/SphereBackButton";
import GateFormNotice from "./GateFormNotice";
import React, { useContext, useEffect, useRef, useState } from "react";
import WorkHubMiniCardButton, { CompactSurfaceButtons } from "@/components/work-hub/WorkHubMiniCardButton";
import { Animated, ScrollView, Text, View, useWindowDimensions } from "react-native";
import DismissibleModal from "@/components/DismissibleModal";
import { Feather } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import * as Crypto from "expo-crypto";
import { useTranslation } from "react-i18next";
import type { ChangeOverState } from "@workspace/gate-booth";
import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import { useColors } from "@/hooks/useColors";
import { gateDashboardCardTitle, gateDashboardTitleIcon, useGateDashboardRow } from "./gate-dashboard-density";
import { changeOverRequest } from "@/lib/change-over-api";
import GateShiftNoteReader, { fetchGateWatchNotes, type GateWatchNote } from "./GateShiftNoteReader";
import { uploadAsset } from "@/lib/photos";
import { captureAuthScope } from "@/lib/auth";
import { openCredentialDocument } from "@/lib/credential-documents";
import { subscribeAskVDataChanged } from "@/lib/askv-client-tools";

type SignCommand = { operationId: string; expectedWatchId: string; expectedPreparationId: string | null; notes: string };
type NoteCommand = { operationId: string; expectedWatchId: string; text: string; photoPaths?: string[] };
type WatchNote = GateWatchNote;
export interface GateDashboardHandoffCardProps {
  stationId?: string;
  current: ChangeOverState;
  ownWatch: boolean;
  editOnOpen?: boolean;
  allowDraftSave?: boolean;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
  gatekeeperOnDuty?: boolean;
  busy: boolean;
  online: boolean;
  readError: boolean;
  notes: string;
  onNotesChange: (text: string) => void;
  itemText: string;
  onItemTextChange: (text: string) => void;
  itemNotes: Record<string, string>;
  onItemNoteChange: (id: string, text: string) => void;
  onItemAction: (id: string, kind: "resolve" | "reopen") => void;
  onAddItem: () => void;
  onSave: () => void;
  onEditSave?: (notes: string) => Promise<void>;
  onSignHandoff?: (input: SignCommand) => Promise<void>;
  onReviseNote?: (input:{operationId:string;expectedWatchId:string;expectedPreparationId:string|null;noteId:string;expectedVersion:string;action:"edit"|"delete";text?:string})=>Promise<void>;
  onAddNote?: (input: NoteCommand) => Promise<void>;
  onAssumeReviewed: () => void;
  pendingWatch: boolean;
  onRecoverWatch: () => void;
  onClose?: () => void;
}

export default function GateDashboardHandoffCard(props: GateDashboardHandoffCardProps) {
  const { stationId, current, ownWatch, gatekeeperOnDuty = false, busy, online, readError, notes, itemText, onItemTextChange, itemNotes, onItemNoteChange, onItemAction, onAddItem, onSave, onAssumeReviewed, pendingWatch, onRecoverWatch } = props;
  const { t, i18n } = useTranslation();
  const { primary } = useColors();
  const compactSurface = useContext(CompactSurfaceButtons);
  const { width } = useWindowDimensions();
  const rowMinHeight = useGateDashboardRow().minHeight;
  const es = (i18n.language ?? "en").startsWith("es");
  const c = (en: string, spanish: string) => es ? spanish : en;
  const [itemView, setItemView] = useState<"open" | "resolved">("open");
  const [disclosure, setDisclosure] = useState<Record<string, boolean>>({shiftNotes:Boolean(props.allowDraftSave)});
  const [editingSigned, setEditingSigned] = useState(Boolean(props.editOnOpen));
  const [editing, setEditing] = useState(false);
  const [editNotes, setEditNotes] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState("");
  const [signing, setSigning] = useState(false);
  const [signError, setSignError] = useState("");
  const [signCommand, setSignCommand] = useState<SignCommand | null>(null);
  const [openNote,setOpenNote]=useState<WatchNote|null>(null),[noteEditBusy,setNoteEditBusy]=useState(false);
  const revisionCommand=useRef<Parameters<NonNullable<GateDashboardHandoffCardProps["onReviseNote"]>>[0]|null>(null);
  const [newNote, setNewNote] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState("");
  const [noteCommand, setNoteCommand] = useState<NoteCommand | null>(null);
  const [photoPaths, setPhotoPaths] = useState<string[]>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [watchNotes, setWatchNotes] = useState<WatchNote[]>([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesListError, setNotesListError] = useState("");
  const preparation = current.preparation;
  const watchId = current.shift?.id ?? current.releasedWatch?.id;
  const signature = preparation?.summary.signature;
  const freshSaved = Boolean(preparation && !current.stale && current.snapshot?.revision && current.snapshot.revision === preparation.snapshot.revision);
  const ready = freshSaved && notes === preparation?.notes;
  const blocked = busy || !online || readError || pendingWatch;
  const mayEditItems = ownWatch || current.supervisor;
  const selectedItems = current.items.filter(item => item.status === itemView);
  useEffect(() => { if (signature && !props.editOnOpen) setEditingSigned(false); }, [preparation?.id, signature]);
  const reloadWatchNotes = async (quiet = false) => {
    if (!stationId || !watchId) return;
    if(!quiet){setNotesLoading(true); setNotesListError("");}
    try {
      const result = await fetchGateWatchNotes(stationId, watchId);
      setWatchNotes(result.notes);
    } catch (error) { if(!quiet)setNotesListError(error instanceof Error ? error.message : t("changeOver.failed")); }
    finally { if(!quiet)setNotesLoading(false); }
  };
  useEffect(() => { setWatchNotes([]); void reloadWatchNotes(); }, [stationId, watchId, current.preparation?.id]);
  useEffect(() => {
    if(!stationId || !watchId)return;
    const unsubscribe=subscribeAskVDataChanged(() => { setDisclosure(prior=>({...prior,shiftNotes:true})); void reloadWatchNotes(true); });
    const timer=setInterval(()=>void reloadWatchNotes(true),5000);
    return()=>{unsubscribe();clearInterval(timer);};
  }, [stationId, watchId]);
  const reviseNote=async(action:"edit"|"delete")=>{
    if(!openNote||!watchId||!props.onReviseNote||noteEditBusy||blocked)return;
    const command=revisionCommand.current??{operationId:Crypto.randomUUID(),expectedWatchId:watchId,expectedPreparationId:preparation?.id??null,noteId:openNote.id,expectedVersion:openNote.version??openNote.id,action,...(action==="edit"?{text:newNote.trim()}:{})};
    revisionCommand.current=command;setNoteEditBusy(true);
    try{await props.onReviseNote(command);revisionCommand.current=null;setOpenNote(null);setNewNote("");await reloadWatchNotes(true);}
    catch(error){const status=(error as {status?:number}).status;if(status&&status<500)revisionCommand.current=null;}
    finally{setNoteEditBusy(false);}
  };
  const addPhoto = async () => {
    if (photoBusy || blocked) return;
    setPhotoBusy(true); setNoteError("");
    try {
      const scope = captureAuthScope();
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permission.status !== "granted") throw new Error(c("Photo library permission denied.", "Permiso de fotos denegado."));
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.6 });
      if (picked.canceled || !picked.assets?.[0]) return;
      const uploaded = await uploadAsset(picked.assets[0], 10 * 1024 * 1024, "gate-evidence", scope);
      setPhotoPaths(previous => [...previous, uploaded.objectPath]);
    } catch (error) { setNoteError(error instanceof Error ? error.message : t("changeOver.failed")); }
    finally { setPhotoBusy(false); }
  };

  const label = { color: "#ececec", fontFamily: "Inter_400Regular", fontSize: 14, fontWeight: "400" as const };
  const muted = { color: "#b3b3b3", fontSize: 13 };
  const input = { color: "#ececec", fontFamily: "Inter_400Regular", fontSize: 14, backgroundColor: "#303236", borderColor: primary, borderWidth: 2, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 4, minHeight: 36 };
  const panel = { backgroundColor: "#2b2b2f", borderColor: "#414145", borderWidth: 1, borderRadius: 10, padding: 8, gap: 8 } as const;
  const button = (text: string, onPress: () => void, disabled = false) => (compactSurface || props.allowDraftSave) ? <WorkHubMiniCardButton onPress={onPress} disabled={disabled}>{text}</WorkHubMiniCardButton> : <Pressable accessibilityRole="button" accessibilityLabel={text} disabled={disabled} onPress={onPress} style={{ alignSelf: "flex-start", paddingHorizontal: 11, paddingVertical: 9, borderWidth: 1, borderColor: "#515156", borderRadius: 8, backgroundColor: "#2b2b2f", opacity: disabled ? 0.5 : 1 }}><Text style={{ color: "#d1d1d1", fontSize: 13, fontWeight: "600" }}>{text}</Text></Pressable>;
  const section = (key: string, title: string, children: React.ReactNode, icon?: React.ComponentProps<typeof Feather>["name"]) => <View style={{ marginTop: icon && key !== (stationId ? "hopper" : "review") ? -8 : 0 }}><Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: !!disclosure[key] }} onPress={() => setDisclosure(prior => ({ ...prior, [key]: !prior[key] }))} style={{ flexDirection: "row", alignItems: "center", minHeight: 32, paddingVertical:5, borderTopColor: "#3a3a3a", borderTopWidth: 1, gap: 11 }}>{icon && <Feather name={icon} size={19} color={primary} />}<Text style={[label, { flex: 1 }]}>{title}</Text><Feather name="chevron-right" size={18} color="#a3a3a3" style={disclosure[key] ? { transform: [{ rotate: "90deg" }] } : undefined} /></Pressable>{disclosure[key] && <View style={{ paddingLeft: icon ? 30 : 0, paddingBottom: 12, gap: 8 }}>{children}</View>}</View>;
  const signPulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.delay(4500),
      Animated.timing(signPulse, { toValue: 0.35, duration: 400, useNativeDriver: true }),
      Animated.timing(signPulse, { toValue: 1, duration: 400, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [signPulse]);
  const sign = async () => {
    if (!current.shift || !props.onSignHandoff || signing) return;
    const command = signCommand ?? { operationId: Crypto.randomUUID(), expectedWatchId: current.shift.id, expectedPreparationId: preparation?.id ?? null, notes };
    setSignCommand(command); setSigning(true); setSignError("");
    try { await props.onSignHandoff(command); setSignCommand(null); setEditingSigned(false); }
    catch (error) { if ((error as { status?: number }).status && Number((error as { status?: number }).status) < 500) setSignCommand(null); setSignError(error instanceof Error ? error.message : t("changeOver.failed")); }
    finally { setSigning(false); }
  };
  const addNote = async () => {
    if (!current.shift || !props.onAddNote || !newNote.trim() || noteBusy) return;
    const command = noteCommand ?? { operationId: Crypto.randomUUID(), expectedWatchId: current.shift.id, text: newNote.trim(), photoPaths };
    setNoteCommand(command); setNoteBusy(true); setNoteError("");
    try { await props.onAddNote(command); setNewNote(""); setPhotoPaths([]); setNoteCommand(null); setDisclosure(prior => ({ ...prior, shiftNotes: true })); await reloadWatchNotes(); }
    catch (error) { if ((error as { status?: number }).status && Number((error as { status?: number }).status) < 500) setNoteCommand(null); setNoteError(error instanceof Error ? error.message : t("changeOver.failed")); }
    finally { setNoteBusy(false); }
  };
  const itemEditor = <View style={{ gap: 10 }}>
    <View style={{ flexDirection: "row", gap: 8 }}>{(["open", "resolved"] as const).map(view => button(t(view === "open" ? "changeOver.openItems" : "changeOver.resolvedItems"), () => setItemView(view)))}</View>
    {!selectedItems.length && <></>}
    {selectedItems.map(item => <View key={item.id} style={{ borderWidth: 1, borderColor: "#4b4b50", borderRadius: 8, padding: 10, gap: 8 }}>
      <Text style={{ color: "#ececec", fontSize: 13 }}>{item.text}</Text>
      {mayEditItems && <><TextInput accessibilityLabel={t(item.status === "open" ? "changeOver.resolutionNote" : "changeOver.reopenNote")} placeholder={t(item.status === "open" ? "changeOver.resolutionNote" : "changeOver.reopenNote")} placeholderTextColor="#b3b3b3" maxLength={2000} editable={!blocked} value={itemNotes[item.id] ?? ""} onChangeText={value => onItemNoteChange(item.id, value)} style={input} />
        {button(t(item.status === "open" ? "changeOver.markResolved" : "changeOver.reopen"), () => onItemAction(item.id, item.status === "open" ? "resolve" : "reopen"), blocked || !itemNotes[item.id]?.trim())}</>}
    </View>)}
    {!stationId && itemView === "open" && mayEditItems && <><TextInput accessibilityLabel={t("changeOver.newItem")} placeholder={t("changeOver.newItem")} placeholderTextColor="#b3b3b3" maxLength={2000} multiline editable={!blocked} value={itemText} onChangeText={onItemTextChange} style={input} />{button(t("changeOver.addItem"), onAddItem, blocked || !itemText.trim())}</>}
  </View>;
  const savedReview = preparation && <View style={{ borderColor: "#414145", borderWidth: 1, borderRadius: 9, backgroundColor: "#2b2b2f", padding: 10, gap: 7 }}>
    <Text style={muted}>{t(preparation.summary.source === "ai_selected_facts" ? "handoffDesk.selectedFacts" : "handoffDesk.recordedFacts")} · {t("handoffDesk.savedAt")} {new Date(preparation.created_at).toLocaleString()} · {t("changeOver.asOf")} {new Date(preparation.snapshot.generatedAt).toLocaleString()}</Text>
    {signature && <Text style={muted}>{t("handoffDesk.signedBy", { name: signature.name })} · {new Date(signature.signedAt).toLocaleString()}</Text>}
    {section("savedFacts", `${t("handoffDesk.savedFacts")} · ${preparation.summary.facts.length}`, preparation.summary.facts.length ? preparation.summary.facts.map(fact => <Text key={fact.id} style={muted}>{fact.text}</Text>) : <></>)}
    {section("savedNotes", t("handoffDesk.savedNotes"), <></>)}
  </View>;
  return <View accessibilityLabel={props.allowDraftSave ? "Prepare Shift Handoff" : t("handoffDesk.title")} style={{ flex: props.allowDraftSave ? 1 : undefined, minHeight: 0, minWidth: 0, padding: props.allowDraftSave || compactSurface ? 6 : 16, borderColor: primary, borderWidth: 2, borderRadius: 14, backgroundColor: "#242426", gap: 8 }}>
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
      {props.allowDraftSave && props.onClose && <SphereBackButton size={40} appearance="askv" accessibilityLabel="Return to Check-ins" onPress={props.onClose} overlay={<Feather name="copy" size={20} color="#fff" />} />}
      <Feather name="clipboard" size={20} color={primary} style={[gateDashboardTitleIcon, props.allowDraftSave && { marginTop: 12 }]} />
      <View style={{ flex: 1, marginTop: props.allowDraftSave ? 11 : 0 }}><Text accessibilityRole="header" style={gateDashboardCardTitle}>{props.allowDraftSave ? "Prepare Shift Handoff" : t("handoffDesk.title")}</Text>{!props.allowDraftSave && <Text style={muted}>{t(ownWatch ? "handoffDesk.outgoingIntro" : "handoffDesk.incomingIntro")}</Text>}</View>
      {!props.allowDraftSave && (current.shift && ownWatch && props.onSignHandoff ? <Animated.View style={{ opacity: signature && !editingSigned ? 1 : signPulse }}>{button(signature && !editingSigned ? t("handoffDesk.edit") : t("handoffDesk.signHandoff"), () => signature && !editingSigned ? setEditingSigned(true) : void sign(), blocked || signing)}</Animated.View>
        : current.shift && current.supervisor && props.onEditSave ? button(t("handoffDesk.editShift"), () => { setEditNotes(preparation?.notes ?? notes); setEditError(""); setEditing(true); }, blocked) : null)}
      {props.allowDraftSave && <View style={{flexDirection:"row",gap:11,marginLeft:"auto"}}>{props.onClose && <SphereBackButton size={33} appearance="askv" accessibilityLabel="Close handoff" onPress={props.onClose} style={{marginTop:5.5}} overlay={<Feather name="x" size={16.5} color="#fff"/>}/>} {props.onToggleFullscreen && <SphereBackButton size={33} appearance="askv" accessibilityLabel="Full handoff" onPress={props.onToggleFullscreen} style={{marginTop:5.5}} overlay={<Feather name={props.fullscreen ? "minimize-2" : "maximize-2"} size={16.5} color="#fff"/>}/>}<View style={{ marginLeft: 1, marginTop: -6, marginRight: -6 }}><AskVPttButton scale={1.5} testID="gate-handoff-ptt" /></View></View>}
      {!props.allowDraftSave && props.onClose ? <Pressable accessibilityRole="button" accessibilityLabel={c("Close handoff", "Cerrar relevo")} onPress={props.onClose} style={{ width: compactSurface ? 32 : 28, height: compactSurface ? 32 : 28, alignItems: "center", justifyContent: "center" }}><Feather name="x" size={20} color="#fff" /></Pressable> : null}
    </View>
    <ScrollView style={{ flex: props.allowDraftSave ? 1 : undefined, minHeight: 0 }} contentContainerStyle={{ gap: 8 }} nestedScrollEnabled indicatorStyle="black">
    {!props.allowDraftSave && gatekeeperOnDuty && <View style={{ backgroundColor: "#2b2b2f", borderLeftWidth: 3, borderLeftColor: primary, padding: 9 }}><Text style={label}>{t("handoffDesk.nextActions")}</Text><Text style={muted}>{t(!ownWatch ? "handoffDesk.nextReview" : notes.trim() ? "handoffDesk.nextHandoff" : "handoffDesk.nextPrepare")}</Text></View>}
    {!!signError && <GateFormNotice message={signError} />}
    {online && !readError && preparation && !freshSaved && <Text style={muted}>{t("handoffDesk.changed")}</Text>}
    {props.allowDraftSave || ownWatch && (!signature || editingSigned) ? <>
      <View style={{ flexDirection: width >= 640 ? "row" : "column", gap: 10 }}>
        <View style={[props.allowDraftSave ? {gap:8} : panel, { flex: 1 }]}><Text style={label}>▤  {c("Add Shift Notes", "Agregar notas de turno")}</Text>{!props.allowDraftSave && <Text style={muted}>{c("Prepare brief for next operator.", "Prepara un informe para el siguiente operador.")}</Text>}{!props.onSignHandoff && <>{button(t("handoffDesk.save"), onSave, blocked || !current.shift || !current.snapshot?.revision || ready)}<Text style={muted}>{t("handoffDesk.saveExplanation")}</Text></>}{props.onAddNote && <View style={{ gap:8 }}>
          <View style={{flexDirection:"row",alignItems:"center",gap:4,borderWidth:2,borderColor:primary,borderRadius:20,backgroundColor:"#303236",paddingHorizontal:6,minHeight:100}}>
            <SphereBackButton size={33} appearance="askv" accessibilityLabel="Attach shift note photo" disabled={blocked||photoBusy||Boolean(noteCommand)||Boolean(openNote)||photoPaths.length>=4} onPress={()=>void addPhoto()} overlay={<Feather name="plus" size={16.5} color="#fff"/>}/>
            <TextInput accessibilityLabel={openNote ? "Edit shift note" : t("handoffDesk.newNote")} placeholder={c("Add a note for this watch","Agregar una nota")} placeholderTextColor="#bfc1c5" multiline maxLength={2000} editable={!blocked&&(!openNote||mayEditItems)&&!noteBusy&&!noteEditBusy&&!noteCommand&&!revisionCommand.current} value={newNote} onChangeText={setNewNote} style={{flex:1,minHeight:88,maxHeight:150,paddingHorizontal:10,paddingVertical:10,fontSize:15,lineHeight:20,fontFamily:"Inter_400Regular",color:"#ececec",textAlignVertical:"top",borderWidth:0,backgroundColor:"transparent"}}/>
            <SphereBackButton size={33} appearance="askv" accessibilityLabel={openNote ? "Save note" : "Add shift note"} disabled={blocked||noteBusy||noteEditBusy||photoBusy||!current.shift||!newNote.trim()||Boolean(openNote&&(!mayEditItems||!props.onReviseNote))||revisionCommand.current?.action==="delete"} onPress={()=>void(openNote ? reviseNote("edit") : addNote())} overlay={<Feather name="arrow-up" size={16.5} color="#fff"/>}/>
          </View>
          {!!noteError&&<GateFormNotice message={noteError}/>}
          {photoPaths.map((_,index)=><Text key={index} style={muted}>{c("Photo","Foto")} {index+1}</Text>)}
          {openNote&&<View accessibilityLabel="Opened shift note" style={{gap:8}}><View style={{flexDirection:"row",gap:8,flexWrap:"wrap"}}>{props.allowDraftSave&&(ownWatch||current.supervisor)&&props.onReviseNote&&button("Delete note",()=>void reviseNote("delete"),blocked||noteEditBusy||revisionCommand.current?.action==="edit")}{button("Cancel note",()=>{setOpenNote(null);setNewNote("");},noteEditBusy||!!revisionCommand.current)}</View>{openNote.photoPaths?.map((path,index)=><View key={path}>{button(`Open photo ${index+1}`,()=>void openCredentialDocument(`/api/storage${path}`))}</View>)}</View>}
          {props.allowDraftSave&&watchNotes.map(note=><Pressable key={note.id} accessibilityRole="button" accessibilityLabel={`Shift note: ${note.text}`} disabled={blocked||noteEditBusy||Boolean(noteCommand)||Boolean(revisionCommand.current)} onPress={()=>{setOpenNote(note);setNewNote(note.text);revisionCommand.current=null;}} style={{padding:8,borderWidth:1,borderColor:"#414145",borderRadius:8,backgroundColor:"#303236",gap:4}}><Text numberOfLines={2} style={{color:"#ececec",fontSize:13,lineHeight:18,fontFamily:"Inter_400Regular"}}>{note.text}</Text><Text style={{color:"#b3b3b3",fontSize:12}}>{note.authorName} · {new Date(note.createdAt).toLocaleString()}</Text></Pressable>)}
        </View>}</View>
      </View>
      {section("review", t(preparation ? "handoffDesk.previewSaved" : "handoffDesk.draftPreview"), preparation ? savedReview : current.snapshot ? <><Text style={muted}>{t("handoffDesk.draftExplanation")} · {t("changeOver.asOf")} {new Date(current.snapshot.generatedAt).toLocaleString()}</Text>{current.snapshot.facts.map(fact => <Text key={fact.id} style={muted}>{fact.text}</Text>)}</> : <></>, "eye")}
    </> : preparation ? savedReview : <Text style={muted}>{t(current.shift ? "handoffDesk.waiting" : "handoffDesk.noWatch", { name: current.shift?.operator_name })}</Text>}
    {current.snapshot?.linkedScope?.groupId && section("linked", `${c("Gate handoffs", "Informes de acceso")} · ${(preparation?.snapshot ?? current.snapshot).linkedHandoffs?.length ?? 0}`, <>{((preparation?.snapshot ?? current.snapshot).linkedHandoffs ?? []).map(note => section(`linked:${note.id}`, `${note.siteName} | ${note.gateName}`, <><Text style={muted}>{note.operatorName} · {new Date(note.createdAt).toLocaleString()}</Text><></>{button(c("Open shift notes", "Abrir notas"), () => router.push(`/shift-notes?stationId=${note.stationId}&siteId=${note.siteId}` as never))}</>))}{!(preparation?.snapshot ?? current.snapshot).linkedHandoffs?.length && <Text style={muted}>{c("No other saved gate handoffs.", "No hay otros informes guardados.")}</Text>}</>, "link")}
    {pendingWatch && <View style={{ backgroundColor: "#303034", padding: 8, gap: 8 }}><Text style={muted}>{t("handoffDesk.pendingWatch")}</Text>{button(t("handoffDesk.checkRequest"), onRecoverWatch, busy || !online)}</View>}
    {!props.allowDraftSave && !ownWatch && current.shift && props.onAddNote && (current.supervisor || gatekeeperOnDuty) && <View style={panel}><Text style={label}>{c("Add shift notes", "Agregar notas de turno")}</Text><Text style={muted}>{c("Prepare brief for next operator.", "Prepara un informe para el siguiente operador.")}</Text><TextInput accessibilityLabel={t("handoffDesk.newNote")} placeholder={c("Add shift note to this watch", "Agrega una nota de turno a esta guardia")} placeholderTextColor="#b3b3b3" multiline maxLength={2000} editable={!blocked && !noteBusy && !noteCommand} value={newNote} onChangeText={setNewNote} style={[input, { minHeight: 100, textAlignVertical: "top" }]} />{photoPaths.map((_, index) => <Text key={index} style={muted}>{c("Photo", "Foto")} {index + 1} {c("attached", "adjunta")}</Text>)}{!!noteError && <GateFormNotice message={noteError} />}<View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>{button(c("Add shift note", "Agregar nota de turno"), () => void addNote(), blocked || noteBusy || !newNote.trim())}{button(c("Add photo", "Agregar foto"), () => void addPhoto(), blocked || photoBusy || photoPaths.length >= 4)}</View></View>}
    {!props.allowDraftSave && watchId && section("shiftNotes", c("Shift notes", "Notas de turno"), <GateShiftNoteReader loading={notesLoading} error={notesListError || null} onRetry={() => void reloadWatchNotes()} rows={watchNotes.map(note => ({ id: note.id, title: note.authorName, subtitle: new Date(note.createdAt).toLocaleString(), detail: <View style={{ gap: 6 }}><Text style={muted}>{note.text}</Text>{note.photoPaths.map((path, index) => <View key={path}>{button(`${c("Open photo", "Abrir foto")} ${index + 1}`, () => void openCredentialDocument(`/api/storage${path}`).catch(error => setNotesListError(error instanceof Error ? error.message : t("changeOver.failed"))))}</View>)}</View> }))} />, "file-text")}
    {!props.allowDraftSave && !ownWatch && <View style={{ borderTopWidth: 1, borderTopColor: "#414145", paddingTop: 8, gap: 8 }}><Text style={muted}>{t("handoffDesk.reviewExplanation")}</Text>{button(t("handoffDesk.assume"), onAssumeReviewed, blocked)}</View>}
    </ScrollView>
    {props.allowDraftSave && <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 }}><View style={{ flexDirection: "row", gap: 8 }}>{button(c("Sign Handoff", "Firmar relevo"), () => void sign(), blocked || signing || !current.shift || !ownWatch)}{props.onClose && button(c("Close", "Cerrar"), props.onClose)}</View></View>}
    <DismissibleModal visible={editing} transparent animationType="fade" dismissDisabled={editBusy} hasUnsavedChanges={editNotes !== (preparation?.notes ?? notes)} onRequestClose={() => setEditing(false)}><View style={{ flex: 1, justifyContent: "center", backgroundColor: "#0009", padding: 24 }}><ScrollView style={{ maxHeight: "100%", borderColor: primary, borderWidth: 2, borderRadius: 12, backgroundColor: "#242426" }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12 }}><Text style={{ color: "#ececec", fontWeight: "700", fontSize: 17 }}>{t("handoffDesk.editShift")}</Text><TextInput accessibilityLabel={t("handoffDesk.savedNotes")} multiline maxLength={8000} editable={!editBusy && !blocked} value={editNotes} onChangeText={setEditNotes} style={{ borderColor: primary, borderWidth: 1, borderRadius: 8, minHeight: 110, color: "#ececec", padding: 12, textAlignVertical: "top" }} />{!!editError && <GateFormNotice message={editError} />}{button(t("handoffDesk.save"), () => void (async () => { setEditBusy(true); setEditError(""); try { await props.onEditSave?.(editNotes); setEditing(false); } catch (error) { setEditError(error instanceof Error ? error.message : t("changeOver.failed")); } finally { setEditBusy(false); } })(), editBusy || blocked || editNotes === (preparation?.notes ?? notes) && freshSaved)}</ScrollView></View></DismissibleModal>
  </View>;
}
