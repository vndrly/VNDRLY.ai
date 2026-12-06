import { apiFetch, getApiBase } from "./api";
import { captureAuthScope, isAuthScopeCurrent } from "./auth";
import { pickWorkDocumentDraft, readWorkDocumentDraft } from "./native-work-capture";

/** Reuse the installed native picker; no new native dependency or public file grant. */
export async function pickAndUploadAskVDocument() {
  const scope = captureAuthScope();
  const current = () => { if (!isAuthScopeCurrent(scope)) throw new Error("Request authorization changed"); };
  const picked = await pickWorkDocumentDraft(); current();
  if (picked.byteSize > 5 * 1024 * 1024) throw new Error("Ask V files must be 5 MB or smaller.");
  const document = await readWorkDocumentDraft(picked); current();
  // React Native cannot construct a Blob from an ArrayBuffer. Use its existing
  // file-URI transport, as the camera/photo uploader does, after native validation.
  const local = await fetch(picked.uri); current();
  if (!local.ok) throw new Error("Document is no longer available on this device");
  const blob = await local.blob(); current();
  if (blob.size !== document.byteSize) throw new Error("Document changed before upload");
  const descriptor = await apiFetch<{uploadURL: string; objectPath: string}>("/api/storage/uploads/request-url", {
    method: "POST", body: JSON.stringify({ name: "Document.pdf", size: document.byteSize, contentType: document.contentType }),
  }, scope); current();
  const target = new URL(descriptor.uploadURL, getApiBase());
  if (target.origin !== new URL(getApiBase()).origin || !/^\/api\/storage\/upload\/[a-f0-9-]{36}$/i.test(target.pathname)) throw new Error("Unexpected upload destination");
  const uploaded = await fetch(target.href, {method: "PUT", headers:{"Content-Type":document.contentType}, body:blob}); current();
  if (!uploaded.ok) throw new Error("Document upload failed");
  const finalized = await apiFetch<{objectPath: string}>("/api/storage/uploads/finalize", {
    method:"POST",body:JSON.stringify({objectURL:descriptor.uploadURL,visibility:"private"}),
  }, scope); current();
  if (finalized.objectPath !== descriptor.objectPath) throw new Error("Document upload was not verified");
  return { path: document.contentType === "application/pdf" ? `/api/storage${finalized.objectPath}` : finalized.objectPath, scope };
}
