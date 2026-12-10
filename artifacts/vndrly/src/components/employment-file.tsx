import { useRef, useState } from "react";
import { useToast } from "@/hooks/use-toast";

const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
export const EMPLOYMENT_DOCUMENTS = [
  { kind: "social_security_card", label: "Social Security card" },
  { kind: "drivers_license", label: "Driver's license or state ID" },
  { kind: "passport", label: "Passport or permanent resident card" },
  { kind: "form_i9", label: "Form I-9" },
  { kind: "form_w4", label: "Form W-4" },
  { kind: "state_withholding", label: "State withholding form" },
  { kind: "direct_deposit", label: "Direct deposit authorization" },
] as const;
export type EmploymentDocumentKind = typeof EMPLOYMENT_DOCUMENTS[number]["kind"];
export type EmploymentDocument = { kind: EmploymentDocumentKind; fileName: string; objectPath: string; contentType: string };

function contentType(file: File) {
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) return "application/pdf";
  if (file.type === "image/jpg") return "image/jpeg";
  if (/^image\/(jpeg|png|webp|gif|heic|heif)$/.test(file.type)) return file.type;
  return null;
}

export function EmploymentFile({ vendorId, employeeId, documents, onChange }: { vendorId: number; employeeId: number | null; documents: EmploymentDocument[]; onChange: (documents: EmploymentDocument[]) => void }) {
  const { toast } = useToast();
  const [uploading, setUploading] = useState("");
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  const upload = async (kind: EmploymentDocumentKind, file: File) => {
    const type = contentType(file);
    if (!type) { toast({ title: "Use an image or PDF", variant: "destructive" }); return; }
    setUploading(kind);
    try {
      const requested = await fetch(`${API_BASE}/api/storage/uploads/request-url`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, size: file.size, contentType: type }) });
      if (!requested.ok) throw new Error("Upload could not start");
      const { uploadURL, objectPath } = await requested.json();
      const stored = await fetch(uploadURL, { method: "PUT", headers: { "Content-Type": type }, body: file });
      if (!stored.ok) throw new Error("Upload failed");
      const finalized = await fetch(`${API_BASE}/api/storage/uploads/finalize`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ objectURL: uploadURL, visibility: "private" }) });
      if (!finalized.ok) throw new Error("Upload could not be saved");
      onChange([...documents.filter((item) => item.kind !== kind), { kind, fileName: file.name, objectPath, contentType: type }]);
    } catch (error) {
      toast({ title: error instanceof Error ? error.message : "Upload failed", variant: "destructive" });
    } finally {
      setUploading("");
      const input = inputs.current[kind];
      if (input) input.value = "";
    }
  };
  return <section className="employment-file" aria-label="Employment file">
    <h3>Employment file</h3>
    <p>Images or PDF. Employers keep these identity and tax records on file: the Social Security card, driver's license or state ID, passport when it is used instead, Form I-9, Form W-4, the state withholding form, and a direct deposit authorization when pay is deposited.</p>
    {EMPLOYMENT_DOCUMENTS.map((item) => {
      const file = documents.find((document) => document.kind === item.kind);
      return <div className="employment-file-row" key={item.kind}>
        <div><strong>{item.label}</strong><span>{file ? file.fileName : "None on file"}</span></div>
        <div>
          <input ref={(element) => { inputs.current[item.kind] = element; }} type="file" accept="image/*,.pdf,application/pdf" aria-label={`Upload ${item.label}`} onChange={(event) => { const next = event.target.files?.[0]; if (next) void upload(item.kind, next); }} />
          {file && employeeId && <a className="vendor-mini-card-button" href={`${API_BASE}/api/payroll/vendors/${vendorId}/employees/${employeeId}/documents/${item.kind}`} target="_blank" rel="noreferrer">View</a>}
          <button className="vendor-mini-card-button" type="button" disabled={uploading === item.kind} onClick={() => inputs.current[item.kind]?.click()}>{uploading === item.kind ? "Uploading…" : file ? "Replace" : "Upload"}</button>
          {file && <button className="vendor-mini-card-button" type="button" onClick={() => onChange(documents.filter((document) => document.kind !== item.kind))}>Remove</button>}
        </div>
      </div>;
    })}
  </section>;
}
