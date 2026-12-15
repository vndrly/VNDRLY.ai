import React, { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { FIELD_WORK_QUEUES, filterFieldWork, ticketStatusMeta, type FieldWorkQueue, type FieldWorkTicket } from "@workspace/ticket-status-meta";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { useBrand } from "@/hooks/use-brand";
import { apiFetch } from "@/lib/api";
import { ticketPhotoAccount } from "@/lib/ticket-photo-association";
import SphereBackButton from "./SphereBackButton";
import TicketMiniCardButton from "./TicketMiniCardButton";
import AskVPttButton from "./AskVPttButton";

/** Field-scoped entry point; all job mutations remain on the authorized job. */
export default function FieldWorkMasterCard() {
  const { user } = useAuth();
  const colors = useColors(), brand = useBrand(), { t } = useTranslation();
  const [selectedQueue, setQueue] = useState<FieldWorkQueue | null>(null);
  const [search, setSearch] = useState("");
  const account = user ? ticketPhotoAccount(user) : "signed-out";
  const query = useQuery({
    queryKey:["field-work",account], enabled:!!user, retry:false,
    queryFn:() => apiFetch<FieldWorkTicket[]>("/api/field/open-tickets"),
  });
  const focusedAccount = useRef<string | undefined>(undefined);
  useFocusEffect(useCallback(() => {
    if (focusedAccount.current === account) void query.refetch();
    focusedAccount.current = account;
  },[account, query.refetch]));
  const tickets = query.data ?? [];
  const queue = selectedQueue ?? FIELD_WORK_QUEUES.find(key => filterFieldWork(tickets,key).length > 0) ?? "working";
  const rows = filterFieldWork(tickets,queue,search);
  const text = {fontFamily:"Inter_400Regular",fontSize:14,color:colors.foreground} as const;
  return <View testID="field-work-master-card" style={{borderWidth:2,borderColor:brand.primary,borderRadius:14,backgroundColor:colors.card,margin:12,minWidth:0}}>
    <View style={{flexDirection:"row",alignItems:"center",flexWrap:"wrap",padding:12,gap:8,borderBottomWidth:1,borderBottomColor:colors.border}}>
      <Feather name="tool" size={20} color={brand.primary}/>
      <Text style={{flex:1,fontFamily:"Inter_700Bold",fontSize:17,lineHeight:22,color:colors.foreground}}>{t("fieldWorkspace.title")}</Text>
      <SphereBackButton size={33} overlay={<Feather name="plus" size={17} color="white"/>} accessibilityLabel={t("fieldWorkspace.newJob")} onPress={() => router.push("/new-ticket")}/>
      <SphereBackButton size={33} overlay={<Feather name="shield" size={17} color="white"/>} accessibilityLabel={t("fieldWorkspace.qualifications")} onPress={() => router.push("/work-hub/certifications")}/>
      <SphereBackButton size={33} disabled={query.isFetching} overlay={<Feather name="refresh-cw" size={17} color="white"/>} accessibilityLabel={t("fieldWorkspace.refresh")} onPress={() => void query.refetch()}/>
      <View style={{marginLeft:16}}><AskVPttButton scale={1.25}/></View>
    </View>
    <View style={{padding:12,gap:12}}>
      <View accessibilityRole="tablist" style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
        {FIELD_WORK_QUEUES.map(key => <TicketMiniCardButton key={key} accessibilityRole="tab" accessibilityState={{selected:queue===key}} onPress={() => setQueue(key)} style={{backgroundColor:queue===key?colors.muted:colors.card}}>
          {t(`fieldWorkspace.${key}`)} {filterFieldWork(tickets,key).length}
        </TicketMiniCardButton>)}
      </View>
      <View style={{flexDirection:"row",alignItems:"center",gap:8,height:36,borderWidth:1,borderColor:brand.primary,borderRadius:999,paddingHorizontal:12}}>
        <Feather name="search" size={16} color={brand.primary}/>
        <TextInput value={search} onChangeText={setSearch} accessibilityLabel={t("fieldWorkspace.search")} placeholder={t("fieldWorkspace.search")} placeholderTextColor={colors.mutedForeground} style={[text,{flex:1,minWidth:0,paddingVertical:0}]}/>
      </View>
      {query.isError && <Text accessibilityRole="alert" style={text}>{t("fieldWorkspace.loadError")}</Text>}
      {query.isError && !query.data ? null : query.isPending ? <ActivityIndicator accessibilityLabel={t("fieldWorkspace.loading")} color={brand.primary}/> : rows.length===0 ? <Text style={text}>{t("fieldWorkspace.empty")}</Text> : rows.map(ticket => <TouchableOpacity key={ticket.id} accessibilityRole="button" onPress={() => router.push(`/ticket/${ticket.id}` as never)} style={{flexDirection:"row",alignItems:"center",gap:8,paddingVertical:12,borderBottomWidth:1,borderBottomColor:colors.border}}>
        <Feather name="clipboard" size={20} color={brand.primary}/>
        <View style={{flex:1,minWidth:0,gap:4}}>
          <Text style={[text,{fontFamily:"Inter_600SemiBold"}]}>#{ticket.id} · {ticket.workTypeName||t("fieldWorkspace.serviceUnknown")}</Text>
          <Text style={[text,{fontSize:12,color:colors.mutedForeground}]}>{[ticket.siteName,ticket.partnerName].filter(Boolean).join(" · ")}</Text>
          <Text style={[text,{fontSize:12}]}>{t(ticketStatusMeta[ticket.status]?.badgeLabelKey ?? ticket.status)}</Text>
        </View>
        <Feather name="chevron-right" size={16} color={brand.primary}/>
      </TouchableOpacity>)}
    </View>
  </View>;
}
