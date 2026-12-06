import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { workHubRequest } from "@/lib/work-hub-client";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { WorkHubMiniCardButton } from "./chrome";
import type { DirectoryPerson } from "./collaboration";

export function AddPersonButton({ callId, exclude }: { callId: string; exclude: number[] }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const people = useQuery<DirectoryPerson[]>({
    queryKey: ["work-hub", "call-people-invite"],
    queryFn: () => workHubRequest("/people?directory=calls"),
    enabled: open,
  });
  const invite = useMutation({
    mutationFn: (recipientUserId: number) => workHubRequest(`/calls/${callId}/invite`, {
      method: "POST",
      body: JSON.stringify({ recipientUserId }),
    }),
    onSuccess: () => {
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["work-hub", "calls"] });
    },
  });
  const choices = (people.data ?? []).filter(person => !exclude.includes(person.id));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <WorkHubMiniCardButton disabled={invite.isPending}>Add</WorkHubMiniCardButton>
      </PopoverTrigger>
      <PopoverContent align="end" className="hub-form-popover w-64 space-y-2 p-2">
        <p className="text-sm font-medium">Add to this call</p>
        {people.isLoading && <p className="text-sm text-muted-foreground">Loading contacts…</p>}
        <ul className="max-h-52 space-y-1 overflow-y-auto">
          {choices.map(person => (
            <li key={person.id}>
              <button type="button" className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-white/10" disabled={invite.isPending}
                onClick={() => invite.mutate(person.id)}>
                {person.displayName}
              </button>
            </li>
          ))}
        </ul>
        {!people.isLoading && !choices.length && <p className="text-sm text-muted-foreground">No one else to add.</p>}
        {invite.error && <p role="alert" className="text-sm text-destructive">{invite.error.message}</p>}
      </PopoverContent>
    </Popover>
  );
}

export function CallPartyButtons({
  joined, connecting, held, videoOn, onHold, onVideo, onEnd, callId, exclude, extra,
}: {
  joined?: boolean;
  connecting?: boolean;
  held?: boolean;
  videoOn?: boolean;
  onHold: () => void;
  onVideo: () => void;
  onEnd: () => void;
  callId: string;
  exclude: number[];
  extra?: ReactNode;
}) {
  const ready = Boolean(joined) && !connecting;
  return (
    <>
      <WorkHubMiniCardButton aria-pressed={held} disabled={!ready} onClick={onHold}>{held ? "Resume" : "Hold"}</WorkHubMiniCardButton>
      <WorkHubMiniCardButton aria-pressed={videoOn} disabled={!ready} onClick={onVideo}>{videoOn ? "Stop video" : "Video"}</WorkHubMiniCardButton>
      <AddPersonButton callId={callId} exclude={exclude} />
      {extra}
      <WorkHubMiniCardButton onClick={onEnd}>End call</WorkHubMiniCardButton>
    </>
  );
}
