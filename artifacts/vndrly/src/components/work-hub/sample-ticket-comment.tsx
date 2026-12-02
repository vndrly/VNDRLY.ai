import ContentPaneBackLink from "@/components/content-pane-back-link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const sampleCommentTicket = {
  slug: "demo-h2s-014",
  number: "DEMO-H2S-014",
  afe: "DEMO-AFE-204",
  title: "H2S service ticket",
  site: "Mesa Field, Pad 12",
  author: "Jordan Reyes, Site supervisor",
  comment: "The shift log is attached. Please confirm the monitoring hours before billing.",
};

export function SampleTicketCommentPage() {
  const ticket = sampleCommentTicket;
  return (
    <div className="current-theme-page current-theme-legacy">
      <ContentPaneBackLink href="/work-hub/chat" />
      <h1>Ticket Tracking</h1>
      <Card>
        <CardHeader>
          <CardTitle>Sample ticket {ticket.number} · {ticket.title}</CardTitle>
        </CardHeader>
        <CardContent>
          <p>AFE {ticket.afe}</p>
          <p>{ticket.site}</p>
          <section aria-labelledby="sample-ticket-comment-heading">
            <h2 id="sample-ticket-comment-heading">Ticket comment</h2>
            <p>{ticket.author}</p>
            <p>{ticket.comment}</p>
          </section>
        </CardContent>
      </Card>
    </div>
  );
}
