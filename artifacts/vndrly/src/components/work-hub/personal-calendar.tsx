import { useQueries } from "@tanstack/react-query";
import { connectorRequest, useAccounts, useConnectorScope } from "./connector-client";
import { EmailConnectionWizard } from "./email-connection-wizard";

type Event = { id: string; title: string; startsAt: string; endsAt?: string; allDay: boolean; kind: "Meeting"; locationName?: string };
export function usePersonalCalendar(start: string, end: string, enabled: boolean) {
  const scope = useConnectorScope();
  const accounts = useAccounts(enabled);
  const mailAccounts = accounts.data?.accounts.filter(a => ["outlook", "gmail"].includes(a.provider) && a.status === "connected") ?? [];
  const calendars = useQueries({ queries: mailAccounts.map(account => ({
    queryKey: ["personal-calendar", scope, account.id, start, end], enabled,
    queryFn: ({ signal }: { signal: AbortSignal }) => connectorRequest<{ events: Event[] }>(`/accounts/${account.id}/calendar?${new URLSearchParams({ start, end })}`, undefined, signal),
    retry: false, staleTime: 60000,
  })) });
  const items = calendars.flatMap((calendar, index) => (calendar.data?.events ?? []).map(event => ({ ...event, id: `${mailAccounts[index].id}:${event.id}`, employeeName: mailAccounts[index].label })));
  const unavailable = accounts.isError || calendars.some(c => c.isError);
  const loading = accounts.isPending || calendars.some(c => c.isPending);
  const notice = <div className="hub-personal-calendar-status" style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", padding: "8px 12px" }}>
    <EmailConnectionWizard mini />
  </div>;
  return { items, loading, unavailable, notice };
}
