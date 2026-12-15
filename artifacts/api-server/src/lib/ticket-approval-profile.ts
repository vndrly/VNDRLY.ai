import { z } from "zod";
export const ticketApprovalDefinitionSchema = z.object({ mode: z.enum(["ordered", "parallel"]), stages: z.array(z.object({
  key: z.string().trim().min(1).max(80), label: z.string().trim().min(1).max(200), approverUserId: z.number().int().positive(), stampText: z.string().trim().max(500).optional(),
}).strict()).min(1).max(50) }).strict().superRefine((value, context) => {
  if (new Set(value.stages.map(stage => stage.key)).size !== value.stages.length) context.addIssue({ code: "custom", path: ["stages"], message: "Approval role keys must be unique" });
});
export const ticketApprovalRoutesSchema = z.object({ vendor: ticketApprovalDefinitionSchema.optional(), partner: ticketApprovalDefinitionSchema.optional() }).strict();
