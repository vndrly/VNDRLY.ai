import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { openExternal, saveFile, useAdmin } from "../../shared/context";
import { useCachedRemote, useRemote } from "../../shared/data";
import { Card, Icon, Notice } from "../../shared/ui";
import { useFileSelections } from "./fileSelections";
import { VwinField, VwinPill, VwinSelect } from "./vwinControls";
import { friendlyError, list, utf8Base64, type RecordData } from "./model";

const editable = new Set(["draft", "in_progress", "pending_review", "completed", "kicked_back"]);

function when(value: unknown) {
  if (!value) return "—";
  const date = new Date(String(value));
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : String(value);
}

function money(value: unknown) {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount.toLocaleString("en-US", { style: "currency", currency: "USD" }) : "—";
}

function ago(value: unknown) {
  const time = new Date(String(value)).getTime();
  if (!Number.isFinite(time)) return "—";
  const seconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

function fileName(url: string) {
  try { return decodeURIComponent(url.includes("#file=") ? url.split("#file=")[1] : url.split(/[?#]/)[0].split("/").pop() || "Attachment"); }
  catch { return "Attachment"; }
}

export function TicketPageLogCard({ id }: { id: number }) {
  const { api, brand, identity, uploadFile } = useAdmin();
  const comments = useCachedRemote<RecordData[]>(`ticket-comments:${id}`, () => api.get(`/api/tickets/${id}/comments`));
  const files = useFileSelections();
  const [note, setNote] = useState("");
  const [attachments, setAttachments] = useState<string[]>([]);
  const [composerHeight, setComposerHeight] = useState(80);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [removing, setRemoving] = useState<number | null>(null);
  const [seenOpen, setSeenOpen] = useState<number | null>(null);
  const [seenBy, setSeenBy] = useState<Record<number, RecordData[]>>({});
  const rows = list(comments.data);
  const iconTop = Math.max(8, (composerHeight - 30) / 2);
  async function attach() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const file = await files.pick("ticket-log", "file", { accept: "image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv" });
      if (!file) return;
      const upload = await api.post<RecordData>("/api/storage/uploads/request-url", { name: file.name, size: file.size, contentType: file.mimeType });
      files.assertCurrent(file.selectionId);
      await uploadFile(String(upload.uploadURL), {}, file.selectionId);
      files.assertCurrent(file.selectionId);
      await api.post("/api/storage/uploads/finalize", { objectURL: upload.uploadURL, visibility: "private" });
      setAttachments((current) => [...current, `/api/storage${upload.objectPath}#file=${encodeURIComponent(file.name)}`]);
      await files.complete(file.selectionId);
    } catch (reason) {
      setError(friendlyError(reason));
    } finally {
      setBusy(false);
    }
  }
  async function post() {
    const content = note.trim();
    if (busy || (!content && attachments.length === 0)) return;
    setBusy(true);
    setError("");
    try {
      await api.post(`/api/tickets/${id}/comments`, { content, attachments });
      setNote("");
      setAttachments([]);
      setComposerHeight(80);
      await comments.reload();
    } catch (reason) {
      setError(friendlyError(reason));
    } finally {
      setBusy(false);
    }
  }
  async function saveEdit(commentId: number) {
    const content = editText.trim();
    if (!content || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.patch(`/api/tickets/${id}/comments/${commentId}`, { content });
      setEditing(null);
      await comments.reload();
    } catch (reason) {
      setError(friendlyError(reason));
    } finally {
      setBusy(false);
    }
  }
  async function remove(commentId: number) {
    setBusy(true);
    setError("");
    try {
      await api.delete(`/api/tickets/${id}/comments/${commentId}`);
      setRemoving(null);
      await comments.reload();
    } catch (reason) {
      setError(friendlyError(reason));
    } finally {
      setBusy(false);
    }
  }
  async function toggleSeen(commentId: number) {
    if (seenOpen === commentId) { setSeenOpen(null); return; }
    setSeenOpen(commentId);
    if (seenBy[commentId]) return;
    try {
      const people = list(await api.get(`/api/tickets/${id}/comments/${commentId}/seen-by`));
      setSeenBy((current) => ({ ...current, [commentId]: people }));
    } catch (reason) {
      setError(friendlyError(reason));
    }
  }
  return (
    <Card title="Log" icon="message-square" testID="ticket-comments-panel" style={styles.card} titleAccessory={<View style={styles.logMeta}><Text style={styles.muted}>{comments.data ? `${rows.length} ${rows.length === 1 ? "note" : "notes"}` : "—"}</Text><Text style={styles.live}><Text style={styles.liveDot}>● </Text>{comments.data ? "Live" : "Connecting…"}</Text></View>}>
      <View style={styles.composer}>
        <TextInput accessibilityLabel="Add a note" testID="ticket-comments-composer" value={note} onChangeText={setNote} placeholder="Add a note…" placeholderTextColor="#c2c9d1" multiline textAlignVertical="top" onContentSizeChange={(event) => setComposerHeight(Math.max(80, event.nativeEvent.contentSize.height + 16))} style={[styles.composerInput, { borderColor: brand.primary, height: composerHeight }]} />
        <Pressable accessibilityRole="button" accessibilityLabel="Attach photo or document" testID="ticket-comments-attach" disabled={busy} onPress={() => void attach()} style={[styles.attach, { top: iconTop }]}><Icon name="plus" size={20} color="#ffffff" /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Post" testID="ticket-comments-submit" disabled={busy || (!note.trim() && attachments.length === 0)} onPress={() => void post()} style={[styles.send, { top: iconTop }]}><Icon name="arrow-up" size={20} color={note.trim() || attachments.length ? "#ffffff" : "#8d969f"} /></Pressable>
      </View>
      {attachments.map((item) => <Text key={item} style={styles.muted}>{fileName(item)}</Text>)}
      {error ? <Notice>{error}</Notice> : null}
      {comments.error ? <Notice>{comments.error}</Notice> : null}
      {comments.data && rows.length === 0 ? <Text style={styles.muted}>No comments yet. Start the conversation.</Text> : null}
      {rows.map((row) => {
        const commentId = Number(row.id);
        const mine = row.createdById === identity.userId;
        const removed = !!row.deletedAt;
        const filesOnNote = list(row.attachments).map(String);
        return (
          <View key={String(row.id)} style={[styles.tile, { borderColor: brand.primary }]}>
            <View style={styles.logMeta}>
              <Text style={styles.strong}>{String(row.createdByName || "Unknown")}</Text>
              {row.createdByRole ? <Text style={styles.role}>{String(row.createdByRole).replaceAll("_", " ")}</Text> : null}
              <Text style={styles.muted}>{`· ${ago(row.createdAt)}`}</Text>
              {list(row.editHistory).length && !removed ? <Text style={styles.muted}>edited</Text> : null}
              {removed ? <Text style={styles.removed}>{`· Removed by ${row.deletedByName || "Unknown"} · ${ago(row.deletedAt)}`}</Text> : null}
            </View>
            {editing === commentId ? (
              <View style={styles.form}>
                <TextInput accessibilityLabel="Edit note" value={editText} onChangeText={setEditText} multiline style={[styles.composerInput, { borderColor: brand.primary, height: 80 }]} />
                <View style={styles.logMeta}><VwinPill disabled={busy || !editText.trim()} onPress={() => void saveEdit(commentId)}>Save</VwinPill><VwinPill onPress={() => setEditing(null)}>Cancel</VwinPill></View>
              </View>
            ) : <Text style={styles.body}>{String(removed ? "[removed]" : row.content || "")}</Text>}
            {!removed && filesOnNote.length ? <View style={styles.logMeta}>{filesOnNote.map((item) => <Text key={item} style={styles.link} onPress={() => void openExternal(item.startsWith("http") ? item : `https://vndrly.ai${item.split("#")[0]}`)}>{fileName(item)}</Text>)}</View> : null}
            <View style={styles.logMeta}>
              <Pressable accessibilityRole="button" onPress={() => void toggleSeen(commentId)}><Text style={styles.muted}>{`Seen by ${Number(row.seenCount || list(row.seenBy).length || 0)}`}</Text></Pressable>
              {mine && !removed ? <Pressable accessibilityRole="button" onPress={() => { setEditing(commentId); setEditText(String(row.content || "")); }}><Text style={styles.muted}>Edit</Text></Pressable> : null}
              {(mine || identity.role === "admin") && !removed ? <Pressable accessibilityRole="button" onPress={() => setRemoving(commentId)}><Text style={styles.removed}>Remove</Text></Pressable> : null}
            </View>
            {removing === commentId ? <View style={styles.logMeta}><Text style={styles.body}>Remove this note?</Text><VwinPill disabled={busy} onPress={() => void remove(commentId)}>Remove</VwinPill><VwinPill onPress={() => setRemoving(null)}>Cancel</VwinPill></View> : null}
            {seenOpen === commentId ? <View style={styles.seen}>{(seenBy[commentId] || list(row.seenBy)).map((person) => <Text key={String(person.userId)} style={styles.muted}>{`${person.displayName || "User"} · ${ago(person.seenAt)}`}</Text>)}</View> : null}
          </View>
        );
      })}
    </Card>
  );
}

export function TicketPageAuditCard({ id }: { id: number }) {
  const { api, brand } = useAdmin();
  const trail = useCachedRemote<RecordData[]>(`ticket-transitions:${id}`, () => api.get(`/api/tickets/${id}/transitions`));
  const [kind, setKind] = useState("all");
  const [actor, setActor] = useState("all");
  const rows = list(trail.data);
  const shown = rows.filter((row) => (kind === "all" || row.toStatus === kind) && (actor === "all" || row.actorRole === actor));
  const kinds = ["all", ...Array.from(new Set(rows.map((row) => String(row.toStatus || ""))))].filter(Boolean);
  async function exportCsv() {
    const lines = ["when,actor,role,from,to,reason", ...shown.map((row) => [when(row.createdAt), row.actorName, row.actorRole, row.fromStatus, row.toStatus, row.reason].map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`).join(","))];
    await saveFile(`ticket-${id}-audit.csv`, utf8Base64(lines.join("\r\n")), "text/csv");
  }
  return (
    <Card title="Audit Trail" icon="history" testID="audit-trail" style={styles.card} titleAccessory={<Text style={styles.muted}>{trail.data ? `(${shown.length} ${shown.length === 1 ? "entry" : "entries"})` : "—"}</Text>} actions={<VwinPill disabled={!shown.length} onPress={() => void exportCsv()}>Export</VwinPill>}>
      <View style={styles.pills}>
        <View style={styles.filter}><VwinSelect label="Kind" value={kind} onChangeValue={setKind} options={kinds.map((value) => ({ value, label: value === "all" ? "All kinds" : value.replaceAll("_", " ") }))} /></View>
        <View style={styles.filter}><VwinSelect label="Actor" value={actor} onChangeValue={setActor} options={["all", "admin", "partner", "vendor", "field_employee", "system"].map((value) => ({ value, label: value === "all" ? "All actors" : value.replaceAll("_", " ") }))} /></View>
      </View>
      {trail.error ? <Notice>{trail.error}</Notice> : null}
      {trail.data && shown.length === 0 ? <Text style={styles.muted}>No audit entries match.</Text> : null}
      <View style={[styles.timeline, { borderColor: brand.primary }]}>
        {shown.map((row) => (
          <Text key={String(row.id)} style={styles.body}>{`${when(row.createdAt)} · ${row.fromStatus ? `${String(row.fromStatus).replaceAll("_", " ")} → ` : ""}${String(row.toStatus || "").replaceAll("_", " ")} · ${row.actorName || "system"}`}</Text>
        ))}
      </View>
    </Card>
  );
}

export function TicketPageUnlockCard({ id }: { id: number }) {
  const { api, contextKey, brand } = useAdmin();
  const history = useRemote<RecordData[]>(`ticket-unlocks:${contextKey}:${id}`, () => api.get(`/api/tickets/${id}/unlocks`));
  const rows = list(history.data);
  return (
    <Card title="Unlock History" icon="rotate-ccw" testID="unlock-history" style={styles.card} actions={<Text style={styles.muted}>{history.data ? `${rows.length} unlocks` : "—"}</Text>}>
      {history.error ? <Notice>{history.error}</Notice> : null}
      {history.data && rows.length === 0 ? <Text style={styles.muted}>No unlocks recorded.</Text> : null}
      <View style={[styles.timeline, { borderColor: brand.primary }]}>
        {rows.map((row, index) => (
          <View key={String(row.id)}>
            <Text style={styles.strong}>{`Unlock #${rows.length - index} · ${row.unlockedByName || "Unknown admin"}`}</Text>
            <Text style={styles.muted}>{`${when(row.unlockedAt)} · Reopened from ${String(row.previousStatus || "").replaceAll("_", " ")}`}</Text>
            {row.reason ? <Text style={styles.body}>{`Reason: ${row.reason}`}</Text> : null}
          </View>
        ))}
      </View>
    </Card>
  );
}

export function TicketPageTasksCard({ id }: { id: number }) {
  const { api, brand } = useAdmin();
  const tasks = useCachedRemote<RecordData[]>(`ticket-tasks:${id}`, () => api.get(`/api/tickets/${id}/linked-tasks`));
  const rows = list(tasks.data);
  const minutes = rows.reduce((sum, row) => sum + Number(row.minutesWorked || 0), 0);
  return (
    <Card title="Linked tasks" icon="clipboard-list" style={styles.card}>
      {tasks.error ? <Notice>{tasks.error}</Notice> : null}
      {tasks.data && rows.length === 0 ? <Text style={styles.muted}>No linked tasks.</Text> : null}
      {rows.map((row) => (
        <View key={String(row.id)} style={[styles.rowLine, { borderColor: brand.primary }]}>
          <View style={styles.flex}>
            <Text style={styles.strong}>{String(row.title || "Task")}</Text>
            {row.description ? <Text style={styles.muted}>{String(row.description)}</Text> : null}
          </View>
          <Text style={styles.body}>{`${(Number(row.minutesWorked || 0) / 60).toFixed(2)} hrs`}</Text>
        </View>
      ))}
      {rows.length ? <Text style={styles.strong}>{`Reported task hours · ${(minutes / 60).toFixed(2)} hrs`}</Text> : null}
    </Card>
  );
}

export function TicketPageCrewCard({ id }: { id: number }) {
  const { api, contextKey, downloadFile } = useAdmin();
  const crew = useRemote<{ crew?: RecordData[] }>(`ticket-crew-tracker:${contextKey}:${id}`, () => api.get(`/api/tickets/${id}/crew-tracker`));
  const rows = crew.data?.crew ?? [];
  return (
    <Card title="Crew tracker" icon="users" testID="crew-tracker-section" style={styles.card} actions={<VwinPill onPress={() => void downloadFile(`/api/tickets/${id}/schedule.ics`, `ticket-${id}.ics`)}>Download calendar</VwinPill>}>
      {crew.error ? <Notice>{crew.error}</Notice> : null}
      {crew.data && rows.length === 0 ? <Text style={styles.muted}>No crew is scheduled on this ticket.</Text> : null}
      {rows.map((row) => (
        <View key={String(row.employeeId)} style={styles.person}>
          <Text style={styles.strong}>{String(row.name || "Crew")}</Text>
          <Text style={styles.muted}>{row.lastPing ? `Last ping ${when((row.lastPing as RecordData).recordedAt)}` : "No location ping yet"}</Text>
        </View>
      ))}
    </Card>
  );
}

export function TicketPageLaborCard({ id }: { id: number }) {
  const { api, contextKey, brand } = useAdmin();
  const ticket = useRemote<RecordData>(`ticket-labor-ticket:${contextKey}:${id}`, () => api.get(`/api/tickets/${id}`));
  const lines = useRemote<RecordData[]>(`ticket-labor:${contextKey}:${id}`, () => api.get(`/api/tickets/${id}/line-items`));
  const [type, setType] = useState("labor");
  const [description, setDescription] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rows = list(lines.data);
  const total = useMemo(() => rows.reduce((sum, row) => sum + Number(row.quantity || 0) * Number(row.unitPrice || 0), 0), [rows]);
  const canAdd = editable.has(String(ticket.data?.status || ""));
  async function add() {
    if (!description.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.post(`/api/tickets/${id}/line-items`, { type, description: description.trim(), quantity, unitPrice: price || "0" });
      setDescription("");
      setPrice("");
      await lines.reload();
    } catch (reason) {
      setError(friendlyError(reason));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="Parts & Labor" icon="dollar-sign" testID="ticket-line-items" style={styles.card}>
      {ticket.data?.afe ? <Text style={[styles.afe, { borderColor: brand.primary }]}>{String(ticket.data.afe)}</Text> : null}
      {canAdd ? (
        <View style={styles.form}>
          <VwinSelect label="Type" value={type} onChangeValue={setType} options={["part", "labor", "equipment", "other"].map((value) => ({ value, label: value }))} />
          <VwinField label="Description" value={description} onChangeText={setDescription} />
          <VwinField label="Quantity" value={quantity} onChangeText={setQuantity} />
          <VwinField label="Unit price" value={price} onChangeText={setPrice} />
          <VwinPill disabled={busy || !description.trim()} onPress={() => void add()}>Add line</VwinPill>
        </View>
      ) : null}
      {error ? <Notice>{error}</Notice> : null}
      {lines.error ? <Notice>{lines.error}</Notice> : null}
      {lines.data && rows.length === 0 ? <Text style={styles.muted}>No parts, labor, or equipment yet.</Text> : null}
      {rows.map((row) => (
        <View key={String(row.id)} style={[styles.rowLine, { borderColor: brand.primary }]}>
          <View style={styles.flex}>
            <Text style={styles.strong}>{String(row.description || row.type || "Line")}</Text>
            <Text style={styles.muted}>{`${row.quantity} × ${money(row.unitPrice)}`}</Text>
          </View>
          <Text style={styles.body}>{money(Number(row.quantity || 0) * Number(row.unitPrice || 0))}</Text>
        </View>
      ))}
      <Text style={styles.strong}>{`Total ${lines.data ? money(total) : "—"}`}</Text>
    </Card>
  );
}

export function TicketPageActionsCard({ id }: { id: number }) {
  const { api, contextKey, identity, navigate } = useAdmin();
  const ticket = useRemote<RecordData>(`ticket-actions:${contextKey}:${id}`, () => api.get(`/api/tickets/${id}`));
  const lines = useRemote<RecordData[]>(`ticket-actions-lines:${contextKey}:${id}`, () => api.get(`/api/tickets/${id}/line-items`));
  const [cancel, setCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const status = String(ticket.data?.status || "");
  const vendor = identity.role === "vendor";
  const total = list(lines.data).reduce((sum, row) => sum + Number(row.quantity || 0) * Number(row.unitPrice || 0), 0);
  async function run(path: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api.post(path);
      setCancel(false);
      await ticket.reload();
    } catch (reason) {
      setError(friendlyError(reason));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="Actions" icon="wrench" style={styles.card}>
      <View style={styles.pills}>
        {ticket.data?.siteLocationId ? <VwinPill onPress={() => navigate(`/safety-report?siteLocationId=${ticket.data?.siteLocationId}&ticketId=${id}`)}>Safety report</VwinPill> : null}
        <Text style={styles.body}>{status ? status.replaceAll("_", " ") : "—"}</Text>
        {vendor && editable.has(status) ? (
          <>
            <VwinPill onPress={() => setCancel(true)}>Cancel</VwinPill>
            <VwinPill disabled={busy || total <= 0} onPress={() => void run(`/api/tickets/${id}/submit`)}>Submit</VwinPill>
          </>
        ) : null}
        <VwinPill onPress={() => void openExternal(`https://vndrly.ai/tickets/${id}`)}>Print ticket</VwinPill>
      </View>
      {cancel ? (
        <View style={styles.form}>
          <Text style={styles.body}>Cancel this job?</Text>
          <View style={styles.pills}>
            <VwinPill onPress={() => setCancel(false)}>No, go back</VwinPill>
            <VwinPill disabled={busy} onPress={() => void run(`/api/tickets/${id}/cancel`)}>Yes, cancel job</VwinPill>
          </View>
        </View>
      ) : null}
      {error ? <Notice>{error}</Notice> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 12, overflow: "hidden", borderRadius: 14 },
  tile: { gap: 8, padding: 12, borderWidth: 2, borderRadius: 12, backgroundColor: "rgba(39,70,95,0.5)" },
  pills: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: 8 },
  filter: { width: 180 },
  muted: { color: "#bdc7d2", fontSize: 13, lineHeight: 18 },
  body: { color: "#ececec", fontSize: 14, lineHeight: 20 },
  strong: { color: "#ececec", fontSize: 14, lineHeight: 20, fontWeight: "600" },
  timeline: { marginTop: 8, paddingLeft: 12, borderLeftWidth: 2, gap: 8 },
  rowLine: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8, paddingVertical: 8, borderBottomWidth: 1 },
  flex: { flex: 1, minWidth: 0 },
  person: { gap: 2, paddingVertical: 6 },
  form: { gap: 8 },
  composer: { position: "relative", width: "100%" },
  composerInput: { minHeight: 80, borderWidth: 1, borderRadius: 12, backgroundColor: "#293f59", color: "#ececec", fontSize: 14, lineHeight: 20, paddingTop: 8, paddingBottom: 8, paddingLeft: 44, paddingRight: 44 },
  attach: { position: "absolute", left: 4, width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  send: { position: "absolute", right: 4, width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  logMeta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  role: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: "rgba(255,255,255,0.08)", color: "#bdc7d2", fontSize: 11, lineHeight: 16, textTransform: "capitalize" },
  removed: { color: "#ff8d8d", fontSize: 12, lineHeight: 16 },
  link: { color: "#8ec8ff", fontSize: 13, lineHeight: 18 },
  seen: { marginLeft: 8, paddingLeft: 8, borderLeftWidth: 2, borderLeftColor: "#f6c453", gap: 2 },
  live: { color: "#48cf85", fontSize: 13, lineHeight: 18, fontWeight: "600" },
  liveDot: { color: "#48cf85" },
  afe: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 2, borderWidth: 1, borderRadius: 16, color: "#ececec", fontSize: 13 },
});
