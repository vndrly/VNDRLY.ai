import { createHash, randomUUID } from "node:crypto";
import { z } from "zod/v4";
import {
  ConnectorError,
  gmail,
  graph,
  segment,
  type Provider,
} from "./providers";
export const attachmentSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(200)
    .refine((s) => !/[\r\n]/.test(s)),
  type: z.string().regex(/^[\w.+-]+\/[\w.+-]+$/),
  data: z
    .string()
    .max(2800000)
    .regex(/^[A-Za-z0-9+/]*={0,2}$/),
});
export const mailSchema = z
  .object({
    to: z.array(z.email()).max(100),
    cc: z.array(z.email()).max(100).default([]),
    bcc: z.array(z.email()).max(100).default([]),
    subject: z
      .string()
      .max(998)
      .refine((s) => !/[\r\n]/.test(s)),
    text: z.string().max(200000),
    attachments: z.array(attachmentSchema).max(10).default([]),
    replyId: z.string().max(2048).optional(),
    draftId: z.string().max(2048).optional(),
    mode: z.enum(["new", "reply", "forward"]).default("new"),
  })
  .refine(
    (m) =>
      m.attachments.reduce(
        (n, a) => n + Buffer.from(a.data, "base64").length,
        0,
      ) <= 2000000,
    "Attachments must total 2 MB or less",
  );
export type MailInput = z.infer<typeof mailSchema>;
function decodeMailEntities(value: string): string {
  const named: Record<string, string> = { nbsp: " ", lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", colon: ":" };
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
    if (name[0] !== "#") return named[name.toLowerCase()] ?? entity;
    const point = name[1]?.toLowerCase() === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : entity;
  });
}
export function textOnly(html: string) {
  // Emit inert text only, retaining destinations that would otherwise be lost.
  const links: string[] = [];
  const text = html
    .replace(/<(script|style|head|iframe|object)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a\s*>/gi,
      (_all, quoted: string, single: string, bare: string, label: string) => {
        const target = decodeMailEntities(quoted ?? single ?? bare).trim();
        try {
          const url = new URL(target);
          if (!/[\r\n\u0000-\u001f<>]/.test(target) &&
              ((["https:", "http:"].includes(url.protocol) && !url.username && !url.password) || url.protocol === "mailto:")) {
            // Insert destinations after stripping tags, so URL text cannot become markup.
            const marker = `\u0000MAIL_LINK_${links.length}\u0000`;
            links.push(target);
            return `${label} (${marker})`;
          }
        } catch { /* Retain the visible label of an invalid destination. */ }
        return label;
      })
    .replace(/<\/(p|div|li|tr|h[1-6])>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return decodeMailEntities(text).replace(/\u0000MAIL_LINK_(\d+)\u0000/g, (_all, index: string) => links[Number(index)] ?? "");
}

function assertMail(p: Provider) {
  if (p !== "gmail" && p !== "outlook")
    throw new ConnectorError("mail_account_required", 400);
}
function nextGraph(value: any, prefix: string) {
  if (!value?.["@odata.nextLink"]) return undefined;
  const u = new URL(value["@odata.nextLink"]);
  const endpoint = prefix.slice(prefix.lastIndexOf("/") + 1);
  if (
    u.origin !== "https://graph.microsoft.com" ||
    !u.pathname.startsWith("/v1.0/me/") ||
    u.pathname.split("/").at(-1) !== endpoint ||
    !u.search
  )
    throw new ConnectorError("invalid_provider_cursor");
  // Graph may canonicalize a folder URL in nextLink. Keep only its paging
  // parameters and reapply them to the selected folder on the next request.
  return Buffer.from(u.search).toString("base64url");
}
function pageGraph(
  cursor: string | undefined,
  prefix: string,
  initial: string,
) {
  if (!cursor) return initial;
  const query = Buffer.from(cursor, "base64url").toString();
  if (!query.startsWith("?")) throw new ConnectorError("invalid_cursor", 400);
  const params = new URLSearchParams(query);
  if (
    ![...params.keys()].every(key => ["$top", "$select", "$orderby", "$search", "$filter", "$skip", "$skiptoken"].includes(key)) ||
    !["$skip", "$skiptoken"].some(key => params.has(key)) ||
    (params.has("$top") && (!/^\d+$/.test(params.get("$top")!) || Number(params.get("$top")) > 50))
  )
    throw new ConnectorError("invalid_cursor", 400);
  return prefix + query;
}
export async function inboxSummary(p: Provider, t: string, folder?: string) {
  assertMail(p);
  const value = p === "gmail"
    ? await gmail(t, "/labels/" + segment(folder || "INBOX"))
    : await graph(t, "/me/mailFolders/" + segment(folder || "inbox") + "?$select=id,totalItemCount,unreadItemCount");
  return { total: p === "gmail" ? value.messagesTotal : value.totalItemCount, unread: (p === "gmail" ? value.messagesUnread : value.unreadItemCount) ?? 0 };
}
// Resolve Outlook system-folder identities rather than guessing from display names.
const outlookFolderKinds = new Map<string, { expires: number; value: Promise<Map<string, string | null>> }>();
const outlookSystemAliases: Record<string, string | null> = {
 inbox: "Inbox", sentitems: "Sent", drafts: "Drafts", junkemail: "Junk", deleteditems: "Deleted",
 archive: null, clutter: null, conflicts: null, conversationhistory: null, localfailures: null,
 outbox: null, recoverableitemsdeletions: null, scheduled: null, searchfolders: null,
 serverfailures: null, syncissues: null,
};
async function outlookNavigationKinds(token: string) {
 const key = createHash("sha256").update(token).digest("hex");
 const saved = outlookFolderKinds.get(key);
 if (saved && saved.expires > Date.now()) return saved.value;
 const aliases = Object.keys(outlookSystemAliases);
 const value = graph(token, "/$batch", "POST", { requests: aliases.map((alias, index) => ({ id: String(index), method: "GET", url: "/me/mailFolders/" + alias + "?$select=id" })) }).then(result => {
  if (!Array.isArray(result.responses) || result.responses.length !== aliases.length) throw new ConnectorError("provider_request_failed", 502);
  const kinds = new Map<string, string | null>();
  for (const response of result.responses) {
   const alias = aliases[Number(response.id)];
   if (!alias || ![200,404].includes(response.status)) throw new ConnectorError("provider_request_failed", 502);
   if (response.status === 200 && typeof response.body?.id === "string") kinds.set(response.body.id, outlookSystemAliases[alias]);
  }
  return kinds;
 }).catch(error => { outlookFolderKinds.delete(key); throw error; });
 if (outlookFolderKinds.size >= 100) outlookFolderKinds.delete(outlookFolderKinds.keys().next().value!);
 outlookFolderKinds.set(key, { expires: Date.now() + 15 * 60_000, value });
 return value;
}
export async function folders(
  p: Provider,
  t: string,
  parent?: string,
  cursor?: string,
) {
  assertMail(p);
  if (p === "gmail") {
    const r = await gmail(t, "/labels");
    const standard = ["INBOX", "SENT", "DRAFT", "SPAM", "TRASH"];
    return {
      items: (r.labels || [])
        .filter(
          (l: any) =>
            standard.includes(l.id) || l.type === "user",
        )
        .sort((a: any, b: any) => {
          const rank = (id: string) => standard.includes(id) ? standard.indexOf(id) : standard.length;
          return rank(a.id) - rank(b.id) || a.name.localeCompare(b.name);
        })
        .map((l: any) => ({
          id: l.id,
          name:
            (
              {
                INBOX: "Inbox",
                SENT: "Sent",
                DRAFT: "Drafts",
                SPAM: "Junk",
                TRASH: "Deleted",
                ALL: "All mail",
              } as Record<string, string>
            )[l.id] || l.name,
          children: 0,
          kind: l.type === "user" ? "user" : "system",
        })),
    };
  }
  const path = parent
    ? `/me/mailFolders/${segment(parent)}/childFolders`
    : "/me/mailFolders";
  const [r, kinds] = await Promise.all([graph(
    t,
    pageGraph(cursor, path, `${path}?$top=100&includeHiddenFolders=false`),
  ), outlookNavigationKinds(t)]);
  return {
    items: (r.value || []).filter((f: any) => !f.isHidden && (!kinds.has(f.id) || kinds.get(f.id) !== null)).map((f: any) => ({
      id: f.id,
      name: kinds.get(f.id) ?? f.displayName,
      kind: kinds.has(f.id) ? "system" : "user",
      unread: f.unreadItemCount,
      total: f.totalItemCount,
      children: f.childFolderCount,
    })),
    next: nextGraph(r, path),
  };
}
export const folderNameSchema = z.string().trim().min(1).max(200).refine(value => !/[\r\n\x00-\x1f]/.test(value));
export async function createFolder(p: Provider, t: string, name: string, parent?: string) {
  assertMail(p);
  name = folderNameSchema.parse(name);
  if (p === "gmail") {
    const result = await gmail(t, "/labels", "POST", { name, labelListVisibility: "labelShow", messageListVisibility: "show" });
    return { id: result.id, name: result.name, children: 0, kind: "user" };
  }
  const path = parent ? `/me/mailFolders/${segment(parent)}/childFolders` : "/me/mailFolders";
  const result = await graph(t, path, "POST", { displayName: name });
  return { id: result.id, name: result.displayName, children: result.childFolderCount || 0, kind: "user" };
}
export async function folderCounts(p: Provider, t: string, parent?: string, cursor?: string) {
  const result = await folders(p, t, parent, cursor);
  if (p !== "gmail") return Object.fromEntries(result.items.map((f: any) => [f.id, f.total]));
  const totals: Record<string, number> = {};
  let next = 0;
  await Promise.all(Array.from({length: Math.min(5, result.items.length)}, async () => {
    while (next < result.items.length) {
      const folder = result.items[next++];
      const detail = await gmail(t, `/labels/${segment(folder.id)}`);
      totals[folder.id] = detail.messagesTotal;
    }
  }));
  return totals;
}
function outlookMessage(m: any) {
  return {
    id: m.id,
    subject: m.subject || "(No subject)",
    from: m.from?.emailAddress?.address || "",
    to: (m.toRecipients || []).map((v: any) => v.emailAddress.address),
    cc: (m.ccRecipients || []).map((v: any) => v.emailAddress.address),
    bcc: (m.bccRecipients || []).map((v: any) => v.emailAddress.address),
    text:
      m.body?.contentType?.toLowerCase() === "html"
        ? textOnly(m.body.content)
        : m.body?.content || m.bodyPreview || "",
    date: m.receivedDateTime || m.sentDateTime,
    unread: !m.isRead,
    starred: m.flag?.flagStatus === "flagged",
    draftId: m.isDraft ? m.id : undefined,
    hasAttachments: m.hasAttachments,
    attachments: [],
  };
}
function gmailMessage(m: any) {
  const headers = m.payload?.headers || [],
    h = (n: string) =>
      headers.find((v: any) => v.name.toLowerCase() === n)?.value || "";
  const attachments: any[] = [];
  let plain = "",
    html = "";
  function walk(part: any) {
    const disposition = (part.headers ?? []).find((h: any) => h.name?.toLowerCase() === "content-disposition")?.value ?? "";
    const embeddedFile = part.body?.data && part.mimeType &&
      !["text/plain", "text/html"].includes(part.mimeType.toLowerCase()) &&
      !part.mimeType.toLowerCase().startsWith("multipart/");
    if (part.filename || part.body?.attachmentId || (/^attachment\b/i.test(disposition) && part.body?.data) || embeddedFile)
      attachments.push({
        id: part.body?.attachmentId || `part:${part.partId}`,
        name: part.filename || `attachment-${part.partId ?? attachments.length}`,
        type: part.mimeType,
        size: part.body?.size || 0,
      });
    else if (part.body?.data) {
      const body = Buffer.from(part.body.data, "base64url").toString("utf8");
      if (part.mimeType === "text/plain") plain += body;
      else if (part.mimeType === "text/html") html += body;
    }
    (part.parts || []).forEach(walk);
  }
  if (m.payload) walk(m.payload);
  return {
    id: m.id,
    threadId: m.threadId,
    subject: h("subject") || "(No subject)",
    from: h("from"),
    to: h("to") ? [h("to")] : [],
    cc: h("cc") ? [h("cc")] : [],
    bcc: h("bcc") ? [h("bcc")] : [],
    text: plain || textOnly(html) || m.snippet || "",
    date: new Date(Number(m.internalDate) || 0).toISOString(),
    unread: (m.labelIds || []).includes("UNREAD"),
    starred: (m.labelIds || []).includes("STARRED"),
    isDraft: (m.labelIds || []).includes("DRAFT"),
    messageId: h("message-id"),
    references: h("references"),
    attachments,
  };
}
type OldestMailSnapshot = { scope: string; ids: string[]; expires: number };
const oldestMailSnapshots = new Map<string, OldestMailSnapshot>();
const oldestSnapshotLifetime = 5 * 60_000;
async function oldestGmailPage(t: string, folder: string, cursor: string | undefined, q: string | undefined, limit: number) {
  if (folder === "DRAFT") throw new ConnectorError("gmail_drafts_oldest_sort_unavailable", 422);
  const scope = createHash("sha256").update(JSON.stringify([t, folder, q ?? ""])).digest("hex");
  const now = Date.now();
  for (const [id, entry] of oldestMailSnapshots) if (entry.expires <= now) oldestMailSnapshots.delete(id);
  let snapshot: OldestMailSnapshot | undefined, id: string, offset = 0;
  if (cursor) {
    const match = /^gmail-oldest:([0-9a-f-]{36}):(\d+)$/.exec(cursor);
    if (!match) throw new ConnectorError("invalid_cursor", 400);
    id = match[1]; offset = Number(match[2]); snapshot = oldestMailSnapshots.get(id);
    if (!snapshot || snapshot.scope !== scope || !Number.isSafeInteger(offset) || offset > snapshot.ids.length)
      throw new ConnectorError("mail_snapshot_expired_or_invalid", 409);
  } else {
    // Gmail guarantees newest-first message IDs. Read the entire bounded ID
    // index before reversing it; reversing individual display pages is wrong.
    // No message bodies/metadata are indexed, persisted, or logged.
    const ids: string[] = [], seen = new Set<string>(), tokens = new Set<string>();
    let pageToken: string | undefined;
    for (let page = 0; page < 20; page++) {
      const params = new URLSearchParams({maxResults:"500", labelIds:folder, includeSpamTrash:"true"});
      if (q) params.set("q", q);
      if (pageToken) params.set("pageToken", pageToken);
      const value = await gmail(t, `/messages?${params}`);
      for (const row of value.messages ?? []) {
        if (typeof row.id !== "string" || row.id.length > 256) throw new ConnectorError("invalid_provider_message");
        if (!seen.has(row.id)) { seen.add(row.id); ids.push(row.id); }
      }
      if (ids.length > 10_000) throw new ConnectorError("gmail_oldest_mailbox_limit", 422);
      pageToken = value.nextPageToken;
      if (!pageToken) break;
      if (page === 19 || tokens.has(pageToken)) throw new ConnectorError("gmail_oldest_mailbox_limit", 422);
      tokens.add(pageToken);
    }
    snapshot = {scope, ids:ids.reverse(), expires:Date.now() + oldestSnapshotLifetime};
    id = randomUUID();
    while (oldestMailSnapshots.size >= 16) oldestMailSnapshots.delete(oldestMailSnapshots.keys().next().value!);
    oldestMailSnapshots.set(id, snapshot);
  }
  const end = Math.min(offset + limit, snapshot.ids.length);
  return { rows:snapshot.ids.slice(offset, end).map(id => ({id})), next:end < snapshot.ids.length ? `gmail-oldest:${id}:${end}` : undefined };
}
export async function messages(
  p: Provider,
  t: string,
  folder: string,
  cursor?: string,
  q?: string,
  limit?: number,
  sort: "newest" | "oldest" = "newest",
) {
  assertMail(p);
  if (p === "outlook") {
    const urgentOnly = q === "importance:high";
    if (q && !urgentOnly && sort === "oldest") throw new ConnectorError("outlook_search_oldest_sort_unavailable", 422);
    const path = `/me/mailFolders/${segment(folder)}/messages`,
      params = new URLSearchParams({
        $top: String(limit ?? (cursor ? 25 : 5)),
        $select:
          "id,subject,from,toRecipients,ccRecipients,bodyPreview,receivedDateTime,isRead,isDraft,hasAttachments,flag",
      });
    if (q && !urgentOnly) params.set("$search", JSON.stringify(q));
    else {
      params.set("$orderby", `receivedDateTime ${sort === "oldest" ? "asc" : "desc"}`);
      // Graph requires ordered properties first in a combined filter/orderby.
      if (urgentOnly) params.set("$filter", "receivedDateTime ge 1900-01-01T00:00:00Z and importance eq 'high'");
    }
    const r = await graph(t, pageGraph(cursor, path, `${path}?${params}`));
    return {
      items: (r.value || []).map(outlookMessage),
      next: nextGraph(r, path),
    };
  }
  const drafts = folder === "DRAFT";
  const params = new URLSearchParams({ maxResults: String(limit ?? (cursor ? 25 : 5)) });
  if (!drafts) params.set("labelIds", folder);
  if (cursor) params.set("pageToken", cursor);
  if (q) params.set("q", q);
  if (!drafts) params.set("includeSpamTrash", "true");
  const oldest = sort === "oldest" ? await oldestGmailPage(t, folder, cursor, q, limit ?? 25) : undefined;
  const r = oldest ? {nextPageToken:oldest.next} : await gmail(t, `${drafts ? "/drafts" : "/messages"}?${params}`);
  const rows = oldest?.rows ?? r[drafts ? "drafts" : "messages"] ?? [];
  const items = new Array(rows.length);
  let nextIndex = 0;
  // Keep ten requests in flight without making each batch wait for its slowest item.
  await Promise.all(Array.from({ length: Math.min(10, rows.length) }, async () => {
    while (nextIndex < rows.length) {
      const index = nextIndex++;
      const v = rows[index];
      items[index] = {
        ...gmailMessage(await gmail(t,
          `/messages/${segment(drafts ? v.message.id : v.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From`)),
        ...(drafts ? { draftId: v.id } : {}),
      };
    }
  }));
  return { items, next: r.nextPageToken };
}
export async function message(p: Provider, t: string, id: string) {
  assertMail(p);
  if (p === "gmail")
    return gmailMessage(await gmail(t, `/messages/${segment(id)}?format=full`));
  const m = outlookMessage(await graph(t, `/me/messages/${segment(id)}`));
  const a = await graph(
    t,
    `/me/messages/${segment(id)}/attachments?$select=id,name,contentType,size`,
  );
  return {
    ...m,
    attachments: (a.value || [])
      .filter(
        (a: any) => a["@odata.type"] === "#microsoft.graph.fileAttachment",
      )
      .map((a: any) => ({
        id: a.id,
        name: a.name,
        type: a.contentType,
        size: a.size,
      })),
  };
}
export async function attachment(
  p: Provider,
  t: string,
  id: string,
  attachmentId: string,
) {
  assertMail(p);
  if (p === "outlook") {
    const a = await graph(
      t,
      `/me/messages/${segment(id)}/attachments/${segment(attachmentId)}`,
    );
    if (!a.contentBytes)
      throw new ConnectorError("attachment_unavailable", 404);
    return { data: a.contentBytes };
  }
  if (attachmentId.startsWith("part:")) {
    const m = await gmail(t, `/messages/${segment(id)}?format=full`);
    let data: string | undefined;
    function find(part: any) {
      if (part.partId === attachmentId.slice(5)) data = part.body?.data;
      (part.parts || []).forEach(find);
    }
    find(m.payload);
    if (!data) throw new ConnectorError("attachment_unavailable", 404);
    return { data: Buffer.from(data, "base64url").toString("base64") };
  }
  const a = await gmail(
    t,
    `/messages/${segment(id)}/attachments/${segment(attachmentId)}`,
  );
  return { data: Buffer.from(a.data, "base64url").toString("base64") };
}
const encoded = (s: string) =>
  `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`;
const lines = (s: string) => s.match(/.{1,76}/g)?.join("\r\n") || "";
export function mime(
  input: MailInput,
  from: string,
  reply?: { messageId: string; references: string },
) {
  const boundary = `vndrly_${randomUUID()}`;
  const headers = [
    `From: ${from}`,
    `To: ${input.to.join(", ")}`,
    `Cc: ${input.cc.join(", ")}`,
    `Bcc: ${input.bcc.join(", ")}`,
    `Subject: ${encoded(input.subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
  ];
  if (reply?.messageId && !/[\r\n]/.test(reply.messageId + reply.references))
    headers.push(
      `In-Reply-To: ${reply.messageId}`,
      `References: ${(reply.references + " " + reply.messageId).trim()}`,
    );
  const parts = [
    `--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${lines(Buffer.from(input.text).toString("base64"))}`,
  ];
  for (const a of input.attachments)
    parts.push(
      `--${boundary}\r\nContent-Type: ${a.type}\r\nContent-Disposition: attachment; filename="${encoded(a.name)}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${lines(a.data)}`,
    );
  return Buffer.from(
    headers.join("\r\n") +
      "\r\n\r\n" +
      parts.join("\r\n") +
      `\r\n--${boundary}--\r\n`,
  ).toString("base64url");
}
function assertForwardAttachmentLimit(originals: {size?: number}[], input: MailInput, more = false) {
  const added = input.attachments.reduce((n, a) => n + Buffer.from(a.data, "base64").length, 0);
  if (more || originals.length + input.attachments.length > 10 || originals.reduce((n, a) => n + (a.size ?? 0), 0) + added > 2_000_000)
    throw new ConnectorError("forward_attachments_exceed_limit", 413);
}
export async function writeMail(
  p: Provider,
  t: string,
  label: string,
  input: MailInput,
  draft: boolean,
) {
  assertMail(p);
  if (!draft && !input.to.length)
    throw new ConnectorError("recipient_required", 400);
  if (input.mode === "forward" && !input.replyId) throw new ConnectorError("forward_source_required", 400);
  if (p === "gmail") {
    if (input.mode === "forward") {
      const original = await message(p, t, input.replyId!);
      assertForwardAttachmentLimit(original.attachments, {...input, attachments:[]});
      const inherited: MailInput["attachments"] = [];
      for (const file of original.attachments) {
        const value = await attachment(p, t, input.replyId!, file.id);
        inherited.push({name:file.name, type:file.type, data:value.data});
      }
      const added = input.attachments.filter(a => !inherited.some(original => original.name === a.name && original.type === a.type && original.data === a.data));
      const validated = mailSchema.safeParse({...input, attachments:[...inherited, ...added]});
      if (!validated.success) throw new ConnectorError("forward_attachments_exceed_limit", 413);
      input = validated.data;
    }
    const reply =
      input.mode === "reply" && input.replyId
        ? await message(p, t, input.replyId)
        : undefined;
    const raw = mime(input, label, reply as any),
      body = {
        raw,
        ...(reply && "threadId" in reply ? { threadId: reply.threadId } : {}),
      };
    if (draft)
      return gmail(
        t,
        input.draftId ? `/drafts/${segment(input.draftId)}` : "/drafts",
        input.draftId ? "PUT" : "POST",
        { message: body },
      );
    if (input.draftId)
      return gmail(t, "/drafts/send", "POST", {
        id: input.draftId,
        message: body,
      });
    return gmail(t, "/messages/send", "POST", body);
  }
  const recipients = (values: string[]) =>
    values.map((address) => ({ emailAddress: { address } }));
  const body = {
    subject: input.subject,
    body: { contentType: "Text", content: input.text },
    toRecipients: recipients(input.to),
    ccRecipients: recipients(input.cc),
    bccRecipients: recipients(input.bcc),
  };
  let id = input.draftId;
  let previousAttachments: { id: string; name?: string; contentType?: string; contentBytes?: string; size?: number }[] = [];
  if (id) {
    const existing = await graph(
      t,
      `/me/messages/${segment(id)}?$select=isDraft`,
    );
    if (!existing.isDraft) throw new ConnectorError("draft_required", 400);
    const existingFiles = await graph(t, `/me/messages/${segment(id)}/attachments?$select=${input.mode === "forward" ? "id,name,contentType,contentBytes,size" : "id"}`);
    previousAttachments = existingFiles.value || [];
    if (input.mode === "forward") {
      input = {...input, attachments:input.attachments.filter(a => !previousAttachments.some(existing => existing.name === a.name && existing.contentType === a.type && existing.contentBytes === a.data))};
      assertForwardAttachmentLimit(previousAttachments, input, !!existingFiles["@odata.nextLink"]);
    }
    await graph(t, `/me/messages/${segment(id)}`, "PATCH", body);
  } else if (input.mode === "forward") {
    const originals = await graph(t, `/me/messages/${segment(input.replyId!)}/attachments?$select=id,size`);
    assertForwardAttachmentLimit(originals.value ?? [], input, !!originals["@odata.nextLink"]);
    const r = await graph(t, `/me/messages/${segment(input.replyId!)}/createForward`, "POST", {});
    id = r.id;
    await graph(t, `/me/messages/${segment(id!)}`, "PATCH", body);
  } else if (input.mode === "reply" && input.replyId) {
    const r = await graph(
      t,
      `/me/messages/${segment(input.replyId)}/createReply`,
      "POST",
      {},
    );
    id = r.id;
    await graph(t, `/me/messages/${segment(id!)}`, "PATCH", body);
  } else {
    const r = await graph(t, "/me/messages", "POST", body);
    id = r.id;
  }
  for (const a of input.attachments) {
    if (input.mode === "forward" && previousAttachments.some(existing => existing.name === a.name && existing.contentType === a.type && existing.contentBytes === a.data)) continue;
    await graph(t, `/me/messages/${segment(id!)}/attachments`, "POST", {
      "@odata.type": "#microsoft.graph.fileAttachment",
      name: a.name,
      contentType: a.type,
      contentBytes: a.data,
    });
  }
  for (const a of input.mode === "forward" ? [] : previousAttachments)
    await graph(
      t,
      `/me/messages/${segment(id!)}/attachments/${segment(a.id)}`,
      "DELETE",
    );
  if (!draft) await graph(t, `/me/messages/${segment(id!)}/send`, "POST");
  return { id, sent: !draft };
}
export async function mutateMail(
  p: Provider,
  t: string,
  id: string,
  action: string,
  destination?: string,
  source?: string,
) {
  assertMail(p);
  if (action === "star" || action === "unstar") {
    if (p === "outlook") return graph(t, `/me/messages/${segment(id)}`, "PATCH", {flag:{flagStatus:action === "star" ? "flagged" : "notFlagged"}});
    return gmail(t, `/messages/${segment(id)}/modify`, "POST", {addLabelIds:action === "star" ? ["STARRED"] : [], removeLabelIds:action === "unstar" ? ["STARRED"] : []});
  }
  if (p === "outlook") {
    if (action === "read" || action === "unread")
      return graph(t, `/me/messages/${segment(id)}`, "PATCH", {
        isRead: action === "read",
      });
    return graph(t, `/me/messages/${segment(id)}/move`, "POST", {
      destinationId:
        action === "trash"
          ? "deleteditems"
          : action === "archive"
            ? "archive"
            : destination,
    });
  }
  if (action === "trash")
    return gmail(t, `/messages/${segment(id)}/trash`, "POST", {});
  return gmail(t, `/messages/${segment(id)}/modify`, "POST", {
    addLabelIds:
      action === "unread"
        ? ["UNREAD"]
        : action === "move" && destination
          ? [destination]
          : [],
    removeLabelIds:
      action === "read"
        ? ["UNREAD"]
        : action === "archive" || action === "move"
          ? [action === "move" ? source || "INBOX" : "INBOX"].filter(label => label !== destination)
          : [],
  });
}
