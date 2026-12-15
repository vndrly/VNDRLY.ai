import { z } from "zod/v4";

export const taskTicketPlanPayload = z.object({
  ticketId: z.number().int().positive().max(2147483647),
  serviceIds: z.array(z.number().int().positive()).min(1).max(100).refine(ids => new Set(ids).size === ids.length, "Select each service once"),
});
export const taskWorkContributionPayload = z.object({
  serviceId: z.number().int().positive(),
  workedOn: z.iso.date(),
  minutesWorked: z.number().int().min(0).max(1440),
  quantity: z.number().positive().max(1000000).optional(),
  notes: z.string().trim().min(1).max(4000),
});
