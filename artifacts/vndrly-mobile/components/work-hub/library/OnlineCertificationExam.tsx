import React, { useState } from "react";
import { Platform, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import { onlineAssessmentSchema } from "../../../../vndrly/src/lib/online-assessment";
import { certificationProgramById } from "@workspace/api-zod/certification-program-links";
import LibraryMiniCardButton from "./LibraryMiniCardButton";
import { StaffingNote } from "../CalendarStaffingControls";
import { gateDashboardCardTitle } from "@/components/gate/gate-dashboard-density";

export default function OnlineCertificationExam({ id }: { id: string }) {
  const { user, activeMembershipId } = useAuth();
  const identity = JSON.stringify([user?.id, activeMembershipId, user?.vendorId, user?.partnerId, id]);
  return <Assessment key={identity} id={id} identity={identity} />;
}
function Assessment({ id, identity }: { id: string; identity: string }) {
  const { user } = useAuth(), cache = useQueryClient(), [scope] = useState(captureAuthScope), [open, setOpen] = useState(false);
  const path = `/api/work-hub/catalog/programs/${id}/exam`, queryKey = ["online-certification-assessment", identity];
  const api = useQuery({ queryKey, enabled: !!user, retry: false, queryFn: async ({ signal }) => onlineAssessmentSchema.parse(await apiFetch(path, { signal }, scope)) });
  const send = useMutation({ mutationFn: async (payload: unknown) => { await apiFetch(path, { method: "POST", body: JSON.stringify(payload) }, scope); await cache.invalidateQueries({ queryKey }); setOpen(true); } });
  const download = useMutation({ mutationFn: async () => {
    const credential = api.data?.credential;
    if (!credential) return;
    const escape = (text: string) => text.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
    const title = certificationProgramById(id)?.title ?? id;
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>VNDRLY/U Knowledge Completion</title><body style="font:16px Arial;padding:48px;max-width:850px;margin:auto"><h1>VNDRLY/U</h1><h2>Online knowledge completion</h2><p>${escape(user?.displayName ?? "Learner")}</p><h3>${escape(title)}</h3><p>Passed the online knowledge assessment at the required 80% threshold.</p><p>Issued ${escape(new Date(credential.awardedAt).toLocaleDateString())}</p><p>Record: ${escape(credential.id)}</p><p>Practical stations and actual detector and escape-equipment endorsements require separate observed assessment. This record does not award Veriforce or OPITO certification or authorize site work.</p></body></html>`;
    const filename = `${id}-knowledge-completion.html`;
    if (Platform.OS === "web") {
      const url = URL.createObjectURL(new Blob([html], { type: "text/html" })), link = document.createElement("a");
      link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); return;
    }
    const { File, Paths } = await import("expo-file-system"), sharing = await import("expo-sharing");
    const file = new File(Paths.cache, filename);
    try { file.create({ overwrite: true }); file.write(html); await sharing.shareAsync(file.uri, { mimeType: "text/html", dialogTitle: "Download completion record" }); }
    finally { if (file.exists) file.delete(); }
  } });
  if (api.isPending) return <StaffingNote>Loading assessment…</StaffingNote>;
  if (api.error) return <StaffingNote error>{api.error.message}</StaffingNote>;
  const data = api.data;
  if (!data?.available) return null;
  const attempt = data.attempt, busy = send.isPending, h2s = ["VUC003", "VUC051"].includes(id);
  return <View accessibilityLabel="Certification assessment" style={{ gap: 12, borderTopWidth: 1, borderTopColor: "#555", paddingTop: 16 }}>
    <Text accessibilityRole="header" style={gateDashboardCardTitle}>Final assessment</Text>
    {h2s && <StaffingNote>Online knowledge completion only. Practical stations and actual detector and escape-equipment endorsements require separate observed assessment. This does not award Veriforce or OPITO certification.</StaffingNote>}
    <StaffingNote>{data.questionCount} questions · {data.passingPercent}% to pass · Self-paced</StaffingNote>
    {data.credential ? <><Text style={{ color: "#ececec", fontFamily: "Inter_700Bold" }}>{id === "VUC116" ? "VNDRLY/U SiteCom earned" : "VNDRLY/U online knowledge assessment passed"}</Text><StaffingNote>Issued {new Date(data.credential.awardedAt).toLocaleDateString()} · Record {data.credential.id}</StaffingNote>
      {h2s && <LibraryMiniCardButton disabled={download.isPending} onPress={() => download.mutate()}>Download completion record</LibraryMiniCardButton>}
    </> : <LibraryMiniCardButton disabled={busy || !data.assigned || data.instructionComplete === false} onPress={() => send.mutate({ action: "start" })}>{attempt && !attempt.submittedAt ? "Continue assessment" : attempt ? "Retake assessment" : "Begin assessment"}</LibraryMiniCardButton>}
    {data.assigned && data.instructionComplete === false && <StaffingNote>Complete all course sections and learning checks before beginning the final assessment.</StaffingNote>}
    {!data.assigned && <StaffingNote>Available when this certification or all its courses are assigned to you.</StaffingNote>}
    {attempt?.submittedAt && <StaffingNote>Score: {attempt.score}% · {attempt.passed ? "Passed" : "Review the explanations and retry when ready."}</StaffingNote>}
    {attempt?.submittedAt && !open && <LibraryMiniCardButton onPress={() => setOpen(true)}>Review assessment</LibraryMiniCardButton>}
    {open && attempt && <>
      <LibraryMiniCardButton disabled={busy} onPress={() => setOpen(false)}>Exit assessment</LibraryMiniCardButton>
      {data.questions.map((question, index) => <View key={question.id} style={{ gap: 8, borderTopWidth: 1, borderTopColor: "#555", paddingTop: 12 }}><Text style={{ color: "#ececec", fontFamily: "Inter_700Bold" }}>{index + 1}. {question.prompt}</Text>
        {question.options.map((option, number) => <Pressable key={number} accessibilityRole="radio" accessibilityLabel={option} accessibilityState={{ checked: attempt.answers[question.id] === number, disabled: busy || !!attempt.submittedAt }} disabled={busy || !!attempt.submittedAt} onPress={() => send.mutate({ action: "answer", attemptId: attempt.id, questionId: question.id, option: number })} style={{ minHeight: 32, justifyContent: "center" }}><Text style={{ color: "#ececec", fontFamily: "Inter_400Regular" }}>{attempt.answers[question.id] === number ? "◉" : "○"} {option}</Text></Pressable>)}
        {!!question.explanation && <StaffingNote>{question.explanation}</StaffingNote>}
      </View>)}
      {!attempt.submittedAt && <><StaffingNote>{Object.keys(attempt.answers).length} of {data.questionCount} answers saved. You can leave and continue later.</StaffingNote><LibraryMiniCardButton disabled={busy || data.questions.some(question => attempt.answers[question.id] === undefined)} onPress={() => send.mutate({ action: "submit", attemptId: attempt.id })}>Submit assessment</LibraryMiniCardButton></>}
    </>}
    {(send.error || download.error) && <StaffingNote error>{(send.error || download.error)?.message}</StaffingNote>}
  </View>;
}
