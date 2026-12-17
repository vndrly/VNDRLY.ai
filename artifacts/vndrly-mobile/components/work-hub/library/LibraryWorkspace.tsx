import {thinDarkScrollbar} from "@/lib/scrollbar";
import { ModalTextInput as TextInput, ModalPressable as Pressable } from "@/components/ModalDraft";
import { NativeRepository } from "../NativeRepository";
import React, { useEffect, useState } from "react";
import { ScrollView, Text, View, Switch } from "react-native";
import { router } from "expo-router";
import { z } from "zod/v4";
import { AssignmentMetadataSchema } from "@workspace/api-zod";
import { useTranslation } from "react-i18next";
import { useColors } from "@/hooks/useColors";
import { useFormCampaigns } from "@/lib/use-form-campaigns";
import LibraryMiniCardButton from "./LibraryMiniCardButton";
import SphereBackButton from "@/components/SphereBackButton";
import WorkHubIcon from "../WorkHubIcon";
import VndrlyUCatalog from './VndrlyUCatalog';
import {subscribeLibraryTab} from '@/lib/library-tab-navigation';
const resumeCourseSchema=z.object({course:z.object({title:z.string(),href:z.string(),lastWorkedAt:z.string()}).nullable()});
const itemsSchema = z.object({
  items: z.array(
    z.object({
      itemId: z.uuid(),
      title: z.string(),
      kind: z.string(),
      platformManaged: z.boolean().default(false),
      state: z.string(),
      version: z.number(),
      contentVersion: z.number(),
    }),
  ),
});
const checklistSchema = z.object({
  items: z.array(
    z.object({
      instanceId: z.uuid(),
      title: z.string(),
      kind: z.string(),
      completionPercent: z.number().min(0).max(100).optional(),
      assignment: AssignmentMetadataSchema,
      href: z.string(),
    }),
  ),
});
const namedAssignmentSchema = z.object({
  completionPercent: z.number().min(0).max(100).optional(),
  instanceId: z.uuid(),
  title: z.string(),
  name: z.string(),
  status: z.string(),
  dueAt: z.string(),
  version: z.number(),
});
const anonymousAssignmentSchema = z.object({
  itemId: z.uuid(),
  title: z.string(),
  anonymous: z.literal(true),
  assigned: z.number(),
  responded: z.number(),
});
const assignmentsSchema = z
  .object({
    items: z.array(z.union([anonymousAssignmentSchema, namedAssignmentSchema])),
  })
  .transform((data) => ({
    items: data.items.filter(
      (i): i is z.infer<typeof namedAssignmentSchema> => "instanceId" in i,
    ),
    anonymous: data.items.filter(
      (i): i is z.infer<typeof anonymousAssignmentSchema> => "anonymous" in i,
    ),
  }));
export default function LibraryWorkspace({
  canManage = false,
  quiet = false,
  pageScroll = false,
  selectedTab,
  signedInName = "",
  resumeRefreshKey = 0,
}: {
  canManage?: boolean;
  quiet?: boolean;
  pageScroll?: boolean;
  selectedTab?: string;
  signedInName?: string;
  resumeRefreshKey?: number;
}) {
  const { t } = useTranslation(),
    colors = useColors(),
    [tab, setTab] = useState(()=>selectedTab && ["library", "training", "bundles", "augmented", "assignments", "toComplete"].includes(selectedTab) ? selectedTab : canManage ? "bundles" : "toComplete"),
    [search, setSearch] = useState(""),
    [archived] = useState(false);
  const [assignmentScope,setAssignmentScope] = useState<"mine"|"company">("mine");
  const companyScope = canManage && assignmentScope === "company";
  const [myServices, setMyServices] = useState(false);
  const [courseProgramId, setCourseProgramId] = useState<string>();
  useEffect(() => subscribeLibraryTab(value => {
    setTab(value);
    setSearch("");
  }), []);
  useEffect(() => {
    if (selectedTab && ["library", "training", "bundles", "augmented", "assignments", "toComplete"].includes(selectedTab)) {
      setTab(selectedTab);
      setSearch("");
    }
  }, [selectedTab]);
  const [mine,setMine]=useState(false);
  const [trainingNeededOpen, setTrainingNeededOpen] = useState(false);
  const list = useFormCampaigns(
    `/api/work-hub/library?archived=${archived}&myServices=${tab === "training" && myServices}${tab === "bundles" ? "&kind=bundle" : ""}`,
    (v) => itemsSchema.parse(v),
    tab === "training" || tab === "bundles",
  );
  const checklist = useFormCampaigns("/api/work-hub/library/to-complete", (v) =>
    checklistSchema.parse(v),
    tab === "toComplete" || tab === "training" || (tab === "assignments" && !companyScope),
  );
  const assignments = useFormCampaigns(
    companyScope
      ? "/api/work-hub/library/assignments"
      : "/api/work-hub/library/to-complete",
    (v) =>
      companyScope ? assignmentsSchema.parse(v) : { items: [], anonymous: [] },
    companyScope && tab === "assignments",
  );
  const resumeCourse = useFormCampaigns(
    "/api/work-hub/library/resume-course",
    value => resumeCourseSchema.parse(value),
    tab === "assignments",
  );
  useEffect(()=>{if(resumeRefreshKey>0 && tab==='assignments')void resumeCourse.reload();},[resumeRefreshKey]);
  const assignmentItems = companyScope
    ? assignments.data?.items.map(item => ({...item,href:`/work-hub/assignment/${item.instanceId}`}))
    : checklist.data?.items.map(item => ({instanceId:item.instanceId,title:item.title,name:signedInName,completionPercent:item.completionPercent,status:item.assignment.status,dueAt:item.assignment.dueAt,href:item.href}));
  const libraryItemPercent=(itemId:string)=>{
    if(!checklist.data)return undefined;
    const assignment=checklist.data.items.find(item=>item.assignment.sourceItemId===itemId);
    return assignment?assignment.completionPercent:0;
  };
  const card = {
      backgroundColor: colors.card,
      borderWidth: 2,
      borderColor: colors.primary,
      borderRadius: 14,
      padding: 16,
      gap: 12,
    },
    label = { color: colors.text };
  const relevant =
    tab === "toComplete"
      ? checklist
      : tab === "assignments"
        ? (companyScope ? assignments : checklist)
        : list;
  return (
    <View style={pageScroll ? {gap:12} : { flex: 1, minHeight: 0, gap:12 }}>
      <View style={card}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {(canManage
            ? ["library", "training", "bundles", "augmented", "assignments"]
            : ["toComplete", "bundles", "assignments"]
          ).map((value) => (
            <LibraryMiniCardButton
              key={value}
              solid={tab === value}
              onPress={() => {
                setTab(value);
                setCourseProgramId(undefined);
                setSearch("");
              }}
            >
              {value === "bundles" ? "VNDRLY/U Certifications" : value === "library" ? "From Library" : value === "training"
                ? "VNDRLY/U Courses"
                : value === "augmented"
                  ? "Vendor Augmented"
                  : t(`workHubLibrary.${value}`)}
            </LibraryMiniCardButton>
          ))}
        </View>
        <SphereBackButton size={33} accessibilityLabel={t("workHubLibrary.refresh")} onPress={() => void relevant.reload()} overlay={<WorkHubIcon name="refresh-cw" color="#fff" />} />
        </View>
        {tab === "assignments" && <View testID="assignment-scope" style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}>
          <LibraryMiniCardButton disabled={!resumeCourse.data?.course} accessibilityLabel={!resumeCourse.loading && !resumeCourse.data?.course ? t("workHubLibrary.noResumableCourse") : t("workHubLibrary.continueCourse")} onPress={()=>{if(resumeCourse.data?.course)router.push(resumeCourse.data.course.href as never);}}>{t("workHubLibrary.continueCourse")}</LibraryMiniCardButton>
          <View style={{flexDirection:"row",marginLeft:"auto",gap:8}}>
          <LibraryMiniCardButton solid={!companyScope} onPress={() => setAssignmentScope("mine")}>{t("workHubLibrary.assignmentMine")}</LibraryMiniCardButton>
          {canManage && <LibraryMiniCardButton solid={companyScope} onPress={() => setAssignmentScope("company")}>{t("workHubLibrary.assignmentCompany")}</LibraryMiniCardButton>}
          </View>
        </View>}
        {tab !== "library" && <TextInput
          accessibilityLabel={t("workHubLibrary.searchContent")}
          placeholder={t("workHubLibrary.searchContent")}
          value={search}
          onChangeText={setSearch}
          style={{
            ...label,
            borderWidth: 1,
            borderColor: colors.primary,
            borderRadius: 999,
            height: 36,
            minHeight: 36,
            paddingHorizontal: 12,
            paddingVertical: 6,
            fontSize: 14,
          }}
        />}
        {tab === "training" && <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}><Text style={label}>{t("workHubLibrary.managedTraining")}</Text><View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginLeft: "auto" }}><Text style={label}>{t("workHubLibrary.allTraining")}</Text><Switch accessibilityLabel={t("workHubLibrary.myServices")} value={myServices} onValueChange={setMyServices} /><Text style={label}>{t("workHubLibrary.myServices")}</Text></View></View>}
        {(tab === "training" || tab === "bundles") && (
          <View style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:8}}>
            {canManage && tab === "bundles" && <LibraryMiniCardButton onPress={() => router.push("/work-hub/bundle/new" as never)}>{t("workHubLibrary.newBundle")}</LibraryMiniCardButton>}
            {tab === "bundles" && <View style={{marginLeft:"auto",flexDirection:"row",gap:8}}><LibraryMiniCardButton solid={mine} onPress={()=>setMine(true)}>Mine</LibraryMiniCardButton><LibraryMiniCardButton solid={!mine} onPress={()=>setMine(false)}>All</LibraryMiniCardButton></View>}
          </View>
        )}
      </View>
        <LibraryItems pageScroll={pageScroll}>
        {!quiet && !!relevant.error && (
          <Text accessibilityRole="alert" style={label}>{relevant.error}</Text>
        )}
        {(tab === "bundles" || tab === "training") && (
          <VndrlyUCatalog
            quiet={quiet}
            mine={tab === "bundles" && mine}
            kind={tab === "bundles" ? "programs" : "courses"}
            search={search}
            courseProgramId={courseProgramId}
            onOpenProgram={id => {setCourseProgramId(id);setTab("training");setSearch("");}}
          />
        )}
      {tab === "augmented" && <NativeRepository augmentationsOnly />}
      {tab === "library" && <NativeRepository filesOnly trainingOnly />}
      {tab === "toComplete" &&
        checklist.data?.items
          .filter((i) => i.title.toLowerCase().includes(search.toLowerCase()))
          .map((item) => (
            <View key={item.instanceId} style={card}>
              <View style={{flexDirection:"row",alignItems:"flex-start",justifyContent:"space-between",gap:12}}>
              <Text style={{ ...label, flex:1, fontWeight: "700" }}>{item.title}</Text>
              {typeof item.completionPercent==='number'&&<Text style={label}>{item.completionPercent}%</Text>}
              </View>
              <Text style={label}>
                {t(`workHubLibrary.status_${item.assignment.status}`)} ·{" "}
                {new Date(item.assignment.dueAt).toLocaleString()}
              </Text>
              <LibraryMiniCardButton
                color="brand"
                onPress={() =>
                  router.push(
                    `/work-hub/${item.kind === "training" ? "training" : "checklist"}/${item.instanceId}` as never,
                  )
                }
              >
                {t("workHubLibrary.view")}
              </LibraryMiniCardButton>
            </View>
          ))}
      {tab === "bundles" && !!list.data?.items.some(i => i.kind === "bundle") && <View style={card}>
        <LibraryMiniCardButton solid={trainingNeededOpen} onPress={() => setTrainingNeededOpen(!trainingNeededOpen)}>{t("workHubLibrary.trainingNeededByRole")}</LibraryMiniCardButton>
        {trainingNeededOpen && list.data.items.filter(i => i.kind === "bundle" && i.title.toLowerCase().includes(search.toLowerCase())).map(item => <View key={item.itemId} style={{ borderTopWidth: 1, borderColor: colors.border, paddingTop: 10, gap: 6 }}><Text style={{ ...label, fontWeight: "700" }}>{item.title}</Text><Text style={label}>{t(`workHubLibrary.state_${item.state}`)} · {t("workHubLibrary.version")} {item.contentVersion}</Text><LibraryMiniCardButton onPress={() => router.push(`/work-hub/bundle/${item.itemId}` as never)}>{t("workHubLibrary.view")}</LibraryMiniCardButton></View>)}
      </View>}
      {tab === "training" &&
        list.data?.items
          .filter(
            (i) =>
              i.kind === "training" && i.platformManaged &&
              i.title.toLowerCase().includes(search.toLowerCase()),
          )
          .map((item) => (
            <View key={item.itemId} style={card}>
              <Text style={{ ...label, fontWeight: "700" }}>{item.title}</Text>
              <Text style={label}>
                {t(`workHubLibrary.kind_${item.kind}`)} ·{" "}
                {t(`workHubLibrary.state_${item.state}`)} ·{" "}
                {t("workHubLibrary.version")} {item.contentVersion}
              </Text>
              <LibraryMiniCardButton
                color="brand"
                onPress={() =>
                  router.push(
                    `/work-hub/library/${item.itemId}` as never,
                  )
                }
              >
                {t("workHubLibrary.view")}
              </LibraryMiniCardButton>
            </View>
          ))}
      {tab === "assignments" &&
        assignmentItems
          ?.filter((i) =>
            `${i.title} ${i.name}`.toLowerCase().includes(search.toLowerCase()),
          )
          .map((item) => (
            <View key={item.instanceId} style={card}>
              <View style={{flexDirection:"row",alignItems:"flex-start",justifyContent:"space-between",gap:12}}>
              <Text style={{ ...label, flex:1, fontWeight: "700" }}>
                {item.title}{item.name ? ` · ${item.name}` : ""}
              </Text>
              {typeof item.completionPercent==='number' && <Text accessibilityLabel={t("workHubLibrary.assignmentProgress",{percent:item.completionPercent})} style={{...label,fontWeight:"600"}}>{item.completionPercent}%</Text>}
              </View>
              <Text style={label}>
                {t(`workHubLibrary.status_${item.status}`)} ·{" "}
                {new Date(item.dueAt).toLocaleString()}
              </Text>
              <LibraryMiniCardButton
                color="brand"
                onPress={() =>
                  router.push(
                    item.href as never,
                  )
                }
              >
                {t("workHubLibrary.view")}
              </LibraryMiniCardButton>
            </View>
          ))}
      {tab === "assignments" && companyScope &&
        assignments.data?.anonymous.map((item) => (
          <View key={item.itemId} style={card}>
            <Text style={{ ...label, fontWeight: "700" }}>{item.title}</Text>
            <Text style={label}>
              {t("workHubLibrary.anonymous")} · {item.responded}/{item.assigned}
            </Text>
            <LibraryMiniCardButton
              color="brand"
              onPress={() =>
                router.push(`/work-hub/library/${item.itemId}` as never)
              }
            >
              {t("workHubLibrary.view")}
            </LibraryMiniCardButton>
          </View>
        ))}
        </LibraryItems>
    </View>
  );
}

function LibraryItems({pageScroll,children}:{pageScroll:boolean;children:React.ReactNode}) {
  const content={gap:12,paddingBottom:16};
  return pageScroll ? <View style={content}>{children}</View> : <ScrollView indicatorStyle="black" style={[{flex:1},thinDarkScrollbar]} contentContainerStyle={content}>{children}</ScrollView>;
}
