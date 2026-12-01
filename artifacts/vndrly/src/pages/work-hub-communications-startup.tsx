import { BellRing, CalendarDays, CheckSquare, Hash, Layers, Mail, MessageSquare, PhoneCall } from "lucide-react";
import { Link, useSearch } from "wouter";
import { useState } from "react";
import { WorkHubPageHeading, WorkHubSurface } from "@/components/work-hub/chrome";
import { usePollCampaigns } from "@/components/work-hub/use-poll-campaigns";
import { SavedPollsCard } from "@/components/work-hub/saved-polls-card";
import "@/components/work-hub/collaboration.css";

const overviewRows = [
  ["Polls", CheckSquare],
  ["Channels", Hash],
  ["Chats", MessageSquare],
  ["Calls", PhoneCall],
  ["Meetings", CalendarDays],
  ["Notifications", BellRing],
  ["Emails", Mail],
] as const;

export default function CommunicationsStartup({ readPolls = true }: { readPolls?: boolean }) {
  const showingPolls = new URLSearchParams(useSearch()).get("view") === "polls";
  const { polls } = usePollCampaigns(readPolls);
  const [filter, setFilter] = useState("");
  const displayed = readPolls ? polls?.filter(poll => poll.title.toLowerCase().includes(filter.toLowerCase())) : undefined;

  return <WorkHubSurface><section className="hub-chat-page w-full space-y-4 p-4">
    <WorkHubPageHeading module="chat" title="Communications" compact />
    <section aria-label="Communications panel" data-work-hub-card className="rounded-xl border-2 p-3">
      <div className="mb-3 flex items-center gap-2" aria-label="Conversation controls drawer" role="toolbar">
        <Layers size={20} color="var(--brand-primary)" aria-hidden="true" />
        <Link href="/work-hub/chat?view=polls" replace aria-label="Polls" className="hub-conversation-tool">
          <CheckSquare size={20} color="var(--brand-primary)" aria-hidden="true" />
        </Link>
      </div>
      {showingPolls ? <section aria-label="Polls panel" className="hub-saved-polls">
        <SavedPollsCard polls={displayed ?? []} search={filter} onSearch={setFilter} />
      </section> : (
        <ul className="hub-startup-communications-list" aria-label="Communications overview">
          {overviewRows.map(([label, Icon]) => (
            <li key={label}><Icon size={18} aria-hidden="true" />{label}</li>
          ))}
        </ul>
      )}
    </section>
  </section></WorkHubSurface>;
}
