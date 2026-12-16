import React,{useState} from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { useGateCopy } from "@/components/gate/GateChrome";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { apiFetch } from "@/lib/api";
import type { HomeTask } from "./HomeTaskActions";
import WorkHubMiniCardButton from "./WorkHubMiniCardButton";
import WorkHubIcon from "./WorkHubIcon";
import NativeCardHeading from "./NativeCardHeading";
import { mobileCommandEnvelope, mobileOwner } from "@/lib/work-hub-mobile";
import { captureAuthScope, isAuthScopeCurrent } from "@/lib/auth";
import { gateDashboardCardTitle } from "@/components/gate/gate-dashboard-density";

function isWorkPlan(value: unknown) {
  if (typeof value !== "string" || value.length > 20000) return false;
  try { const plan = JSON.parse(value); return plan.schemaVersion === 1 && typeof plan.id === "string" && Array.isArray(plan.steps); } catch { return false; }
}

type PlanProjection={taskId:string;taskVersion:number;verifiedCompletionStepIds:string[];eligibleStepIds:string[];overdueStepIds:string[];executionStarted:false;backgroundExecutionAvailable:false;plan:{steps:{id:string;specialist:string;state:string;dependsOn:string[];deadlineAt?:string;detail?:string;completion?:{kind:string}}[]}};
function SavedPlan({task}:{task:HomeTask}){
 const [opened,setOpened]=useState(false),{user}=useAuth(),c=useGateCopy(),colors=useColors();
 const query=useQuery({queryKey:['work-plan',user?.id,user?.activeMembershipId,task.id,task.version],enabled:opened,retry:false,staleTime:0,queryFn:async({signal})=>{
  const result=await apiFetch<PlanProjection>(`/api/work-hub/tasks/${encodeURIComponent(task.id)}/plan`,{signal,cache:'no-store'});
  if(result.taskId!==task.id||result.taskVersion!==task.version||result.executionStarted!==false||result.backgroundExecutionAvailable!==false||!Array.isArray(result.plan?.steps))throw Error('Plan changed');
  return result;
 }});
 const text={fontFamily:'Inter_400Regular',fontSize:14,lineHeight:20,color:colors.text} as const;
 return <View style={{gap:8}}><WorkHubMiniCardButton onPress={()=>{setOpened(true);if(opened)void query.refetch();}}>{c('View saved plan','Ver plan guardado')}</WorkHubMiniCardButton>
  {opened&&<Text style={text}>{c('Deadlines are informational. This plan does not execute work in the background. Continue with V in the current account and company; changes require existing authorization.','Los plazos son informativos. Este plan no ejecuta tareas en segundo plano. Continúe con V en la cuenta y empresa actuales; los cambios requieren su autorización existente.')}</Text>}
  {opened&&query.isPending&&<Text style={text}>{c('Reading plan…','Consultando plan…')}</Text>}
  {opened&&query.isError&&<Text accessibilityRole="alert" style={text}>{c('The plan changed or access is unavailable. Refresh tasks.','El plan cambió o su acceso ya no está disponible. Actualice las tareas.')}</Text>}
  {opened&&!query.isError&&query.data?.plan.steps.map(step=><View key={step.id} style={{borderWidth:1,borderColor:colors.border,borderRadius:4,padding:12}}>
   <Text style={[text,{fontWeight:'600'}]}>{step.id} · {step.specialist}</Text><Text style={text}>{c('Recorded state','Estado registrado')}: {step.state}</Text>
   <Text style={text}>{query.data!.verifiedCompletionStepIds.includes(step.id)?c('Historical evidence verified; grants no new access.','Evidencia histórica verificada; no otorga acceso nuevo.'):step.state==='completed'?c('Recorded completion has no verified evidence.','Finalización registrada sin evidencia verificada.'):query.data!.eligibleStepIds.includes(step.id)?c('Available under current permissions.','Disponible con los permisos actuales.'):c('Waiting or unavailable under current permissions.','En espera o no disponible con los permisos actuales.')}</Text>
   {!!step.dependsOn.length&&<Text style={text}>{c('Prerequisites','Requisitos previos')}: {step.dependsOn.join(', ')}</Text>}{!!step.deadlineAt&&<Text style={text}>{c('Informational deadline','Plazo informado')}: {step.deadlineAt}{query.data!.overdueStepIds.includes(step.id)?c(' · overdue',' · vencido'):''}</Text>}
   {step.completion?.kind==='planned_read_observed'&&<Text style={text}>{c('Read observations only; does not confirm operational work.','Solo observaciones de consultas; no confirma trabajo operativo.')}</Text>}{!!step.detail&&<Text style={text}>{step.detail}</Text>}
  </View>)}
 </View>;
}

function AssignedTaskActions({ task }: { task: HomeTask }) {
  const { user } = useAuth(), owner = mobileOwner(user), cache = useQueryClient(),colors=useColors();
  const update = useMutation({ mutationFn: async (status: string) => {
    if (!owner) throw Error("Company context required");
    const scope = captureAuthScope();
    await apiFetch(`/api/work-hub/tasks/${encodeURIComponent(task.id)}`, { method: "PATCH", body: JSON.stringify(mobileCommandEnvelope(owner, { status }, task.version, { kind: "organization", id: owner.id }, randomUUID())) }, scope);
    if (isAuthScopeCurrent(scope)) await Promise.all([cache.invalidateQueries({ queryKey: ["work-hub", "tasks"] }), cache.invalidateQueries({ queryKey: ["account-next-steps"] })]);
  } });
  if(task.gateHopper)return <Pressable accessibilityRole="link" onPress={()=>router.push(`/work-hub/tasks?task=${encodeURIComponent(task.id)}` as never)}><Text style={{color:colors.primary,textDecorationLine:'underline'}}>Open gate task</Text></Pressable>;
  if(isWorkPlan(task.description))return null;
  return <><View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
    {task.status === "open" && <WorkHubMiniCardButton disabled={update.isPending || !owner} onPress={() => update.mutate("in_progress")}>Start</WorkHubMiniCardButton>}
    {task.status !== "completed" && <WorkHubMiniCardButton disabled={update.isPending || !owner} onPress={() => update.mutate("completed")}>Complete</WorkHubMiniCardButton>}
  </View>{update.isError && <Text accessibilityRole="alert" style={{ color: "#b3b3b3", fontSize: 12 }}>Could not update this task. Refresh and try again.</Text>}</>;
}

/** The same assigned-task card is rendered in Work Hub and Tasks & Crews. */
export default function MyTasksCard() {
  const { user } = useAuth(), colors = useColors(), c = useGateCopy();
  const tasks = useQuery({ queryKey: ["work-hub", "tasks", user?.id, user?.activeMembershipId, user?.vendorId, user?.partnerId], queryFn: ({ signal }) => apiFetch<HomeTask[]>("/api/work-hub/tasks", { signal }), enabled: !!user });
  return <View testID="native-my-tasks" accessibilityLabel={c("My Tasks", "Mis tareas")} style={{ backgroundColor: "#242426", borderWidth: 2, borderColor: colors.primary, borderRadius: 14, padding: 12, gap: 8 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8,minHeight:32 }}>
      <WorkHubIcon name="clipboard-list" color={colors.primary} />
      <Text accessibilityRole="header" style={gateDashboardCardTitle}>{c("My Tasks", "Mis tareas")}</Text>
    </View>
    {tasks.data?.filter(task => task.assigneeUserId === user?.id && !["completed", "cancelled"].includes(task.status)).map(task => <View key={task.id} style={{ borderWidth: 2, borderColor: colors.primary, borderRadius: 8, padding: 16,flexDirection:'row',justifyContent:'space-between',gap:12 }}><View style={{flex:1,minWidth:0}}>
      <Text style={{ color: "#b3b3b3", fontFamily: "Inter_400Regular", fontSize: 12, textTransform: "uppercase" }}>{task.priority ?? "normal"} · {task.status.replaceAll("_", " ")}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={task.title} onPress={() => router.push((isWorkPlan(task.description) ? `/work-hub/task/${encodeURIComponent(task.id)}` : `/work-hub/record?kind=task&id=${encodeURIComponent(task.id)}`) as never)}>
        <NativeCardHeading title={task.title} />
      </Pressable>
      {task.description && !isWorkPlan(task.description) ? <Text style={{ color: "#b3b3b3", fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 20 }}>{task.description}</Text> : null}
      {isWorkPlan(task.description) && <SavedPlan key={`${user?.id}:${user?.activeMembershipId}:${task.id}:${task.version}`} task={task}/>}
      <Text style={{ color: "#b3b3b3", fontFamily: "Inter_400Regular", fontSize: 12 }}>{c("Assignee", "Asignado")} {task.assigneeUserId} · {c("Due", "Vence")} {task.dueAt ? new Date(task.dueAt).toLocaleString() : c("No date", "Sin fecha")}</Text>
      </View><AssignedTaskActions task={task} />
    </View>)}
    {tasks.error ? <Text style={{ color: "#b3b3b3", fontSize: 12 }}>{c("Could not load tasks. Refresh to try again.", "No se pudieron cargar las tareas. Actualiza para reintentar.")}</Text> : null}
  </View>;
}
