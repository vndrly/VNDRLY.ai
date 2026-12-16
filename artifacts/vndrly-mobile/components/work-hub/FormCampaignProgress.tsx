import WorkHubIcon from './WorkHubIcon';
import { useTranslation } from "react-i18next";
import React, { useState } from "react";
import { Text, View, Share, ScrollView } from "react-native";
import {
  FormCampaignProgressSchema,
  GeneralCampaignFieldSchema,
} from "@workspace/api-zod";
import { useColors } from "@/hooks/useColors";
import { useFormCampaigns } from "@/lib/use-form-campaigns";
import ProfileMiniCardButton from "../ProfileMiniCardButton";
import FormCampaignEditor from "./FormCampaignEditor";
export default function FormCampaignProgress({
  campaignId,
  onEdit,
  onDeleted,
  policyView=false,
}: {
  campaignId: string;
  onEdit?: (config: import("@workspace/api-zod").FormCampaignConfig, version: number) => void;
  onDeleted?: () => void;
  policyView?:boolean;
}) {
  const { t } = useTranslation();

  const colors = useColors(),
    api = useFormCampaigns(
      `/api/work-hub/form-campaigns/${campaignId}`,
      (value) => FormCampaignProgressSchema.parse(value),
    );
  const [editing, setEditing] = useState(false),
    [reviewPublish, setReviewPublish] = useState(false),
    [notice, setNotice] = useState("");
  const card = {
      borderWidth: policyView?0:2,
      borderColor: colors.primary,
      borderRadius: 14,
      padding: policyView?0:16,
      gap: policyView?8:12,
      backgroundColor: policyView?'transparent':colors.card,
    },
    label = { color: colors.text, fontFamily:'Inter_400Regular',fontSize:12,lineHeight:18 };
  if (!api.data)
    return (
      <View style={card}>
        <Text style={label}>{api.error || t("formCampaignLabels.e031")}</Text>
        <ProfileMiniCardButton borderColor={colors.primary} onPress={() => void api.reload()}>
          {t("formCampaignLabels.c081")}
        </ProfileMiniCardButton>
      </View>
    );
  const d = api.data,
    c = d.config,
    s = d.state;
  const command = async (action: string) => {
    try {
      const result = await api.send(
        `/api/work-hub/form-campaigns/${campaignId}/${action}`,
        {},
        s.version,
      );
      setReviewPublish(false);
      if (action === "archive") onDeleted?.();
      setNotice(
        action === "publish"
          ? `Published to ${String(result.resource.audienceCount)} employees. Notifications queued.`
          : t("formCampaignLabels.e032"),
      );
    } catch {}
  };
  return (
    <View style={{ gap: 12 }}>
      <View style={card}>
<View style={{flexDirection:'row',alignItems:'flex-start',gap:8,...(policyView?{display:'none' as const}:{})}}><WorkHubIcon name={c.kind==='acknowledgement'?"file-text":"vote"} color={colors.primary}/><Text accessibilityRole="header" style={{...label,fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22,fontWeight:'700',flex:1}}>{c.title}</Text></View>
        <Text style={[label,policyView&&{display:"none"}]}>
          {s.status} · {c.kind}
          {t("formCampaignLabels.c039")}
          {s.version}
        </Text>
        {s.deadline && !policyView && (
          <Text style={label}>
            {t("formCampaignLabels.c082")}
            {new Date(s.deadline).toLocaleString()} · {c.timezone}
          </Text>
        )}
        {!policyView && <ProfileMiniCardButton
          borderColor={colors.primary}
          onPress={() =>
            void Share.share({
              message: `${c.title}: ${d.counts.responded}/${d.counts.eligible} responded; ${d.counts.pending} outstanding; ${d.counts.overdue} overdue; ${d.counts.excluded} excluded. https://vndrly.ai/work-hub/campaign/${campaignId}`,
            })
          }
        >
          {t("formCampaignLabels.c083")}
        </ProfileMiniCardButton>}
        {c.kind==='acknowledgement'&&<View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}><Text accessibilityRole="header" style={{...label,fontFamily:'Inter_700Bold',fontWeight:'700',fontSize:14,lineHeight:20}}>Acknowledgment receipts</Text>{onDeleted&&<ProfileMiniCardButton inHeader borderColor={colors.primary} disabled={api.busy||api.uncertain} onPress={()=>void command('archive')}>Archive</ProfileMiniCardButton>}</View>}
        <Text style={label}>
          {d.counts.responded} / {d.counts.eligible}
          {c.kind==='acknowledgement'?' acknowledged ':t("formCampaignLabels.c043")} {d.counts.pending}{' '}
          {t("formCampaignLabels.c044")}
          {' '}{d.counts.overdue}{' '}
          {t("formCampaignLabels.c045")} {d.counts.excluded}{' '}
          {t("formCampaignLabels.c046")}
        </Text>
        {s.status === "draft" && c.kind!=='acknowledgement' && (
          <>
            <ProfileMiniCardButton
              borderColor={colors.primary}
              disabled={api.busy || api.uncertain}
              onPress={() => onEdit ? onEdit(c, s.version) : setEditing(true)}
            >
              {t("formCampaignLabels.c047")}
            </ProfileMiniCardButton>
            <ProfileMiniCardButton
              borderColor={colors.primary}
              disabled={api.busy || api.uncertain}
              onPress={() => setReviewPublish(true)}
            >
              {t("formCampaignLabels.c048")}
            </ProfileMiniCardButton>
          </>
        )}
        {reviewPublish && (
          <View style={{ gap: 10 }}>
            {d.publicationPreview && (
              <Text style={label}>
                {t("formCampaignLabels.preview", {
                  count: d.publicationPreview.audienceCount,
                  date: new Date(
                    d.publicationPreview.estimatedDeadline,
                  ).toLocaleString(),
                  timezone: d.publicationPreview.timezone,
                })}
              </Text>
            )}
            <Text style={label}>
              {t("formCampaignLabels.c085")}
              {c.title}
              {t("formCampaignLabels.c086")}{" "}
              {c.audience.mode === "all_active"
                ? "all currently active company employees"
                : `${c.audience.userIds.length} selected employees`}
              {t("formCampaignLabels.c087")}{" "}
              {c.durationHours ?? (c.kind === "poll" ? 24 : 720)}
              {t("formCampaignLabels.c088")}
            </Text>
            <ProfileMiniCardButton
              borderColor={colors.primary}
              disabled={api.busy || api.uncertain}
              onPress={() => void command("publish")}
            >
              {t("formCampaignLabels.c051")}
            </ProfileMiniCardButton>
            <ProfileMiniCardButton
              borderColor={colors.primary}
              disabled={api.busy}
              onPress={() => setReviewPublish(false)}
            >
              {t("formCampaignLabels.c052")}
            </ProfileMiniCardButton>
          </View>
        )}
        {s.status === "published" && (
          <ProfileMiniCardButton
            borderColor={colors.primary}
            disabled={api.busy || api.uncertain}
            onPress={() => void command("pause")}
          >
            {t("formCampaignLabels.c089")}
          </ProfileMiniCardButton>
        )}
        {!!(notice || api.error) && (
          <Text accessibilityLiveRegion="polite" style={label}>
            {notice || api.error}
          </Text>
        )}
        {api.uncertain && (
          <ProfileMiniCardButton
            borderColor={colors.primary}
            disabled={api.busy}
            onPress={() =>
              void api
                .retryOriginal()
                .then(() => setNotice(t("formCampaignLabels.e033")))
                .catch(() => {})
            }
          >
            {t("formCampaignLabels.c000")}
          </ProfileMiniCardButton>
        )}
      </View>
      {d.totals && (
        <View style={card}>
          <Text style={{ ...label, fontWeight: "700" }}>
            {t("formCampaignLabels.c040")}
          </Text>
          {d.totals.map((choice) => (
            <Text key={choice.id} style={label}>
              {choice.label}: {choice.votes}
            </Text>
          ))}
        </View>
      )}
      {!c.anonymous && d.receipts && (
        <View style={card}>
          {c.kind === 'acknowledgement' ? <>
            <ScrollView horizontal contentContainerStyle={{minWidth:'100%'}}><View style={{minWidth:580,flex:1}}>
              <View style={{flexDirection:'row',backgroundColor:'#303236'}}>{['Complied','Employee','Status','Due date','Signed date'].map((title,index)=><Text key={title} accessibilityRole="header" style={{...label,fontFamily:'Inter_700Bold',fontWeight:'700',padding:8,width:index===0?40:undefined,flex:index===0?undefined:index===2?2:1}}>{index===0?'':title}</Text>)}</View>
              {d.receipts.map(r=><View key={r.instanceId} style={{flexDirection:'row',borderBottomWidth:1,borderBottomColor:'#ffffff20'}}>
                <View style={{width:40,padding:8}}>{r.submittedAt&&!r.excluded?<Text accessibilityLabel="Complied" style={{color:'#22c55e',fontSize:18}}>✓</Text>:<Text accessibilityLabel={r.excluded?'Excluded':'Not yet complied'} />}</View>
                <Text style={{...label,flex:1,padding:8}}>{r.name}</Text>
                <Text style={{...label,flex:2,padding:8}}>{r.excluded?'Excluded':r.submittedAt?r.late?'Signed late':'Signed':r.overdue?'Overdue · Unsigned':'Within grace period · Unsigned'}</Text>
                <Text style={{...label,flex:1,padding:8}}>{r.acceptanceDueAt?new Date(r.acceptanceDueAt).toLocaleDateString():'—'}</Text>
                <Text style={{...label,flex:1,padding:8}}>{r.submittedAt?new Date(r.submittedAt).toLocaleString():'—'}</Text>
              </View>)}
            </View></ScrollView>
            {!d.receipts.length&&<Text style={label}>No acknowledgment receipts yet.</Text>}
          </> : <>
          <Text style={{ ...label, fontWeight: "700" }}>
            {t("formCampaignLabels.c054")}
          </Text>
          {d.receipts.map((r) => (
            <View key={r.instanceId} style={{ gap: 4 }}>
              <Text style={label}>
                {r.name} ·{" "}
                {r.excluded
                  ? "Excluded"
                  : r.submittedAt
                    ? r.late
                      ? t("formCampaignLabels.e034")
                      : "Responded"
                    : "Outstanding"}
              </Text>
              {c.kind === "form" &&
                r.values &&
                Object.entries(r.values).map(([field, value]) => (
                  <Text key={field} style={label}>
                    {d.definition
                      .map((raw) => GeneralCampaignFieldSchema.parse(raw))
                      .find((f) => f.id === field)?.label ?? field}
                    : {String(value)}
                  </Text>
                ))}
              {r.email && <Text style={label}>{r.email}</Text>}
              {r.submittedAt && (
                <Text style={label}>
                  {new Date(r.submittedAt).toLocaleString()}
                </Text>
              )}
            </View>
          ))}
          </>}
        </View>
      )}
      {c.anonymous && <Text style={label}>{t("formCampaignLabels.c090")}</Text>}
      {c.kind!=='acknowledgement' && <View style={card}>
        <Text style={{ ...label, fontWeight: "700" }}>
          {t("formCampaignLabels.c056")}
        </Text>
        {d.briefings.length ? (
          d.briefings.map((b) => (
            <View key={b.id} style={{ gap: 4 }}>
              <Text style={label}>
                {new Date(b.createdAt).toLocaleString()}
              </Text>
              <Text style={label}>{b.body}</Text>
              <Text style={label}>
                {t("formCampaignLabels.c091")}
                {b.deliveryStatus}
              </Text>
            </View>
          ))
        ) : (
          <Text style={label}>{t("formCampaignLabels.c092")}</Text>
        )}
      </View>}
      {c.kind==='acknowledgement'&&s.status==='draft'&&<View style={{flexDirection:'row',justifyContent:'flex-end',gap:8}}>{onEdit&&<ProfileMiniCardButton inHeader borderColor={colors.primary} disabled={api.busy||api.uncertain} onPress={()=>onEdit(c,s.version)}>{t('formCampaignLabels.c047')}</ProfileMiniCardButton>}<ProfileMiniCardButton inHeader borderColor={colors.primary} disabled={api.busy||api.uncertain} onPress={()=>void command('publish')}>Save &amp; Publish</ProfileMiniCardButton></View>}
      {onDeleted && c.kind!=='acknowledgement' && <ProfileMiniCardButton borderColor={colors.primary} disabled={api.busy || api.uncertain} onPress={() => void command("archive")}>
        Delete
      </ProfileMiniCardButton>}
      <FormCampaignEditor
        visible={editing}
        onClose={() => setEditing(false)}
        onSaved={() => void api.reload()}
        initial={c}
        campaignId={campaignId}
        version={s.version}
      />
    </View>
  );
}
