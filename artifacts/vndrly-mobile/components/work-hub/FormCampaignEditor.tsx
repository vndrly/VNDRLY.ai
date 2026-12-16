import FleetChoiceField from '../FleetChoiceField';
import WorkHubIcon from './WorkHubIcon';
import { ModalTextInput as TextInput,ModalPressable as Pressable } from "@/components/ModalDraft";
import DismissibleModal from "@/components/DismissibleModal";
import { useTranslation } from "react-i18next";
import React, { useEffect, useState } from "react";
import {
  Platform,
  ScrollView,
  Switch,
  Text,
  View,
} from "react-native";
import { z } from "zod/v4";
import {
  FormCampaignConfigSchema,
  FormCampaignStateSchema,
  type FormCampaignConfig,
} from "@workspace/api-zod";
import { useColors } from "@/hooks/useColors";
import { useFormCampaigns } from "@/lib/use-form-campaigns";
import ProfileMiniCardButton from "../ProfileMiniCardButton";
const options = z.object({
  forms: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
  files: z
    .array(z.object({ id: z.string(), fileName: z.string() }))
    .default([]),
  people: z.array(
    z.object({
      userId: z.number(),
      name: z.string().nullable(),
      role: z.string(),
    }),
  ),
});
export default function FormCampaignEditor({
  visible,
  onClose,
  onSaved,
  initial,
  initialKind,
  campaignId,
  version,
  policyOnly = false,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: (id: string) => void;
  initial?: FormCampaignConfig;
  initialKind?: FormCampaignConfig["kind"];
  campaignId?: string;
  version?: number;
  policyOnly?: boolean;
}) {
  const { t } = useTranslation();

  const colors = useColors(),
    api = useFormCampaigns("/api/work-hub/form-campaigns/options", (value) =>
      options.parse(value),
    );
  const [kind, setKind] =
      useState<FormCampaignConfig["kind"]>(initialKind ?? "acknowledgement"),
    [sourceTemplateId, setSourceTemplateId] = useState<string | null>(null),
    [title, setTitle] = useState(t("formCampaignLabels.e001")),
    [description, setDescription] = useState(""),
    [question, setQuestion] = useState(""),
    [policy, setPolicy] = useState(""),
    [policyVersion, setPolicyVersion] = useState("1"),
    [attachmentId, setAttachmentId] = useState<string | null>(null),
    [choiceText, setChoiceText] = useState("A\nB\nC\nD"),
    [multiple, setMultiple] = useState(false),
    [anonymous, setAnonymous] = useState(false),
    [edits, setEdits] = useState(false),
    [liveResults, setLiveResults] = useState(false),
    [all, setAll] = useState(true),
    [selected, setSelected] = useState<number[]>([]),
    [rolling, setRolling] = useState(false),
    [duration, setDuration] = useState("30"),
    [timezone, setTimezone] = useState("America/Chicago"),
    [reminders, setReminders] = useState(false),
    [reminderHours, setReminderHours] = useState("24"),
    [brief, setBrief] = useState(true),
    [briefTime, setBriefTime] = useState("08:00"),
    [briefPush, setBriefPush] = useState(false),
    [escalate, setEscalate] = useState<number | null>(null),
    [escalateHours, setEscalateHours] = useState("24"),
    [search, setSearch] = useState(""),
    [review, setReview] = useState<FormCampaignConfig | null>(null),
    [savedId, setSavedId] = useState<string | null>(campaignId ?? null),
    [savedVersion, setSavedVersion] = useState(version),
    [pendingAction, setPendingAction] = useState<"review" | "publish" | null>(null),
    [notice, setNotice] = useState("");
  useEffect(() => {
    setReview(null);
    setSavedId(campaignId ?? null);
    setSavedVersion(version);
    setNotice("");
    if (!initial) {
      setSourceTemplateId(null);
      setKind(initialKind ?? "acknowledgement");
      setTitle(t("formCampaignLabels.e001"));
      setDescription("");
      setQuestion("");
      setPolicy("");
      setPolicyVersion("1");
      setAttachmentId(null);
      setChoiceText("A\nB\nC\nD");
      setMultiple(false);
      setAnonymous(false);
      setEdits(false);
      setLiveResults(false);
      setAll(true);
      setSelected([]);
      setRolling(false);
      setDuration(initialKind === "poll" ? "24" : "30");
      setTimezone("America/Chicago");
      setReminders(false);
      setBrief(true);
      setEscalate(null);
      setSearch("");
      return;
    }
    setKind(initial.kind);
    setSourceTemplateId(initial.sourceTemplateId);
    setTitle(initial.title);
    setDescription(initial.description);
    setQuestion(initial.question);
    setPolicy(initial.policyText);
    setPolicyVersion(initial.policyVersion);
    setAttachmentId(initial.policyAttachmentId);
    setChoiceText(initial.choices.map((c) => c.label).join("\n"));
    setMultiple(initial.maxSelections > 1);
    setAnonymous(initial.anonymous);
    setEdits(initial.allowVoteChanges);
    setLiveResults(initial.resultsTiming === "live");
    setAll(initial.audience.mode === "all_active");
    setSelected(initial.audience.userIds);
    setRolling(initial.audience.rolling);
    setDuration(
      String(
        (initial.durationHours ?? (initial.kind === "poll" ? 24 : 720)) /
          (initial.kind === "poll" ? 1 : 24),
      ),
    );
    setTimezone(initial.timezone);
    setReminders(initial.reminderHours !== null);
    setReminderHours(String(initial.reminderHours ?? 24));
    setBrief(initial.briefing.enabled);
    setBriefTime(
      `${String(initial.briefing.hour).padStart(2, "0")}:${String(initial.briefing.minute).padStart(2, "0")}`,
    );
    setBriefPush(initial.briefing.push);
    setEscalate(initial.escalation?.userId ?? null);
    setEscalateHours(String(initial.escalation?.delayHours ?? 24));
  }, [campaignId, visible, api.contextKey]);
  const field = {
      borderWidth: policyOnly?1:2,
      borderColor: colors.primary,
      borderRadius: policyOnly?8:10,
      padding: policyOnly?8:12,
      paddingVertical:policyOnly?8:10,
      paddingHorizontal:12,
      minHeight:policyOnly?36:undefined,
      fontFamily:'Inter_400Regular',
      fontSize:policyOnly?12:14,
      lineHeight:policyOnly?18:20,
      backgroundColor:policyOnly?'#303236':undefined,
      color: colors.text,
    },
    label = {color:colors.text,fontFamily:'Inter_400Regular',fontSize:policyOnly?12:14,lineHeight:policyOnly?18:20};
  const toggle = (name: string, value: boolean, set: (v: boolean) => void) => policyOnly?<Pressable accessibilityRole="checkbox" accessibilityLabel={name} accessibilityState={{checked:value,disabled:api.busy||api.uncertain}} disabled={api.busy||api.uncertain} onPress={()=>set(!value)} style={{flexDirection:'row',alignItems:'flex-start',gap:8}}><View style={{width:18,height:18,borderWidth:1,borderColor:colors.primary,alignItems:'center',justifyContent:'center'}}><Text style={{fontSize:12,lineHeight:14,color:'#ececec'}}>{value?'✓':''}</Text></View><Text style={[label,{flex:1}]}>{name}</Text></Pressable>:(
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        gap: 10,
      }}
    >
      <Text style={[label, { flex: 1 }]}>{name}</Text>
      <Switch
        accessibilityLabel={name}
        trackColor={{ false: colors.border, true: colors.primary }}
        thumbColor={colors.text}
        {...(Platform.OS === "web" ? { activeThumbColor: colors.text } : {})}
        ios_backgroundColor={colors.border}
        style={{ width: 48, height: 28 }}
        value={value}
        onValueChange={set}
        disabled={api.busy || api.uncertain}
      />
    </View>
  );
  const persistReview = async (config: FormCampaignConfig) => {
    setPendingAction("review");
    const result = await api.send(
      savedId ? `/api/work-hub/form-campaigns/${savedId}` : "/api/work-hub/form-campaigns",
      config,
      savedVersion,
      savedId ? "PATCH" : "POST",
    );
    setSavedId(String(result.resource.campaignId));
    setSavedVersion(FormCampaignStateSchema.parse(result.resource.state).version);
    setReview(config);
    setPendingAction(null);
  };
  const inspect = async () => {
    try {
      const [hour, minute] = briefTime.split(":").map(Number);
      if (!/^\d{2}:\d{2}$/.test(briefTime))
        throw Error(t("formCampaignLabels.e024"));
      const choices =
        kind === "poll"
          ? choiceText
              .split("\n")
              .map((x) => x.trim())
              .filter(Boolean)
              .map((label, i) => ({ id: String.fromCharCode(97 + i), label }))
          : [];
      if(policyOnly&&!policy.trim()&&!attachmentId)throw Error('Enter policy wording or choose an attachment.');
      const config = FormCampaignConfigSchema.parse({
        kind,
        sourceTemplateId,
        title,
        description,
        question: kind === "poll" ? question : "",
        policyText: kind === "acknowledgement" ? policy : "",
        policyVersion,
        policyAttachmentId: kind === "acknowledgement" ? attachmentId : null,
        choices,
        maxSelections: multiple ? choices.length : 1,
        anonymous: kind === "poll" && anonymous,
        allowVoteChanges: kind === "poll" && edits,
        resultsTiming: liveResults ? "live" : "at_close",
        audience: {
          mode: all ? "all_active" : "selected",
          userIds: all ? [] : selected,
          rolling,
        },
        durationHours:policyOnly?720:Number(duration) * (kind === "poll" ? 1 : 24),
        timezone,
        reminderHours: reminders ? Number(reminderHours) : null,
        briefing: { enabled: brief, hour, minute, push:policyOnly?false:briefPush },
        escalation: escalate
          ? { userId: escalate, delayHours: Number(escalateHours) }
          : null,
      });
      setNotice("");
      await persistReview(config);
    } catch (e) {
      setNotice(
        e instanceof z.ZodError
          ? e.issues.map((i) => i.message).join("; ")
          : e instanceof Error
            ? e.message
            : t("formCampaignLabels.e002"),
      );
    }
  };
  const publish = async () => {
    if (!savedId) return;
    try {
      setPendingAction("publish");
      await api.send(`/api/work-hub/form-campaigns/${savedId}/publish`, {}, savedVersion);
      setPendingAction(null);
      onSaved(savedId);
      onClose();
    } catch {}
  };
  return (
    <DismissibleModal transparentSurface draftValue={{kind,sourceTemplateId,title,description,question,policy,policyVersion,attachmentId,choiceText,multiple,anonymous,edits,liveResults,all,selected,rolling,duration,timezone,reminders,reminderHours,brief,briefTime,briefPush,escalate,escalateHours}} dismissDisabled={api.busy}
      contentHasCloseControl
      visible={visible}
      transparent
      animationType={policyOnly?'none':'fade'}
      onRequestClose={() => {
        if (!api.busy) onClose();
      }}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: "#000b",
          justifyContent: "center",
          padding: 16,
        }}
      >
        <View
          style={{
            backgroundColor: colors.card,
            borderWidth: 2,
            borderColor: colors.primary,
            borderRadius: 14,
            padding: policyOnly?12:16,
            width: "100%",
            maxWidth:policyOnly?672:680,
            maxHeight:policyOnly?"90%":"92%",
            alignSelf: "center",
            gap: 12,
          }}
        >
<View style={{flexDirection:'row',alignItems:'flex-start',gap:8}}>{policyOnly&&<WorkHubIcon name="file-text" color={colors.primary}/>} <Text accessibilityRole="header" style={{...label,fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22,fontWeight:'700',flex:1}}>{kind==='acknowledgement'?(campaignId?'Edit policy':'Create policy'):campaignId?'Edit poll':kind==='poll'?t('formCampaignLabels.createNewPoll'):t('formCampaignLabels.c001')}</Text></View>
          <ScrollView
            showsVerticalScrollIndicator
            persistentScrollbar
            style={{ flexGrow: 0, maxHeight: "100%" }}
            contentContainerStyle={{ gap: 12, paddingRight: 8 }}
          >
            {review ? (
              <View style={{ gap: 12 }}>
                <Text style={[label, { fontFamily:"Inter_700Bold",fontSize:17,lineHeight:22,fontWeight:"700" }]}>{review.title}</Text>
                {!!review.description && <Text style={label}>{review.description}</Text>}
                {review.kind === "poll" && <>
                  <Text style={[label, { fontWeight: "700" }]}>{review.question}</Text>
                  {review.choices.map((choice) => <Text key={choice.id} style={label}>○ {choice.label}</Text>)}
                </>}
                {review.kind === "acknowledgement" && <>
                  <Text style={label}>{review.policyText}</Text>
                  {!!review.policyAttachmentId && <Text style={label}>Attached policy file</Text>}
                </>}
                <Text style={label}>
                  {review.audience.mode === "all_active"
                    ? t("formCampaignLabels.e003")
                    : `${review.audience.userIds.length} selected employees`}{" "}
                  · {review.durationHours}{" "}{t("formCampaignLabels.c002")}
                </Text>
                {!policyOnly && <Text style={label}>
                  {t("formCampaignLabels.c063")}{" "}
                  {review.briefing.enabled ? `${briefTime} ${review.timezone}` : "Off"}{" "}
                  {t("formCampaignLabels.c064")}{" "}
                  {review.reminderHours ? `${review.reminderHours} hours` : "Off"}
                </Text>}
                {review.kind === "acknowledgement" && !review.policyText.trim() && !review.policyAttachmentId && (
                  <Text style={label}>{t("formCampaignLabels.c066")}</Text>
                )}
              </View>
            ) : (
              <View style={{ gap: 12 }}>
                {!policyOnly&&<View style={{ flexDirection: "row", gap: 8 }}>
                  {(policyOnly ? ["acknowledgement"] as const : ["acknowledgement", "poll", "form"] as const).map((k) => (
                    <ProfileMiniCardButton
                      key={k}
                      borderColor={colors.primary}
                      selected={kind === k}
                      onPress={() => {
                        setKind(k);
                        setDuration(k === "poll" ? "24" : "30");
                      }}
                    >
                      {k === "poll"
                        ? "Poll"
                        : k === "form"
                          ? t("formCampaignLabels.e025")
                          : t("formCampaignLabels.e026")}
                    </ProfileMiniCardButton>
                  ))}
                </View>}
                {kind === "form" && (
                  <View>
                    <Text style={label}>{t("formCampaignLabels.c011")}</Text>
                    {api.data?.forms.map((f) => (
                      <ProfileMiniCardButton
                        key={f.id}
                        borderColor={colors.primary}
                        selected={sourceTemplateId === f.id}
                        onPress={() => setSourceTemplateId(f.id)}
                      >
                        {f.name}
                      </ProfileMiniCardButton>
                    ))}
                  </View>
                )}
                <TextInput
                  accessibilityLabel={t("formCampaignLabels.c012")}
                  placeholder={t("formCampaignLabels.c067")}
                  value={title}
                  onChangeText={setTitle}
                  style={[field,{height:40,minHeight:40,borderRadius:999}]}
                />
                <TextInput
                  accessibilityLabel={t("formCampaignLabels.c013")}
                  placeholder={t("formCampaignLabels.c014")}
                  multiline
                  value={description}
                  onChangeText={setDescription}
                  style={[field,policyOnly&&{minHeight:54}]}
                />
                {kind === "poll" && (
                  <TextInput
                    accessibilityLabel="Poll question"
                    placeholder="Question"
                    multiline
                    value={question}
                    onChangeText={setQuestion}
                    style={field}
                  />
                )}
                {kind === "acknowledgement" ? (
                  <>
{!policyOnly&&<TextInput
                      accessibilityLabel={t("formCampaignLabels.c015")}
                      placeholder={t("formCampaignLabels.c015")}
                      value={policyVersion}
                      onChangeText={setPolicyVersion}
                      style={field}
                    />}
                    <TextInput
                      accessibilityLabel={t("formCampaignLabels.c016")}
                      placeholder={t("formCampaignLabels.c017")}
                      multiline
                      value={policy}
                      onChangeText={setPolicy}
                      style={[field, { minHeight:policyOnly?108:140 }]}
                    />
<FleetChoiceField compact compactHeight={36} label={t('formCampaignLabels.c018')} value={attachmentId??''} options={[{id:'',label:t('formCampaignLabels.c020')},...(api.data?.files??[]).map(file=>({id:file.id,label:file.fileName}))]} onChange={value=>setAttachmentId(value||null)} disabled={api.busy||api.uncertain}/>
                  </>
                ) : kind === "poll" ? (
                  <>
                    <TextInput
                      accessibilityLabel={t("formCampaignLabels.c021")}
                      placeholder={t("formCampaignLabels.c072")}
                      multiline
                      value={choiceText}
                      onChangeText={setChoiceText}
                      style={[field, { minHeight:policyOnly?80:100 }]}
                    />
                    {toggle(
                      t("formCampaignLabels.e027"),
                      multiple,
                      setMultiple,
                    )}
                    {toggle(
                      t("formCampaignLabels.e004"),
                      anonymous,
                      setAnonymous,
                    )}
                    {toggle(t("formCampaignLabels.e028"), edits, setEdits)}
                    {toggle(
                      t("formCampaignLabels.e006"),
                      liveResults,
                      setLiveResults,
                    )}
                  </>
                ) : null}
{policyOnly?<Text style={label}>Employees have 30 days to sign. Overdue policies remain available to sign.</Text>:<>                <Text style={label}>
                  {kind === "poll"
                    ? t("formCampaignLabels.e029")
                    : t("formCampaignLabels.e030")}
                </Text>
                <TextInput
                  accessibilityLabel={t("formCampaignLabels.c073")}
                  keyboardType="numeric"
                  value={duration}
                  onChangeText={setDuration}
                  style={field}
                />
                <TextInput
                  accessibilityLabel={t("formCampaignLabels.c025")}
                  value={timezone}
                  onChangeText={setTimezone}
                  style={field}
                />
</>}                {toggle(t("formCampaignLabels.e007"), all, setAll)}
                {toggle(t("formCampaignLabels.e008"), rolling, setRolling)}
                {!all && (
                  <>
                    <TextInput
                      accessibilityLabel={t("formCampaignLabels.c074")}
                      placeholder={t("formCampaignLabels.c075")}
                      value={search}
                      onChangeText={setSearch}
                      style={field}
                    />
                    <View
                      style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                    >
                      {api.data?.people
                        .filter((p) =>
                          (p.name ?? "")
                            .toLowerCase()
                            .includes(search.toLowerCase()),
                        )
                        .map((p) => (
                          <ProfileMiniCardButton
                            key={p.userId}
                            borderColor={colors.primary}
                            selected={selected.includes(p.userId)}
                            onPress={() =>
                              setSelected((ids) =>
                                ids.includes(p.userId)
                                  ? ids.filter((id) => id !== p.userId)
                                  : [...ids, p.userId],
                              )
                            }
                          >
                            {p.name ?? "Employee"}
                          </ProfileMiniCardButton>
                        ))}
                    </View>
                  </>
                )}
                {toggle(t("formCampaignLabels.e009"), reminders, setReminders)}
                {reminders && (
                  <TextInput
                    accessibilityLabel={t("formCampaignLabels.c026")}
                    keyboardType="numeric"
                    value={reminderHours}
                    onChangeText={setReminderHours}
                    style={field}
                  />
                )}
                {toggle(policyOnly?'Notify me daily about policy acknowledgments':t('formCampaignLabels.e010'),brief,setBrief)}
                {brief && (
                  <>
                    <TextInput
                      accessibilityLabel={t("formCampaignLabels.c027")}
                      placeholder={t("formCampaignLabels.c077")}
                      value={briefTime}
                      onChangeText={setBriefTime}
                      style={field}
                    />
                    {!policyOnly&&toggle(
                      t("formCampaignLabels.e011"),
                      briefPush,
                      setBriefPush,
                    )}
                  </>
                )}
                {kind === "acknowledgement" && (
                  <View style={{ gap: 8 }}>
<FleetChoiceField compact compactHeight={36} label={t('formCampaignLabels.c028')} value={String(escalate??'')} options={[{id:'',label:t('formCampaignLabels.c030')},...(api.data?.people??[]).filter(person=>person.role==='admin').map(person=>({id:String(person.userId),label:person.name??'Administrator'}))]} onChange={value=>setEscalate(value?Number(value):null)} disabled={api.busy||api.uncertain}/>                    {escalate && (
                      <TextInput
                        accessibilityLabel={t("formCampaignLabels.c031")}
                        keyboardType="numeric"
                        value={escalateHours}
                        onChangeText={setEscalateHours}
                        style={field}
                      />
                    )}
                  </View>
                )}
              </View>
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
                    .then((r) => {
                      if (pendingAction === "review") {
                        setSavedId(String(r.resource.campaignId));
                        setSavedVersion(FormCampaignStateSchema.parse(r.resource.state).version);
                        setReview(FormCampaignConfigSchema.parse(r.resource.config));
                      } else if (pendingAction === "publish" && savedId) {
                        onSaved(savedId);
                        onClose();
                      }
                      setPendingAction(null);
                    })
                    .catch(() => {})
                }
              >
                {t("formCampaignLabels.c000")}
              </ProfileMiniCardButton>
            )}
          </ScrollView>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: 8 }}>
            {policyOnly && <ProfileMiniCardButton inHeader borderColor={colors.primary} disabled={api.busy} onPress={onClose}>Close</ProfileMiniCardButton>}
            {review && (
              <ProfileMiniCardButton inHeader borderColor={colors.primary} disabled={api.busy} onPress={() => setReview(null)}>
                {t("formCampaignLabels.c004")}
              </ProfileMiniCardButton>
            )}
            <ProfileMiniCardButton inHeader borderColor={colors.primary} disabled={api.loading || api.busy || api.uncertain} onPress={review ? () => { if (savedId) { onSaved(savedId); onClose(); } } : () => void inspect()}>
              {review ? "Save" : "Review"}
            </ProfileMiniCardButton>
            {review&&review.kind!=="poll" && (
              <ProfileMiniCardButton inHeader borderColor={colors.primary} disabled={api.busy || api.uncertain} onPress={() => void publish()}>
                Publish
              </ProfileMiniCardButton>
            )}

            {!policyOnly && <ProfileMiniCardButton inHeader borderColor={colors.primary} disabled={api.busy} onPress={onClose}>
              {t("formCampaignLabels.c061")}
            </ProfileMiniCardButton>}
          </View>
        </View>
      </View>
    </DismissibleModal>
  );
}
