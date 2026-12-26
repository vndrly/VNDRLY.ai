import { TrainingActions } from "./training-actions";
import CompanyTrainingAssessments from "../company-training-assessments";
import AugmentationCompletion from "../augmentation-completion";
import { VendorAugmented } from "../repository-certifications";
import { formatTrainingTitle } from "@/lib/training-title";
import React, { lazy, Suspense, useState } from "react";
import {RefreshCw} from "lucide-react";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import "@/components/sitecom-surface.css";
import {useRepository} from "../repository-client";
import {
  Paragraph as Text,
  Field as TextInput,
  Frame as View,
  Pill as TogglePillButton,
  usePalette as useColors,
  Heading,
} from "./editor-controls";
import { useLocation } from "wouter";
import VndrlyUCatalog from './vndrly-u-catalog';
import { z } from "zod/v4";
import { AssignmentMetadataSchema } from "../../../../../../lib/api-zod/src/work-hub-library";
import { useTranslation } from "react-i18next";
import { useLibrary as useFormCampaigns } from "./use-library";

const LibraryEditor = lazy(() => import("./library-editor"));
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
      platformManaged: z.boolean().default(false),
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
  signedInName = "",
  summary,
  promotion,
}: {
  canManage?: boolean;
  signedInName?: string;
  summary?: React.ReactNode;
  promotion?: React.ReactNode;
}) {
  const [assignmentScope,setAssignmentScope] = useState<"mine"|"company">("mine");
  const companyScope = canManage && assignmentScope === "company";
  const [, navigate] = useLocation();
  const router = { push: (path: string) => navigate(path) };
  const { t } = useTranslation(),
    colors = useColors(),
    [selectedTab, setTab] = useState<string | null>(()=>new URLSearchParams(window.location.search).has("augmentation")?"augmented":null),
    [myServices,setMyServices]=useState(true),
    [courseProgramId,setCourseProgramId]=useState<string>(),
    [mine,setMine]=useState(true),
    [search, setSearch] = useState(""),
    [archived] = useState(false),
    [create, setCreate] = useState(false),
    [notice, setNotice] = useState("");
  const trainingRepository=useRepository();
  const canAugment=trainingRepository.data?.canAdmin ?? canManage;
  const canAssess=trainingRepository.data?.canAssessTraining ?? canManage;
  const requestedTab = selectedTab === "library" ? "augmented" : selectedTab ?? "bundles";
  const tab=requestedTab==="augmented"&&!canAugment?"assignments":requestedTab==="assessments"&&!canAssess?"assignments":requestedTab;
  const list = useFormCampaigns(
    `/api/work-hub/library?archived=${archived}&myServices=${tab==="training"&&myServices}${tab === "bundles" ? "&kind=bundle" : ""}`,
    (v) => itemsSchema.parse(v),
    tab === "training" || tab === "bundles",
  );
  const checklist = useFormCampaigns("/api/work-hub/library/to-complete", (v) =>
    checklistSchema.parse(v), tab === "toComplete" || tab === "training" || (tab === "assignments" && !companyScope),
  );
  const assignments = useFormCampaigns(
    companyScope
      ? "/api/work-hub/library/assignments"
      : "/api/work-hub/library/to-complete",
    (v) =>
      companyScope ? assignmentsSchema.parse(v) : { items: [], anonymous: [] },
    companyScope && tab === "assignments",
  );
  const filesApi = useFormCampaigns(
    canManage
      ? "/api/work-hub/library/options"
      : "/api/work-hub/library/to-complete",
    (value) =>
      canManage
        ? z
            .object({
              files: z.array(z.object({ id: z.uuid(), fileName: z.string() })),
            })
            .parse(value)
        : { files: [] },
    canManage && create,
  );
  const resumeCourse = useFormCampaigns(
    "/api/work-hub/library/resume-course",
    value => resumeCourseSchema.parse(value),
    tab === "assignments"
  );
  const assignmentItems = companyScope
    ? assignments.data?.items.map(item => ({...item,href:`/vndrly-u/assignment/${item.instanceId}`}))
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
  const companyTrainingCards = (tab === "training" &&
        list.data?.items
          .filter(
            (i) =>
              i.kind === "training" && i.platformManaged &&
              i.title.toLowerCase().includes(search.toLowerCase()),
          )
          .map((item) => (
            <div key={item.itemId} data-library-card data-company-training-card style={{...card,display:"flex",flexDirection:"column",backgroundColor:undefined}}>
              <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:12}}>
              <Heading>{["training", "bundle"].includes(item.kind) ? formatTrainingTitle(item.title) : item.title}</Heading>
              {typeof libraryItemPercent(item.itemId)==='number'&&<span style={{flexShrink:0}}>{libraryItemPercent(item.itemId)}%</span>}
              </div>
              <Text style={label}>
                {t(`workHubLibrary.kind_${item.kind}`)} ·{" "}
                {t(`workHubLibrary.state_${item.state}`)} ·{" "}
                {t("workHubLibrary.version")} {item.contentVersion}
              </Text>
              <TrainingActions itemId={item.itemId} canManage={canManage}/>
            </div>
          )));
  const companyTrainingCount = tab === "training" ? (list.data?.items.filter(item => item.kind === "training" && item.platformManaged && item.title.toLowerCase().includes(search.toLowerCase())).length ?? 0) : 0;
  const catalogControls = (
    <div className="library-catalog-controls">
        <div className="library-toolbar">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {[...(canManage?["training","bundles"]:["toComplete","bundles"]),...(canAugment || !trainingRepository.data?["augmented"]:[]),...(canAssess&&!canAugment?["assessments"]:[]),"assignments"].map((value) => (
            <TogglePillButton
              key={value}
              
              color="brand"
              solid={tab === value}
              onPress={() => {
                setTab(value);
                setCourseProgramId(undefined);
                setCreate(false);
                setNotice("");
              }}
            >
              {value==="training"?"VNDRLY/U Courses":value==="bundles"?"VNDRLY/U Certifications":value==="augmented"?"Vendor Augmented":value==="assessments"?"Enter assessment(s)":t(`workHubLibrary.${value}`)}
            </TogglePillButton>
          ))}
        </View>
        {tab !== "bundles" && tab !== "training" && !summary && <SiteComMiniButton aria-label={t("workHubLibrary.refresh")} title={t("workHubLibrary.refresh")} icon={<RefreshCw aria-hidden="true" />} onClick={()=>{void relevant.reload();void trainingRepository.query.refetch();}} />}
        </div>
        {tab === "assignments" && <div data-testid="assignment-scope" style={{display:"flex",flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}>
          <TogglePillButton disabled={!resumeCourse.data?.course} onPress={()=>{if(resumeCourse.data?.course)router.push(resumeCourse.data.course.href);}}>{t("workHubLibrary.continueCourse")}</TogglePillButton>
          <div style={{display:"flex",marginLeft:"auto",gap:8}}>
          <TogglePillButton solid={!companyScope} onPress={() => setAssignmentScope("mine")}>{t("workHubLibrary.assignmentMine")}</TogglePillButton>
          {canManage && <TogglePillButton solid={companyScope} onPress={() => setAssignmentScope("company")}>{t("workHubLibrary.assignmentCompany")}</TogglePillButton>}
          </div>
        </div>}
        <div className={["training","bundles"].includes(tab)?"library-certification-filter-row":undefined}>
        {tab!=="library"&&<TextInput
          className="library-search-input"
          accessibilityLabel={tab==="training"?"Filter courses":tab==="bundles"?"Filter certifications":t("workHubLibrary.searchContent")}
          placeholder={tab==="training"?"Filter courses":tab==="bundles"?"Filter certifications":t("workHubLibrary.searchContent")}
          value={search}
          onChangeText={setSearch}
          style={{
            ...label,
            borderWidth: 2,
            borderColor: colors.primary,
            borderRadius: 999,
            height: 36,
            minHeight: 36,
            padding: "6px 12px",
            fontSize: 14,
          }}
        />}
        {["training","bundles"].includes(tab)&&<div className="ml-auto flex items-center gap-2" role="group" aria-label={tab==="training"?"Course filter":"Certification filter"}>
          <TogglePillButton color="brand" solid={tab==="training"?myServices:mine} onPress={()=>tab==="training"?setMyServices(true):setMine(true)}>Mine</TogglePillButton>
          <TogglePillButton color="brand" solid={tab==="training"?!myServices:!mine} onPress={()=>tab==="training"?setMyServices(false):setMine(false)}>All</TogglePillButton>
        </div>}
        </div>
        {!!(notice || relevant.error) && (
          <Text style={label}>{notice || relevant.error}</Text>
        )}
      </div>
  );
  return (
    <div className={tab !== "bundles" && tab !== "training" ? "library-inline-panel" : undefined} style={{display:"flex",flexDirection:"column",...(tab !== "bundles" && tab !== "training" ? {...card,gap:12,position:"relative" as const} : {gap:12})}}>
      {promotion}
      {tab !== "bundles" && tab !== "training" && summary && <div style={{position:"relative"}}>{summary}<div style={{position:"absolute",top:10,right:10}}><SiteComMiniButton aria-label={t("workHubLibrary.refresh")} title={t("workHubLibrary.refresh")} icon={<RefreshCw aria-hidden="true" />} onClick={()=>{void relevant.reload();void trainingRepository.query.refetch();}} /></div></div>}
      {tab !== "bundles" && tab !== "training" && catalogControls}
      {tab==="augmented"&&<VendorAugmented renderWithoutData/>}
      {tab==="assessments"&&canAssess&&<CompanyTrainingAssessments renderWithoutData/>}
      {tab==="assignments"&&trainingRepository.data?.augmentations.filter(a=>(a.data.userIds??[]).includes(trainingRepository.user?.userId)).map(a=><section key={a.id}><Heading>{a.data.title}</Heading><AugmentationCompletion augmentation={a}/></section>)}
      {create && (
        <View style={card}>
          <Suspense fallback={<p role="status">Loading editor…</p>}><LibraryEditor
            files={filesApi.data?.files}
            disabled={list.busy || list.uncertain}
            onSave={async (draft) => {
              const result = await list.send("/api/work-hub/library", draft);
              const id = z.uuid().parse(result.resource.itemId);
              setCreate(false);
              router.push(`/vndrly-u/library/${id}` as never);
            }}
          /></Suspense>
          {list.uncertain && (
            <TogglePillButton
              color="brand"
              onPress={() =>
                void list
                  .retryOriginal()
                  .then((result) => {
                    setCreate(false);
                    router.push(
                      `/vndrly-u/library/${z.uuid().parse(result.resource.itemId)}` as never,
                    );
                  })
                  .catch((e) => setNotice(e.message))
              }
            >
              {t("workHubLibrary.retry")}
            </TogglePillButton>
          )}
        </View>
      )}
      {tab === "toComplete" &&
        checklist.data?.items
          .filter((i) => i.title.toLowerCase().includes(search.toLowerCase()))
          .map((item) => (
            <View key={item.instanceId} style={card}>
              <Heading>{["training", "bundle"].includes(item.kind) ? formatTrainingTitle(item.title) : item.title}</Heading>
              <Text style={label}>
                {t(`workHubLibrary.status_${item.assignment.status}`)} ·{" "}
                {new Date(item.assignment.dueAt).toLocaleString()}
              </Text>
              <TogglePillButton
                color="brand"
                onPress={() =>
                  router.push(
                    `/work-hub/${item.kind === "training" ? "training" : "checklist"}/${item.instanceId}` as never,
                  )
                }
              >
                {t("workHubLibrary.view")}
              </TogglePillButton>
            </View>
          ))}
      {(tab==='bundles'||tab==='training')&&<VndrlyUCatalog headerSummary={summary} additionalCourses={companyTrainingCards} additionalCourseCount={companyTrainingCount} headerAction={<SiteComMiniButton aria-label={t("workHubLibrary.refresh")} title={t("workHubLibrary.refresh")} icon={<RefreshCw aria-hidden="true" />} onClick={()=>{void relevant.reload();void trainingRepository.query.refetch();}} />} headerControls={catalogControls} kind={tab==='bundles'?'programs':'courses'} search={search} mine={tab==='bundles'&&mine} courseProgramId={courseProgramId} onOpenProgram={id=>{setCourseProgramId(id);setTab('training');setSearch('');}}/>}
      {tab === "bundles" && !!list.data?.items.length && (
        <View style={card}>
          <details>
            <summary className="cursor-pointer font-semibold">{t("workHubLibrary.trainingNeededByRole")}</summary>
            <ul className="mt-3 divide-y divide-white/15">
              {list.data.items.filter(item => item.kind === "bundle" && item.title.toLowerCase().includes(search.toLowerCase())).map(item => (
                <li key={item.itemId} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <p className="font-semibold">{formatTrainingTitle(item.title)}</p>
                    <Text style={label}>{t(`workHubLibrary.state_${item.state}`)} · {t("workHubLibrary.version")} {item.contentVersion}</Text>
                  </div>
                  <TogglePillButton color="brand" onPress={() => router.push(`/vndrly-u/bundle/${item.itemId}`)}>{t("workHubLibrary.view")}</TogglePillButton>
                </li>
              ))}
            </ul>
          </details>
        </View>
      )}
      {tab === "assignments" &&
        assignmentItems
          ?.filter((i) =>
            `${i.title} ${i.name}`.toLowerCase().includes(search.toLowerCase()),
          )
          .map((item) => (
            <View key={item.instanceId} style={card}>
              <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:12}}>
              <Heading>{item.title}{item.name ? ` · ${item.name}` : ""}</Heading>
              {typeof item.completionPercent==='number' && <span aria-label={t("workHubLibrary.assignmentProgress",{percent:item.completionPercent})} style={{flexShrink:0,fontWeight:600}}>{item.completionPercent}%</span>}
              </div>
              <Text style={label}>
                {t(`workHubLibrary.status_${item.status}`)} ·{" "}
                {new Date(item.dueAt).toLocaleString()}
              </Text>
              <TogglePillButton
                color="brand"
                onPress={() =>
                  router.push(
                    item.href as never,
                  )
                }
              >
                {t("workHubLibrary.view")}
              </TogglePillButton>
            </View>
          ))}
      {tab === "assignments" && companyScope &&
        assignments.data?.anonymous.map((item) => (
          <View key={item.itemId} style={card}>
            <Heading>{item.title}</Heading>
            <Text style={label}>
              {t("workHubLibrary.anonymous")} · {item.responded}/{item.assigned}
            </Text>
            <TogglePillButton
              color="brand"
              onPress={() =>
                router.push(`/vndrly-u/library/${item.itemId}` as never)
              }
            >
              {t("workHubLibrary.view")}
            </TogglePillButton>
          </View>
        ))}
    </div>
  );
}
