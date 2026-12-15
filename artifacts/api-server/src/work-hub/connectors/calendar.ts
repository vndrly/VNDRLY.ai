import { ConnectorError, graph, json, type Provider } from "./providers";

export type PersonalCalendarEvent = { id: string; title: string; startsAt: string; endsAt?: string; allDay: boolean; kind: "Meeting"; locationName?: string };
/** Read the account's default calendar only; never copy personal events into company records. */
export async function calendarEvents(provider: Provider, token: string, start: string, end: string) {
  if (provider !== "gmail" && provider !== "outlook") throw new ConnectorError("calendar_provider_unsupported", 400);
  const events: PersonalCalendarEvent[] = [];
  let cursor: string | undefined;
  do {
    if (provider === "outlook") {
      const query = new URLSearchParams({ startDateTime: start, endDateTime: end, "$top": "250", "$select": "id,subject,start,end,isAllDay,isCancelled,location", "$orderby": "start/dateTime" });
      // Follow only Microsoft's calendarView pagination, never a provider-supplied arbitrary host.
      let path = `/me/calendarView?${query}`;
      if (cursor) {
        const next = new URL(cursor);
        if (next.origin !== "https://graph.microsoft.com" || !next.pathname.startsWith("/v1.0/")) throw new ConnectorError("invalid_calendar_cursor");
        path = next.pathname.slice("/v1.0".length) + next.search;
      }
      const page = await graph(token, path);
      for (const event of page.value ?? []) {
        if (event.isCancelled || !event.start?.dateTime) continue;
        // Graph calendarView defaults to UTC. Preserve offsets when present.
        const utc = (date: string) => /(?:Z|[+-]\d{2}:\d{2})$/i.test(date) ? date : `${date}Z`;
        events.push({ id: event.id, title: event.subject || "Untitled event", startsAt: event.isAllDay ? event.start.dateTime.slice(0, 10) : utc(event.start.dateTime), endsAt: event.end?.dateTime ? (event.isAllDay ? event.end.dateTime.slice(0, 10) : utc(event.end.dateTime)) : undefined, allDay: !!event.isAllDay, kind: "Meeting", locationName: event.location?.displayName });
      }
      cursor = page["@odata.nextLink"];
    } else {
      const query = new URLSearchParams({ timeMin: start, timeMax: end, singleEvents: "true", orderBy: "startTime", maxResults: "250" });
      if (cursor) query.set("pageToken", cursor);
      const page = await json(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${query}`, { headers: { Authorization: `Bearer ${token}` } });
      for (const event of page.items ?? []) {
        if (event.status === "cancelled" || !event.start) continue;
        events.push({ id: event.id, title: event.summary || "Untitled event", startsAt: event.start.dateTime ?? event.start.date, endsAt: event.end?.dateTime ?? event.end?.date, allDay: !!event.start.date, kind: "Meeting", locationName: event.location });
      }
      cursor = page.nextPageToken;
    }
    if (events.length > 10000) throw new ConnectorError("calendar_range_too_large", 400);
  } while (cursor);
  return { events };
}
