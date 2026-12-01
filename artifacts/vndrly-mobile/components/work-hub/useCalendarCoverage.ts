import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { apiFetch } from "@/lib/api";
import { mobileCommandEnvelope } from "@/lib/work-hub-mobile";
import { classifyCoverage, type CoverageCategory, type CoverageFacts, type CoverageGap } from "../../../vndrly/src/components/work-hub/coverage-gap-model";
import { assignmentConflicts, type ScheduleData } from "../../../vndrly/src/components/work-hub/shift-assignment-model";

type Owner = { type: "vendor" | "partner"; id: number };
type Candidate = { id: number; name: string; pickupExtraShifts: boolean; scheduleConflict?: boolean };
type Decision = "approved" | "declined";
type Kind = "temporary" | "permanent";
type Envelope = ReturnType<typeof mobileCommandEnvelope>;

const request = <T>(path: string, init?: RequestInit) => apiFetch<T>(`/api/work-hub${path}`, init);
const day = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const clock = (value: string) => {
  const [hour, minute] = value.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
};

export function gapSummary(gap: CoverageGap) {
  if (!gap.shift) return "Needs shift setup";
  const [year, month, date] = gap.shift.date.split("-");
  const status = gap.id.includes("vacancy:") ? `${gap.required} open` : gap.detail;
  return `${month}/${date}/${year.slice(-2)} · ${clock(gap.shift.starts)}–${clock(gap.shift.ends)} · ${status}`;
}

export function useCalendarCoverage(owner: Owner, identity: string) {
  const [{ from, through }] = useState(() => {
    const end = new Date();
    end.setDate(end.getDate() + 6);
    return { from: day(new Date()), through: day(end) };
  });
  const [category, setCategory] = useState<CoverageCategory | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [worker, setWorker] = useState<number>();
  const [kind, setKind] = useState<Kind>("temporary");
  const [review, setReview] = useState(false);
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(false);
  const [reassigning, setReassigning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState<Envelope>();
  const [decisionAttempt, setDecisionAttempt] = useState<{ decision: Decision; envelope: Envelope }>();
  const inFlight = useRef(false);
  const ownerSearch = `type=${owner.type}&id=${owner.id}`;
  const period = `&from=${from}&through=${through}`;
  const query = useQuery({
    queryKey: ["native-calendar-coverage", identity, owner.type, owner.id, from, through],
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: 15000,
    queryFn: async ({ signal }) => {
      const { sites } = await request<{ sites: { id: number; name: string }[] }>(`/site-shift-plans?${ownerSearch}`, { signal });
      const facts = await request<CoverageFacts>(`/site-shift-plans/coverage-facts?${ownerSearch}${period}`, { signal });
      const schedules = await Promise.all(sites.map(async site => ({
        site, data: await request<ScheduleData>(`/site-shift-plans/${site.id}/schedule?${ownerSearch}${period}`, { signal }),
      })));
      const gaps: CoverageGap[] = schedules.flatMap(({ site, data }) => data.shifts.length
        ? classifyCoverage(site.id, site.name, data.shifts, facts)
        : [{ id: `unscheduled:${site.id}`, category: "New / Unassigned Recurring Shifts", siteId: site.id, siteName: site.name,
            shift: null, title: site.name, detail: "No dated shifts in this range. Define and schedule coverage before assigning a gatekeeper.", required: 0 }]);
      return { gaps, schedules, readOnly: facts.readOnly };
    },
  });
  const chosen = query.data?.gaps.find(gap => gap.id === selectedId);
  const schedule = query.data?.schedules.find(entry => entry.site.id === chosen?.siteId)?.data;
  const candidates = useQuery({
    queryKey: ["native-calendar-coverage-people", identity, owner.type, owner.id, chosen?.shift?.id, chosen?.shift?.version, chosen?.originalUserId, kind],
    enabled: Boolean(chosen?.shift && chosen.requestStatus !== "pending" && (!chosen.awaitingAcknowledgment || reassigning)),
    retry: false,
    queryFn: ({ signal }) => request<{ people: Candidate[]; truncated: boolean }>(
      `/site-shift-plans/coverage-candidates?${ownerSearch}&shiftId=${encodeURIComponent(chosen!.shift!.id)}&kind=${kind}${chosen?.originalUserId ? `&originalUserId=${chosen.originalUserId}` : ""}`, { signal }),
  });
  const people = candidates.isSuccess && !candidates.isFetching ? candidates.data.people : [];
  const currentShift = chosen?.shift;
  const effectiveShifts = !currentShift ? [] : kind === "temporary" ? [currentShift] : (schedule?.shifts ?? []).filter(shift =>
    shift.pattern === currentShift.pattern && shift.starts === currentShift.starts && shift.ends === currentShift.ends &&
    shift.weekday === currentShift.weekday && shift.date >= currentShift.date &&
    (!chosen?.originalUserId || shift.assignees.includes(chosen.originalUserId)));
  const selection = people.find(person => person.id === worker);
  const conflicts = assignmentConflicts(effectiveShifts, worker ?? 0, schedule?.busy ?? []);
  const canReview = Boolean(currentShift && chosen?.requestStatus !== "pending" && selection && effectiveShifts.length &&
    !conflicts.length && query.isSuccess && !query.isFetching);
  const pending = Boolean(attempt || decisionAttempt);

  function openGap(gap: CoverageGap) {
    if (inFlight.current || (pending && selectedId !== gap.id)) return;
    if (!pending) {
      setSelectedId(gap.id);
      setWorker(undefined);
      setKind("temporary");
      setReview(false);
      setReassigning(false);
      setMessage("");
    }
    setOpen(true);
  }

  function chooseKind(value: Kind) {
    setKind(value);
    setWorker(undefined);
    setReview(false);
  }

  function chooseWorker(value?: number) {
    setWorker(value);
    setReview(false);
  }

  const envelope = (payload: unknown) => mobileCommandEnvelope(owner, payload, undefined, { kind: "organization", id: owner.id }, randomUUID());

  async function save() {
    if (!chosen || !currentShift || !worker || !canReview || query.data?.readOnly || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    const command = attempt ?? envelope({
      gapId: chosen.id, shiftId: currentShift.id, expectedVersion: currentShift.version, replacementUserId: worker,
      originalUserId: chosen.originalUserId ?? null, requestId: chosen.requestId ?? null, kind, effectiveDate: currentShift.date,
    });
    setAttempt(command);
    try {
      await request("/site-shift-plans/coverage-resolution", { method: "POST", body: JSON.stringify(command) });
      setOpen(false);
      setSelectedId("");
      setWorker(undefined);
      setReview(false);
      setAttempt(undefined);
      setCategory("Awaiting acknowledgment");
      setMessage("Assigned — awaiting gatekeeper acknowledgment.");
      await query.refetch();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Save not confirmed.");
    } finally {
      setSaving(false);
      inFlight.current = false;
    }
  }

  async function decide(decision: Decision) {
    if (!chosen?.requestId || !currentShift || inFlight.current || query.data?.readOnly ||
      (decisionAttempt && decisionAttempt.decision !== decision)) return;
    inFlight.current = true;
    setSaving(true);
    setMessage("");
    const command = decisionAttempt?.envelope ?? envelope({ requestId: chosen.requestId, shiftId: currentShift.id, decision });
    setDecisionAttempt({ decision, envelope: command });
    try {
      await request("/site-shift-plans/decide-shift-off", { method: "POST", body: JSON.stringify(command) });
      setDecisionAttempt(undefined);
      setWorker(undefined);
      setReview(false);
      setMessage(decision === "approved" ? "Approved — select a replacement." : "Shift-off request declined.");
      await query.refetch();
    } catch {
      setMessage("Decision not confirmed. Retry the same decision.");
    } finally {
      setSaving(false);
      inFlight.current = false;
    }
  }

  return {
    query, category, setCategory, chosen, schedule, candidates, people, selection, kind, review, setReview, message, saving, attempt,
    decisionAttempt, pending, open, openGap, close: () => { if (!inFlight.current) setOpen(false); },
    reassigning, setReassigning, chooseKind, chooseWorker, canReview, conflicts, save, decide,
  };
}
