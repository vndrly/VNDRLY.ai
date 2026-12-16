import { z } from "zod/v4";
import { mobileCommandEnvelope, type mobileOwner } from "./work-hub-mobile";

export const projectTimelineContext = z.object({
  start: z.iso.datetime(), end: z.iso.datetime(), workerUserId: z.number().int().positive().optional(),
  filters: z.object({ search: z.string(), employee:z.string().optional(), site: z.string(), kind: z.string(), status: z.string() }),
});
export type ProjectTimelineContext = z.infer<typeof projectTimelineContext>;

const nullableText = z.string().nullish();
const nullableAmount = z.union([z.string(), z.number()]).nullish();
const milestone = z.object({
  id: z.string(), title: z.string(), startsAt: z.iso.datetime(), endsAt: z.iso.datetime(),
  calendarType: z.literal("project"), projectName: nullableText, milestoneStatus: nullableText,
  percentComplete: nullableAmount, ownerDisplayName: nullableText, siteName: nullableText,
  locationName: nullableText, instructions: nullableText, dependencyTitle: nullableText, blockers: nullableText,
  ticketNumber: nullableText, afeCode: nullableText, budgetAmount: nullableAmount,
  budgetUsedAmount: nullableAmount, invoicedAmount: nullableAmount, invoiceReference: nullableText,
});
export type ProjectMilestone = z.infer<typeof milestone>;
const calendar = z.object({ shifts: z.array(z.object({ item: z.object({ calendarType: z.string().nullish() }).passthrough() })) });

export function readProjectMilestones(value: unknown, context: ProjectTimelineContext) {
  const needle = context.filters.search.trim().toLowerCase();
  return calendar.parse(value).shifts
    .map(row => row.item)
    .filter(item => item.calendarType === "project")
    .map(item => {
      const site = String(item.siteName ?? item.locationName ?? "");
      const searchable = [item.title, item.projectName, item.employeeName, item.crewName, item.subcontractorName, site]
        .filter(Boolean).join(" ").toLowerCase();
      return { item, site, searchable };
    })
    .filter(({ item, site, searchable }) =>
      (!needle || searchable.includes(needle)) &&
      (!context.filters.employee || context.filters.employee === 'all' || (Array.isArray(item.assigneeUserIds) && item.assigneeUserIds.includes(Number(context.filters.employee))) || item.assigneeUserId === Number(context.filters.employee) || item.workerUserId === Number(context.filters.employee)) &&
      (context.filters.site === "all" || context.filters.site === site) &&
      (context.filters.kind === "all" || context.filters.kind === "Shift") &&
      (context.filters.status === "all" || context.filters.status === String(item.milestoneStatus ?? item.status ?? "")))
    .map(({ item }) => milestone.parse(item))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

export const projectStatuses = [
  ["upcoming", "Upcoming"], ["in_progress", "In progress"], ["completed", "Completed"],
  ["blocked", "Blocked"], ["overdue", "Overdue"],
] as const;

export const initialProject = {
  title: "", startsAt: "", endsAt: "", assignees: "", projectName: "",
  milestoneStatus: "upcoming", percentComplete: "0", sharedWith: "", ownerUserId: "",
  instructions: "", dependencyTitle: "", blockers: "", ticketNumber: "", afeCode: "",
  budgetAmount: "", budgetUsedAmount: "", invoicedAmount: "", invoiceReference: "", siteId: "",
};
export type ProjectDraft = typeof initialProject;

function localTime(value: string) {
  const date = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}$/.test(date)) throw new Error("Enter a date and time as YYYY-MM-DD HH:MM.");
  const parsed = new Date(date.replace(" ", "T"));
  if (!Number.isFinite(parsed.getTime())) throw new Error("Enter a valid date and time.");
  const local = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  if (local !== date.replace(" ", "T")) throw new Error("Enter a valid local date and time.");
  return parsed.toISOString();
}

const ids = (value: string) => value.split(",").map(Number).filter(id => Number.isSafeInteger(id) && id > 0);
const optionalNumber = (value: string) => value.trim() ? Number(value) : null;
export function projectCommand(form: ProjectDraft, owner: NonNullable<ReturnType<typeof mobileOwner>>, operationId: string, gateSupervisor: boolean) {
  const startsAt = localTime(form.startsAt), endsAt = localTime(form.endsAt);
  if (!form.title.trim() || !form.projectName.trim()) throw new Error("Enter a title and project name.");
  if (endsAt <= startsAt) throw new Error("Ends must be after Starts.");
  const percentComplete = Number(form.percentComplete) || 0;
  if (!Number.isInteger(percentComplete) || percentComplete < 0 || percentComplete > 100) throw new Error("Percent complete must be from 0 to 100.");
  const siteId = Number(form.siteId);
  if (gateSupervisor && (!Number.isSafeInteger(siteId) || siteId < 1)) throw new Error("Enter an assigned site ID.");
  const budgetAmount = optionalNumber(form.budgetAmount), budgetUsedAmount = optionalNumber(form.budgetUsedAmount),
    invoicedAmount = optionalNumber(form.invoicedAmount), ownerUserId = optionalNumber(form.ownerUserId);
  if ([budgetAmount, budgetUsedAmount, invoicedAmount].some(value => value !== null && (!Number.isFinite(value) || value < 0))) {
    throw new Error("Enter valid, nonnegative amounts.");
  }
  if (ownerUserId !== null && (!Number.isSafeInteger(ownerUserId) || ownerUserId < 1)) throw new Error("Enter a valid milestone owner user ID.");
  return mobileCommandEnvelope(owner, {
    title: form.title, startsAt, endsAt, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, open: false,
    assigneeUserIds: ids(form.assignees), qualificationCodes: [], calendarType: "project", projectName: form.projectName,
    milestoneStatus: form.milestoneStatus, percentComplete, sharedWithUserIds: ids(form.sharedWith),
    instructions: form.instructions || null, dependencyTitle: form.dependencyTitle || null, blockers: form.blockers || null,
    ownerUserId, afeCode: form.afeCode || null, ticketNumber: form.ticketNumber || null,
    budgetAmount, budgetUsedAmount, invoicedAmount, invoiceReference: form.invoiceReference || null,
  }, undefined, gateSupervisor ? { kind: "gate", id: siteId } : { kind: "organization", id: owner.id }, operationId);
}
