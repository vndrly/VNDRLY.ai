/** Ticket task service contracts shared by the web and native forms. */
export type TaskTicketSelection = { ticketId: number; serviceIds: number[] };
export type TicketService = { id: number; code: string | null; name: string; description: string | null };
