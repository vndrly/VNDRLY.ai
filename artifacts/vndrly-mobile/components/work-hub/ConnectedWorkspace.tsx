import {useWorkHubFullscreen} from './WorkHubFullscreen';
import * as DocumentPicker from '@/lib/native-document-picker';
import GateSelectField from '../GateSelectField';
import AsyncStorage from '@react-native-async-storage/async-storage';
import BrandedCheckbox,{BrandedCheckboxMark} from '../BrandedCheckbox';
import {isIPhoneCommunications} from '../../../vndrly/src/lib/communications-device';
import WorkHubIcon,{type WorkHubIconName} from './WorkHubIcon';
import SphereBackButton from "@/components/SphereBackButton";
import { pageSideInset } from "@/lib/screen-insets";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState, Platform, ScrollView, Text, TextInput, View, StyleSheet } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Crypto from "expo-crypto";

import Button from "@/components/ProfileMiniCardButton";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useBrand } from "@/hooks/use-brand";
import { useColors } from "@/hooks/useColors";
import ProviderLogo from "./ProviderLogo";
import { curatedMailFolders, mailNavigationFolders } from "./curated-mail-folders";
import {
  request,
  useAccounts,
  useInboxCounts,
  useConnectorScope,
  enc,
  type Account,
  type Row,
  type Selection,
} from "./connector-client";
// Poll only while this screen is visible and the app is active.
function useLiveInterval(): number | false {
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(AppState.currentState === "active");
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => setActive(state === "active"));
    return () => subscription.remove();
  }, []);
  return focused && active ? 30_000 : false;
}
function Label({ children, branded = false }: { children: React.ReactNode; branded?: boolean }) {
  const brand = useBrand();
  return <Text style={{ color: branded ? brand.primary : "#eee" }}>{children}</Text>;
}
function ErrorText({ error }: { error: unknown }) {
  return error ? (
    <Text accessibilityRole="alert" style={{ color: "#eee" }}>
      {error instanceof Error ? error.message : String(error)}
    </Text>
  ) : null;
}
function Action({
  children,
  onPress,
  disabled = false,
}: {
  children: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const brand = useBrand();
  return (
    <Button borderColor={brand.primary} disabled={disabled} onPress={onPress}>
      {children}
    </Button>
  );
}
function Toggle({
  brandedCount = false,
  label,
  onPress,
  open,
  children,
}: {
  brandedCount?: boolean;
  label: string;
  onPress: () => void;
  open?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <View style={{ paddingVertical: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onPress}
        style={{
          minHeight: 44,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
        }}
      >
        <Label>
          {open ? "▾" : "▸"} {brandedCount ? label.replace(/ \([^()]*\)$/, "") : label}
          {brandedCount && / \([^()]*\)$/.test(label) && <Label branded>{label.match(/ \([^()]*\)$/)?.[0]}</Label>}
        </Label>
      </Pressable>
      {open && children}
    </View>
  );
}
export function ConnectorTree({
  kind,
  onSelect,
}: {
  kind: Selection["kind"];
  onSelect: (s: Selection) => void;
}) {
  const accounts = useAccounts(),
    [open, setOpen] = useState(kind !== "email");
  const inbox = useInboxCounts(kind === "email" ? accounts.data?.accounts : []);
  const content = (
    <>
      
      
      {accounts.data?.accounts
        .filter((a) =>
          kind === "email"
            ? ["gmail", "outlook"].includes(a.provider)
            : ["teams", "slack"].includes(a.provider),
        )
        .map((a) => (
          <AccountTree key={a.id} account={a} kind={kind} count={inbox.counts[a.id]} onSelect={onSelect} />
        ))}
    </>
  );
  return kind === "email" ? (
    <Toggle brandedCount label={`Emails (${accounts.isLoading ? "…" : inbox.total ?? "…"})`} open={open} onPress={() => setOpen((v) => !v)}>
      {content}
    </Toggle>
  ) : (
    content
  );
}
function AccountTree({
  count,
  account,
  kind,
  onSelect,
}: {
  count?: number;
  account: Account;
  kind: Selection["kind"];
  onSelect: (s: Selection) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginLeft: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <ProviderLogo provider={account.provider} size={16} />
        <Toggle
          brandedCount={kind === "email"}
          label={kind === "email" ? `${account.label} (${count ?? "…"})` : account.label}
          open={open}
          onPress={() => setOpen((v) => !v)}
        />
      </View>
      {open &&
        (account.status !== "connected" ? (
          <Label>Reconnect this account below.</Label>
        ) : (
          <FolderTree account={account} kind={kind} onSelect={onSelect} />
        ))}
    </View>
  );
}
function FolderTree({
  activeFolderId,
  expandable = true,
  expandedFolderId,
  onToggleFolder,
  paneMode = false,
  account,
  kind,
  onSelect,
  parent,
}: {
  account: Account;
  kind: Selection["kind"];
  onSelect: (s: Selection) => void;
  parent?: Row;
  expandable?: boolean;
  activeFolderId?: string;
  expandedFolderId?: string;
  onToggleFolder?: (folder: Row) => void;
  paneMode?: boolean;
}) {
  const [cursor, setCursor] = useState<string>(),
    [previous, setPrevious] = useState<Row[]>([]),
    scope = useConnectorScope();
  const params = new URLSearchParams({
    ...(cursor ? { cursor } : {}),
    ...(kind !== "email" ? { kind } : {}),
    ...(parent
      ? kind === "email"
        ? { parent: parent.id }
        : { team: parent.id }
      : {}),
  });
  const path = `/accounts/${account.id}/${kind === "email" ? "folders" : "conversations"}?${params}`;
  const q = useQuery({
    refetchInterval: useLiveInterval(),
    staleTime: 60_000,
    queryKey: ["comms-folders", scope, path],
    queryFn: ({ signal }) =>
      request<{ items: Row[]; next?: string }>(path, undefined, signal),
    retry: false,
  });
  const counts = useQuery({
    queryKey: ["comms-folder-counts", scope, path],
    queryFn: ({signal}) => request<Record<string, number>>(path.replace("/folders?", "/folder-counts?"), undefined, signal),
    enabled: kind === "email",
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    retry: false,
  });
  return (
    <View style={{ marginLeft: 12 }}>
      
      
      {(kind === "email" && !parent ? mailNavigationFolders([...previous, ...(q.data?.items || [])], account.provider) : [...previous, ...(q.data?.items || [])]).map((f) => (
        <FolderRow
          key={f.id}
          active={activeFolderId === f.id}
          activeFolderId={activeFolderId}
          expandable={expandable}
          expandedFolderId={expandedFolderId}
          onToggleFolder={onToggleFolder}
          paneMode={paneMode}
          showChildren={kind === "email"}
          count={counts.data?.[f.id]}
          folder={f}
          account={account}
          kind={kind}
          onSelect={onSelect}
        />
      ))}
      {q.data?.next && (
        <Action
          onPress={() => {
            setPrevious((v) => [...v, ...q.data!.items]);
            setCursor(q.data!.next);
          }}
        >
          More folders
        </Action>
      )}
    </View>
  );
}
function FolderRow({
  active = false,
  activeFolderId,
  expandable,
  expandedFolderId,
  onToggleFolder,
  paneMode = false,
  showChildren,
  count,
  account,
  kind,
  onSelect,
  folder,
}: {
  count?: number;
  expandable: boolean;
  expandedFolderId?: string;
  onToggleFolder?: (folder: Row) => void;
  paneMode?: boolean;
  showChildren: boolean;
  active?: boolean;
  activeFolderId?: string;
  account: Account;
  kind: Selection["kind"];
  onSelect: (s: Selection) => void;
  folder: Row;
}) {
  const brand = useBrand();
  const [open, setOpen] = useState(false),
    scope = useConnectorScope();
  const expanded = open;
  const hasChildren = !!folder.children || !!folder.nestedFolders?.length;

  if (folder.team)
    return (
      <Toggle
        label={folder.name || "Team"}
        open={open}
        onPress={() => setOpen((v) => !v)}
      >
        {expandable && open && (
          <FolderTree
            account={account}
            kind={kind}
            parent={folder}
            onSelect={onSelect}
          />
        )}
      </Toggle>
    );
  return (
    <View style={kind === "email" ? { borderBottomWidth: 1, borderBottomColor: "#3b3d40" } : undefined}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {kind === "email" && expandable && hasChildren && (
          <Pressable
            accessibilityLabel={`${expanded ? "Collapse" : "Expand"} ${folder.name}`}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            onPress={() => setOpen(v=>!v)}
            style={{ width:28, minHeight:36, justifyContent:"center", alignItems:"center" }}
          >
            <Label>{expanded ? "▾" : "▸"}</Label>
          </Pressable>
        )}
        {kind === "email" && (!expandable || !hasChildren) && <View style={{width:28}}/>}
        <Pressable
          accessibilityRole="button"
          onPress={() => onSelect({ account, kind, folder })}
          style={{ flex: 1, paddingVertical: 8, paddingLeft: kind === "email" && /^inbox\//i.test(folder.name ?? "") ? 20 : 0 }}
        >
          <Text numberOfLines={1} style={{color:"#eee",fontWeight:active?"700":"400"}}>
            {kind === "email" ? (folder.name ?? folder.id).replace(/^inbox\//i, "") : folder.name}
            {kind !== "email" && folder.unread ? ` (${folder.unread})` : ""}
          </Text>
        </Pressable>
        {kind === "email" && <Text style={{ color: brand.primary, fontSize: 12 }}>{count ?? "…"}</Text>}
      </View>
      {expanded && folder.nestedFolders?.map(child=><View key={child.id} style={{paddingLeft:16}}><FolderRow account={account} kind={kind} folder={child} onSelect={onSelect} expandable showChildren activeFolderId={activeFolderId}/></View>)}
      {showChildren && account.provider === "outlook" && !!folder.children && expanded && <View style={{paddingLeft:16}}><FolderTree account={account} kind="email" parent={folder} onSelect={onSelect} expandable activeFolderId={activeFolderId}/></View>}
    </View>
  );
}
export default function ConnectedWorkspace({
  onBack,
  selection: selected,
  onSelect,
  emptyMailLabel = "Connect Outlook or Gmail below to open your email.",
}: {
  onBack?: () => void;
  selection: Selection | null;
  onSelect: (s: Selection) => void;
  emptyMailLabel?: string;
}) {
  const [expandedAccount, setExpandedAccount] = useState<string>();
  const [phonePane,setPhonePane]=useState<'folders'|'messages'>('folders');
  const selectMail=(next:Selection)=>{setPhonePane(next.folder||next.message?'messages':'folders');onSelect(next);};
  const folderScroll=useRef<ScrollView>(null),folderOffset=useRef(0);
  useLayoutEffect(()=>{if(!selected){const frame=requestAnimationFrame(()=>folderScroll.current?.scrollTo({y:folderOffset.current,animated:false}));return()=>cancelAnimationFrame(frame);}},[selected]);
  const accounts = useAccounts(),
    brand = useBrand(),
    colors = useColors();
  const mail =
    accounts.data?.accounts.filter((a) =>
      a.status === "connected" && ["outlook", "gmail"].includes(a.provider),
    ) || [];
  const account=mail.find(row=>row.id===selected?.account.id)??mail[0];
  const selection:Selection|null=selected&&selected.kind!=="email"?selected:account?(selected?.account.id===account.id?selected:{account,kind:"email"}):null;
  const content = (
      <View
        style={{
          flex: selection?.kind === "email" ? 1 : undefined,
          minHeight: 0,
          borderColor: brand.primary,
          borderWidth: 0,
          borderRadius: 0,
          padding: 0,
          gap: 12,
          backgroundColor: colors.card,
        }}
      >
        {!selection ? (
          <>
            {mail.map(a => <View key={a.id} style={{gap:5}}>
              <Pressable accessibilityRole="button" accessibilityState={{expanded:expandedAccount===a.id}} onPress={()=>setExpandedAccount(expandedAccount===a.id?undefined:a.id)} style={{flexDirection:"row",alignItems:"center",gap:8,minHeight:40}}>
                <Ionicons name={expandedAccount===a.id?"chevron-down":"chevron-forward"} size={16} color={brand.primary}/>
                <ProviderLogo provider={a.provider} size={18}/><Text numberOfLines={1} style={{color:"#fff",flex:1,fontWeight:"600"}}>{a.label}</Text>
              </Pressable>
              {expandedAccount===a.id&&<FolderTree account={a} kind="email" onSelect={onSelect} expandable/>}
            </View>)}
          </>
        ) : (
          <View
            key={`${selection.account.id}:${selection.kind}:${selection.folder?.id}`}
            style={{ flex: selection.kind === "email" ? 1 : undefined, minHeight: 0, gap: 12 }}
          >
            {selection.kind !== "email" && <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <ProviderLogo provider={selection.account.provider} />
              <Label>{selection.account.label}</Label>
            </View>}
            {selection.kind === "email" ? (
              <EmailPanel accounts={mail} selection={selection} onSelect={selectMail} onBack={onBack} phonePane={phonePane} onFoldersBack={()=>setPhonePane('folders')}/>
            ) : (
              <ChatPanel selection={selection} />
            )}
          </View>
        )}
      </View>
  );
  return selection?.kind === "email"
    ? <View style={{ flex: 1, minHeight: 0 }}>{content}</View>
    : <ScrollView ref={folderScroll} onScroll={event=>{folderOffset.current=event.nativeEvent.contentOffset.y;}} scrollEventThrottle={16} style={{ flex: 1 }} contentContainerStyle={{ padding: 0, gap: 12 }}>{content}</ScrollView>;
}
function EmailPanel({
  accounts,phonePane,onFoldersBack,
  onBack,
  selection,
  onSelect,
}: {
  accounts:Account[];phonePane:'folders'|'messages';onFoldersBack:()=>void;
  onBack?: () => void;
  selection: Selection;
  onSelect: (s: Selection) => void;
}) {
  const brand = useBrand(),fullscreen=useWorkHubFullscreen()?.active==='comms',[splitWidth,setSplitWidth]=useState(0),[paneWidth,setPaneWidth]=useState(0);
  const phone = (Platform.OS === "ios" && !Platform.isPad)||isIPhoneCommunications();
  const { account } = selection,
    folder = selection.folder ?? { id: account.provider === "gmail" ? "INBOX" : "inbox", name: "Inbox" },
    scope = useConnectorScope(),
    cache = useQueryClient();
  const [selected, setSelected] = useState<Row | undefined>(selection.message),
    [folderOpen, setFolderOpen] = useState(true),
    [compose, setCompose] = useState<any>(),
    [cursor, setCursor] = useState<string>(),
    [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState<(string | undefined)[]>([undefined]);
  const messageScroll = useRef<ScrollView>(null),listOffset=useRef(0);
  useLayoutEffect(()=>{if(!selected&&!compose){const frame=requestAnimationFrame(()=>messageScroll.current?.scrollTo({y:listOffset.current,animated:false}));return()=>cancelAnimationFrame(frame);}},[selected,compose]);
  const [searchOpen, setSearchOpen] = useState(false);
  const closeSearch = () => { setSearchOpen(false); setSearch(""); setQuery(""); setCursor(undefined); setPage(0); setPages([undefined]); };
  const base = `/accounts/${account.id}`;
  const list = useQuery({
    refetchInterval: useLiveInterval(),
    staleTime: 30_000,
    queryKey: ["comms-mail", scope, account.id, folder?.id, cursor, query, 50],
    enabled: !!folder && folderOpen,
    queryFn: ({ signal }) =>
      request<{ items: Row[]; next?: string }>(
        `${base}/messages?${new URLSearchParams({ folder: folder!.id, limit: "50", ...(cursor ? { cursor } : {}), ...(query ? { q: query } : {}) })}`,
        undefined,
        signal,
      ),
    retry: false,
  });
  const totals = useQuery({
    queryKey: ["comms-folder-counts", scope, `${base}/folders?`],
    queryFn: ({ signal }) => request<Record<string, number>>(`${base}/folder-counts?`, undefined, signal),
    staleTime: 30_000,
    retry: false,
  });
  const turnPage = (next: number) => {
    const token = next > page ? list.data?.next : pages[next];
    if (next < 0 || (next > page && !token)) return;
    if (next > page) setPages(old => [...old.slice(0, next), token]);
    setChecked(new Set());
    setPage(next);
    listOffset.current=0;
    setCursor(token);
    messageScroll.current?.scrollTo?.({ y: 0, animated: false });
  };
  const detail = useQuery({
    refetchInterval: useLiveInterval(),
    staleTime: 30_000,
    queryKey: ["comms-message", scope, account.id, selected?.id],
    enabled: !!selected,
    queryFn: ({ signal }) =>
      request<Row>(`${base}/messages/${enc(selected!.id)}`, undefined, signal),
    retry: false,
  });
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const toggleFolder = (next: Row) => {
    if (next.id === folder.id) {
      setFolderOpen(open => !open);
      setSelected(undefined);
    } else onSelect({ account, kind: "email", folder: next });
  };
  const selectFolder = (next: Selection) => {
    if (next.folder?.id === folder.id && !next.message) {
      setFolderOpen(true);
      setSelected(undefined);
    } else onSelect(next);
  };
  const [busy, setBusy] = useState(false);
  const [destination,setDestination]=useState("");
  const destinations = useQuery({queryKey:["comms-folders", scope, `${base}/folders?`], queryFn:({signal})=>request<{items:Row[]}>(`${base}/folders?`,undefined,signal)});
  const rows = list.data?.items || [];
  useEffect(()=>setChecked(new Set()),[query,folder.id,page]);
  const toggleChecked = (id:string) => setChecked(old=>{const next=new Set(old);next.has(id)?next.delete(id):next.add(id);return next;});
  async function manage(ids:string[], action:string, target?:string) {
    if (busy || !ids.length) return;
    setBusy(true); setError("");
    await cache.cancelQueries({queryKey:["comms-mail",scope,account.id]});
    const failed:string[]=[];
    let nextIndex=0;
    await Promise.all(Array.from({length:Math.min(4,ids.length)},async()=>{
    while(nextIndex<ids.length) {
      const id=ids[nextIndex++];
      try {
        await request(`${base}/messages/${enc(id)}/action`,{action,destination:target,...(action === "move" ? {source:folder.id} : {})});
        const update = (items:Row[]) => action === "star" || action === "unstar" ? items.map(row=>row.id===id?{...row,starred:action==="star"}:row) : items.filter(row=>row.id!==id);
        cache.setQueriesData<{items:Row[]}>({queryKey:["comms-mail",scope,account.id]},old=>old?{...old,items:update(old.items)}:old);
        setChecked(old=>{const next=new Set(old);next.delete(id);return next;});
      } catch { failed.push(id); }
    }
    }));
    if(failed.length) setError(`${failed.length} message action(s) failed. Failed messages remain selected so you can retry.`);
    for(const key of ["comms-folder-counts","comms-inbox-count","comms-preview"]) void cache.invalidateQueries({queryKey:[key,scope]});
    setBusy(false);
  }
  const m = detail.data;
  const refresh = () => {
    void cache.invalidateQueries({ queryKey: ["comms-mail"] });
    void cache.invalidateQueries({ queryKey: ["comms-preview"] });
  };
  async function act(action: string) {
    if (!m) return;
    try {
      await request(`${base}/messages/${enc(m.id)}/action`, { action });
      setSelected(undefined);
      refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function composeFrom(mode: string) {
    if (!m) return;
    const emails = (s: string) =>
      s.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
    try {
      const attachments =
        mode === "reply"
          ? []
          : await Promise.all(
              (m.attachments || []).map(async (a: any) => {
                const result = await request<{ data: string }>(
                  `${base}/messages/${enc(m.id)}/attachments/${enc(a.id)}`,
                );
                return {
                  name: a.name,
                  type: a.type || "application/octet-stream",
                  data: result.data,
                };
              }),
            );
      if (
        attachments.reduce((n: number, a: any) => n + a.data.length * 0.75, 0) >
        2000000
      )
        throw new Error(
          "Attachments exceed the 2 MB editing limit. The original message has not been changed.",
        );
      setCompose({
        attachments,
        mode,
        to:
          ["reply","replyAll"].includes(mode)
            ? emails(m.from || "").join(", ")
            : mode === "new"
              ? (m.to || []).flatMap(emails).join(", ")
              : "",
        cc: mode === "new" ? (m.cc || []).flatMap(emails).join(", ") : mode === "replyAll" ? [...new Set([...(m.to||[]).flatMap(emails),...(m.cc||[]).flatMap(emails)])].filter(value=>value.toLowerCase()!==account.label.toLowerCase()).join(", ") : "",
        bcc: mode === "new" ? (m.bcc || []).flatMap(emails).join(", ") : "",
        subject:
          ["reply","replyAll"].includes(mode)
            ? `Re: ${m.subject}`
            : mode === "forward"
              ? `Fwd: ${m.subject}`
              : m.subject,
        text: mode === "new" ? m.text : `\n\n${m.from}\n${m.text}`,
        replyId: m.id,
        draftId: mode === "new" ? selected?.draftId : undefined,
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function download(a: { id: string; name: string; type: string }) {
    try {
      const r = await request<{ data: string }>(
        `${base}/messages/${enc(m!.id)}/attachments/${enc(a.id)}`,
      );
      const { File, Paths } = await import("expo-file-system");
      const Sharing = await import("expo-sharing");
      const file = new File(
        Paths.cache,
        `${Crypto.randomUUID()}-${a.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`,
      );
      try {
        file.write(Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0)));
        await Sharing.shareAsync(file.uri, { mimeType: a.type });
      } finally {
        if (file.exists) file.delete();
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const mailAccounts=<View accessibilityLabel="Email accounts" style={{gap:8}}>{accounts.map(row=><View key={row.id}><Pressable accessibilityRole="button" accessibilityLabel={row.label} accessibilityState={{expanded:row.id===account.id}} onPress={()=>onSelect({account:row,kind:'email'})} style={{minHeight:32,flexDirection:'row',alignItems:'center',gap:8}}><ProviderLogo provider={row.provider} size={16}/><Text style={{color:'#ececec',fontFamily:'Inter_600SemiBold',fontSize:14,flex:1}}>{row.label}</Text></Pressable>{row.id===account.id&&<FolderTree account={row} kind="email" onSelect={selectFolder} expandable={false} activeFolderId={folder.id}/>}</View>)}</View>;
  if(phone&&phonePane==='folders'&&!compose&&!selected)return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:8}}><View style={{flexDirection:'row',alignItems:'center',gap:8}}><WorkHubIcon name="mail" color={brand.primary}/><Text accessibilityRole="header" style={{color:'#ececec',fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22}}>Email</Text></View>{mailAccounts}</ScrollView>;
  if (compose)
    return (
      <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
        <Composer
          initial={compose}
          base={base}
          account={account}
          close={() => setCompose(undefined)}
          saved={() => {
            setCompose(undefined);
            refresh();
          }}
        />
      </ScrollView>
    );
  return (
    <>
      <View style={{ flexDirection: "row", flexWrap:"wrap", alignItems: "center", justifyContent:"flex-end",gap:4,minHeight:28 }}>
        <WorkHubIcon name="mail" color={brand.primary}/><Text accessibilityRole="header" style={{color:'#ececec',fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22,flex:1}}>Email</Text>
        {selected && m && <View accessibilityLabel="Message actions" style={{flexDirection:"row", flexWrap:"wrap", alignItems:"center",gap:8}}>
          {(selected.draftId ? [{label:"Edit draft", icon:"square-pen" as const, run:()=>composeFrom("new")}] : [
            {label:"Reply", icon:"reply" as const, run:()=>composeFrom("reply")},
            {label:"Reply all", icon:"reply-all" as const, run:()=>composeFrom("replyAll")},
            {label:"Forward", icon:"forward" as const, run:()=>composeFrom("forward")},
          ]).map(({label,icon,run})=><Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={run} style={{width:32,height:28,alignItems:"center",justifyContent:"center"}}><WorkHubIcon name={icon as WorkHubIconName} size={16} color={brand.primary}/></Pressable>)}
          <Pressable accessibilityRole="button" accessibilityLabel={m.unread ? "Mark read" : "Mark unread"} onPress={()=>void act(m.unread ? "read" : "unread")} style={{width:28,height:28,alignItems:"center",justifyContent:"center"}}><WorkHubIcon name={m.unread?"mail-open":"mail"} size={16} color={brand.primary}/></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Archive" onPress={()=>void act("archive")} style={{width:28,height:28,alignItems:"center",justifyContent:"center"}}><WorkHubIcon name="archive" size={16} color={brand.primary}/></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Move to deleted" onPress={()=>void act("trash")} style={{width:28,height:28,alignItems:"center",justifyContent:"center"}}><WorkHubIcon name="trash-2" size={16} color={brand.primary}/></Pressable>
        </View>}
        {!selected&&<BrandedCheckbox label="Select all visible messages" caption="Select all" checked={!!rows.length&&rows.every(row=>checked.has(row.id))} disabled={busy||!rows.length} onChange={all=>setChecked(all?new Set(rows.map(row=>row.id)):new Set())}/>}
        <SphereBackButton size={33} accessibilityLabel="Toggle email search" accessibilityState={{expanded:searchOpen}} onPress={()=>{if(searchOpen)closeSearch();else{setSearchOpen(true);setSelected(undefined);}}} overlay={<WorkHubIcon name="search" size={16} color="#fff"/>}/><SphereBackButton size={33} accessibilityLabel="Compose" onPress={()=>setCompose({})} overlay={<WorkHubIcon name="square-pen" size={16} color="#fff"/>}/><SphereBackButton size={33} accessibilityLabel="Refresh email" onPress={()=>{setCursor(undefined);setPage(0);setPages([undefined]);void cache.invalidateQueries({queryKey:['comms-mail',scope,account.id]});}} overlay={<WorkHubIcon name="refresh-cw" size={16} color="#fff"/>}/>
      </View>
          {searchOpen && folder && !selected && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <TextInput
                autoFocus
                accessibilityLabel="Search email"
                placeholder="Search email"
                placeholderTextColor="#aaa"
                style={[styles.input, { flex: 1, minWidth: 0 }]}
                value={search}
                onChangeText={setSearch}
              />
              <Action
                onPress={() => {
                  setQuery(search);
                  setCursor(undefined);
                  setPage(0);
                  setPages([undefined]);
                }}
              >
                Search
              </Action>
              <Action onPress={closeSearch}>Cancel</Action>
            </View>
          )}
      
      <View onLayout={event=>setSplitWidth(event.nativeEvent.layout.width)} style={{ flex: 1, minHeight: 0, flexDirection: "row", flexWrap: "nowrap", alignItems: "stretch", gap: 0 }}>
      {!phone && <View style={{ width:fullscreen?Math.max(180,splitWidth*.28):Math.max(splitWidth<=600?130:220,splitWidth*(splitWidth<=600 ? .36 : .32)),flexShrink:0,borderRightWidth:1,borderRightColor:brand.primary,paddingRight:8 }}>
        {mailAccounts}
      </View>}
      <View onLayout={event=>setPaneWidth(event.nativeEvent.layout.width)} style={{flex:1,minWidth:0,minHeight:0,paddingLeft:8}}><ScrollView ref={messageScroll} onScroll={event=>{if(!selected)listOffset.current=event.nativeEvent.contentOffset.y;}} scrollEventThrottle={16} nestedScrollEnabled showsVerticalScrollIndicator={false} style={{ flex: 1, minWidth: 0, flexShrink: 1 }}>
      {phone&&!selected&&<Pressable accessibilityRole="button" accessibilityLabel="Back to email folders" onPress={onFoldersBack} style={{flexDirection:'row',alignItems:'center',gap:8,marginBottom:8}}><SphereBackButton size={28} onPress={onFoldersBack}/><Text style={{color:'#ececec',fontFamily:'Inter_400Regular',fontSize:14}}>Folders</Text></Pressable>}
      {!folderOpen ? <Label>Select a mailbox to view messages.</Label> : selected ? (
        <>
          <View style={{flexDirection:"row", alignItems:"center", gap:8}}>
            <SphereBackButton size={28} accessibilityLabel="Back to messages" onPress={() => setSelected(undefined)} />
            <Text style={[styles.heading, {fontSize:14, flex:1, color:brand.primary}]}>{m?.subject || selected.subject || "Message"}</Text>
          </View>
          
          
          <ErrorText error={detail.error}/>{detail.isLoading&&<Label>Loading message…</Label>}{m && (
            <>
              <Label>{m.from}</Label>
              <Label>To: {m.to?.join(", ")}</Label><Text style={{color:"#ececec",fontFamily:"Inter_400Regular",fontSize:12}}>{m.date?new Date(m.date).toLocaleString():""}</Text>
              <Text selectable style={{ color: "white", lineHeight: 22 }}>
                {m.text}
              </Text>
              {m.attachments?.map((a) => (
                <Action
                  key={a.id}
                  onPress={() => void download(a)}
                >{`Download ${a.name}`}</Action>
              ))}
            </>
          )}
        </>
      ) : (
        <>
          
          
          {!!checked.size && <View accessibilityLabel="Bulk email actions" style={{flexDirection:"row",alignItems:"center",flexWrap:"wrap",gap:8}}><Label>{checked.size} selected</Label><View style={{flex:1,minWidth:100}}><GateSelectField label="Move selected messages to" value={destination} disabled={busy} onChange={setDestination} options={[{value:"",label:"Choose folder"},...(destinations.data?.items.filter(f=>f.id!==folder.id).map(f=>({value:f.id,label:f.name||f.id}))??[])]}/></View><Action disabled={busy||!destination} onPress={()=>void manage(rows.filter(r=>checked.has(r.id)).map(r=>r.id),"move",destination)}>Move selected</Action><Pressable accessibilityRole="button" accessibilityLabel="Delete selected messages" disabled={busy} onPress={()=>void manage(rows.filter(r=>checked.has(r.id)).map(r=>r.id),"trash")}><WorkHubIcon name="trash-2" size={16} color={brand.primary}/></Pressable></View>}
          {list.isLoading&&<Label>Loading email…</Label>}<ErrorText error={list.error}/>{list.data&&!rows.length&&<Label>No messages in this view.</Label>}
          {rows.map(row=>{const compact=!fullscreen,narrow=compact?paneWidth<=450:splitWidth<=1100,iconWidth=compact?24:32,gap=compact?6:8;return <View key={row.id} style={{flexDirection:'row',alignItems:'flex-start',gap,paddingVertical:compact?6:12,minHeight:compact?48:undefined,borderBottomWidth:1,borderBottomColor:'#ffffff26'}}>
            <Pressable accessibilityRole="checkbox" style={{width:compact?16:18,marginTop:8,alignItems:'center'}} accessibilityLabel={'Select '+row.subject} accessibilityState={{checked:checked.has(row.id)}} disabled={busy} onPress={()=>toggleChecked(row.id)}><BrandedCheckboxMark checked={checked.has(row.id)}/></Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{selected:!!row.starred}} style={{width:iconWidth,height:24,padding:3,alignItems:'center',justifyContent:'center'}} accessibilityLabel={(row.starred?'Unstar':'Star')+' '+row.subject} disabled={busy} onPress={()=>void manage([row.id],row.starred?'unstar':'star')}><WorkHubIcon name="star" size={compact?17:16} fill={row.starred?brand.primary:'none'} color={brand.primary}/></Pressable>
            <View style={{flex:1,minWidth:0,gap:compact?0:2}}><Pressable accessibilityRole="button" onPress={()=>setSelected(row)}><Text numberOfLines={compact?1:undefined} style={{color:brand.primary,fontFamily:row.unread?'Inter_700Bold':'Inter_400Regular',fontSize:compact?13:14,lineHeight:compact?18:20}}>{row.subject}</Text><Text numberOfLines={compact?1:undefined} style={{color:'#ececec',fontFamily:'Inter_400Regular',fontSize:compact?11:12,lineHeight:compact?16:20}}>{row.from}</Text></Pressable>{narrow&&row.date&&!Number.isNaN(Date.parse(row.date))&&<Text accessibilityLabel="Received date and time" style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:compact?11:12,lineHeight:compact?18:20}}>{new Date(row.date).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'})}</Text>}</View>
            {!narrow&&row.date&&!Number.isNaN(Date.parse(row.date))&&<Text accessibilityLabel="Received date and time" style={{width:compact?148:undefined,color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:compact?11:12,lineHeight:compact?18:20,textAlign:'right'}}>{new Date(row.date).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'})}</Text>}
            <Pressable accessibilityRole="button" style={{width:iconWidth,height:24,padding:3,alignItems:'center',justifyContent:'center'}} accessibilityLabel={'Delete '+row.subject} disabled={busy} onPress={()=>void manage([row.id],'trash')}><WorkHubIcon name="trash-2" size={compact?17:16} color={brand.primary}/></Pressable>
          </View>;})}
          
        </>
      )}
      </ScrollView>
      {!selected && <View testID="native-email-pagination" style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8,minHeight:38,paddingTop:10,paddingBottom:0}}>
        <SphereBackButton size={28} accessibilityLabel="Previous email page" disabled={busy || list.isFetching || page===0} onPress={()=>turnPage(page-1)}/>
        <Text numberOfLines={1} style={{color:"#eee",fontSize:12,flex:1,textAlign:"center"}}>Emails {rows.length?`${page*50+1}–${page*50+rows.length}`:"0"}{!query && totals.data?.[folder.id]!==undefined?` of ${totals.data[folder.id]}`:""}</Text>
        <SphereBackButton size={28} direction="right" accessibilityLabel="Next email page" disabled={busy || list.isFetching || !list.data?.next} onPress={()=>turnPage(page+1)}/>
      </View>}</View></View>
    </>
  );
}
function Composer(props:{initial:any;base:string;account:Account;close:()=>void;saved:()=>void}){
 const scope=useConnectorScope(),[restored,setRestored]=useState<any>(undefined);
 const key=JSON.stringify(["mail-draft",scope,props.base,props.initial.draftId||props.initial.replyId||"new",props.initial.mode||"new"]);
 useEffect(()=>{let active=true;void (Platform.OS==="web"?Promise.resolve(localStorage.getItem(key)):AsyncStorage.getItem(key)).then(raw=>{if(active){try{setRestored(raw?JSON.parse(raw):null);}catch{setRestored(null);}}}).catch(()=>{if(active)setRestored(null);});return()=>{active=false;};},[key]);
 return restored===undefined?null:<ComposerBody {...props} restored={restored} draftKey={key}/>;
}
function ComposerBody({
  initial,
  base,
  account,
  close,
  saved,restored,draftKey:initialDraftKey,
}: {
  restored:any;draftKey:string;
  initial: any;
  base: string;
  account: Account;
  close: () => void;
  saved: () => void;
}) {
  const brand=useBrand();
  const draftCache=useQueryClient(),draftScope=useConnectorScope();
  const accounts=useAccounts();
  const [sender,setSender]=useState<Account>(initial.sender??account);
  const draftKey=JSON.stringify(["mail-draft",draftScope,`/accounts/${sender.id}`,initial.draftId||initial.replyId||"new",initial.mode||"new",...(sender.id===account.id?[]:["from",base])]);
  const [blind,setBlind]=useState(restored?.copyMode==="bcc"||Boolean(initial.bcc&&!initial.cc));
  const [dual]=useState(Boolean((restored?.form?.cc??initial.cc)&&(restored?.form?.bcc??initial.bcc)));
  const [form, setForm] = useState<{to:string;cc:string;bcc:string;subject:string;text:string}>(restored?.form??{
      to: initial.to || "",
      cc: initial.cc || "",
      bcc: initial.bcc || "",
      subject: initial.subject || "",
      text: initial.text || "",
    }),
    [attachments, setAttachments] = useState<
      { name: string; type: string; data: string }[]
    >(restored?.attachments??initial.attachments??[]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [draftStatus,setDraftStatus]=useState(restored?"Recovered draft saved on this device":"Draft saved on this device");
  const persist=async()=>{try{const data=JSON.stringify({form,attachments,copyMode:blind?"bcc":"cc",attempt:attempt.current});if(Platform.OS==="web")localStorage.setItem(draftKey,data);else await AsyncStorage.setItem(draftKey,data);setDraftStatus("Draft saved on this device");}catch{setDraftStatus("Unable to autosave on this device. Use Save draft before leaving.");}};
  useEffect(()=>{void persist();},[form,attachments,blind,draftKey]);
  const attempt = useRef<{ signature: string; id: string } | undefined>(
    restored?.attempt,
  );
  async function attach(){try{let values:{name:string;type:string;data:string}[]=[];const encode=(bytes:Uint8Array)=>{let body='';for(let i=0;i<bytes.length;i+=8192)body+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(body);};if(Platform.OS==='web'){const files=await new Promise<globalThis.File[]>(resolve=>{const input=document.createElement('input');input.type='file';input.multiple=true;input.onchange=()=>resolve(Array.from(input.files??[]));input.oncancel=()=>resolve([]);input.click();});values=await Promise.all(files.map(async file=>({name:file.name,type:file.type||'application/octet-stream',data:encode(new Uint8Array(await file.arrayBuffer()))})));}else{const result=await DocumentPicker.getDocumentAsync({type:'*/*',multiple:true,copyToCacheDirectory:true});if(result.canceled)return;const {File}=await import('expo-file-system');values=await Promise.all(result.assets.map(async file=>({name:file.name,type:file.mimeType||'application/octet-stream',data:encode(await new File(file.uri).bytes())})));}if([...attachments,...values].reduce((total,file)=>total+file.data.length*.75,0)>2000000)throw Error('Attachments must total 2 MB or less.');setAttachments(old=>[...old,...values]);}catch(cause){setError((cause as Error).message);}}
  async function save(draft: boolean) {
    setBusy(true);
    setError("");
    try {
      const recipients = (s: string) =>
        s
          .split(/[,;]+/)
          .map((s) => s.trim())
          .filter(Boolean);
      if(!accounts.data?.accounts.some(row=>row.id===sender.id&&row.status==="connected"))throw Error("Sending account is no longer connected.");
      const mail = {
        ...form,
        to: recipients(form.to),
        cc: recipients(form.cc),
        bcc: recipients(form.bcc),
        attachments,
        mode: sender.id===account.id ? initial.mode || "new" : "new",
        replyId: sender.id===account.id ? initial.replyId : undefined,
        draftId: sender.id===account.id ? initial.draftId : undefined,
      };
      const signature = JSON.stringify({ accountId:sender.id, mail, draft });
      if (attempt.current && attempt.current.signature !== signature)
        throw new Error(
          "Check the previous delivery in Sent before changing and resending this draft.",
        );
      attempt.current ??= { signature, id: Crypto.randomUUID() };
      await persist();
      await request(`/accounts/${sender.id}/mail`, {
        operationId: attempt.current.id,
        draft,
        mail,
      });
      if(Platform.OS==="web")localStorage.removeItem(draftKey);else await AsyncStorage.removeItem(draftKey);
      saved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const field=(key:"to"|"cc"|"bcc"|"subject"|"text",label:string,privacy=false)=><View key={key} style={{gap:5}}>
    <Label>{label}</Label>
    <View style={{position:"relative"}}>
      <TextInput accessibilityLabel={key==="text"?"Email message":label} style={{width:"100%",minHeight:key==="text"?180:38,borderWidth:2,borderColor:brand.primary,borderRadius:key==="text"?16:999,backgroundColor:"#303236",color:"#ececec",fontFamily:"Inter_400Regular",fontSize:13,lineHeight:20,paddingVertical:8,paddingHorizontal:10,paddingRight:privacy?44:10,...(key==="text"?{textAlignVertical:"top" as const}:{})}} multiline={key==="text"} autoCapitalize={["to","cc","bcc"].includes(key)?"none":"sentences"} value={form[key]} editable={!busy} onChangeText={value=>setForm(f=>({...f,[key]:value}))}/>
      {privacy&&<Pressable accessibilityRole="button" accessibilityLabel="Use BCC for copy recipients" accessibilityState={{selected:blind}} disabled={busy||!!attempt.current} onPress={()=>{const value=blind?form.bcc:form.cc;setForm(f=>({...f,cc:blind?value:"",bcc:blind?"":value}));setBlind(!blind);}} style={{position:"absolute",right:8,top:8,padding:4}}><WorkHubIcon name={blind?"eye-off":"eye"} size={18} color={brand.primary}/></Pressable>}
    </View>
  </View>;
  return <View testID="native-email-compose" style={{gap:5}}>
    <View style={{gap:5}}><Label>From</Label>
      <View style={{flexDirection:'row',gap:8,alignItems:'center'}}><ProviderLogo provider={sender.provider} size={20}/><View style={{flex:1,minWidth:0}}><GateSelectField label="Sending account" value={sender.id} disabled={busy||!!attempt.current} onChange={id=>{if(busy||attempt.current)return;void persist();const next=accounts.data?.accounts.find(row=>row.id===id);if(next)setSender(next);}} options={(accounts.data?.accounts??[]).filter(row=>row.status==='connected'&&['gmail','outlook'].includes(row.provider)).map(row=>({value:row.id,label:row.label+' ('+(row.provider==='gmail'?'Gmail':'Outlook')+')'}))}/></View></View>
    </View>
    {field("to","To")}
    {dual?<>{field("cc","CC")}{field("bcc","BCC")}</>:field(blind?"bcc":"cc",blind?"BCC":"CC",true)}
    {field("subject","Subject")}
    <View style={{gap:5}}><Label>Attachments (2 MB total)</Label><View style={{minHeight:40,borderWidth:2,borderColor:brand.primary,borderRadius:20,backgroundColor:"#303236",padding:4,paddingRight:8,flexDirection:"row",gap:8,alignItems:"center",flexWrap:"wrap"}}>
      <Pressable accessibilityRole="button" accessibilityLabel="Add email attachments, 2 MB total maximum" disabled={busy} onPress={()=>void attach()} style={{width:28,height:28,padding:4}}><WorkHubIcon name="plus" size={20} color={brand.primary}/></Pressable>
      {attachments.map((a,i)=><View key={i} style={{flexDirection:"row",alignItems:"center",gap:4,maxWidth:"100%"}}><Text numberOfLines={1} style={{color:"#fff",flexShrink:1}}>{a.name}</Text><Pressable accessibilityRole="button" accessibilityLabel={`Remove attachment ${a.name}`} disabled={busy} onPress={()=>setAttachments(v=>v.filter((_,n)=>n!==i))}><Text style={{color:"#ececec",fontFamily:"Inter_400Regular",fontSize:11}}>Remove</Text></Pressable></View>)}
    </View></View>
    {field("text","Body")}
    <Text accessibilityLiveRegion="polite" style={{color:"#b3b3b3",fontFamily:"Inter_400Regular",fontSize:12}}>{draftStatus}</Text>
    <View style={[styles.actions,{gap:8,paddingTop:5}]}>
      <Action disabled={busy} onPress={()=>void save(false)}>Send</Action><Action disabled={busy} onPress={()=>void save(true)}>Save draft</Action><Action disabled={busy} onPress={close}>Cancel</Action>
    </View>
  </View>;
}

function ChatPanel({ selection }: { selection: Selection }) {
  const { account, folder, kind } = selection,
    scope = useConnectorScope();
  const [text, setText] = useState(""),
    [thread, setThread] = useState<string>(),
    [cursor, setCursor] = useState<string>(),
    [previous, setPrevious] = useState<Row[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const attempt = useRef<{ text: string; id: string } | undefined>(undefined);
  const base = `/accounts/${account.id}/conversations/${enc(folder?.id || "")}/messages`;
  const q = useQuery({
    refetchInterval: useLiveInterval(),
    queryKey: ["comms-chat", scope, account.id, folder?.id, thread, cursor],
    enabled: !!folder,
    queryFn: ({ signal }) =>
      request<{ items: Row[]; next?: string }>(
        `${base}?${new URLSearchParams({ kind, ...(thread ? { thread } : {}), ...(cursor ? { cursor } : {}) })}`,
        undefined,
        signal,
      ),
    retry: false,
  });
  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    setError("");
    try {
      if (attempt.current && attempt.current.text !== text)
        throw new Error(
          "Check the previous delivery before sending a changed message.",
        );
      attempt.current ??= { text, id: Crypto.randomUUID() };
      await request(base, {
        kind,
        text,
        thread,
        operationId: attempt.current.id,
      });
      setText("");
      attempt.current = undefined;
      setPrevious([]);
      setCursor(undefined);
      await q.refetch();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Text style={styles.heading}>{folder?.name}</Text>
      <Action
        onPress={() => {
          setPrevious([]);
          setCursor(undefined);
          void q.refetch();
        }}
      >
        Refresh messages
      </Action>
      {thread && (
        <Action
          onPress={() => {
            setThread(undefined);
            setCursor(undefined);
            setPrevious([]);
          }}
        >
          Back to conversation
        </Action>
      )}
      
      
      {[...previous, ...(q.data?.items || [])].map((m) => (
        <View key={m.id} style={styles.row}>
          <Text style={{ color: "white", fontWeight: "700" }}>{m.from}</Text>
          <Text selectable style={{ color: "white" }}>
            {m.text}
          </Text>
          {!thread && !!m.replies && (
            <Action
              onPress={() => {
                setThread(m.id);
                setCursor(undefined);
                setPrevious([]);
              }}
            >
              Replies
            </Action>
          )}
        </View>
      ))}
      {q.data?.next && (
        <Action
          onPress={() => {
            setPrevious((v) => [...q.data!.items, ...v]);
            setCursor(q.data!.next);
          }}
        >
          Older messages
        </Action>
      )}
      <TextInput
        accessibilityLabel="Message"
        multiline
        style={[styles.input, { minHeight: 90 }]}
        value={text}
        onChangeText={setText}
      />
      <Action disabled={busy || !text.trim()} onPress={() => void send()}>
        Send
      </Action>
    </>
  );
}
const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderColor: "#777",
    borderRadius: 8,
    padding: 12,
    color: "white",
    minHeight: 44,
  },
  heading: { color: "white", fontSize: 18, fontWeight: "700" },
  row: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#555",
    gap: 6,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
