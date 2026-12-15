import { BellRing, CalendarDays, Hash, Layers, Mail, MessageSquare, PhoneCall } from "lucide-react";
import { WorkHubPageHeading, WorkHubSurface } from "@/components/work-hub/chrome";
import "@/components/work-hub/collaboration.css";

const overviewRows = [
  ["Channels", Hash],
  ["Chats", MessageSquare],
  ["Calls", PhoneCall],
  ["Meetings", CalendarDays],
  ["Notifications", BellRing],
  ["Emails", Mail],
] as const;

export default function CommunicationsStartup({ readPolls = true }: { readPolls?: boolean }) {
  return <WorkHubSurface><section className="hub-chat-page w-full space-y-4 p-4">
    <WorkHubPageHeading module="chat" title="Communications" compact />
    <section aria-label="Communications panel" data-work-hub-card className="rounded-xl border-2 p-3">
      <div className="mb-3 flex items-center gap-2" aria-label="Conversation controls drawer" role="toolbar">
        <Layers size={20} color="var(--brand-primary)" aria-hidden="true" />

      </div>
        <ul className="hub-startup-communications-list" aria-label="Communications overview">
          {overviewRows.map(([label, Icon]) => (
            <li key={label}><Icon size={18} aria-hidden="true" />{label}</li>
          ))}
        </ul>

    </section>
  </section></WorkHubSurface>;
}
