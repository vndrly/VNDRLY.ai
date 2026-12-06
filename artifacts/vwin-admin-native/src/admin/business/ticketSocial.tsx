import { useFileSelections } from "./fileSelections";
import { useTicketReadSync } from "./ticketPolling";
import React, { useEffect, useRef, useState } from "react";
import { Text, StyleSheet } from "react-native";
import { useAdmin, pickFile } from "../../shared/context";
import { useRemote } from "../../shared/data";
import {
  Card,
  Subcard,
  Row,
  Field,
  Button,
  Notice,
  Modal,
  Empty,
  Logo,
  TextLine,
  Select,
  formatDate,
} from "../../shared/ui";
import {
  isNudgeAllowedForStatus,
  nudgeDirectionsForRole,
} from "../../../../../lib/ticket-nudge-ui/src/index";
import { RecordData, list, friendlyError } from "./model";
export function TicketComments({ ticketId }: { ticketId: number }) {
  const { api, contextKey, identity, uploadFile, downloadFile } = useAdmin(),
    path = `/api/tickets/${ticketId}/comments`;
  const query = useRemote<RecordData[]>(
      `comments:${contextKey}:${ticketId}`,
      () => api.get(path),
    ),
    participants = useRemote<RecordData[]>(
      `comment-people:${contextKey}:${ticketId}`,
      () => api.get(`/api/tickets/${ticketId}/comments-participants`),
    );
  const [content, setContent] = useState(""),
    [attachments, setAttachments] = useState<string[]>([]),
    [edit, setEdit] = useState<RecordData | null>(null),
    [remove, setRemove] = useState<RecordData | null>(null),
    [seen, setSeen] = useState<number | null>(null),
    [history, setHistory] = useState<number | null>(null),
    [revealed, setRevealed] = useState<number[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const files = useFileSelections();
  const lock = useRef(false);
  useTicketReadSync(
    [query, participants],
    busy || !!content.trim() || !!attachments.length || !!edit || !!remove,
  );
  async function run(work: () => Promise<unknown>) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
      await query.reload();
      return true;
    } catch (e) {
      setError(friendlyError(e));
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Card
      title="Activity Log & Comments"
      icon="message-square"
      testID="ticket-comments"
      actions={
        <Button disabled={busy} onPress={() => void query.reload()}>
          Refresh Comments
        </Button>
      }
    >
      {query.error && (
        <Notice kind="error">Unable to load the comment thread.</Notice>
      )}
      {!!error && <Notice kind="error">{error}</Notice>}
      <Field
        label="Comment"
        value={content}
        onChangeText={setContent}
        multiline
        editable={!busy}
      />
      <Select
        label="Mention a participant"
        value=""
        options={[
          { value: "", label: "Choose participant" },
          ...list(participants.data).map((person) => ({
            value: String(person.id),
            label: person.displayName || person.username,
          })),
        ]}
        disabled={busy}
        onChangeValue={(value) => {
          const person = list(participants.data).find(
            (row) => String(row.id) === value,
          );
          if (person)
            setContent(
              (current) =>
                `${current}${current ? " " : ""}@${person.displayName || person.username} `,
            );
        }}
      />
      <Row>
        <Button
          busy={busy}
          icon="image"
          onPress={() =>
            void run(async () => {
              const file = await files.pick("comment-upload", "image", {
                accept: "image/*",
              });
              if (!file) return;
              const upload = await api.post<RecordData>(
                "/api/storage/uploads/request-url",
                {
                  name: file.name,
                  size: file.size,
                  contentType: file.mimeType,
                },
              );
              files.assertCurrent(file.selectionId);
              await uploadFile(upload.uploadURL, {}, file.selectionId);
              files.assertCurrent(file.selectionId);
              await api.post("/api/storage/uploads/finalize", {
                objectURL: upload.uploadURL,
                visibility: "public",
              });
              files.assertCurrent(file.selectionId);
              setAttachments((current) => [
                ...current,
                `/api/storage${upload.objectPath}`,
              ]);
            })
          }
        >
          Attach Photo
        </Button>
        <Button
          busy={busy}
          disabled={!content.trim() && !attachments.length}
          onPress={() =>
            void (async () => {
              if (
                await run(() =>
                  api.post(path, { content: content.trim(), attachments }),
                )
              ) {
                setContent("");
                setAttachments([]);
                await files.clear();
              }
            })()
          }
        >
          Post Comment
        </Button>
      </Row>
      <Row>
        {attachments.map((url) => (
          <Subcard key={url}>
            <Logo uri={url} width={120} height={90} />
            <Button
              tone="danger"
              disabled={busy}
              onPress={() =>
                setAttachments(attachments.filter((value) => value !== url))
              }
            >
              Remove Attachment
            </Button>
          </Subcard>
        ))}
      </Row>
      {list(query.data).map((row) => {
        const isAuthor = row.createdById === identity.userId,
          admin = identity.role === "admin",
          showOriginal = admin && revealed.includes(row.id);
        return (
          <Subcard key={row.id} title={row.createdByName || "Participant"}>
            <Text style={styles.muted}>
              {row.createdByRole || ""} · {formatDate(row.createdAt)}
              {row.updatedAt ? " · Edited" : ""}
            </Text>
            <Text style={styles.body}>
              {row.deletedAt && !showOriginal ? "[removed]" : row.content}
            </Text>
            {row.deletedAt && (
              <Text style={styles.muted}>
                Removed by {row.deletedByName || "Administrator"} ·{" "}
                {formatDate(row.deletedAt)}
              </Text>
            )}
            {(!row.deletedAt || showOriginal) && (
              <Row>
                {(row.attachments ?? [])
                  .filter(
                    (url: string) =>
                      url.startsWith("/api/storage/") ||
                      url.startsWith("/objects/"),
                  )
                  .map((url: string, index: number) => (
                    <Subcard key={url}>
                      <Logo
                        uri={
                          url.startsWith("/objects/")
                            ? "/api/storage" + url
                            : url
                        }
                        width={120}
                        height={90}
                      />
                      <Button
                        onPress={() =>
                          void downloadFile(
                            url.startsWith("/objects/")
                              ? "/api/storage" + url
                              : url,
                            `ticket-${ticketId}-comment-${row.id}-${index}`,
                          )
                        }
                      >
                        Open Attachment
                      </Button>
                    </Subcard>
                  ))}
              </Row>
            )}
            <Row>
              {isAuthor && !row.deletedAt && (
                <Button
                  disabled={busy}
                  onPress={() => setEdit({ id: row.id, content: row.content })}
                >
                  Edit Comment
                </Button>
              )}
              {(isAuthor || admin) && !row.deletedAt && (
                <Button
                  tone="danger"
                  disabled={busy}
                  onPress={() => setRemove(row)}
                >
                  Remove Comment
                </Button>
              )}
              {admin && row.deletedAt && (
                <>
                  <Button
                    disabled={busy}
                    onPress={() =>
                      setRevealed(
                        showOriginal
                          ? revealed.filter((id) => id !== row.id)
                          : [...revealed, row.id],
                      )
                    }
                  >
                    {showOriginal ? "Hide original" : "View original"}
                  </Button>
                  <Button
                    disabled={busy}
                    onPress={() =>
                      void run(() => api.post(`${path}/${row.id}/restore`))
                    }
                  >
                    Restore Comment
                  </Button>
                </>
              )}
              <Button onPress={() => setSeen(seen === row.id ? null : row.id)}>
                Seen by {row.seenCount ?? 0}
              </Button>
              {!!row.editHistory?.length && (
                <Button
                  onPress={() => setHistory(history === row.id ? null : row.id)}
                >
                  Edit History
                </Button>
              )}
            </Row>
            {seen === row.id &&
              (row.seenBy ?? []).map((person: RecordData) => (
                <TextLine
                  key={person.userId}
                  label={
                    list(participants.data).find(
                      (row) => row.id === person.userId,
                    )?.displayName || `User #${person.userId}`
                  }
                  value={formatDate(person.seenAt)}
                />
              ))}
            {history === row.id &&
              (row.editHistory ?? []).map(
                (entry: RecordData, index: number) => (
                  <TextLine
                    key={index}
                    label={formatDate(entry.at)}
                    value={entry.prev}
                  />
                ),
              )}
          </Subcard>
        );
      })}
      {!list(query.data).length && <Empty>No comments yet.</Empty>}
      <Modal
        visible={!!edit}
        title="Edit Comment"
        busy={busy}
        onClose={() => !busy && setEdit(null)}
        actions={
          <>
            <Button disabled={busy} onPress={() => setEdit(null)}>
              Cancel
            </Button>
            <Button
              busy={busy}
              disabled={!edit?.content.trim()}
              onPress={() =>
                void (async () => {
                  if (
                    await run(() =>
                      api.patch(`${path}/${edit?.id}`, {
                        content: edit?.content.trim(),
                      }),
                    )
                  )
                    setEdit(null);
                })()
              }
            >
              Save Comment
            </Button>
          </>
        }
      >
        {!!error && <Notice kind="error">{error}</Notice>}
        {edit && (
          <Field
            label="Edit comment"
            value={edit.content}
            multiline
            editable={!busy}
            onChangeText={(content) => setEdit({ ...edit, content })}
          />
        )}
      </Modal>
      <Modal
        visible={!!remove}
        title="Remove comment?"
        busy={busy}
        onClose={() => !busy && setRemove(null)}
        actions={
          <>
            <Button disabled={busy} onPress={() => setRemove(null)}>
              Cancel
            </Button>
            <Button
              tone="danger"
              busy={busy}
              onPress={() =>
                void (async () => {
                  if (await run(() => api.delete(`${path}/${remove?.id}`)))
                    setRemove(null);
                })()
              }
            >
              Confirm Remove
            </Button>
          </>
        }
      >
        <Text style={styles.body}>
          This comment will be marked removed. Administrators can review its
          history.
        </Text>
      </Modal>
    </Card>
  );
}
export function TicketAttention({ ticket }: { ticket: RecordData }) {
  const { identity } = useAdmin();
  return (
    <>
      <Flag ticketId={ticket.id} status={ticket.status} />
      {isNudgeAllowedForStatus(ticket.status) &&
        (nudgeDirectionsForRole(identity.role).up ||
          nudgeDirectionsForRole(identity.role).down) && (
          <Nudges ticketId={ticket.id} />
        )}
    </>
  );
}
function Flag({ ticketId, status }: { ticketId: number; status: string }) {
  const { api, contextKey } = useAdmin(),
    path = `/api/tickets/${ticketId}/flag`;
  const query = useRemote<RecordData>(
    `ticket-flag:${contextKey}:${ticketId}`,
    () => api.get(path),
  );
  const [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false);
  useTicketReadSync([query], busy || reason !== (query.data?.reason ?? ""));
  useEffect(() => {
    if (query.data?.reason) setReason(query.data.reason);
  }, [query.data]);
  if (["cancelled", "denied", "completed", "funds_dispersed"].includes(status))
    return null;
  async function change() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      if (query.data?.flagged) await api.delete(path);
      else await api.post(path, { reason: reason.trim() || undefined });
      await query.reload();
      if (query.data?.flagged) setReason("");
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Card title="Flag This Ticket" icon="flag">
      <Text style={styles.body}>
        Flag a ticket for office attention without changing its workflow status.
      </Text>
      {query.error && (
        <Notice kind="error">Unable to load the current flag.</Notice>
      )}
      {!!error && <Notice kind="error">{error}</Notice>}
      <Field
        label="Flag reason (optional)"
        value={reason}
        editable={!busy}
        onChangeText={setReason}
        multiline
      />
      <Button
        disabled={query.loading || !!query.error}
        busy={busy}
        onPress={() => void change()}
      >
        {query.data?.flagged ? "Clear Flag" : "Flag Ticket"}
      </Button>
    </Card>
  );
}
function Nudges({ ticketId }: { ticketId: number }) {
  const { api, identity, contextKey } = useAdmin();
  const query = useRemote<RecordData[]>(
    `ticket-nudges:${contextKey}:${ticketId}`,
    () => api.get(`/api/tickets/${ticketId}/nudges`),
  );
  const [message, setMessage] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const directions = nudgeDirectionsForRole(identity.role),
    lock = useRef(false);
  useTicketReadSync([query], busy || !!message.trim() || !!confirm);
  async function send() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const result = await api.post<RecordData>(
        `/api/tickets/${ticketId}/nudge`,
        { direction: confirm, message: message.trim() || undefined },
      );
      setNotice(
        result.notifiedCount
          ? `Nudge sent to ${result.notifiedCount} recipients.`
          : "Nudge recorded.",
      );
      setMessage("");
      setConfirm("");
      await query.reload();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Card title="Workflow Nudge" icon="bell-ring">
      <Text style={styles.body}>
        Send a reminder to the next workflow tier.
      </Text>
      {!!error && <Notice kind="error">{error}</Notice>}
      {!!notice && <Notice kind="success">{notice}</Notice>}
      <Field
        label="Nudge message (optional)"
        value={message}
        editable={!busy}
        multiline
        onChangeText={(value) => setMessage(value.slice(0, 500))}
      />
      <Row>
        {directions.up && (
          <Button disabled={busy} onPress={() => setConfirm("up")}>
            Nudge Up
          </Button>
        )}
        {directions.down && (
          <Button disabled={busy} onPress={() => setConfirm("down")}>
            Nudge Down
          </Button>
        )}
      </Row>
      {list(query.data).map((row) => (
        <TextLine
          key={row.id}
          label={`${formatDate(row.createdAt)} · ${row.direction} → ${row.targetTier}`}
          value={row.message || "Workflow reminder"}
        />
      ))}
      <Modal
        visible={!!confirm}
        title="Send Workflow Nudge?"
        busy={busy}
        onClose={() => !busy && setConfirm("")}
        actions={
          <>
            <Button disabled={busy} onPress={() => setConfirm("")}>
              Cancel
            </Button>
            <Button busy={busy} onPress={() => void send()}>
              Confirm Send
            </Button>
          </>
        }
      >
        <Text style={styles.body}>
          Send this reminder {confirm === "up" ? "up" : "down"} the workflow?
        </Text>
        {!!message && <Text style={styles.body}>{message}</Text>}
        {!!error && <Notice kind="error">{error}</Notice>}
      </Modal>
    </Card>
  );
}
const styles = StyleSheet.create({
  body: { fontSize: 14, color: "#ececec", lineHeight: 21, flexShrink: 1 },
  muted: { fontSize: 12, color: "#b7b7bb", lineHeight: 18 },
});
