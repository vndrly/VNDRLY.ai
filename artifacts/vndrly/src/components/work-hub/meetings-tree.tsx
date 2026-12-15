import { CalendarDays, Check, CircleAlert, DoorOpen, Play } from "lucide-react";
import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { WorkHubCalendarResponseObservationSchema, WorkHubCalendarResponseResultSchema } from "@workspace/api-zod";
import { useAuth } from "@/hooks/use-auth";
import { createWorkHubOperationId, workHubRequest } from "@/lib/work-hub-client";
import { CommsUnreadIcon } from "./comms-unread-icon";
import { formatCallTime } from "./calls";
import { MeetingEditControl, type EditableMeeting } from "./meeting-edit-control";
type InviteeResponse = { name: string; acknowledged?: boolean; canAcknowledge?: boolean };

export type MeetingEntry = {
  item: {
    meeting: {
      title: string;
      createdById?: number;
      agenda?: string | null;
      attendanceConfirmationRequired?: boolean;
      ownerOrgType?: string;
      ownerOrgId?: number;
    };
    occurrence: {
      id: string;
      startsAt: string;
      endsAt?: string | null;
      status?: string;
      location?: string;
      meetingType?: string;
      mandatoryAttendance?: boolean;
    };
  };
  invitees?: string[];
  inviteeResponses?: InviteeResponse[];
  attendees?: string[];
  editableParticipants?: number[];
};
export function editableMeeting({ item: { meeting, occurrence }, editableParticipants }: MeetingEntry): EditableMeeting | null {
  if (!editableParticipants || !meeting.ownerOrgId ||
    (meeting.ownerOrgType !== "vendor" && meeting.ownerOrgType !== "partner")) return null;
  return {
    id: occurrence.id,
    owner: { type: meeting.ownerOrgType, id: meeting.ownerOrgId },
    title: meeting.title,
    agenda: meeting.agenda ?? "",
    startsAt: occurrence.startsAt,
    endsAt: occurrence.endsAt,
    location: occurrence.location ?? "",
    meetingType: occurrence.meetingType ?? "",
    mandatoryAttendance: occurrence.mandatoryAttendance === true,
    requireAcknowledgement: meeting.attendanceConfirmationRequired === true,
    participantUserIds: editableParticipants,
  };
}
export function splitMeetings(rows:MeetingEntry[],now=Date.now()) {
 const past=(row:MeetingEntry)=>["ended","completed","cancelled"].includes(row.item.occurrence.status??"") || Date.parse(row.item.occurrence.endsAt || row.item.occurrence.startsAt)<now;
 const time=(row:MeetingEntry)=>Date.parse(row.item.occurrence.startsAt);
 return {upcoming:rows.filter(row=>!past(row)).sort((a,b)=>time(a)-time(b)),past:rows.filter(past).sort((a,b)=>time(b)-time(a))};
}
export function MeetingsTree({onOpen, standalone = false}: { onOpen: (id: string) => void; standalone?: boolean }) {
 const {user}=useAuth();
 const queryClient = useQueryClient();
 const listKey = ["comms-meeting-invitations", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId] as const;
 const attempts = useRef(new Map<string, { fingerprint: string; operationId: string }>());
 const list=useQuery({queryKey:listKey,enabled:!!user,
 queryFn:()=>workHubRequest<{meetings:MeetingEntry[]}>("/calendar?kind=meetings&excludeCalls=true&start=1970-01-01T00:00:00.000Z&end=2100-01-01T00:00:00.000Z"),staleTime:30000,refetchInterval:60000});
 const acknowledgement = useMutation({
   mutationFn: async (id: string) => {
     const snapshot = WorkHubCalendarResponseObservationSchema.parse(
       await workHubRequest(`/calendar-response/${encodeURIComponent(id)}/snapshot`),
     );
     const own = snapshot.responses.find(response => response.userId === user?.userId);
     if (!own || snapshot.actorUserId !== user?.userId || snapshot.snapshot.occurrenceId !== id ||
       snapshot.snapshot.status !== "scheduled") throw new Error("Invitation unavailable");
     if (own.scheduleResponseVerified && own.response === "accepted") return;
     const previous = attempts.current.get(id);
     const operationId = previous?.fingerprint === snapshot.fingerprint
       ? previous.operationId : createWorkHubOperationId();
     attempts.current.set(id, { fingerprint: snapshot.fingerprint, operationId });
     const { receipt } = WorkHubCalendarResponseResultSchema.parse(
       await workHubRequest("/calendar-response/execute", {
         method: "POST",
         body: JSON.stringify({
           operationId, occurrenceId: id, expectedFingerprint: snapshot.fingerprint, response: "accepted",
         }),
       }),
     );
     if (!receipt || receipt.operationId !== operationId || receipt.occurrenceId !== id ||
       receipt.actorUserId !== user?.userId || receipt.scheduleFingerprint !== snapshot.fingerprint ||
       receipt.response !== "accepted") throw new Error("Acknowledgement was not confirmed");
   },
   onSuccess: (_, id) => {
     attempts.current.delete(id);
     queryClient.setQueryData<{ meetings: MeetingEntry[] }>(listKey, current => current && ({
       meetings: current.meetings.map(entry => entry.item.occurrence.id === id ? {
         ...entry,
         inviteeResponses: entry.inviteeResponses?.map(invitee => invitee.canAcknowledge
           ? { ...invitee, acknowledged: true } : invitee),
       } : entry),
     }));
     void queryClient.invalidateQueries({ queryKey: listKey });
   },
 });
 const groups=splitMeetings(list.data?.meetings??[]);
  const content = (
    <>
      {list.isError ? (
        <p role="alert">Could not load meetings. <button onClick={() => void list.refetch()}>Retry</button></p>
      ) : list.isPending ? (
        <p data-communications-notice className="hub-meeting-overview-empty">Loading meetings…</p>
      ) : (["upcoming", "past"] as const).map(group => {
        const upcoming = group === "upcoming";
        const status = upcoming ? "Upcoming" : "Past";
        return (
          <section key={group} aria-label={status}>
            {groups[group].length ? groups[group].map(entry => {
              const { item: { meeting, occurrence }, invitees, inviteeResponses, attendees } = entry;
              const acknowledgementRequired = occurrence.mandatoryAttendance || meeting.attendanceConfirmationRequired;
              const people: InviteeResponse[] = upcoming && inviteeResponses
                ? inviteeResponses
                : ((upcoming ? invitees : attendees) ?? []).map(name => ({ name }));
              const edit = upcoming ? editableMeeting(entry) : null;
              const action = upcoming && user?.userId != null && meeting.createdById === user.userId ? "Begin" : "Open";
              const ActionIcon = action === "Begin" ? Play : DoorOpen;
              return (
                <details key={occurrence.id} className="hub-meeting-overview-entry">
                  <summary className="hub-meeting-overview-row" data-upcoming={upcoming}>
                    <span>{status}</span>
                    <span className="hub-meeting-overview-details">
                      {occurrence.mandatoryAttendance && (
                        <span className="hub-meeting-mandatory-icon" role="img" aria-label="Mandatory attendance" title="Mandatory attendance">
                          <CircleAlert aria-hidden="true" />
                        </span>
                      )}
                      {meeting.title}
                    </span>
                    <time className="hub-meeting-overview-time" dateTime={occurrence.startsAt}>
                      {formatCallTime(occurrence.startsAt)}
                    </time>
                  </summary>
                  <div className="hub-meeting-overview-roster">
                    <div className="hub-meeting-overview-roster-content">
                      {acknowledgementRequired && (
                        <p className="hub-meeting-attendee">
                          <span className="hub-meeting-attendee-check" data-acknowledged="true" aria-hidden="true">
                            <Check />
                          </span>
                          Acknowledgement required
                        </p>
                      )}
                      {occurrence.meetingType && <p>Meeting type · {occurrence.meetingType}</p>}
                      {occurrence.location && <p>Location · {occurrence.location}</p>}
                      {people.length ? (
                        <ul aria-label="Attendees">
                          {people.map(({ name, acknowledged, canAcknowledge }, index) => {
                            const response = acknowledged ? "Attendance confirmed" : "Not yet acknowledged";
                            return (
                              <li className="hub-meeting-attendee" key={index}>
                                {acknowledgementRequired && canAcknowledge && !acknowledged ? (
                                  <button type="button" className="hub-meeting-attendee-check hub-meeting-acknowledge-button"
                                    aria-label={`Acknowledge attendance for ${name}`} title="Acknowledge attendance"
                                    disabled={acknowledgement.isPending} onClick={() => acknowledgement.mutate(occurrence.id)}>
                                    <Check aria-hidden="true" />
                                  </button>
                                ) : acknowledgementRequired && acknowledged !== undefined && (
                                  <span className="hub-meeting-attendee-check" data-acknowledged={acknowledged}
                                    role="img" aria-label={response} title={response}>
                                    <Check aria-hidden="true" />
                                  </span>
                                )}
                                {name}
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p>{upcoming ? "No invitees" : "No attendees recorded"}</p>
                      )}
                    </div>
                    <div className="hub-meeting-overview-actions">
                      <button type="button" className="hub-call-log-action" title={`${action} meeting`}
                        onClick={() => onOpen(occurrence.id)} aria-label={`${action} meeting: ${meeting.title}`}>
                        <ActionIcon aria-hidden="true" />
                      </button>
                      {edit && <MeetingEditControl iconOnly identity={`${user?.userId}:${user?.activeMembershipId}:${edit.owner.type}:${edit.owner.id}`} meeting={edit} />}
                    </div>
                  </div>
                </details>
              );
            }) : (
              <div className="hub-meeting-overview-row" data-upcoming={upcoming}>
                <span>{status}</span>
                <span className="hub-meeting-overview-details hub-meeting-overview-empty">
                  {upcoming ? "No upcoming meetings" : "No past meetings"}
                </span>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
  if (standalone) return <section aria-label="Meeting history" className="hub-meeting-toolbar-history">{content}</section>;
  return (
    <details className="hub-conversation-category">
      <summary>
        <CommsUnreadIcon label="meetings"><CalendarDays aria-hidden="true" /></CommsUnreadIcon>
        Meetings
        <span aria-label="Total invited meetings">{list.isPending ? "…" : list.data?.meetings?.length ?? 0}</span>
      </summary>
      {content}
    </details>
  );
}
