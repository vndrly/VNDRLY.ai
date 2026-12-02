import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { expirationShield } from "@workspace/api-zod/profile-status";
import { certificationProgram } from "@workspace/api-zod/certification-program-links";
import {
  getListEmployeeCertificationsQueryKey, useGetFieldMe, useListEmployeeCertifications, useUpdateEmployeeCertification, type EmployeeCertification,
} from "@workspace/api-client-react";
import { isTicketPhoto, uploadTicketPhoto } from "@/lib/ticket-voice-entry";
import { BrandedInput, WorkHubMiniCardButton } from "./chrome";
import { CredentialTrainingOption } from "./library/credential-training-option";
import "./credential-renewal.css";

type RenewalFields = { certNumber: string; issuer: string; issuedDate: string; expirationDate: string };
type RenewalActions = { markRead?: ReactNode; close: ReactNode; editDetails?: ReactNode };
export type SampleRenewal = RenewalFields & { photoName: string };
const photoFormats = {
  landscape: { label: "Horizontal card", aspectRatio: "85.6 / 53.98" },
  portrait: { label: "Vertical card", aspectRatio: "53.98 / 85.6" },
  certificate: { label: "Certificate", aspectRatio: undefined },
};
type PhotoFormat = keyof typeof photoFormats;

function EvidencePhoto({ file, label, aspectRatio, onChange }: {
  file: File | null;
  label: string;
  aspectRatio?: string;
  onChange: (file: File | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!file || typeof URL.createObjectURL !== "function") { setUrl(""); return; }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return (
    <div className="min-w-0">
      <div className="credential-renewal-photo-frame rounded border border-white/20 p-2" style={{ aspectRatio }}>
        {url ? <img src={url} alt={label} /> : label}
      </div>
      <input ref={input} type="file" accept="image/*" aria-label={label} hidden onChange={(event) => {
        const selected = event.target.files?.[0] ?? null;
        event.target.value = "";
        if (selected) onChange(selected);
      }} />
      <WorkHubMiniCardButton onClick={() => input.current?.click()}>{file ? "Replace" : "Add"} {label.toLowerCase()}</WorkHubMiniCardButton>
      {file && <p className="break-all">{file.name}</p>}
    </div>
  );
}

async function assembleCredentialPhoto(front: File, back: File | null) {
  if (!back) return front;
  const images: ImageBitmap[] = [];
  try {
    for (const file of [front, back]) images.push(await createImageBitmap(file));
    const sizes = images.map(({ width, height }) => {
      const scale = Math.min(1, 1800 / Math.max(width, height));
      return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(...sizes.map(({ width }) => width));
    canvas.height = sizes[0].height + sizes[1].height + 16;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not prepare credential photos.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    images.forEach((image, index) => {
      const { width, height } = sizes[index];
      context.drawImage(image, (canvas.width - width) / 2, index === 0 ? 0 : sizes[0].height + 16, width, height);
    });
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.94));
    if (!blob) throw new Error("Could not prepare credential photos.");
    return new File([blob], "credential-front-and-back.jpg", { type: "image/jpeg" });
  } finally {
    images.forEach((image) => image.close());
  }
}

/** Reuses the existing card/certificate capture and front/back assembly. */
export function CredentialPhotoCapture({ onCapture, disabled = false }: { onCapture: (file: File) => Promise<void>; disabled?: boolean }) {
  const [format, setFormat] = useState<PhotoFormat | null>(null);
  const [front, setFront] = useState<File | null>(null), [back, setBack] = useState<File | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const pick = (file: File | null, save: (file: File | null) => void) => {
    if (file && !isTicketPhoto(file)) { setError("Choose a photo up to 25 MB."); return; }
    setError(""); save(file);
  };
  return <fieldset className="credential-photo-capture" disabled={disabled || busy}>
    <legend>Card or certificate format</legend>
    <div className="hub-ticket-notification-actions" role="group" aria-label="Credential photo format">
      {(Object.keys(photoFormats) as PhotoFormat[]).map(key => <WorkHubMiniCardButton key={key} aria-pressed={format === key} onClick={() => { setFormat(key); setFront(null); setBack(null); setError(""); }}>
        {key === "landscape" ? "Landscape card" : key === "portrait" ? "Portrait card" : "Certificate"}
      </WorkHubMiniCardButton>)}
    </div>
    {format && <div className="credential-renewal-photo-grid">
      <EvidencePhoto file={front} label={format === "certificate" ? "Certificate photo" : "Front photo"} aspectRatio={photoFormats[format].aspectRatio} onChange={file => pick(file, setFront)} />
      {format !== "certificate" && <EvidencePhoto file={back} label="Back photo (optional)" aspectRatio={photoFormats[format].aspectRatio} onChange={file => pick(file, setBack)} />}
    </div>}
    {front && <WorkHubMiniCardButton onClick={async () => { setBusy(true); setError(""); try { await onCapture(await assembleCredentialPhoto(front, back)); } catch { setError("Could not attach these photos. Try again."); } finally { setBusy(false); } }}>{busy ? "Attaching…" : "Attach photos"}</WorkHubMiniCardButton>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}

function RenewalCard({ name, fields, actions, photoName, photoUrl, pendingReview, onSave, preview = false }: {
  name: string;
  fields: RenewalFields;
  actions: RenewalActions;
  photoName?: string;
  photoUrl?: string;
  pendingReview?: boolean;
  onSave: (values: RenewalFields, photo: File, back: File | null, signal: AbortSignal) => Promise<void>;
  preview?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(fields);
  const [photo, setPhoto] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [showPhotoFormats, setShowPhotoFormats] = useState(false);
  const [format, setFormat] = useState<PhotoFormat | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const saveRequest = useRef<AbortController | null>(null);
  useEffect(() => () => saveRequest.current?.abort(), []);

  const labelledFields: [keyof RenewalFields, string][] = [
    ["certNumber", "Credential number"], ["issuer", "Issuer"], ["issuedDate", "Issued on"], ["expirationDate", "Expiration date"],
  ];
  const startEditing = () => {
    setDraft(fields);
    setPhoto(null);
    setBack(null);
    setFormat(null);
    setShowPhotoFormats(false);
    setError("");
    setEditing(true);
  };
  const pickPhoto = (file: File | null, save: (file: File | null) => void) => {
    const invalid = file != null && !isTicketPhoto(file);
    setError(invalid ? "Choose a photo up to 25 MB." : "");
    if (!invalid) save(file);
  };
  const program = certificationProgram(name);

  return (
    <section className="credential-renewal" aria-label="Credential renewal">
      <h3>{name}</h3>
      {pendingReview && <p role="status">Pending office verification</p>}
      {editing ? (
        <form className="credential-renewal" onSubmit={async (event) => {
          event.preventDefault();
          if (!photo || saveRequest.current) return;
          if (!draft.certNumber.trim() || !draft.issuer.trim() || !draft.expirationDate ||
            (draft.issuedDate && draft.expirationDate < draft.issuedDate)) {
            setError("Enter the credential number, issuer, and a valid expiration date.");
            return;
          }
          const request = new AbortController();
          saveRequest.current = request;
          setSaving(true);
          setError("");
          try {
            await onSave({ ...draft, certNumber: draft.certNumber.trim(), issuer: draft.issuer.trim() }, photo, back, request.signal);
            if (!request.signal.aborted) setEditing(false);
          } catch {
            if (!request.signal.aborted) setError("The renewal could not be saved. Try again.");
          } finally {
            saveRequest.current = null;
            if (!request.signal.aborted) setSaving(false);
          }
        }}>
          <fieldset className="hub-renewal-fields" disabled={saving}>
            {labelledFields.map(([field, label]) => (
              <label key={field}>
                {label}
                <BrandedInput type={field.endsWith("Date") ? "date" : "text"} required={field !== "issuedDate"}
                  value={draft[field]} onChange={(event) => setDraft({ ...draft, [field]: event.target.value })} />
              </label>
            ))}
            <div className="hub-renewal-photo space-y-2">
              {!showPhotoFormats && <WorkHubMiniCardButton onClick={() => setShowPhotoFormats(true)}>Add photo</WorkHubMiniCardButton>}
              {showPhotoFormats && (
                <div className="hub-ticket-notification-actions" role="group" aria-label="Credential photo format">
                  {(Object.keys(photoFormats) as PhotoFormat[]).map((key) => (
                    <WorkHubMiniCardButton key={key} aria-pressed={format === key} onClick={() => {
                      if (format === key) return;
                      setFormat(key);
                      setPhoto(null);
                      setBack(null);
                      setError("");
                    }}>{photoFormats[key].label}</WorkHubMiniCardButton>
                  ))}
                </div>
              )}
              {format && <div className="credential-renewal-photo-grid">
                {format === "certificate" && <p>Include the full certificate and its number.</p>}
                <EvidencePhoto file={photo} label={format === "certificate" ? "Certificate photo" : "Front photo"}
                  aspectRatio={photoFormats[format].aspectRatio} onChange={(file) => pickPhoto(file, setPhoto)} />
                {format !== "certificate" &&
                  <EvidencePhoto file={back} label="Back photo (optional)" aspectRatio={photoFormats[format].aspectRatio}
                    onChange={(file) => pickPhoto(file, setBack)} />}
              </div>}
            </div>
          </fieldset>
          {error && <p role="alert">{error}</p>}
          <div className="hub-ticket-notification-actions">
            <WorkHubMiniCardButton type="submit" data-tone="blue" disabled={!photo || saving}>
              {saving ? "Saving…" : "Submit for verification"}
            </WorkHubMiniCardButton>
            <WorkHubMiniCardButton disabled={saving} onClick={() => setEditing(false)}>Cancel edit</WorkHubMiniCardButton>
          </div>
        </form>
      ) : (
        <>
          <dl>
            {labelledFields.map(([field, label]) => (
              <div key={field}><dt>{label}</dt><dd data-expiration={field === "expirationDate" ? expirationShield(fields[field]) : undefined}>
                {fields[field] || "—"}
              </dd></div>
            ))}
            {photoName && <div><dt>Credential photo</dt><dd>{photoUrl
              ? <a className="underline" href={photoUrl} target="_blank" rel="noreferrer">View photo evidence</a>
              : photoName}</dd></div>}
          </dl>
          <div className="hub-ticket-notification-actions" role="group" aria-label="Notification actions">
            {actions.markRead}
            <WorkHubMiniCardButton onClick={startEditing}>Update</WorkHubMiniCardButton>
            <WorkHubMiniCardButton onClick={() => {
              startEditing();
              setShowPhotoFormats(true);
            }}>Add photo</WorkHubMiniCardButton>
            {actions.editDetails}
            {actions.close}
          </div>
          {program && <CredentialTrainingOption program={program} preview={preview} />}
        </>
      )}
    </section>
  );
}

export function SampleCredentialRenewal({ renewal, onRenew, actions }: {
  renewal: SampleRenewal | null;
  onRenew: (renewal: SampleRenewal) => void;
  actions: RenewalActions;
}) {
  return <RenewalCard name="PEC Basic Orientation" actions={actions} preview
    fields={renewal ?? { certNumber: "DEMO-PEC-104", issuer: "PEC Safety", issuedDate: "2025-12-08", expirationDate: "2026-12-08" }}
    photoName={renewal?.photoName} pendingReview={!!renewal}
    onSave={async (fields, photo, back) => onRenew({ ...fields, photoName: back ? `${photo.name} · ${back.name}` : photo.name })} />;
}

export function LinkedCredentialRenewal({ credentialId, actions }: { credentialId: number; actions: RenewalActions }) {
  const me = useGetFieldMe();
  return <EmployeeCredentialRenewal employeeId={me.data?.employeeId ?? 0} credentialId={credentialId} actions={actions} waiting={me.isPending} />;
}

export function EmployeeCredentialRenewal({ employeeId, credentialId, actions, waiting = false }: {
  employeeId: number; credentialId: number; actions: RenewalActions; waiting?: boolean;
}) {
  const credentials = useListEmployeeCertifications(employeeId, { query: { queryKey: getListEmployeeCertificationsQueryKey(employeeId), enabled: employeeId > 0 } });
  const update = useUpdateEmployeeCertification();
  const queryClient = useQueryClient();
  const credential = credentials.data?.find((entry) => entry.id === credentialId);

  if (!credential) {
    const loading = waiting || (employeeId > 0 && credentials.isPending);
    return (
    <section className="credential-renewal" aria-label="Credential renewal">
        <p role={loading ? "status" : "alert"}>{loading ? "Loading credential…" : "This credential is unavailable."}</p>
        <div className="hub-ticket-notification-actions" role="group" aria-label="Notification actions">
          {actions.markRead}{actions.close}
        </div>
      </section>
    );
  }

  return <RenewalCard name={credential.name} actions={actions} pendingReview={!credential.vendorVerifiedAt}
    fields={{
      certNumber: credential.certNumber ?? "", issuer: credential.issuer ?? "",
      issuedDate: credential.issuedDate ?? "", expirationDate: credential.expirationDate ?? "",
    }}
    photoName={credential.documentPath || credential.documentUrl ? "Photo attached" : undefined}
    photoUrl={credential.documentUrl?.startsWith("/api/storage/") ? credential.documentUrl : undefined}
    onSave={async (fields, photo, back, signal) => {
      const evidence = await assembleCredentialPhoto(photo, back);
      const documentPath = await uploadTicketPhoto(evidence, signal);
      signal.throwIfAborted();
      const renewed = await update.mutateAsync({ employeeId, certId: credentialId, data: {
        ...fields, issuedDate: fields.issuedDate || null, documentPath, documentUrl: `/api/storage${documentPath}`,
      } });
      const queryKey = getListEmployeeCertificationsQueryKey(employeeId);
      queryClient.setQueryData<EmployeeCertification[]>(queryKey, (entries) =>
        entries?.map((entry) => entry.id === credentialId ? renewed : entry));
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: ["account-next-steps"] });
    }} />;
}
