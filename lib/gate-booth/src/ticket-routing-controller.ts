import {
  emptyTicketRouting,
  TICKET_ROUTING_FIELDS,
  TICKET_ROUTING_STAGES,
  ticketRoutingProblems,
  type TicketRoutingDocument,
  type TicketRoutingStage,
} from "./ticket-routing";
function routingDocument(value: unknown): value is TicketRoutingDocument {
  if (!value || typeof value !== "object") return false;
  const d = value as TicketRoutingDocument;
  return Number.isInteger(d.version) && TICKET_ROUTING_STAGES.includes(d.stage)
    && !!d.fields && TICKET_ROUTING_FIELDS.every(field => typeof d.fields[field.key] === "string")
    && !!d.profile && Number.isInteger(d.profile.version) && Array.isArray(d.profile.requiredFields)
    && Array.isArray(d.allocations) && Array.isArray(d.events);
}
function routingView(value: unknown): value is TicketRoutingView {
  if (!value || typeof value !== "object") return false;
  const v = value as TicketRoutingView;
  return routingDocument(v.document) && Array.isArray(v.catalog) && Array.isArray(v.lineItems)
    && Array.isArray(v.invoices) && Array.isArray(v.problems) && Number.isFinite(v.totalCents);
}
export type TicketRoutingCatalogItem = NonNullable<
  TicketRoutingDocument["serviceBinding"]
> & { name: string; description: string | null };
export type TicketRoutingView = {
  ticketId: number;
  partnerId: number;
  vendorId?: number;
  partnerName: string;
  siteName: string;
  taxJurisdiction: string | null;
  document: TicketRoutingDocument;
  catalog: TicketRoutingCatalogItem[];
  lineItems: { id: number; description: string }[];
  totalCents: number;
  invoiceTotalCents: number | null;
  invoices: { id: number; invoice_number: string; status: string }[];
  problems: string[];
  canSavePartnerDefaults?: boolean;
  codingEditable?: boolean;
  partnerProfileVersion?: number | null;
};
type Command = {
  path: string;
  method: "PUT" | "POST";
  body: Record<string, unknown>;
};
export function createTicketRoutingController(
  ticketId: number,
  request: <T>(
    path: string,
    init?: { method: string; body: string },
  ) => Promise<T>,
  uuid: () => string,
) {
  let state: {
    view: TicketRoutingView | null;
    draft: TicketRoutingDocument;
    busy: boolean;
    error: string | null;
    message: string | null;
    pending: Command | null;
  } = {
    view: null,
    draft: emptyTicketRouting(),
    busy: false,
    error: null,
    message: null,
    pending: null,
  };
  let disposed = false,
    sequence = 0;
  const listeners = new Set<() => void>();
  const emit = (next: Partial<typeof state>) => {
    if (disposed) return;
    state = { ...state, ...next };
    listeners.forEach((f) => f());
  };
  const invoke = async (command: Command) => {
    if (state.busy || disposed) return;
    const generation = sequence;
    emit({ busy: true, pending: command, error: null, message: null });
    try {
      const result = await request<
        | TicketRoutingDocument
        | { document: TicketRoutingDocument; message: string }
      >(command.path, {
        method: command.method,
        body: JSON.stringify(command.body),
      });
      const document = result && typeof result === "object" && "document" in result ? result.document : result;
      if (!routingDocument(document)) throw new Error("The saved routing result could not be confirmed. Retry the existing request.");
      if (disposed || generation !== sequence) return;
      const view = state.view
        ? {
            ...state.view,
            document,
            ...(document.taxJurisdictionSnapshot ? { taxJurisdiction: document.taxJurisdictionSnapshot.label } : {}),
            ...(command.body.saveAsPartnerDefault
              ? { partnerProfileVersion: document.profile.version }
              : {}),
            problems: ticketRoutingProblems(
              document,
              state.view.totalCents,
              state.view.lineItems.map((l) => l.id),
              document.events.some(
                (e) => e.stage === "field_review" && !!e.reference,
              ),
              document.taxJurisdictionSnapshot ? document.taxJurisdictionSnapshot.label : state.view.taxJurisdiction,
            ),
          }
        : null;
      emit({
        draft: document,
        view,
        pending: null,
        message: "document" in result ? result.message : null,
      });
    } catch (cause) {
      if (disposed || generation !== sequence) return;
      const status = (cause as { status?: number }).status;
      emit({
        error:
          cause instanceof Error
            ? cause.message
            : "The saved result could not be confirmed.",
        pending:
          (status && status >= 400 && status < 500) ||
          (cause as { code?: string }).code ===
            "ticket_routing.email_unavailable"
            ? null
            : command,
      });
    } finally {
      if (generation === sequence) emit({ busy: false });
    }
  };
  return {
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    getSnapshot: () => state,
    async load() {
      // React StrictMode replays effect setup after cleanup on the same controller.
      if (disposed) {
        disposed = false;
        state = { ...state, busy: false };
      }
      if (state.busy || state.pending) return;
      const generation = ++sequence;
      emit({ busy: true, error: null });
      try {
        const view = await request<TicketRoutingView>(
          `/api/tickets/${ticketId}/routing`,
        );
        if (!routingView(view)) throw new Error("Ticket routing is unavailable. Please reload to try again.");
        if (generation === sequence) emit({ view, draft: view.document });
      } catch (cause) {
        if (generation === sequence)
          emit({
            error:
              cause instanceof Error
                ? cause.message
                : "Ticket routing could not be loaded.",
          });
      } finally {
        if (generation === sequence) emit({ busy: false });
      }
    },
    change(update: (doc: TicketRoutingDocument) => TicketRoutingDocument) {
      if (!state.busy && !state.pending) emit({ draft: update(state.draft) });
    },
    save(saveAsPartnerDefault = false) {
      if (!state.view || state.busy || state.pending) return Promise.resolve();
      const d = state.draft;
      return invoke({
        path: `/api/tickets/${ticketId}/routing`,
        method: "PUT",
        body: {
          operationId: uuid(),
          expectedVersion: d.version,
          fields: d.fields,
          profile: d.profile,
          allocations: d.allocations,
          serviceBinding: d.serviceBinding ?? null,
          ...(saveAsPartnerDefault
            ? {
                saveAsPartnerDefault: true,
                expectedPartnerProfileVersion:
                  state.view.partnerProfileVersion ?? null,
              }
            : {}),
        },
      });
    },
    emailSummary() {
      if (!state.view || state.busy || state.pending) return Promise.resolve();
      if (JSON.stringify(state.draft) !== JSON.stringify(state.view.document)) {
        emit({ error: "Save routing changes before emailing the summary." });
        return Promise.resolve();
      }
      return invoke({
        path: `/api/tickets/${ticketId}/routing/email-summary`,
        method: "POST",
        body: { operationId: uuid(), expectedVersion: state.draft.version },
      });
    },
    event(
      stage: TicketRoutingStage,
      reference: string,
      note: string,
      amountCents: number | null,
    ) {
      if (!state.view || state.busy || state.pending) return Promise.resolve();
      if (JSON.stringify(state.draft) !== JSON.stringify(state.view.document)) {
        emit({
          error: "Save the routing changes before recording a workflow action.",
        });
        return Promise.resolve();
      }
      return invoke({
        path: `/api/tickets/${ticketId}/routing/events`,
        method: "POST",
        body: {
          operationId: uuid(),
          expectedVersion: state.draft.version,
          stage,
          reference,
          note,
          amountCents,
        },
      });
    },
    retry() {
      return state.pending ? invoke(state.pending) : Promise.resolve();
    },
    dispose() {
      disposed = true;
      sequence++;
      listeners.clear();
    },
  };
}
