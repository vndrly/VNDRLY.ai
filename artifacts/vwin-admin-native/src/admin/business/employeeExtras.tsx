import { useFileSelections } from "./fileSelections";
import React, { useEffect, useRef, useState } from "react";
import { Text, StyleSheet } from "react-native";
import { useAdmin, createOperationId, pickFile } from "../../shared/context";
import { useRemote } from "../../shared/data";
import {
  Card,
  Subcard,
  Row,
  Grid,
  Field,
  Select,
  Check,
  Button,
  Notice,
  Modal,
  TextLine,
  Empty,
  Logo,
  formatDate,
} from "../../shared/ui";
import {
  RecordData,
  list,
  options,
  friendlyError,
  textFromBase64,
} from "./model";
export function FinanceAssignments({ vendorId }: { vendorId: number }) {
  const { api, contextKey } = useAdmin();
  const query = useRemote<RecordData>(`employee-finance:${contextKey}`, () =>
    api.get(`/api/work-hub/finance?orgType=vendor&orgId=${vendorId}`),
  );
  const [user, setUser] = useState(""),
    [roles, setRoles] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const pending = useRef<RecordData | null>(null),
    lock = useRef(false);
  if (!query.data?.permissions?.administer) return null;
  return (
    <Card
      title="Finance Role Assignments"
      icon="shield-check"
      actions={
        <Button
          busy={busy}
          disabled={!user}
          onPress={() =>
            void (async () => {
              if (lock.current) return;
              lock.current = true;
              setBusy(true);
              try {
                pending.current ??= {
                  owner: { type: "vendor", id: vendorId },
                  context: { kind: "organization", id: vendorId },
                  payloadVersion: 1,
                  expectedVersion: null,
                  operationId: await createOperationId(),
                  payload: { userId: Number(user), roles },
                };
                await api.post("/api/work-hub/finance/grant", pending.current);
                pending.current = null;
                setNotice("Finance assignments saved.");
                await query.reload();
              } catch (e) {
                setError(friendlyError(e));
              } finally {
                lock.current = false;
                setBusy(false);
              }
            })()
          }
        >
          {pending.current
            ? "Retry original finance roles"
            : "Save finance roles"}
        </Button>
      }
    >
      <Select
        label="Company member"
        value={user}
        disabled={busy || !!pending.current}
        onChangeValue={(id) => {
          setUser(id);
          setRoles(
            list(query.data, "grants").find(
              (row) => row.data.userId === Number(id),
            )?.data.roles ?? [],
          );
          setNotice("");
        }}
        options={[
          { value: "", label: "Select member" },
          ...list(query.data, "members").map((row) => ({
            value: String(row.userId),
            label: `${row.displayName} (${row.role})`,
          })),
        ]}
      />
      <Text style={styles.muted}>
        Assign explicit payroll permissions independently of company
        administration. Saving replaces this person's finance assignments.
      </Text>
      {[
        "billing_manager",
        "payroll_approver",
        "payroll_preparer",
        "payroll_viewer",
      ].map((role) => (
        <Check
          key={role}
          label={role.replaceAll("_", " ")}
          disabled={busy || !!pending.current}
          value={roles.includes(role)}
          onChangeValue={(checked) =>
            setRoles(
              checked
                ? [...roles, role]
                : roles.filter((item) => item !== role),
            )
          }
        />
      ))}
      {!!error && <Notice kind="error">{error}</Notice>}
      {!!notice && <Notice>{notice}</Notice>}
    </Card>
  );
}
export function EmployeePhoto({
  value,
  onChange,
  disabled,
  onBusyChange,
}: {
  onBusyChange?: (busy: boolean) => void;
  value: string | null;
  onChange: (url: string | null) => void;
  disabled: boolean;
}) {
  const { api, uploadFile } = useAdmin();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const files = useFileSelections();
  useEffect(() => {
    onBusyChange?.(busy);
    return () => onBusyChange?.(false);
  }, [busy, onBusyChange]);
  return (
    <Subcard title="Photo">
      <Row>
        <Logo uri={value ?? undefined} size={80} />
        <Button
          disabled={disabled}
          busy={busy}
          onPress={() =>
            void (async () => {
              if (busy || disabled) return;
              setBusy(true);
              try {
                const file = await files.pick("photo", "image", {
                  accept: "image/*",
                });
                if (!file) return;
                const ticket = await api.post<RecordData>(
                  "/api/storage/uploads/request-url",
                  {
                    name: file.name,
                    size: file.size,
                    contentType: file.mimeType,
                  },
                );
                files.assertCurrent(file.selectionId);
                await uploadFile(ticket.uploadURL, {}, file.selectionId);
                files.assertCurrent(file.selectionId);
                await api.post("/api/storage/uploads/finalize", {
                  objectURL: ticket.uploadURL,
                  visibility: "public",
                });
                files.assertCurrent(file.selectionId);
                onChange(`/api/storage${ticket.objectPath}`);
              } catch (e) {
                setError(friendlyError(e));
              } finally {
                setBusy(false);
              }
            })()
          }
        >
          {value ? "Replace Photo" : "Upload Photo"}
        </Button>
        {!!value && (
          <Button
            tone="danger"
            disabled={disabled || busy}
            onPress={() => {
              onChange(null);
              void files.clear();
            }}
          >
            Remove Photo
          </Button>
        )}
      </Row>
      <Text style={styles.muted}>
        PNG or JPG. Used for on-site identification.
      </Text>
      {!!error && <Notice kind="error">{error}</Notice>}
    </Subcard>
  );
}
export function Enrollment({
  vendorId,
  personKey,
  name,
  email,
}: {
  vendorId: number;
  personKey: string;
  name: string;
  email: string;
}) {
  const { api, contextKey } = useAdmin();
  const path = `/api/vendors/${vendorId}/staff-enrollments`,
    query = useRemote<RecordData>(`enrollment:${contextKey}:${personKey}`, () =>
      api.get(path),
    );
  const status = query.data?.entries?.[personKey];
  const [open, setOpen] = useState(false),
    [address, setAddress] = useState(""),
    [preview, setPreview] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const deliverable =
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) &&
    !/\.(invalid|test)$/i.test(address);
  if (!status)
    return query.error ? (
      <Button onPress={() => void query.reload()}>
        Retry enrollment status
      </Button>
    ) : null;
  const label =
    status.state === "accepted"
      ? "ACCEPTED"
      : status.state === "revoked"
        ? "REVOKED"
        : status.state === "sent" && !status.expired
          ? "SENT"
          : "SEND";
  return (
    <>
      <Button
        disabled={label === "ACCEPTED" || label === "REVOKED"}
        onPress={() => {
          setAddress(status.email || email);
          setOpen(true);
          setError("");
        }}
      >
        {label}
        {status.expired ? " · Expired" : ""}
      </Button>
      <Modal
        visible={open}
        title="Enrollment Invitation"
        busy={busy}
        onClose={() => !busy && setOpen(false)}
        actions={
          <>
            <Button disabled={busy} onPress={() => setPreview(!preview)}>
              {preview ? "Hide email preview" : "Preview email"}
            </Button>
            <Button
              disabled={
                !deliverable || (status.state === "sent" && !status.expired)
              }
              busy={busy}
              onPress={() =>
                void (async () => {
                  if (busy) return;
                  setBusy(true);
                  try {
                    await api.post(`${path}/send`, {
                      key: status.targetKey || personKey,
                      email: address.trim(),
                    });
                    await query.reload();
                    setOpen(false);
                  } catch (e) {
                    setError(friendlyError(e));
                  } finally {
                    setBusy(false);
                  }
                })()
              }
            >
              Send
            </Button>
          </>
        }
      >
        <Text style={styles.body}>
          Send {name} an enrollment invite to sign into VNDRLY.ai or use the
          VNDRLY app for the first time.
        </Text>
        <Field
          label={status.email ? "Verify email address" : "Email address"}
          value={address}
          editable={!busy && !(status.hasLogin && status.email)}
          onChangeText={setAddress}
        />
        <Text style={styles.body}>
          {status.hasLogin
            ? "Their existing password and company permissions are preserved."
            : "A random eight-character temporary password is included in the invitation. A password change is required at next sign-in."}
        </Text>
        {!!error && <Notice kind="error">{error}</Notice>}
        {preview && (
          <EnrollmentPreview path={path} name={name} address={address} />
        )}
      </Modal>
    </>
  );
}
function EnrollmentPreview({
  path,
  name,
  address,
}: {
  path: string;
  name: string;
  address: string;
}) {
  const { api, contextKey } = useAdmin();
  const query = useRemote<string | RecordData>(
    `enrollment-preview:${contextKey}:${path}:${name}`,
    () => api.get(`${path}/preview?name=${encodeURIComponent(name)}`),
  );
  const html =
    typeof query.data === "string"
      ? query.data
      : typeof query.data?.base64 === "string"
        ? textFromBase64(query.data.base64)
        : "";
  const text = html
    ? html
        .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
        .replace(/<\/?(?:p|div|h[1-6]|br|tr|li)\b[^>]*>/gi, "\n")
        .replace(/<[^>]*>/g, "")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\n[ \t]+/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    : "";
  return (
    <Subcard title="Enrollment Email Preview">
      <TextLine label="Recipient" value={address} />
      {query.error ? (
        <Notice kind="error">
          Unable to load the invitation email preview.
        </Notice>
      ) : query.loading ? (
        <Text style={styles.body}>Loading email preview…</Text>
      ) : (
        <Text style={styles.body}>{text || "Email preview unavailable."}</Text>
      )}
    </Subcard>
  );
}
export function ManagedContractors({ vendorId }: { vendorId: number }) {
  const { api, contextKey } = useAdmin();
  const path = `/api/vendors/${vendorId}/managed-subcontractors`;
  const query = useRemote<RecordData>(`contractors:${contextKey}`, () =>
    api.get(path),
  );
  const [expanded, setExpanded] = useState(false),
    [company, setCompany] = useState<string | null>(null),
    [worker, setWorker] = useState<RecordData | null>(null),
    [remove, setRemove] = useState<RecordData | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      setCompany(null);
      setWorker(null);
      setRemove(null);
      await query.reload();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Subcard title={`Vendor Managed (${list(query.data).reduce((count, company) => count + list(company, "workers").filter((worker) => worker.status === "active").length, 0)})`}>
      <Row>
        <Button onPress={() => setExpanded(!expanded)}>
          {expanded ? "Collapse" : "Expand"} contractors
        </Button>
        <Button onPress={() => setCompany("")}>Add Contractor</Button>
      </Row>
      {!!error && <Notice kind="error">{error}</Notice>}
      {expanded && (
        <>
          {query.error && (
            <Notice kind="error">Unable to load contractors.</Notice>
          )}
          {list(query.data).map((company) => (
            <Subcard key={company.id} title={company.name}>
              <Button
                disabled={company.status !== "managed"}
                onPress={() =>
                  setWorker({
                    companyId: company.id,
                    name: "",
                    email: "",
                    role: "gatekeeper",
                    siteIds: [],
                    sendInvitation: false,
                  })
                }
              >
                Add Contract Employee
              </Button>
              {list(company, "workers")
                .filter((row) => row.status === "active")
                .map((row) => (
                  <Row key={row.id}>
                    <TextLine
                      label={row.name}
                      value={
                        row.role === "gate_supervisor"
                          ? "Gate Supervisor"
                          : "Gatekeeper"
                      }
                    />
                    <Enrollment
                      vendorId={vendorId}
                      personKey={`worker:${row.id}`}
                      name={row.name}
                      email={row.email}
                    />
                    <Button
                      onPress={() =>
                        setWorker({
                          ...row,
                          companyId: company.id,
                          workerId: row.id,
                        })
                      }
                    >
                      Edit Profile
                    </Button>
                    <Button
                      tone="danger"
                      onPress={() =>
                        setRemove({ ...row, companyId: company.id })
                      }
                    >
                      Remove
                    </Button>
                  </Row>
                ))}
            </Subcard>
          ))}
          {!list(query.data).length && (
            <Empty>No contracted employees added yet.</Empty>
          )}
        </>
      )}
      <Modal
        visible={company !== null}
        title="Add Contractor"
        busy={busy}
        onClose={() => !busy && setCompany(null)}
        actions={
          <Button
            busy={busy}
            disabled={!company?.trim()}
            onPress={() =>
              void save(() => api.post(path, { name: company?.trim() }))
            }
          >
            Add Contractor
          </Button>
        }
      >
        <Text style={styles.muted}>
          Register a subcontractor company supplying workers to your company. It
          does not need to be enrolled or verified yet.
        </Text>
        <Field
          label="Company name"
          value={company ?? ""}
          editable={!busy}
          onChangeText={setCompany}
        />
      </Modal>
      <Modal
        visible={!!worker}
        title={
          worker?.workerId
            ? "Contracted Employee Profile"
            : "Add Contract Employee"
        }
        busy={busy}
        onClose={() => !busy && setWorker(null)}
        actions={
          <Button
            disabled={!worker?.siteIds?.length}
            busy={busy}
            onPress={() =>
              void save(() =>
                api.request(
                  worker?.workerId ? "PATCH" : "POST",
                  `${path}/${worker?.companyId}/workers${worker?.workerId ? `/${worker.workerId}` : ""}`,
                  worker?.workerId
                    ? { role: worker.role, siteIds: worker.siteIds }
                    : {
                        name: worker?.name.trim(),
                        ...(worker?.email?.trim()
                          ? { email: worker.email.trim() }
                          : {}),
                        role: worker?.role,
                        siteIds: worker?.siteIds,
                        sendInvitation: worker?.sendInvitation,
                      },
                ),
              )
            }
          >
            Save Contract Employee
          </Button>
        }
      >
        {worker && (
          <>
            <Select
              label="Subcontractor company"
              disabled={busy || !!worker.workerId}
              value={worker.companyId}
              onChangeValue={(companyId) => setWorker({ ...worker, companyId })}
              options={list(query.data).map((row) => ({
                value: row.id,
                label: row.name,
              }))}
            />
            <Select
              label="Assigned role"
              value={worker.role}
              disabled={busy}
              onChangeValue={(role) => setWorker({ ...worker, role })}
              options={[
                { value: "gatekeeper", label: "Gatekeeper" },
                { value: "gate_supervisor", label: "Gate Supervisor" },
              ]}
            />
            <Field
              label="Employee name"
              value={worker.name}
              editable={!busy && !worker.workerId}
              onChangeText={(name) => setWorker({ ...worker, name })}
            />
            <Subcard title="Site Access">
              {list(query.data, "sites").map((site) => (
                <Check
                  key={site.id}
                  label={site.name}
                  disabled={busy}
                  value={worker.siteIds.includes(site.id)}
                  onChangeValue={(checked) =>
                    setWorker({
                      ...worker,
                      siteIds: checked
                        ? [...worker.siteIds, site.id]
                        : worker.siteIds.filter((id: number) => id !== site.id),
                    })
                  }
                />
              ))}
            </Subcard>
            {!worker.workerId && (
              <>
                <Field
                  label="Email (optional)"
                  value={worker.email}
                  editable={!busy}
                  onChangeText={(email) =>
                    setWorker({
                      ...worker,
                      email,
                      sendInvitation: email ? worker.sendInvitation : false,
                    })
                  }
                />
                <Check
                  label="Send an enrollment invitation"
                  value={worker.sendInvitation}
                  disabled={busy || !worker.email.trim()}
                  onChangeValue={(sendInvitation) =>
                    setWorker({ ...worker, sendInvitation })
                  }
                />
                <Text style={styles.muted}>
                  Enrollment is optional. Adding this contractor alone sends no
                  invitation and does not verify qualifications.
                </Text>
              </>
            )}
          </>
        )}
      </Modal>
      <Modal
        visible={!!remove}
        title={`Remove ${remove?.name ?? "worker"}?`}
        busy={busy}
        onClose={() => !busy && setRemove(null)}
        actions={
          <Button
            tone="danger"
            busy={busy}
            onPress={() =>
              void save(() =>
                api.patch(
                  `${path}/${remove?.companyId}/workers/${remove?.id}`,
                  { status: "terminated" },
                ),
              )
            }
          >
            Confirm Remove
          </Button>
        }
      >
        <Text style={styles.body}>
          This ends their staffing relationship with your company and revokes
          its gate access. Historical records and login for other companies are
          retained.
        </Text>
      </Modal>
    </Subcard>
  );
}
const styles = StyleSheet.create({
  body: { fontSize: 14, color: "#ececec", lineHeight: 21 },
  muted: { fontSize: 12, color: "#b7b7bb", lineHeight: 18 },
});
