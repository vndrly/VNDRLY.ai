import React, { useState } from "react";
import { Text, View } from "react-native";
import type { EmployeeSubscription } from "@workspace/api-zod";
import { useGateQuery } from "@/hooks/use-gate-query";
import { GateRow, useGateCopy } from "@/components/gate/GateChrome";
import { useGateDashboardRow } from "@/components/gate/gate-dashboard-density";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useColors } from "@/hooks/useColors";

export default function MySubscriptions() {
  const [open, setOpen] = useState(false), c = useGateCopy(), colors = useColors();
  const rowHeight = useGateDashboardRow().minHeight;
  const query = useGateQuery<{ subscriptions: EmployeeSubscription[] }>("/api/implementation-a/subscriptions/mine", open);
  const intervals = { week: c("week", "semana"), month: c("month", "mes"), quarter: c("quarter", "trimestre"), year: c("year", "año"), one_time: c("one-time", "único") };
  return <>
    <GateRow label={c("My subscriptions", "Mis suscripciones")} icon="credit-card" expanded={open} onPress={() => setOpen(!open)} />
    {open && <View style={{ paddingVertical: 4 }}>
      {query.isPending?<Text accessibilityLiveRegion="polite" style={{color:colors.mutedForeground,fontFamily:'Inter_400Regular',fontSize:14}}>{c('Loading subscriptions…','Cargando suscripciones…')}</Text>:query.isError?<View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}><Text accessibilityRole="alert" style={{color:colors.text,fontFamily:'Inter_400Regular',fontSize:14}}>{c('Could not load your subscriptions.','No se pudieron cargar sus suscripciones.')}</Text><Pressable accessibilityRole="button" onPress={()=>void query.refetch()}><Text style={{color:colors.text,fontFamily:'Inter_400Regular',fontSize:14,textDecorationLine:'underline'}}>{c('Retry','Reintentar')}</Text></Pressable></View>:!query.data?.subscriptions.length?<Text style={{color:colors.mutedForeground,fontFamily:'Inter_400Regular',fontSize:14}}>{c('No subscriptions are assigned to you.','No tiene suscripciones asignadas.')}</Text>:null}
      {query.data?.subscriptions.map(row => <View key={row.id} style={{ minHeight: rowHeight, paddingVertical: 1, justifyContent: "center", borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontWeight: "600", fontSize: 14, lineHeight: 18 }}>{row.name}</Text>
            <Text style={{ color: colors.text, fontSize: 12, lineHeight: 18 }}>{new Intl.NumberFormat(undefined, { style: "currency", currency: row.currency }).format(row.amountCents / 100)} / {intervals[row.billingInterval]}</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Text numberOfLines={1} style={{ flex: 1, color: colors.mutedForeground, fontSize: 12, lineHeight: 18 }}>{[row.purpose, row.companyName].filter(Boolean).join(" · ")}</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 12, lineHeight: 18 }}>{row.status === "active" ? c("Active", "Activa") : row.status === "paused" ? c("Paused", "Pausada") : c("Cancelled", "Cancelada")}</Text>
          </View>
        </View>)}
    </View>}
  </>;
}
