import { CredentialExpiryIndicator, CredentialEmptyRow } from "./credential-expiry-indicator";
import StatusShield from './status-shield';
import { expirationShield } from '@workspace/api-zod/profile-status';
import { CREDENTIAL_HOLDER_FIELD, credentialRequiresRecordNumber, EXTERNAL_CERTIFICATION_CATALOG } from "@workspace/api-zod";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListEmployeeCertifications,
  useCreateEmployeeCertification,
  useUpdateEmployeeCertification,
  useDeleteEmployeeCertification,
  useListCertificationNames,
  getListEmployeeCertificationsQueryKey,
  getListCertificationNamesQueryKey,
  type EmployeeCertification,
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BrandedInput as Input } from "@/components/work-hub/chrome";
import { Label } from "@/components/ui/label";
import { BrandedCheckbox } from "@/components/branded-checkbox";
import { CertificationPicker, type CertificationLogoStatus } from "@/components/certification-picker";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import EmployeeDialogContent from "@/components/employee-dialog-content";
import { ProfileActionButton, ProfileRow } from "@/components/gate-profile-chrome";
import { useToast } from "@/hooks/use-toast";
import { ShieldCheck, Pencil, Trash2 } from "lucide-react";
import ImagePill from "@/components/image-pill";
import { translateApiError } from "@/lib/api-error";
import { requiredCredentialsForRoles } from "@/lib/role-compliance";
import { ExternalTrainingCredit } from './external-training-credit';
import { ProfileLicenses } from './profile-licenses';
import { CredentialPhotoCapture, EmployeeCredentialRenewal } from './work-hub/credential-renewal-notification';

const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

function isSafeUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return url.startsWith("/api/storage/") || url.startsWith("/objects/");
}

function statusBadge(expirationDate: string | null) {
  const status=expirationShield(expirationDate);
  const label=status==='red'?'Expired':status==='yellow'?'Expires within 60 days':expirationDate?'Valid':'No expiration';
  return <span className="inline-flex items-center gap-2 text-xs">{label}<StatusShield status={status} label={label}/></span>;
}

function verifyBadge(c: EmployeeCertification) {
  if (c.vendorVerifiedAt) return null;
  return <ImagePill color="amber">Unverified</ImagePill>;
}

type FormState = {
  name: string;
  issuer: string;
  certNumber: string;
  issuedDate: string;
  expirationDate: string;
  documentUrl: string;
  documentPath: string;
  qualificationDetails: Record<string, string>;
};

const blankForm: FormState = { name: "", issuer: "", certNumber: "", issuedDate: "", expirationDate: "", documentUrl: "", documentPath: "", qualificationDetails: {} };

export default function CertificationsSection({
  employeeId,
  variant = "card",
  testIdPrefix = "employee-certifications",
  showVendorVerify = false,
  roles = [],
  profileTraining,
  programStatuses,
}: {
  employeeId: number;
  variant?: "card" | "inline";
  testIdPrefix?: string;
  /** Vendor office/admin can check off employee-submitted certifications. */
  showVendorVerify?: boolean;
  /** Selected workforce roles determine which credentials are required. */
  roles?: string[];
  profileTraining?: { assigned: ReactNode; completed: ReactNode; completedCount: number };
  programStatuses?: Record<string, CertificationLogoStatus>;
}) {
  const { t, i18n } = useTranslation();
  const [industryOpen, setIndustryOpen] = useState(false);
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: certs, isLoading } = useListEmployeeCertifications(employeeId, { query: { queryKey: getListEmployeeCertificationsQueryKey(employeeId), enabled: Boolean(employeeId) } });
  const { data: catalogNames } = useListCertificationNames({ query: { queryKey: getListCertificationNamesQueryKey(), enabled: Boolean(employeeId) } });
  const create = useCreateEmployeeCertification();
  const update = useUpdateEmployeeCertification();
  const remove = useDeleteEmployeeCertification();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeCertification | null>(null);
  const [renewing, setRenewing] = useState<EmployeeCertification | null>(null);
  const [form, setForm] = useState<FormState>(blankForm);
  const [uploading, setUploading] = useState(false);
  const [addPick, setAddPick] = useState("");
  const closeDialog = () => { setOpen(false); setAddPick(""); };


  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["account-next-steps"] });
    return qc.invalidateQueries({ queryKey: getListEmployeeCertificationsQueryKey(employeeId) });
  };

  const existingNames = useMemo(() => new Set((certs ?? []).map((c) => c.name)), [certs]);
  const availableNames = useMemo(
    () => (catalogNames ?? []).filter((n) => !existingNames.has(n)),
    [catalogNames, existingNames],
  );
  const requiredCredentials = useMemo(() => requiredCredentialsForRoles(roles), [roles]);
  const requirementSummary = requiredCredentials.length > 0 ? (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-testid={`${testIdPrefix}-role-requirements`}>
      <span>Required for selected roles:</span>
      {requiredCredentials.map((credential) => <ImagePill key={credential} color={existingNames.has(credential) ? "green" : "red"}>{credential}</ImagePill>)}
    </div>
  ) : null;

  const startEdit = (c: EmployeeCertification) => {
    setEditing(c);
    setForm({
      name: c.name,
      issuer: c.issuer || "",
      certNumber: c.certNumber || "",
      issuedDate: c.issuedDate || "",
      expirationDate: c.expirationDate || "",
      documentUrl: c.documentUrl || "",
      documentPath: c.documentPath || "",
      qualificationDetails: c.qualificationDetails || {},
    });
    setOpen(true);
  };
  const openCredential = (c: EmployeeCertification) => {
    if (profileTraining) setRenewing(c);
    else startEdit(c);
  };

  const onUpload = async (e: React.ChangeEvent<HTMLInputElement>, documentKind?: 'Award document'|'Completion document') => {
    const file = e.target.files?.[0];
    if (file) await uploadCredentialFile(file, documentKind);
  };
  const uploadCredentialFile = async (file: File, documentKind?: 'Award document'|'Completion document') => {
    setUploading(true);
    try {
      const r = await fetch(`${API_BASE}/api/storage/uploads/request-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }),
      });
      if (!r.ok) throw new Error("Failed to request upload URL");
      const { uploadURL, objectPath } = await r.json();
      const up = await fetch(uploadURL, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
      if (!up.ok) throw new Error("Upload failed");
      const finalized = await fetch(`${API_BASE}/api/storage/uploads/finalize`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objectURL: uploadURL, visibility: "private" }),
      });
      if (!finalized.ok) throw new Error("Upload could not be finalized");
      setForm(f => documentKind ? ({...f,qualificationDetails:{...f.qualificationDetails,[documentKind]:`/api/storage${objectPath}`}}) : ({ ...f, documentPath: objectPath, documentUrl: `${API_BASE}/api/storage${objectPath}` }));
    } catch (err: unknown) {
      toast({
        title: translateApiError(err, t, t("errors.certification.upload_failed")),
        variant: "destructive",
      });
    } finally {
      setUploading(false);
    }
  };

  const submitDialog = async () => {
    if (!form.name.trim()) { toast({ title: "Certification name is required", variant: "destructive" }); return; }
    if (credentialRequiresRecordNumber(form.name) && !form.certNumber.trim()) { toast({ title: "Certificate # is required", variant: "destructive" }); return; }
    const data = {
      name: form.name.trim(),
      issuer: form.issuer || null,
      certNumber: form.certNumber.trim() || null,
      issuedDate: form.issuedDate || null,
      expirationDate: form.expirationDate || null,
      documentUrl: form.documentUrl || null,
      documentPath: form.documentPath || null,
      qualificationDetails: form.qualificationDetails,
    };
    try {
      if (editing) {
        await update.mutateAsync({ employeeId, certId: editing.id, data });
        toast({ title: "Certification updated" });
      } else {
        await create.mutateAsync({ employeeId, data });
        toast({ title: "Certification added" });
      }
      setOpen(false);
      setAddPick("");
      invalidate();
    } catch (e: unknown) {
      toast({
        title: translateApiError(e, t, t("errors.certification.save_failed")),
        variant: "destructive",
      });
    }
  };

  const onDelete = async (c: EmployeeCertification) => {
    if (!confirm(`Remove "${c.name}"?`)) return;
    try {
      await remove.mutateAsync({ employeeId, certId: c.id });
      invalidate();
      toast({ title: "Certification removed" });
    } catch (e: unknown) {
      toast({
        title: translateApiError(e, t, t("errors.certification.delete_failed")),
        variant: "destructive",
      });
    }
  };

  const patchCert = async (c: EmployeeCertification, patch: { expirationDate?: string | null; certNumber?: string; vendorVerified?: boolean }) => {
    try {
      await update.mutateAsync({
        employeeId,
        certId: c.id,
        data: {
          name: c.name,
          issuer: c.issuer,
          certNumber: patch.certNumber ?? c.certNumber,
          issuedDate: c.issuedDate,
          expirationDate: patch.expirationDate !== undefined ? patch.expirationDate : c.expirationDate,
          documentUrl: c.documentUrl,
          documentPath: c.documentPath,
          ...(patch.vendorVerified !== undefined ? { vendorVerified: patch.vendorVerified } : {}),
        },
      });
      invalidate();
    } catch (e: unknown) {
      toast({
        title: translateApiError(e, t, t("errors.certification.save_failed")),
        variant: "destructive",
      });
    }
  };

  const addCertPicker = (
    <div className="min-w-0 max-w-full space-y-2">
      <CertificationPicker names={availableNames} value={addPick || undefined} programStatuses={programStatuses}
        onChange={name => { setAddPick(name); setEditing(null); setForm({ ...blankForm, name }); setOpen(true); }}
        testId={`${testIdPrefix}-add-select`} label="Add certification"
        placeholder={availableNames.length === 0 ? "All certifications added" : "Add certification…"} />
    </div>
  );

  const inlineCertRows = (
    <>
      {isLoading ? (
        <p data-loading-copy="" className="text-sm text-muted-foreground">Loading…</p>
      ) : !certs || certs.length === 0 ? (
        profileTraining ? <CredentialEmptyRow>No certifications yet. Use + to add a record.</CredentialEmptyRow> : <p className="text-sm text-muted-foreground mb-2">No certifications yet. Choose one from the dropdown above.</p>
      ) : (
        <ul className="profile-credential-list space-y-2">
          {certs.map((c) => (
            <li key={c.id} data-card-layout style={{borderRadius:14}} className="profile-credential-record rounded-xl border-2 border-[var(--brand-primary)] bg-[#242426] p-4 text-sm text-[#ececec] space-y-2" data-testid={`${testIdPrefix}-row-${c.id}`} onClick={event => { if (!(event.target as HTMLElement).closest("button,a,input,label")) openCredential(c); }}>
              <div className={profileTraining ? "profile-credential-record-header" : "flex items-center justify-between gap-2"}>
                <strong className="min-w-0 flex-1 whitespace-normal break-words">{c.name}</strong>
                {profileTraining ? <CredentialExpiryIndicator expires={c.expirationDate} /> : statusBadge(c.expirationDate)}
              </div>
              {c.issuer && <p>{c.issuer}</p>}
              {c.issuedDate && <p>Issued: {c.issuedDate}</p>}
              {c.expirationDate && <p style={{color:expirationTextColors[expirationShield(c.expirationDate)]}}>Expires: {c.expirationDate}</p>}
              {Object.entries((c as EmployeeCertification & {qualificationDetails?:Record<string,string>}).qualificationDetails ?? {}).filter(([,value])=>value).map(([label,value])=>['Award document','Completion document'].includes(label)?(isSafeUrl(value)&&<a key={label} className="block underline" href={value} target="_blank" rel="noreferrer">View {label.toLowerCase()}</a>):<p key={label}>{label}: {value}</p>)}
              {isSafeUrl(c.documentUrl) && <a href={c.documentUrl!} target="_blank" rel="noreferrer" className="block underline">View supporting document</a>}
              {c.certNumber && <p>Certificate number: {c.certNumber}</p>}
              {verifyBadge(c)}
              <div className="flex flex-wrap gap-2">
                <ProfileActionButton onClick={() => startEdit(c)}>Edit</ProfileActionButton>
                <ProfileActionButton onClick={() => void onDelete(c)}>Remove</ProfileActionButton>
              </div>
              {showVendorVerify ? (
                <div className="flex items-center gap-2">
                  <BrandedCheckbox
                    id={`${testIdPrefix}-verified-${c.id}`}
                    checked={!!c.vendorVerifiedAt}
                    onCheckedChange={(v) => void patchCert(c, { vendorVerified: !!v })}
                    data-testid={`${testIdPrefix}-verified-${c.id}`}
                  />
                  <Label htmlFor={`${testIdPrefix}-verified-${c.id}`} className="cursor-pointer text-xs whitespace-nowrap">
                    Verified
                  </Label>
                </div>
              ) : null}
              {showVendorVerify && <ExternalTrainingCredit employeeId={employeeId} certificateId={c.id} credit={(c as EmployeeCertification & {trainingCredit?:{families:{familyId:string}[];reviewNote:string}}).trainingCredit} onSaved={invalidate} />}
            </li>
          ))}
        </ul>
      )}
    </>
  );

  const cardCertRows = (
    <>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : !certs || certs.length === 0 ? (
        <p className="text-sm text-muted-foreground">No certifications yet.</p>
      ) : (
        <ul className="space-y-2">
          {certs.map(c => (
            <li key={c.id} className="border rounded p-3 flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1 break-words">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium">{c.name}</span>
                  {statusBadge(c.expirationDate)}
                  {verifyBadge(c)}
                </div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {c.issuer || "—"}{c.certNumber ? ` · #${c.certNumber}` : ""}
                  {c.issuedDate ? ` · issued ${c.issuedDate}` : ""}
                  {c.expirationDate ? ` · exp ${c.expirationDate}` : ""}
                </div>
                {isSafeUrl(c.documentUrl) && (
                  <a href={c.documentUrl!} target="_blank" rel="noreferrer" className="text-xs text-blue-600 underline">View document</a>
                )}
                {showVendorVerify && <ExternalTrainingCredit employeeId={employeeId} certificateId={c.id} credit={(c as EmployeeCertification & {trainingCredit?:{families:{familyId:string}[];reviewNote:string}}).trainingCredit} onSaved={invalidate} />}
              </div>
              <div className="flex items-center gap-0">
                <ProfileActionButton aria-label={`Edit ${c.name}`} className="group px-3" onClick={() => startEdit(c)}>
                  <Pencil className="w-4 h-4 text-gray-500 transition-colors group-hover:text-blue-600" />
                </ProfileActionButton>
                <ProfileActionButton aria-label={`Delete ${c.name}`} className="group px-3" onClick={() => onDelete(c)}>
                  <Trash2 className="w-4 h-4 text-gray-500 transition-colors group-hover:text-red-600" />
                </ProfileActionButton>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );

  const editDialog = (
    <Dialog open={open} onOpenChange={value => value ? setOpen(true) : closeDialog()}>
      <DialogTrigger asChild><span /></DialogTrigger>
      <EmployeeDialogContent title={editing ? "Edit certification" : "Add certification"} appearance="dark"
        footerAction={<ProfileActionButton onClick={submitDialog} disabled={uploading || create.isPending || update.isPending}>{editing ? "Save" : "Add"}</ProfileActionButton>}>
        <div className="certification-form space-y-3">
          {profileTraining && <CredentialPhotoCapture disabled={uploading} onCapture={file => uploadCredentialFile(file)} />}
          {(['Award document','Completion document'] as const).map(kind=><label key={kind} className="grid gap-1 text-sm">{kind}<input type="file" accept="image/*,application/pdf" disabled={uploading} onChange={event=>void onUpload(event,kind)}/>{isSafeUrl(form.qualificationDetails[kind])&&<a href={form.qualificationDetails[kind]} target="_blank" rel="noreferrer" className="underline">View attached {kind.toLowerCase()}</a>}</label>)}
          <div>
            <Label>Name *</Label>
            {editing ? (
              <p className="certification-picker-trigger break-words" aria-label="Name">{form.name}</p>
            ) : (
              <CertificationPicker names={availableNames} value={form.name} programStatuses={programStatuses} onChange={name => setForm({ ...form, name, qualificationDetails: {} })}
                testId={`${testIdPrefix}-name`} placeholder="Select certification…" />
            )}
          </div>
          <div><Label>{credentialRequiresRecordNumber(form.name) ? "Certificate # *" : "Record number (if shown)"}</Label><Input aria-label="Certificate number" value={form.certNumber} onChange={e => setForm({ ...form, certNumber: e.target.value })} data-testid={`${testIdPrefix}-cert-number`} /></div>
          <div><Label>Issuer</Label><Input aria-label="Issuer" value={form.issuer} onChange={e => setForm({ ...form, issuer: e.target.value })} placeholder="Optional" /></div>
          {EXTERNAL_CERTIFICATION_CATALOG.filter(item => item.name === form.name).flatMap(item => [CREDENTIAL_HOLDER_FIELD, ...item.fields]).map(field => (
            <div key={field}><Label>{field}</Label><Input aria-label={field} type={/date$/i.test(field) ? 'date' : 'text'} value={form.qualificationDetails[field] ?? ""}
              onChange={e => setForm({...form, qualificationDetails: {...form.qualificationDetails, [field]: e.target.value}})} /></div>
          ))}
          {EXTERNAL_CERTIFICATION_CATALOG.find(item => item.name === form.name)?.nonExpiring && <p className="text-xs text-muted-foreground">This credential has no issuer expiry. Leave Expires blank unless your actual credential specifies one.</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0"><Label>Issued (optional)</Label><Input aria-label="Issued (optional)" type="date" value={form.issuedDate} onChange={e => setForm({ ...form, issuedDate: e.target.value })} /></div>
            <div className="min-w-0"><Label>Expires</Label><Input aria-label="Expires" type="date" value={form.expirationDate} onChange={e => setForm({ ...form, expirationDate: e.target.value })} /></div>
          </div>
          <div className="space-y-2">
            <Label className="block" htmlFor={`${testIdPrefix}-document`}>Certification card / document</Label>
            <input id={`${testIdPrefix}-document`} type="file" accept="image/*,application/pdf" onChange={onUpload} className="sr-only peer" />
            <label htmlFor={`${testIdPrefix}-document`} className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-[var(--brand-primary)] bg-[#2b2b2f] px-3 py-2 text-xs font-semibold text-[#ececec] peer-focus-visible:outline peer-focus-visible:outline-[var(--brand-primary)]">Choose file</label>
            {uploading && <p className="text-xs text-muted-foreground">Uploading…</p>}
            {isSafeUrl(form.documentUrl) && <a href={form.documentUrl} target="_blank" rel="noreferrer" className="text-xs text-blue-600 underline block mt-1">Current document</a>}
          </div>
        </div>
      </EmployeeDialogContent>
    </Dialog>
  );

  if (variant === "inline") {
    return (
      <div className="min-w-0 max-w-full rounded-md border p-3 space-y-3" data-testid={`${testIdPrefix}-section`}>
        {profileTraining?.assigned}
        <div className="flex flex-row items-center gap-2 mb-1">
          <p className="text-sm font-semibold flex items-center gap-2 flex-1">
            <ShieldCheck className="w-4 h-4 text-amber-500" />
            Certifications &amp; Training ({(certs?.length || 0) + (profileTraining?.completedCount || 0)})
          </p>
        </div>
        {!profileTraining && addCertPicker}
        {requirementSummary}
        {profileTraining ? <div>
          <ProfileRow anchorId={`${testIdPrefix}-industry`} label={`${i18n?.language?.startsWith("es") ? "Certificaciones de la industria" : "Industry certifications"} (${certs ? certs.length : "—"})`} labelAction={<button type="button" className="profile-category-add" data-testid={`${testIdPrefix}-add-record`} aria-label={i18n?.language?.startsWith("es") ? "Agregar certificación de la industria" : "Add industry certification"} title="Add record" onClick={() => { setEditing(null); setAddPick(""); setForm(blankForm); setOpen(true); }}>+</button>} open={industryOpen} onClick={() => setIndustryOpen(value => !value)} unframed>
            {inlineCertRows}
          </ProfileRow>
          <ProfileLicenses employeeId={employeeId} inlineAdd />
          {profileTraining.completed}
        </div> : <>{inlineCertRows}<ProfileLicenses employeeId={employeeId} /></>}
        {editDialog}
        {renewing && (
          <Dialog open onOpenChange={(next) => { if (!next) setRenewing(null); }}>
            <EmployeeDialogContent title="Credential renewal" appearance="dark" className="max-w-lg">
              <EmployeeCredentialRenewal employeeId={employeeId} credentialId={renewing.id} actions={{
                close: <ProfileActionButton onClick={() => setRenewing(null)}>Close</ProfileActionButton>,
                editDetails: <ProfileActionButton onClick={() => {
                  setRenewing(null);
                  startEdit(renewing);
                }}>Edit other details</ProfileActionButton>,
              }} />
            </EmployeeDialogContent>
          </Dialog>
        )}
      </div>
    );
  }

  return (
    <Card data-testid={`${testIdPrefix}-section`}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-amber-500" />
          Certifications &amp; Training ({certs?.length || 0})
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {addCertPicker}
        {requirementSummary}
        {cardCertRows}
        <ProfileLicenses employeeId={employeeId} />
        {editDialog}
      </CardContent>
    </Card>
  );
}

const expirationTextColors = {green:"#00db8b",yellow:"#fbbf24",red:"#ef4444",grey:"#a1a1aa"} as const;
