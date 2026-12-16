import NotificationTreeNative from '@/components/work-hub/NotificationTreeNative';
import CommsUnreadIconNative from '@/components/work-hub/CommsUnreadIconNative';
import CommsNotificationDetail from '@/components/work-hub/CommsNotificationDetail';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useAuth} from '@/hooks/use-auth';
import { Feather, Ionicons } from "@expo/vector-icons";
import { pageSideInset } from "@/lib/screen-insets";
import { router, Stack, useFocusEffect, useLocalSearchParams, usePathname } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  ScrollView,
  Linking,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";

import { buildNotificationMailtoUrl } from "@/lib/notification-mailto";
import NotificationActionModal from "@/components/NotificationActionModal";
import GateStaffingAlerts from "@/components/GateStaffingAlerts";
import NotificationSendToModal from "@/components/NotificationSendToModal";
import PortalPageHeader from "@/components/PortalPageHeader";
import NotificationCategoryCarousel from "@/components/NotificationCategoryCarousel";
import WorkHubIcon from '@/components/work-hub/WorkHubIcon';
import {NOTIFICATION_CATEGORY_IDS} from '../../vndrly/src/lib/notification-categories';
import {useNativeNotificationDemo} from "@/hooks/use-notification-demo";
import { useNotificationInbox } from "@/hooks/use-notification-inbox";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { stopBellTolling } from "@/lib/notificationSounds";
import { syncAppIconBadge } from "@/lib/notificationBadge";
import { openNotificationDestination } from "@/lib/notification-deep-links";
import {
  effectiveNotificationCategory,
  NOTIFICATION_TYPE_META,
  notificationTypeLabel,
  type NotificationRow,
} from "@/lib/notifications-ui";

// Task 7 supplies localized gate labels and empty copy; defaults keep the staged UI readable.
const CATEGORY_LABELS: Record<string, string> = { all: "All", schedule: "Calendar", gate_crew: "Gate Crew", messages: "Messages", handoffs: "Handoffs", tasks: "Tasks", compliance: "Compliance", alerts: "Alerts" };

export default function NotificationsScreen({ embedded = false, onBack, popup = false, comms=false }: { embedded?: boolean; onBack?: () => void; popup?: boolean;comms?:boolean }) {
  const colors = useColors();
  const { t } = useTranslation();
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  const { category: categoryParam } = useLocalSearchParams<{ category?: string }>();
  const { generation, activeCategory, selectCategory, categories, isGate, items:realItems, setItems, loading, refreshing, loadingMore, loadError, rateLimited, retryAfterSeconds, refresh, loadMore, retry } = useNotificationInbox(comms ? 'all' : categoryParam ?? "all");
  const {user}=useAuth(),archiveKey=`vndrly.archived-ticket-comments.${user?.id??0}.${user?.activeMembershipId??0}`;
  const [archived,setArchived]=useState<number[]>([]);
  useEffect(()=>{let active=true;setArchived([]);void AsyncStorage.getItem(archiveKey).then(value=>{if(active){try{const ids=JSON.parse(value??'[]');setArchived(Array.isArray(ids)?ids.filter(Number.isSafeInteger):[]);}catch{setArchived([]);}}}).catch(()=>{if(active)setArchived([]);});return()=>{active=false;};},[archiveKey]);
  const archive=(id:number)=>{if(id<0){if(id===-1||id===-2){demo.remove(-1);demo.remove(-2);}else demo.remove(id);}else setArchived(ids=>{const next=[...new Set([...ids,id])];void AsyncStorage.setItem(archiveKey,JSON.stringify(next)).catch(()=>undefined);return next;});};
  const demo=useNativeNotificationDemo(generation);
  const items=useMemo(()=>[...new Map([...realItems,...demo.rows].map(item=>[`${item.type}:${item.id}`,item])).values()].filter(item=>!archived.includes(item.id)),[realItems,demo.rows,archived]);
  const [selected, setSelected] = useState<NotificationRow | null>(null);
  const [sendToItem, setSendToItem] = useState<NotificationRow | null>(null);
  const [expandedCategories,setExpandedCategories]=useState<string[]>([]);
  useEffect(() => { setSelected(null); setSendToItem(null); }, [generation]);

  function timeAgo(iso: string): string {
    const tt = new Date(iso).getTime();
    const s = Math.floor((Date.now() - tt) / 1000);
    if (s < 60) return t("notifications.ago.second", { n: s });
    const m = Math.floor(s / 60);
    if (m < 60) return t("notifications.ago.minute", { n: m });
    const h = Math.floor(m / 60);
    if (h < 24) return t("notifications.ago.hour", { n: h });
    const d = Math.floor(h / 24);
    return t("notifications.ago.day", { n: d });
  }

  useFocusEffect(
    useCallback(() => {
      stopBellTolling();
    }, []),
  );

  const filteredItems = useMemo(() => {
    if (activeCategory === "all") return items;
    if(isGate)return items.filter(item=>item.displayCategory===activeCategory||effectiveNotificationCategory(item)===activeCategory);
    return items.filter((item) => effectiveNotificationCategory(item) === activeCategory);
  }, [activeCategory, items, isGate]);

  const categoryUnread = useMemo(() => {
    const counts: Record<string, number> = {};
    // Gate pages are partial; only the separately fetched bell has an authoritative total.
    if (isGate) return counts;
    for (const item of items) {
      if (item.isRead) continue;
      const cat = item.displayCategory ?? effectiveNotificationCategory(item);
      counts[cat] = (counts[cat] ?? 0) + 1;
      counts.all = (counts.all ?? 0) + 1;
    }
    return counts;
  }, [items, isGate]);

  const updateItem = (id: number, patch: Partial<NotificationRow>) => {
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    setSelected((cur) => (cur?.id === id ? { ...cur, ...patch } : cur));
  };

  const markRead = async (id: number) => {
    if(id<0){demo.update(id,true);setSelected(cur=>cur?.id===id?{...cur,isRead:true}:cur);return;}
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: "POST" });
      updateItem(id, { isRead: true });
      void syncAppIconBadge();
    } catch (cause) {
      if(comms)throw cause;
      Alert.alert(t("common.error"), t("notifications.actionFailed"));
    }
  };

  const markUnread = async (id: number) => {
    if(id<0){demo.update(id,false);setSelected(cur=>cur?.id===id?{...cur,isRead:false}:cur);return;}
    try {
      await apiFetch(`/api/notifications/${id}/unread`, { method: "POST" });
      updateItem(id, { isRead: false });
      void syncAppIconBadge();
    } catch {
      Alert.alert(t("common.error"), t("notifications.actionFailed"));
    }
  };

  const deleteNotification = async (id: number) => {
    if(id<0){demo.remove(id);setSelected(cur=>cur?.id===id?null:cur);return;}
    try {
      await apiFetch(`/api/notifications/${id}`, { method: "DELETE" });
      setItems((xs) => xs.filter((x) => x.id !== id));
      setSelected((cur) => (cur?.id === id ? null : cur));
      void syncAppIconBadge();
    } catch {
      Alert.alert(t("common.error"), t("notifications.actionFailed"));
    }
  };

  const onCardPress = async (item: NotificationRow) => {
    if (!item.displayCategory) {
      setSelected(item);
      return;
    }
    try {
      const result = await openNotificationDestination(item, router);
      if (result === "unavailable") {
        Alert.alert(t("common.error"), t("notifications.destinationUnavailable", {
          defaultValue: "This notification's destination is no longer available.",
        }));
        return;
      }
      updateItem(item.id, { isRead: true });
      void syncAppIconBadge();
    } catch {
      Alert.alert(t("common.error"), t("notifications.actionFailed"));
    }
  };

  const markAll = async () => {
    try {
      await apiFetch("/api/notifications/read-all", { method: "POST" });
      setItems((xs) => xs.map((x) => ({ ...x, isRead: true })));
      void syncAppIconBadge();
    } catch (e) {
      console.warn("markAll", e);
    }
  };

  return (
    <View style={[styles.container,comms&&{backgroundColor:'transparent'}]}>
      {comms ? <NotificationTreeNative items={items} samples={!!demo.rows.length} onSelect={setSelected} onLoadMore={loadMore} loadingMore={loadingMore}/> : <>
      {!embedded && <Stack.Screen options={{ headerShown: false }} />}
      {!embedded && <PortalPageHeader
        title={t("notifications.title")}
        testIdPrefix="notifications"
        icon="bell"
      />}
      {!embedded && <Text style={[styles.pageDescription, { color: colors.mutedForeground }]}>
        {t("notifications.description")}
      </Text>}
      {embedded && !popup && <View style={styles.embeddedHeader}>
        <TouchableOpacity onPress={onBack} style={styles.embeddedBack} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="arrow-back-circle" size={36} color={colors.primary} />
        </TouchableOpacity>
        <Ionicons name="notifications-outline" size={22} color={colors.primary} />
        <Text style={[styles.embeddedTitle, { color: colors.foreground }]}>{t("notifications.title")}</Text>
        <View style={[styles.cardActions, styles.embeddedActions]}>
          <TouchableOpacity
            onPress={() => router.push("/work-hub/profile?section=notifications" as never)}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel={t("notifications.preferencesTitle")}
          >
            <Feather name="settings" size={18} color={colors.foreground} />
          </TouchableOpacity>
          <TouchableOpacity onPress={markAll} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t("notifications.markAll")}>
            <Feather name="check-circle" size={18} color={colors.primary} />
          </TouchableOpacity>
        </View>
      </View>}

      <View
        style={[
          styles.inboxCard,
          embedded && { marginHorizontal: 0, marginBottom: 0, borderWidth: 0 },
          { backgroundColor: colors.card, borderColor: colors.primary },
        ]}
        testID="notifications-inbox-card"
      >
      {!embedded && <View style={styles.cardActions}>
        <TouchableOpacity
          onPress={() =>
            router.push(
              "/work-hub/profile?section=notifications" as never,
            )
          }
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel={t("notifications.preferencesTitle")}
        >
          <Feather name="settings" size={18} color={colors.foreground} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={markAll}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel={t("notifications.markAll")}
        >
          <Feather name="check-circle" size={18} color={colors.primary} />
        </TouchableOpacity>
      </View>}
      <ScrollView testID="notifications-category-divider" horizontal showsHorizontalScrollIndicator={false} style={{flexGrow:0,borderBottomWidth:2,borderBottomColor:colors.primary}} contentContainerStyle={{gap:12,paddingHorizontal:pageSideInset(12),paddingTop:12,paddingBottom:4}}>
       {categories.map(id=><TouchableOpacity key={id} testID={`notifications-tab-${id}`} accessibilityRole="tab" accessibilityState={{selected:activeCategory===id}} aria-selected={activeCategory===id} onPress={()=>selectCategory(id)} style={{minHeight:32,justifyContent:"center"}}><Text style={{color:activeCategory===id?colors.primary:"#fff",fontSize:11}}>{t(`notifications.categories.${id}`,{defaultValue:CATEGORY_LABELS[id]??id})} ({items.filter(item=>id==="all"||(isGate&&item.displayCategory===id)||effectiveNotificationCategory(item)===id).length})</Text></TouchableOpacity>)}
      </ScrollView>
        <FlatList
          style={{flex:1}}
          data={filteredItems}
          keyExtractor={item=>String(item.id)}
          contentContainerStyle={{paddingHorizontal:pageSideInset(12)}}
          refreshControl={<RefreshControl refreshing={false} onRefresh={()=>void refresh()} tintColor="transparent" colors={["transparent"]} progressBackgroundColor="transparent" />}
          onEndReached={()=>loadMore()}
          onEndReachedThreshold={0.3}
          renderItem={({ item }) => {
            const meta=NOTIFICATION_TYPE_META[item.type];
            const labelText=notificationTypeLabel(item,t);
            const action=(icon:React.ComponentProps<typeof Feather>["name"],label:string,run:()=>void)=><TouchableOpacity accessibilityRole="button" accessibilityLabel={label} onPress={event=>{event.stopPropagation();run();}} style={{width:24,height:24,alignItems:"center",justifyContent:"center"}}><Feather name={icon} size={16} color={colors.primary}/></TouchableOpacity>;
            return <TouchableOpacity onPress={()=>onCardPress(item)} style={{paddingVertical:5,borderBottomWidth:1,borderBottomColor:colors.border,gap:2}} testID={`notification-${item.id}`}>
              <View style={{flexDirection:"row",gap:8,alignItems:"center"}}>
               <View style={{flex:1,minWidth:0,flexDirection:"row",gap:4,alignItems:"center"}}><Feather name={meta?.icon??"bell"} size={12} color={colors.primary}/><Text numberOfLines={1} style={{color:colors.primary,fontSize:10,flexShrink:1}}>{labelText} · {timeAgo(item.createdAt)}</Text></View>
               <View style={{flexDirection:"row",gap:5}}>
                {action(item.isRead?"mail":"check-circle",item.isRead?t("notifications.markUnread"):t("notifications.markRead"),()=>void(item.isRead?markUnread(item.id):markRead(item.id)))}
                {action("trash-2",t("notifications.delete"),()=>void deleteNotification(item.id))}
                {action("mail",t("notifications.shareViaEmail"),()=>void Linking.openURL(buildNotificationMailtoUrl({...item,typeLabel:labelText})))}
               </View>
              </View>
              <Text numberOfLines={1} style={{color:"#fff",fontSize:14,fontWeight:"600",lineHeight:18}}>{item.title}</Text>
              {item.body?<Text numberOfLines={1} style={{color:colors.foreground,fontSize:12,lineHeight:18}}>{item.type==="preview"?"Sample · ":""}{item.body}</Text>:null}
            </TouchableOpacity>;
          }}
        />
      </View>

      </>}
      {comms&&<CommsNotificationDetail key={generation} onPreviewChange={(id,patch)=>{demo.patch(id,patch);setSelected(current=>current?.id===id?{...current,...patch}:current);}} item={selected} onClose={()=>setSelected(null)} onMarkRead={markRead} onArchive={archive}/>}
      <NotificationActionModal
        visible={!comms&&selected !== null}
        item={selected}
        typeLabel={selected ? notificationTypeLabel(selected, t) : ""}
        timeAgoLabel={selected ? timeAgo(selected.createdAt) : ""}
        onClose={() => setSelected(null)}
        onMarkRead={markRead}
        onMarkUnread={markUnread}
        onDelete={deleteNotification}
        onSendTo={() => {
          if (selected) {
            setSendToItem(selected);
            setSelected(null);
          }
        }}
      />

      <NotificationSendToModal
        visible={sendToItem !== null}
        item={sendToItem}
        typeLabel={sendToItem ? notificationTypeLabel(sendToItem, t) : ""}
        onClose={() => setSendToItem(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  embeddedHeader: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: pageSideInset(12), paddingTop: 8, paddingBottom: 2 },
  embeddedBack: { justifyContent: "center", alignItems: "center" },
  embeddedTitle: { fontSize: 20, fontWeight: "700" },
  embeddedActions: { marginLeft: "auto", paddingHorizontal: 0, paddingTop: 0 },
  pageDescription: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    marginBottom: 12,
    marginHorizontal: pageSideInset(20),
    marginTop: -8,
  },
  inboxCard: {
    borderRadius: 12,
    borderWidth: 2,
    flex: 1,
    marginBottom: 12,
    marginHorizontal: pageSideInset(12),
    overflow: "hidden",
  },
  cardActions: {
    alignItems: "center",
    flexDirection: "row",
    gap: 4,
    justifyContent: "flex-end",
    paddingHorizontal: 8,
    paddingTop: 6,
  },
  iconBtn: { padding: 8 },
  categoryDivider: {
    height: 1,
    marginHorizontal: pageSideInset(12),
  },
  slowDownBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: pageSideInset(12),
    marginBottom: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 8,
  },
  slowDownText: { fontFamily: "Inter_500Medium", fontSize: 12, flex: 1 },
  empty: { textAlign: "center", marginTop: 40, fontFamily: "Inter_400Regular" },
  card: {
    borderWidth: 2,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  cardCat: { fontFamily: "Inter_500Medium", fontSize: 10, marginBottom: 4 },
  cardHeaderRow: { flexDirection: "row", marginBottom: 6 },
  typeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    alignSelf: "flex-start",
  },
  typeBadgeText: { fontFamily: "Inter_700Bold", fontSize: 10, letterSpacing: 0.3 },
  cardTitle: { fontFamily: "Inter_700Bold", fontSize: 14, marginBottom: 4 },
  cardBody: { fontFamily: "Inter_400Regular", fontSize: 13, marginBottom: 6 },
  cardMeta: { fontFamily: "Inter_400Regular", fontSize: 11 },
});
