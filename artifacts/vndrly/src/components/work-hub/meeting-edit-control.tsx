import { useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AppModalHeader } from "@/components/app-modal-header";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { commandEnvelope, workHubRequest, type WorkHubOwner } from "@/lib/work-hub-client";
import { BrandedInput, WORK_HUB_BRANDED_FIELD_CLASS, WorkHubMiniCardButton } from "./chrome";
import { MeetingDateTimeRange } from "./meeting-date-time-field";
import { MeetingParticipants } from "./meeting-participants";
import { MeetingRequirements } from "./meeting-requirements";

export type EditableMeeting = {
  id: string;
  owner: WorkHubOwner;
  title: string;
  agenda: string;
  startsAt: string;
  endsAt?: string | null;
  location: string;
  meetingType: string;
  mandatoryAttendance: boolean;
  requireAcknowledgement: boolean;
  participantUserIds: number[];
};

function localDateTime(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function MeetingEditControl({ meeting, identity, iconOnly = false }: {
  meeting: EditableMeeting;
  identity: string;
  iconOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {iconOnly
          ? <button type="button" className="hub-call-log-action" title="Edit meeting" aria-label="Edit meeting"><Pencil aria-hidden="true" /></button>
          : <WorkHubMiniCardButton>Edit meeting</WorkHubMiniCardButton>}
      </PopoverTrigger>
      <PopoverContent className="hub-meeting-flyout" align="end" collisionPadding={12}>
        <MeetingEditForm meeting={meeting} identity={identity} onClose={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

function MeetingEditForm({ meeting, identity, onClose }: { meeting: EditableMeeting; identity: string; onClose: () => void }) {
  const qc = useQueryClient();
  const original = useRef(meeting).current;
  const [title, setTitle] = useState(meeting.title);
  const [agenda, setAgenda] = useState(meeting.agenda);
  const [starts, setStarts] = useState(localDateTime(meeting.startsAt));
  const [ends, setEnds] = useState(localDateTime(meeting.endsAt));
  const [location, setLocation] = useState(meeting.location);
  const [meetingType, setMeetingType] = useState(meeting.meetingType);
  const [requirementsEnabled, setRequirementsEnabled] = useState(meeting.mandatoryAttendance || meeting.requireAcknowledgement);
  const [participants, setParticipants] = useState(meeting.participantUserIds);
  const [ready, setReady] = useState(false);
  const change = useMutation({
    mutationFn: (payload: Record<string, unknown>) => workHubRequest(`/meetings/${meeting.id}`, {
      method: "PATCH",
      body: JSON.stringify(commandEnvelope(meeting.owner, payload)),
    }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["comms-meeting-invitations"] }),
        qc.invalidateQueries({ queryKey: ["work-hub", "meetings"] }),
        qc.invalidateQueries({ queryKey: ["work-hub", "meeting-catch-up", meeting.id] }),
      ]);
      onClose();
    },
  });
  const validTime = starts && (!ends || ends > starts);
  return (
    <section className="hub-meeting-form" aria-label="Edit meeting">
      <AppModalHeader compact className="hub-meeting-titlebar" settings={
        <MeetingRequirements checked={requirementsEnabled} onChange={setRequirementsEnabled} />
      }><h3>Edit meeting</h3></AppModalHeader>
      <form className="hub-meeting-form" onSubmit={event => {
        event.preventDefault();
        if (!ready || !title.trim() || !validTime || change.isPending) return;
        const participantsChanged = participants.length !== original.participantUserIds.length ||
          participants.some(id => !original.participantUserIds.includes(id));
        change.mutate({
          action: "update",
          ...(title !== original.title && { title }),
          ...(agenda !== original.agenda && { agenda }),
          ...(location !== original.location && { location }),
          ...(meetingType !== original.meetingType && { meetingType }),
          ...(requirementsEnabled !== (original.mandatoryAttendance || original.requireAcknowledgement) && {
            mandatoryAttendance: requirementsEnabled,
            attendanceConfirmationRequired: requirementsEnabled,
          }),
          ...(starts !== localDateTime(original.startsAt) && { startsAt: new Date(starts).toISOString() }),
          ...(ends !== localDateTime(original.endsAt) && { endsAt: ends ? new Date(ends).toISOString() : null }),
          ...(participantsChanged && { participantUserIds: participants }),
        });
      }}>
        <label><span>Title</span><BrandedInput value={title} maxLength={200} required onChange={event => setTitle(event.target.value)} /></label>
        <label><span>Meeting type</span><BrandedInput value={meetingType} maxLength={120} onChange={event => setMeetingType(event.target.value)} /></label>
        <label><span>Location</span><BrandedInput value={location} maxLength={200} onChange={event => setLocation(event.target.value)} /></label>
        <fieldset className="hub-meeting-agenda">
          <legend>Agenda</legend>
          <textarea aria-label="Agenda" className={WORK_HUB_BRANDED_FIELD_CLASS} rows={5}
            maxLength={50_000} value={agenda} onChange={event => setAgenda(event.target.value)} />
        </fieldset>
        <MeetingDateTimeRange startsAt={starts} endsAt={ends} onStartChange={setStarts} onEndChange={setEnds} />
        <MeetingParticipants identity={identity} selected={participants} onChange={setParticipants} onReady={setReady} />
        {change.isError && <p role="alert">{change.error.message}</p>}
        <div className="hub-meeting-actions">
          <WorkHubMiniCardButton type="submit" disabled={!ready || !title.trim() || !validTime || change.isPending}>Save changes</WorkHubMiniCardButton>
          <WorkHubMiniCardButton type="button" disabled={change.isPending} onClick={() => change.mutate({ action: "cancel" })}>Cancel meeting</WorkHubMiniCardButton>
          <WorkHubMiniCardButton type="button" onClick={onClose}>Close</WorkHubMiniCardButton>
        </div>
      </form>
    </section>
  );
}
