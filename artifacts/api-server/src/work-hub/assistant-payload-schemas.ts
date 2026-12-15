import { taskTicketPlanPayload, taskWorkContributionPayload } from "./task-ticket-payload";
import { payment, publicLink } from "../assistant/work-hub-finance-actions";
import { transferRowSchema } from "./transfer-policy";
import { MAX_REPLAY_DURATION_MS } from "./meeting-replay";
import { z } from "zod/v4";
import { LibraryDraftSchema, BundleDefinitionSchema, LibraryAssignmentRequestSchema, FormCampaignConfigSchema, FormCampaignResponseSchema, LiveMeetingStartSchema, LiveMeetingModeSchema, workHubExportCreateSchema, retentionPolicyCreateSchema, legalHoldCreateSchema } from "@workspace/api-zod";
export const crewNamePayload = z.object({ name: z.string().trim().min(1).max(120) });
export const crewMemberPayload = z.object({ mode: z.enum(["owner", "member"]).default("member") });
export const preferencesPayload = z.object({ pinned: z.array(z.string().max(100)).max(40).default([]), order: z.array(z.string().max(100)).max(40).default([]), favorites: z.array(z.string().max(100)).max(500).default([]), muted: z.array(z.string().max(100)).max(500).default([]), drafts: z.record(z.string().max(100), z.string().max(20000)).refine(value => Object.keys(value).length <= 100).default({}), lastConversationId: z.string().uuid().nullable().default(null) });
export const announcementPayload = z.object({ title: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(50_000), recipientUserIds: z.array(z.number().int().positive()).min(1).max(5000), urgency: z.enum(["normal", "urgent"]).default("normal"), acknowledgementRequired: z.boolean().default(false), channelId: z.string().uuid().optional(), expiresAt: z.iso.datetime().nullable().optional() });
export const channelCreatePayload = z.object({ name: z.string().trim().min(1).max(120), visibility: z.enum(["organization", "private", "group"]).default("organization") });
export const templatePayload = z.object({ name: z.string().trim().min(1).max(200), definition: z.array(z.object({ id: z.string().min(1).max(80), label: z.string().trim().min(1).max(300), type: z.enum(["checkbox", "text", "number", "date", "choice"]), required: z.boolean().default(false) })).min(1).max(100) });
export const checklistPayload = templatePayload.extend({ workTypeId: z.number().int().positive().nullable() });
export const templateAssignmentPayload = z.object({ assigneeUserId: z.number().int().positive(), channelId: z.string().uuid().nullable().optional(), dueAt: z.iso.datetime().nullable().optional() });
export const checklistResponsePayload = z.object({ responses: z.record(z.string(), z.unknown()), complete: z.boolean().default(false) });
export const formResponsePayload = z.object({ values: z.record(z.string(), z.unknown()) });
export const approvalStagePayload = z.object({ key: z.string().trim().min(1).max(80), label: z.string().trim().min(1).max(200), approverUserId: z.number().int().positive(), stampText: z.string().trim().max(500).optional() }).strict();
export const approvalRequestPayload = z.object({ subjectType: z.string().min(1).max(80), subjectId: z.string().min(1).max(200), subjectVersion: z.number().int().positive().default(1), approverUserIds: z.array(z.number().int().positive()).max(50).default([]), stages: z.array(approvalStagePayload).min(1).max(50).optional(), mode: z.enum(["ordered", "parallel"]).default("ordered") }).superRefine((value, context) => {
  if (!value.stages && !value.approverUserIds.length) context.addIssue({ code: "custom", message: "At least one approval stage is required", path: ["approverUserIds"] });
  if (value.stages && (new Set(value.stages.map(stage => stage.key)).size !== value.stages.length || value.approverUserIds.length))
    context.addIssue({ code: "custom", message: "Use unique named stages or the legacy approver list, not both", path: ["stages"] });
});
export const approvalDecisionPayload = z.object({ decision: z.enum(["approved", "rejected"]), stepId: z.uuid().optional(), comment: z.string().max(5000).optional() });
export const libraryResponsePayload = z.object({ acknowledged: z.boolean().default(false), lessonIds: z.array(z.string()).max(50).default([]), answers: z.record(z.string(), z.array(z.string()).max(20)).default({}), values: z.record(z.string(), z.unknown()).default({}), choices: z.array(z.string()).max(20).default([]) });
export const replayAssignmentPayload = z.object({ assigneeUserId: z.number().int().positive(), requirement: z.enum(["optional", "required"]), dueAt: z.iso.datetime().nullable().optional() }).strict();

export const shiftCreatePayload = z
      .object({
        title: z.string().trim().min(1).max(200),
        startsAt: z.iso.datetime(),
        endsAt: z.iso.datetime(),
        timezone: z.string().min(3).max(80),
        open: z.boolean().default(false),
        assigneeUserIds: z
          .array(z.number().int().positive())
          .max(500)
          .default([]),
        qualificationCodes: z.array(z.string().max(80)).max(50).default([]),
        recurrence: z.unknown().nullable().optional(),
        calendarType: z.enum(["company", "project"]).default("company"),
        projectName: z.string().trim().max(200).nullable().optional(),
        milestoneStatus: z
          .enum(["completed", "in_progress", "upcoming", "blocked", "overdue"])
          .default("upcoming"),
        percentComplete: z.number().int().min(0).max(100).default(0),
        instructions: z.string().trim().max(4000).nullable().optional(),
        dependencyTitle: z.string().trim().max(300).nullable().optional(),
        blockers: z.string().trim().max(2000).nullable().optional(),
        ownerUserId: z.number().int().positive().nullable().optional(),
        afeCode: z.string().trim().max(100).nullable().optional(),
        ticketNumber: z.string().trim().max(100).nullable().optional(),
        budgetAmount: z.number().nonnegative().nullable().optional(),
        budgetUsedAmount: z.number().nonnegative().nullable().optional(),
        invoicedAmount: z.number().nonnegative().nullable().optional(),
        invoiceReference: z.string().trim().max(100).nullable().optional(),
        sharedWithUserIds: z
          .array(z.number().int().positive())
          .max(500)
          .default([]),
        siteLocationId: z.number().int().positive().nullable().optional(),
        gateStationId: z.string().uuid().nullable().optional(),
        requiredStaffCount: z.number().int().min(1).max(20).nullable().optional(),
        workStartPolicy: z.enum(["on_site", "paid_travel"]).nullable().optional(),
      });
export const meetingCreatePayload = z
      .object({
        title: z.string().trim().min(1).max(200),
        agenda: z.string().max(50_000).nullable().optional(),
        startsAt: z.iso.datetime(),
        endsAt: z.iso.datetime().nullable().optional(),
        timezone: z.string().min(3).max(80),
        attendanceConfirmationRequired: z.boolean().default(false),
        admissionMode: z.enum(["company_open","host_approval"]).nullable().optional(),
        recordingAllowed: z.boolean().default(false),
        calendarEvent: z.boolean().default(false),
        participantUserIds: z
          .array(z.number().int().positive())
          .max(500)
          .default([]),
        recurrence: z.unknown().nullable().optional(),
      });
export const taskCreatePayload = z
      .object({
        ticket: taskTicketPlanPayload.optional(),
        title: z.string().trim().min(1).max(200),
        description: z.string().max(20_000).nullable().optional(),
        assigneeUserId: z.number().int().positive().nullable().optional(),
        dueAt: z.iso.datetime().nullable().optional(),
        priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
        channelId: z.string().uuid().nullable().optional(),
        recurrence: z.unknown().nullable().optional(),
      });

export const schedulingTimezone = z
  .string()
  .max(100)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Use a valid time zone");
export const schedulingTypePayload = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().max(2000).default(""),
  durationMinutes: z.number().int().min(5).max(480),
  timezone: schedulingTimezone,
  visibility: z.enum(["personal", "shared"]).default("personal"),
  active: z.boolean().default(true),
});
export const schedulingWindowPayload = z
  .object({ startsAt: z.string().datetime(), endsAt: z.string().datetime() })
  .refine(
    (w) =>
      new Date(w.endsAt) > new Date(w.startsAt) &&
      new Date(w.endsAt).getTime() - new Date(w.startsAt).getTime() <=
        7 * 86400000,
    "Availability must end after its start within seven days",
  );

const schema = (value: z.ZodType) => z.toJSONSchema(value, { unrepresentable: "any", io: "input" });
export const assistantPayloadSchemas: Record<string, Record<string, unknown>> = {
  manage_task_ticket_work: { anyOf: [schema(taskTicketPlanPayload.extend({minutesWorked:z.literal(0)})), schema(taskWorkContributionPayload)] },
  set_work_hub_preferences: schema(preferencesPayload),
  manage_work_hub_announcement: { anyOf: [schema(announcementPayload), schema(z.object({}).strict())] },
  manage_library_item: { anyOf: [schema(LibraryDraftSchema), schema(z.object({}).strict())] },
  manage_library_bundle: { anyOf: [schema(z.object({ title: z.string().trim().min(1).max(200), bundle: BundleDefinitionSchema })), schema(z.object({ enabled: z.boolean(), roles: z.array(z.enum(["admin", "member", "ap", "field_employee"])).default([]), groupIds: z.array(z.string()).default([]) })), schema(z.object({}).strict())] },
  manage_library_assignment: schema(z.object({ reason: z.string().trim().min(1) })),
  preview_library_assignment: schema(LibraryAssignmentRequestSchema), assign_library_item: schema(LibraryAssignmentRequestSchema),
  respond_library_assignment: schema(libraryResponsePayload),
  create_form_campaign: schema(FormCampaignConfigSchema), update_form_campaign: schema(FormCampaignConfigSchema),
  submit_form_campaign_response: schema(FormCampaignResponseSchema),
  manage_work_hub_voicemail: schema(taskCreatePayload.partial()),
  manage_work_hub_meeting_file: schema(z.object({}).strict()),
  manage_work_hub_replay_assignment: schema(replayAssignmentPayload),
  start_live_meeting: schema(LiveMeetingStartSchema),
  decide_meeting_admission: schema(z.object({ decision: z.enum(["admit", "decline"]) })),
  invite_live_meeting_members: schema(z.object({ participantUserIds: z.array(z.number().int().positive()).min(1).max(500) })),
  change_meeting_admission: schema(z.object({ admissionMode: LiveMeetingModeSchema })),
  manage_work_hub_export: schema(workHubExportCreateSchema.omit({ operationId: true, owner: true })),
  manage_work_hub_retention: { anyOf: [schema(retentionPolicyCreateSchema.omit({ operationId: true, owner: true })), schema(z.object({}).strict())] },
  manage_work_hub_legal_hold: { anyOf: [schema(legalHoldCreateSchema.omit({ operationId: true, owner: true })), schema(z.object({}).strict())] },
  manage_work_hub_crew: schema(crewNamePayload), manage_work_hub_crew_member: schema(crewMemberPayload), manage_work_hub_channel: schema(channelCreatePayload.partial()),
  manage_work_hub_form_template: { anyOf: [schema(templatePayload), schema(templateAssignmentPayload)] },
  manage_work_hub_checklist_template: { anyOf: [schema(checklistPayload), schema(templateAssignmentPayload)] },
  respond_work_hub_form: schema(formResponsePayload), respond_work_hub_checklist: schema(checklistResponsePayload),
  manage_work_hub_approval: { anyOf: [schema(approvalRequestPayload), schema(approvalDecisionPayload)] },
};

Object.assign(assistantPayloadSchemas, { manage_work_hub_shift: schema(shiftCreatePayload.partial()), manage_work_hub_meeting: schema(meetingCreatePayload.partial().extend({ expectedVersion: z.number().int().nonnegative().optional(), invited: z.boolean().optional() })), manage_work_hub_calendar_item: { anyOf: [schema(shiftCreatePayload.partial()), schema(meetingCreatePayload.partial()), schema(taskCreatePayload.partial())] } });

Object.assign(assistantPayloadSchemas, {
  manage_work_hub_meeting_type: schema(schedulingTypePayload.partial()),
  manage_work_hub_scheduling: { anyOf: [schema(z.object({ windows: z.array(schedulingWindowPayload).max(60) })), schema(z.object({ startsAt: z.iso.datetime(), note: z.string().max(2000).default("") }))] },
  manage_work_hub_subcontractor_hours: schema(z.object({ recipients: z.array(z.email()).max(50).optional() }).strict()),
  manage_work_hub_replay: { anyOf: [schema(z.object({}).strict()), schema(z.object({ playheadMs: z.number().int().nonnegative().max(MAX_REPLAY_DURATION_MS) }).strict())] },
  manage_work_hub_import: { anyOf: [schema(z.object({ source: z.string().trim().min(1).max(120), category: z.enum(["channels", "tasks", "notes"]), channelId: z.uuid().nullable().optional(), rows: z.array(transferRowSchema).min(1).max(500) })), schema(z.object({}).strict())] },
});

Object.assign(assistantPayloadSchemas, { manage_work_hub_finance: { anyOf: [schema(z.object({ id: z.uuid().optional(), customer: z.string().trim().min(1).max(200), description: z.string().trim().min(1).max(2000), amountCents: z.number().int().positive().max(1_000_000_000_000), dueDate: z.iso.date() }).strict()), schema(payment), schema(publicLink), schema(z.object({ id: z.uuid(), to: z.email() }).strict()), schema(z.object({}).strict())] } });
