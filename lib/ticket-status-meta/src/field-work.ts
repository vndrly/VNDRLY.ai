/** Shared queue classification, never a substitute for server action eligibility. */
export type FieldWorkTicket = {
  id: number;
  status: string;
  lifecycleState?: string | null;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  siteName?: string | null;
  partnerName?: string | null;
  workTypeName?: string | null;
  fieldEmployeeFirstName?: string | null;
  fieldEmployeeLastName?: string | null;
};
export const FIELD_WORK_QUEUES = ["working", "assigned", "attention", "review", "history"] as const;
export type FieldWorkQueue = typeof FIELD_WORK_QUEUES[number];
export function fieldWorkQueue(ticket: FieldWorkTicket): FieldWorkQueue {
  if (["kicked_back", "denied"].includes(ticket.status)) return "attention";
  if (["pending_review", "submitted"].includes(ticket.status)) return "review";
  if (["approved", "awaiting_payment", "funds_dispersed", "completed", "cancelled"].includes(ticket.status)) return "history";
  if (ticket.status === "in_progress") return "working";
  if (["initiated", "awaiting_acceptance", "draft"].includes(ticket.status)) return "assigned";
  return "attention";
}
export function filterFieldWork<T extends FieldWorkTicket>(tickets: readonly T[], queue: FieldWorkQueue, search = ""): T[] {
  const term = search.trim().toLocaleLowerCase();
  return tickets.filter(ticket => fieldWorkQueue(ticket) === queue && (!term || [ticket.id, ticket.siteName,
    ticket.partnerName, ticket.workTypeName, ticket.fieldEmployeeFirstName, ticket.fieldEmployeeLastName]
    .join(" ").toLocaleLowerCase().includes(term)));
}
