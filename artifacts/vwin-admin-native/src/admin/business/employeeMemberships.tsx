import React, { useRef, useState } from "react";
import { Text, StyleSheet } from "react-native";
import { useAdmin } from "../../shared/context";
import { useRemote } from "../../shared/data";
import {
  Subcard,
  Row,
  TextLine,
  Button,
  Notice,
  Modal,
  Empty,
  formatPhone,
} from "../../shared/ui";
import { Enrollment } from "./employeeExtras";
import { RecordData, list, friendlyError } from "./model";
export function AdministrativeTeam({
  vendorId,
  pendingProfiles,
  onEdit,
  onEditPending,
  onRemovePending,
  onAdd,
}: {
  vendorId: number;
  pendingProfiles: RecordData[];
  onEdit: (row: RecordData) => void;
  onEditPending: (row: RecordData) => void;
  onRemovePending: (row: RecordData) => void;
  onAdd: () => void;
}) {
  const { api, contextKey, identity } = useAdmin(),
    allowed = identity.role === "admin" || identity.membershipRole === "admin",
    path = `/api/orgs/vendor/${vendorId}/members`;
  const query = useRemote<RecordData>(`members:${contextKey}`, () =>
    allowed ? api.get(path) : Promise.resolve({ members: [] }),
  );
  const [confirm, setConfirm] = useState<{
      kind: "remove" | "transfer";
      member: RecordData;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false);
  if (!allowed) return null;
  const members = list(query.data, "members").filter((row) =>
      ["admin", "member", "ap"].includes(row.role),
    ),
    pending = pendingProfiles.filter(
      (row) =>
        !members.some(
          (member) =>
            member.username?.toLowerCase() === row.email?.toLowerCase(),
        ),
    );
  async function action() {
    if (!confirm || lock.current) return;
    const { kind, member } = confirm;
    if (kind === "remove" && member.userId === identity.userId) return;
    if (
      kind === "transfer" &&
      (query.data?.ownerUserId !== identity.userId ||
        member.role !== "admin" ||
        member.userId === identity.userId)
    )
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (kind === "remove") await api.delete(`${path}/${member.membershipId}`);
      else
        await api.post(`/api/orgs/vendor/${vendorId}/transfer-ownership`, {
          userId: member.userId,
          confirmOwnership: true,
        });
      setConfirm(null);
      await query.reload();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Subcard title={`Administrative Team (${members.length + pending.length})`}>
      <Button disabled={busy} onPress={onAdd}>
        Add Administrative Team Member
      </Button>
      {query.error && (
        <Notice kind="error">Unable to load administrative members.</Notice>
      )}
      {!!error && <Notice kind="error">{error}</Notice>}
      {pending.map((person) => (
        <Subcard
          key={`profile:${person.id}`}
          title={`${person.firstName} ${person.lastName}`}
        >
          <Row>
            <TextLine
              label={person.jobTitle || "Team Member"}
              value={person.email}
            />
            <Text style={styles.muted}>{formatPhone(person.phone)}</Text>
            <Button onPress={() => onEditPending(person)}>Edit Staff</Button>
            <Button
              tone="danger"
              disabled={busy}
              onPress={() => onRemovePending(person)}
            >
              Remove Staff Profile
            </Button>
            <Enrollment
              vendorId={vendorId}
              personKey={`person:${person.id}`}
              name={`${person.firstName} ${person.lastName}`}
              email={person.email}
            />
          </Row>
        </Subcard>
      ))}
      {members.map((member) => (
        <Subcard key={member.membershipId} title={member.displayName}>
          <Row>
            <TextLine
              label={
                member.userId === query.data?.ownerUserId
                  ? "Owner"
                  : member.jobTitle ||
                    (member.role === "admin"
                      ? "Admin"
                      : member.role === "ap"
                        ? "Accounts Payable"
                        : "Office Staff")
              }
              value={member.username}
            />
            <Text style={styles.muted}>{formatPhone(member.phone)}</Text>
            <Button onPress={() => onEdit(member)}>Edit Staff</Button>
            <Enrollment
              vendorId={vendorId}
              personKey={`account:${member.userId}`}
              name={member.displayName}
              email={member.username}
            />
            {query.data?.ownerUserId === identity.userId &&
              member.role === "admin" &&
              member.userId !== identity.userId && (
                <Button
                  disabled={busy}
                  onPress={() => setConfirm({ kind: "transfer", member })}
                >
                  Transfer Ownership
                </Button>
              )}
            <Button
              tone="danger"
              disabled={busy || member.userId === identity.userId}
              onPress={() => setConfirm({ kind: "remove", member })}
            >
              Remove Company Access
            </Button>
          </Row>
        </Subcard>
      ))}
      {!members.length && !pending.length && (
        <Empty>No staff accounts yet.</Empty>
      )}
      <Modal
        visible={!!confirm}
        title={
          confirm?.kind === "transfer"
            ? `Transfer ownership to ${confirm.member.displayName}?`
            : `Remove ${confirm?.member.displayName ?? "member"}?`
        }
        busy={busy}
        onClose={() => !busy && setConfirm(null)}
        actions={
          <>
            <Button disabled={busy} onPress={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button tone="danger" busy={busy} onPress={() => void action()}>
              {confirm?.kind === "transfer"
                ? "Confirm Transfer Ownership"
                : "Confirm Remove Access"}
            </Button>
          </>
        }
      >
        <Text style={styles.body}>
          {confirm?.kind === "transfer"
            ? "This takes effect immediately. You remain an administrator, and only the new owner can transfer ownership again."
            : `${confirm?.member.username ?? "This member"} will lose access to this company. The login itself remains active for any other organizations they belong to.`}
        </Text>
        {!!error && <Notice kind="error">{error}</Notice>}
      </Modal>
    </Subcard>
  );
}
const styles = StyleSheet.create({
  body: { fontSize: 14, color: "#ececec", lineHeight: 21 },
  muted: { fontSize: 12, color: "#b7b7bb", lineHeight: 18 },
});
