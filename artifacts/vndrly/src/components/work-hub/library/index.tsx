import { formatTrainingTitle } from "@/lib/training-title";
import {VendorAugmented} from "../repository-certifications";
import React, { useState } from "react";
import {RefreshCw} from "lucide-react";
import {WorkHubFiles} from "../files";
import {Switch} from "@/components/ui/switch";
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
import { AssignmentMetadataSchema } from "@workspace/api-zod";
import { useTranslation } from "react-i18next";
import { useLibrary as useFormCampaigns } from "./use-library";
import LibraryEditor from "./library-editor";
import {TrainingActions} from './training-actions';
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
}: {
  canManage?: boolean;
  signedInName?: string;
}) {
  const [assignmentScope,setAssignmentScope] = useState<"mine"|"company">("mine");
  const companyScope = canManage && assignmentScope === "company";
  const [, navigate] = useLocation();
  const router = { push: (path: string) => navigate(path) };
  const { t } = useTranslation(),
    colors = useColors(),
    [selectedTab, setTab] = useState<string | null>(null),
    [myServices,setMyServices]=useState(false),
    [courseProgramId,setCourseProgramId]=useState<string>(),
    [mine,setMine]=useState(false),
    [search, setSearch] = useState(""),
    [archived] = useState(false),
    [create, setCreate] = useState(false),
    [notice, setNotice] = useState("");
  const tab = selectedTab ?? "bundles";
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
    <View style={{ gap: 12 }}>
      {tab==="augmented"&&<VendorAugmented/>}
      <View style={{...card,position:"relative"}}>
        <button type="button" aria-label={t("workHubLibrary.refresh")} title={t("workHubLibrary.refresh")} className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center text-inherit focus-visible:outline focus-visible:outline-2 focus-visible:outline-current" style={{background:"transparent",border:0,boxShadow:"none"}} onClick={()=>void relevant.reload()}><RefreshCw aria-hidden="true" className="h-4 w-4"/></button>
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent:"center", gap: 8,paddingInline:36 }}>
          {(canManage
            ? ["library", "training", "bundles", "augmented", "assignments"]
            : ["toComplete", "bundles", "assignments"]
          ).map((value) => (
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
              {value==="library"?"From Library":value==="training"?"VNDRLY/U Courses":value==="bundles"?"VNDRLY/U Certifications":value==="augmented"?"Vendor Augmented":t(`workHubLibrary.${value}`)}
            </TogglePillButton>
          ))}
        </View>
        {tab === "assignments" && <div data-testid="assignment-scope" style={{display:"flex",flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}>
          <TogglePillButton disabled={!resumeCourse.data?.course} onPress={()=>{if(resumeCourse.data?.course)router.push(resumeCourse.data.course.href);}}>{t("workHubLibrary.continueCourse")}</TogglePillButton>
          <div style={{display:"flex",marginLeft:"auto",gap:8}}>
          <TogglePillButton solid={!companyScope} onPress={() => setAssignmentScope("mine")}>{t("workHubLibrary.assignmentMine")}</TogglePillButton>
          {canManage && <TogglePillButton solid={companyScope} onPress={() => setAssignmentScope("company")}>{t("workHubLibrary.assignmentCompany")}</TogglePillButton>}
          </div>
        </div>}
        {tab!=="library"&&<TextInput
          className="library-search-input"
          accessibilityLabel={t("workHubLibrary.searchContent")}
          placeholder={t("workHubLibrary.searchContent")}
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
        {tab==="training"&&<div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12}}><Text style={label}>{t("workHubLibrary.managedTraining")}</Text><label style={{display:"flex",alignItems:"center",gap:8,marginLeft:"auto"}}><span>{t("workHubLibrary.allTraining")}</span><Switch aria-label={t("workHubLibrary.myServices")} checked={myServices} onCheckedChange={setMyServices}/><span>{t("workHubLibrary.myServices")}</span></label></div>}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {canManage && ["training", "bundles"].includes(tab) && (
          <>
            {tab==="bundles"&&<TogglePillButton
              color="brand"
              onPress={() =>
                tab === "bundles"
                  ? router.push("/work-hub/bundle/new" as never)
                  : setCreate(!create)
              }
            >
              {t(
                tab === "bundles"
                  ? "workHubLibrary.newBundle"
                  : "workHubLibrary.createContent",
              )}
            </TogglePillButton>}
          </>
        )}
        {tab==="bundles"&&<div className="ml-auto flex items-center gap-2" role="group" aria-label="Certification filter">
          <TogglePillButton color="brand" solid={mine} onPress={()=>setMine(true)}>Mine</TogglePillButton>
          <TogglePillButton color="brand" solid={!mine} onPress={()=>setMine(false)}>All</TogglePillButton>
        </div>}
        </View>
        {!!(notice || relevant.error) && (
          <Text style={label}>{notice || relevant.error}</Text>
        )}
      </View>
      {create && (
        <View style={card}>
          <LibraryEditor
            files={filesApi.data?.files}
            disabled={list.busy || list.uncertain}
            onSave={async (draft) => {
              const result = await list.send("/api/work-hub/library", draft);
              const id = z.uuid().parse(result.resource.itemId);
              setCreate(false);
              router.push(`/work-hub/library/${id}` as never);
            }}
          />
          {list.uncertain && (
            <TogglePillButton
              color="brand"
              onPress={() =>
                void list
                  .retryOriginal()
                  .then((result) => {
                    setCreate(false);
                    router.push(
                      `/work-hub/library/${z.uuid().parse(result.resource.itemId)}` as never,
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
      {tab==="library"&&<WorkHubFiles defaultScope="company" trainingMaterials/>}
      {(tab==='bundles'||tab==='training')&&<VndrlyUCatalog kind={tab==='bundles'?'programs':'courses'} search={search} mine={tab==='bundles'&&mine} courseProgramId={courseProgramId} onOpenProgram={id=>{setCourseProgramId(id);setTab('training');setSearch('');}}/>}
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
                  <TogglePillButton color="brand" onPress={() => router.push(`/work-hub/bundle/${item.itemId}`)}>{t("workHubLibrary.view")}</TogglePillButton>
                </li>
              ))}
            </ul>
          </details>
        </View>
      )}
      {tab === "training" &&
        list.data?.items
          .filter(
            (i) =>
              i.kind === "training" && i.platformManaged &&
              i.title.toLowerCase().includes(search.toLowerCase()),
          )
          .map((item) => (
            <View key={item.itemId} style={card}>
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
            </View>
          ))}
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
                router.push(`/work-hub/library/${item.itemId}` as never)
              }
            >
              {t("workHubLibrary.view")}
            </TogglePillButton>
          </View>
        ))}
    </View>
  );
}
