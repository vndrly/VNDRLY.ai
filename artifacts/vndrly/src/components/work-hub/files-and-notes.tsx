import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { Files, FolderPlus, Upload } from "lucide-react";
import "./file-library-surface.css";
import {RepositoryFolders} from "./repository-folders";
import {TravelDesk} from "./travel-desk";
import "./repository-theme.css";
import { CardHeading } from "@/components/ui/card-heading";
import { useAuth } from "@/hooks/use-auth";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { WorkHubFiles } from "./files";
import { HubError } from "./collaboration";
import { Textarea } from "@/components/ui/textarea";
import { commandEnvelope, workHubRequest } from "@/lib/work-hub-client";
import { formatSnapshotBytes } from "@/lib/format-bytes";
import { BrandedInput, BrandedSelect, WorkHubMiniCardButton, WorkHubPageHeading } from "./chrome";
type Channel = {
  id: string;
  name: string;
  ownerOrgType: "vendor" | "partner";
  ownerOrgId: number;
};
type Note = {
  id: string;
  title: string;
  body: string;
  version: number;
  updatedAt: string;
};
export function NativeNotes() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [selected, setSelected] = useState(
    () => new URLSearchParams(window.location.search).get("channel") ?? "",
  );
  const [edit, setEdit] = useState<Note | null>(null);
  const [form, setForm] = useState({ title: "", body: "" });
  const channels = useQuery<Channel[]>({
    queryKey: ["work-hub", "channels", user?.userId, user?.activeMembershipId],
    queryFn: () => workHubRequest("/channels"),
  });
  const active = selected || channels.data?.[0]?.id;
  const channel = channels.data?.find((c) => c.id === active);
  const notes = useQuery<Note[]>({
    queryKey: ["work-hub", "notes", active, user?.userId, user?.activeMembershipId],
    queryFn: () => workHubRequest(`/channels/${active}/notes`),
    enabled: !!active,
  });
  const save = useMutation({
    mutationFn: () =>
      workHubRequest(`/channels/${active}/notes${edit ? `/${edit.id}` : ""}`, {
        method: edit ? "PATCH" : "POST",
        body: JSON.stringify(
          commandEnvelope(
            { type: channel!.ownerOrgType, id: channel!.ownerOrgId },
            form,
            undefined,
            edit?.version,
          ),
        ),
      }),
    onSuccess: () => {
      setEdit(null);
      setForm({ title: "", body: "" });
      return qc.invalidateQueries({ queryKey: ["work-hub"] });
    },
  });
  return (
    <div className="file-library-notes">
      <aside className="repository-card">
        <label className="file-library-field">
          Notes shared with
          <BrandedSelect
            value={active ?? ""}
            onChange={(e) => {
              setSelected(e.target.value);
              setEdit(null);
              setForm({ title: "", body: "" });
            }}
          >
            <option value="">Choose a channel</option>
            {channels.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </BrandedSelect>
        </label>
        <p className="mt-3 text-xs text-muted-foreground">
          Channel notes stay with the channel and retain version history when
          edited.
        </p>
      </aside>
      <div className="file-library-stack">
        <HubError error={channels.error ?? notes.error ?? save.error} />
        {notes.isLoading && <p role="status">Loading notes…</p>}
        {notes.data?.map((note) => (
          <article data-card-layout key={note.id} className="repository-card file-library-note">
            <CardHeading as="h2" className="font-semibold">{note.title}</CardHeading>
            <p className="file-library-note-body">{note.body}</p>
            <div className="file-library-note-meta">
              <time className="text-xs text-muted-foreground" dateTime={note.updatedAt}>
                Updated {new Date(note.updatedAt).toLocaleString()} · Version{" "}
                {note.version}
              </time>
              <WorkHubMiniCardButton
                data-tone="blue"
                onClick={() => {
                  setEdit(note);
                  setForm({ title: note.title, body: note.body });
                }}
              >
                Edit note
              </WorkHubMiniCardButton>
            </div>
          </article>
        ))}
        {!notes.isLoading && !notes.data?.length && (
          <p className="text-sm text-muted-foreground">
            No channel notes in this channel yet.
          </p>
        )}
        {channel && (
          <form
            className="repository-card file-library-stack"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate();
            }}
          >
            <h2 className="font-semibold">
              {edit ? "Edit note" : "New channel note"}
            </h2>
            <label className="file-library-field">Note title
            <BrandedInput
              aria-label="Note title"
              placeholder="Note title"
              required
              maxLength={180}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
            </label>
            <label className="file-library-field">Note text
            <Textarea
              aria-label="Note text"
              placeholder="Write a working note"
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
            />
            </label>
            <div className="file-library-actions file-library-actions-end">
              <WorkHubMiniCardButton
                data-tone="blue"
                type="submit"
                disabled={save.isPending}
              >
                Save note
              </WorkHubMiniCardButton>
              {edit && (
                <WorkHubMiniCardButton
                  data-tone="image"
                  onClick={() => {
                    setEdit(null);
                    setForm({ title: "", body: "" });
                  }}
                >
                  Cancel edit
                </WorkHubMiniCardButton>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
function ExistingUploads() {
  const { user } = useAuth();
  const files = useQuery<
    Array<{
      id: string;
      fileName: string;
      contentType: string;
      byteSize: number | null;
      finalizedAt: string | null;
      uploaderName?: string | null;
    }>
  >({
    queryKey: ["work-hub", "legacy-files", user?.userId, user?.activeMembershipId],
    queryFn: () => workHubRequest("/file-library/legacy"),
  });
  return (
    <div className="file-library-stack">
      <p className="text-sm text-muted-foreground">
        Files uploaded before the new library remain available with their
        original access permissions.
      </p>
      <HubError error={files.error} />
      {files.isLoading && <p role="status">Loading existing uploads…</p>}
      {files.data?.map((file) => (
        <article data-card-layout
          key={file.id}
          className="repository-card file-library-note-meta"
        >
          <div>
            <CardHeading as="h2" className="font-semibold">{file.fileName}</CardHeading>
            <div className="file-library-upload-meta">
              {file.uploaderName && <span>Uploaded by {file.uploaderName}</span>}
              {file.finalizedAt && <time dateTime={file.finalizedAt}>{new Date(file.finalizedAt).toLocaleString()}</time>}
              {typeof file.byteSize === "number" && <span>{formatSnapshotBytes(file.byteSize)}</span>}
              <span>{file.contentType}</span>
            </div>
          </div>
          <div className="file-library-actions">
            <a
              className="repo-action"
              href={`/api/work-hub/file-library/legacy/${file.id}/download`}
            >
              Download
            </a>
            <a
              className="repo-action"
              href={`/api/work-hub/file-library/legacy/${file.id}/download?preview=1`}
              target="_blank"
              rel="noreferrer"
            >
              Preview
            </a>
          </div>
        </article>
      ))}
      {!files.isLoading && !files.data?.length && (
        <p className="text-sm text-muted-foreground">
          No earlier uploads are available in your current memberships.
        </p>
      )}
    </div>
  );
}
export function FilesAndNotes({embedded=false}:{embedded?:boolean}={}) {
  const [tab, setTab] = useState("files");
  const [folderView,setFolderView]=useState<string|null>(null);
  const [showFolders,setShowFolders]=useState(false);
  const [showUpload,setShowUpload]=useState(false);
  const libraryControls = <div className="flex items-center gap-2" style={{marginLeft:"auto",flexShrink:0}}><SiteComMiniButton aria-label="Create logical folders" title="Create logical folders" aria-expanded={showFolders} aria-controls="file-library-logical-folders" onClick={()=>{setShowFolders(value=>!value);setTab("files");}} icon={<FolderPlus aria-hidden="true" />} />
        <SiteComMiniButton aria-label="Upload a file" title="Upload a file" aria-expanded={showUpload} aria-controls="file-library-upload-card" onClick={()=>{setShowUpload(value=>!value);setTab("files");}} icon={<Upload aria-hidden="true" />} /></div>;
  return (
    <>
    {!embedded && <div className="file-library-heading mx-auto mb-3 max-w-7xl"><WorkHubPageHeading module="files" title="File Library" actions={libraryControls} /></div>}
    <section data-work-hub-card data-comms-embedded={embedded || undefined} className="mx-auto max-w-7xl p-4 md:p-6 rounded-xl vendor-repository file-library-page">
      {embedded && <div className="hub-email-header hub-file-library-header"><h2 className="hub-comms-section-title"><span className="hub-comms-icon-slot"><Files aria-hidden="true" /></span>File Library</h2>{libraryControls}</div>}
      <div className="my-5 flex flex-wrap gap-2" role="tablist">
        {["files", "channels", "meetings", "training", "travel", "existing"].map((key) => (
          <button type="button" className="repo-action"
            key={key}
            role="tab"
            aria-selected={tab === key}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {key === "files"
              ? "File library"
              : key === "travel" ? "Travel" : key === "channels" ? "From Channels" : key === "meetings" ? "From Meetings" : key === "training" ? "Training Materials" : "Existing uploads"}
          </button>
        ))}

      </div>
      {tab === "travel" ? <TravelDesk/> : tab === "files" ? (
        <div className="file-library-stack"><div id="file-library-logical-folders" hidden={!showFolders}><RepositoryFolders onSelect={(id,category)=>category==="Travel"?setTab("travel"):setFolderView(id)}/></div>{folderView&&<button className="repo-action" onClick={()=>setFolderView(null)}>All folders</button>}<WorkHubFiles folderView={folderView} uploadFirst showUpload={showUpload}/></div>
      ) : tab === "channels" ? <WorkHubFiles key="channel-files" sourceView="channel"/> : tab === "meetings" ? <WorkHubFiles key="meeting-files" sourceView="meeting"/> : tab === "training" ? <WorkHubFiles key="training-files" trainingMaterials/> : (
        <ExistingUploads />
      )}
    </section>
    </>
  );
}
