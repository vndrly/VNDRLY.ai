export const ASKV_ATTACHMENT_ACCEPT = ".png,.jpg,.jpeg,.gif,.webp,.pdf,.docx,.txt,.md,.csv,.json";
const types: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain", md: "text/markdown", csv: "text/csv", json: "application/json",
};
export type AskVAttachment = { name: string; path: string };
export const hasAskVAttachments = (text: string) => /\]\((?:\/api\/storage)?\/objects\/uploads\/[a-f0-9-]{36}\)/i.test(text);
export function askVAttachmentMessage(text: string, files: AskVAttachment[]) {
  return [text.trim() || (files.length ? "Please review and discuss the attached files with me." : ""),
    ...files.map(file => `[${file.name.replace(/[\[\]\r\n]/g, "_").slice(0, 150)}](${file.path})`)].filter(Boolean).join("\n");
}
export async function uploadAskVAttachment(file: File, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<AskVAttachment> {
  const contentType = types[file.name.split(".").pop()?.toLowerCase() ?? ""];
  if (!contentType) throw new Error("Choose an image, PDF, Word (.docx), TXT, Markdown, CSV or JSON file.");
  if (!file.size || file.size > 5 * 1024 * 1024) throw new Error("Files must be between 1 byte and 5 MB.");
  if ((contentType.startsWith("text/") || contentType === "application/json") && file.size > 100_000) throw new Error("Text documents must be 100 KB or smaller.");
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const descriptor = await fetcher(`${base}/api/storage/uploads/request-url`, {
    method: "POST", credentials: "include", signal, headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: file.name, size: file.size, contentType }),
  });
  if (!descriptor.ok) throw new Error("Could not start the upload.");
  const { uploadURL, objectPath } = await descriptor.json();
  if (typeof objectPath !== "string" || !/^\/objects\/uploads\/[a-f0-9-]{36}$/i.test(objectPath)) throw new Error("Invalid upload reference.");
  const url = new URL(uploadURL, window.location.origin);
  if (url.origin !== window.location.origin || !url.pathname.startsWith(`${base}/api/storage/upload/`)) throw new Error("Unexpected upload destination.");
  const upload = await fetcher(url.href, { method: "PUT", credentials: "include", signal, headers: { "Content-Type": contentType }, body: file });
  if (!upload.ok) throw new Error("The upload failed. Please try again.");
  signal.throwIfAborted();
  const finalized = await fetcher(`${base}/api/storage/uploads/finalize`, { method: "POST", credentials: "include", signal,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ objectURL: uploadURL, visibility: "private" }) });
  if (!finalized.ok || (await finalized.json()).objectPath !== objectPath) throw new Error("Could not verify the private attachment.");
  return { name: file.name, path: objectPath };
}
