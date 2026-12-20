import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { commandEnvelope, workHubRequest, type WorkHubOwner } from "@/lib/work-hub-client";
import { ProfileActionButton } from "@/components/gate-profile-chrome";
import { ModalDismissButton } from "@/components/modal-dismiss-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { BrandedSelect } from "./chrome";
import type { WorkCrew } from "./work-crews";
import { useAuth } from "@/hooks/use-auth";
type Row=Record<string,any>;
function Notice({error}:{error:unknown}) { return error ? <p role="alert">{error instanceof Error?error.message:String(error)}</p> : null; }
export function CrewAnnouncements({owner,crews,onCancel,companyQuery=""}:{owner:WorkHubOwner;crews:WorkCrew[];onCancel:()=>void;companyQuery?:string}) {
  const qc = useQueryClient();
  const {user}=useAuth();
  const crewQuery = {data:{crews}};
  const {data,error} = useQuery<Record<string, any>>({queryKey:["work-hub","admin",owner.type,owner.id,user?.userId,user?.activeMembershipId],queryFn:()=>workHubRequest("/admin"),retry:false});
  const [announcement, setAnnouncement] = useState({
    title: "",
    body: "",
    crewId: "",
    acknowledgementRequired: true,
    urgency: "normal",
  });
  const publish = useMutation({
    mutationFn: () =>
      workHubRequest(`/work-crews/${announcement.crewId}/announcements${companyQuery}`, {
        method: "POST",
        body: JSON.stringify(
          commandEnvelope(owner!, {
            title: announcement.title,
            body: announcement.body,
            urgency: announcement.urgency,
            acknowledgementRequired: announcement.acknowledgementRequired,
          }),
        ),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["work-hub", "admin"] }),
  });
  const acknowledge = useMutation({
    mutationFn: (id: string) =>
      workHubRequest(`/announcements/${id}/acknowledge`, {
        method: "POST",
        body: "{}",
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["work-hub", "admin"] }),
  });
  return <div className="grid gap-3">
          <form
            className="crew-dialog-form"
            onSubmit={(e) => {
              e.preventDefault();
              publish.mutate();
            }}
          >
            <label className="crew-dialog-field">Announcement title
              <Input
                value={announcement.title}
                onChange={(e) => setAnnouncement({ ...announcement, title: e.target.value })}
                placeholder="Announcement title"
                required
              />
            </label>
            <label className="crew-dialog-field">Announcement body
              <Textarea
                value={announcement.body}
                onChange={(e) => setAnnouncement({ ...announcement, body: e.target.value })}
                placeholder="Operational announcement"
                required
              />
            </label>
            <label className="crew-dialog-field">Crew
              <BrandedSelect aria-label="Announcement crew" style={{colorScheme:"dark"}} value={announcement.crewId} onChange={event=>setAnnouncement({...announcement,crewId:event.target.value})} required>
                <option value="">Choose a work crew</option>
                {(crewQuery.data?.crews??[]).filter(crew=>!crew.expired).map(crew=><option key={crew.id} value={crew.id}>{crew.name}</option>)}
              </BrandedSelect>
            </label>
            <label className="crew-dialog-field">Announcement priority
              <BrandedSelect aria-label="Announcement priority" style={{colorScheme:"dark"}} value={announcement.urgency} onChange={(e) => setAnnouncement({ ...announcement, urgency: e.target.value })}><option value="normal">Normal</option><option value="urgent">Urgent — notify recipients</option></BrandedSelect>
            </label>
            <footer className="crew-announcement-footer">
              <label className="crew-dialog-check">
                <input
                  type="checkbox"
                  checked={announcement.acknowledgementRequired}
                  onChange={(e) =>
                    setAnnouncement({
                      ...announcement,
                      acknowledgementRequired: e.target.checked,
                    })
                  }
                />
                Require acknowledgement
              </label>
              <div className="crew-dialog-actions">
                <ProfileActionButton type="submit" color="brand" disabled={!owner || !announcement.crewId || publish.isPending}>
                  Send announcement
                </ProfileActionButton>
                <ModalDismissButton onClick={onCancel} />
              </div>
            </footer>
          </form>
          <Notice error={publish.error ?? acknowledge.error ?? error} />
          {data?.announcements?.filter((row: Row) => crews.some(crew=>crew.id===row.workCrewId)).map((row: Row) => (
            <article key={row.id} className="rounded-lg border p-3">
              <strong>{row.title}</strong>
              <p className="text-sm text-muted-foreground">{row.body}</p>
              {row.acknowledgementRequired && (
                <ProfileActionButton
                  className="mt-2"
                  color="brand"
                  onClick={() => acknowledge.mutate(row.id)}
                >
                  Acknowledge
                </ProfileActionButton>
              )}
            </article>
          ))}
  </div>;
}
