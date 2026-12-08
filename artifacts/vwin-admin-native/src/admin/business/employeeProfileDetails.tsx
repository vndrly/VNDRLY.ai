import {Text, typography} from '../../shared/appearance';
import { useFileSelections } from "./fileSelections";
import React, { useEffect, useState } from "react";
import {StyleSheet} from "react-native";
import { useAdmin, pickFile, openExternal } from "../../shared/context";
import { useRemote } from "../../shared/data";
import {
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
  formatDate,
} from "../../shared/ui";
import { RecordData, list, options, friendlyError } from "./model";
import {
  EmployeeLicenses,
  OutsideTrainingCredit,
} from "./employeeQualifications";
import {
  CREDENTIAL_HOLDER_FIELD,
  EXTERNAL_CERTIFICATION_CATALOG,
  credentialRequiresRecordNumber,
} from "../../../../../lib/api-zod/src/external-certification-catalog";
export function EmployeeLogin({
  employeeId,
  email,
  disabled,
}: {
  employeeId: number;
  email: string;
  disabled: boolean;
}) {
  const { api, contextKey } = useAdmin();
  const path = `/api/field-employees/${employeeId}/login`,
    query = useRemote<RecordData>(
      `staff-login:${contextKey}:${employeeId}`,
      () => api.get(path),
    );
  const [enabled, setEnabled] = useState(false),
    [address, setAddress] = useState(email),
    [password, setPassword] = useState(""),
    [language, setLanguage] = useState("browser"),
    [mustChange, setMustChange] = useState(false),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    if (query.data) {
      setEnabled(!!(query.data.hasLogin || query.data.portalLoginEnabled));
      setAddress(query.data.email || email);
      setMustChange(
        query.data.hasLogin
          ? !!query.data.mustChangePassword
          : !!query.data.portalLoginEnabled,
      );
    }
  }, [query.data]);
  async function save() {
    if (busy || disabled) return;
    if (!enabled && !confirm) {
      setConfirm(true);
      return;
    }
    if (
      enabled &&
      (!/^\S+@\S+\.\S+$/.test(address) ||
        (!query.data?.hasLogin && password.length < 8) ||
        (password.length > 0 && password.length < 8))
    ) {
      setError(
        "Enter a valid email and a password of at least eight characters when creating or replacing a login.",
      );
      return;
    }
    setBusy(true);
    try {
      if (!enabled) await api.delete(path);
      else
        await api.post(path, {
          email: address.trim(),
          portalLoginEnabled: true,
          mustChangePassword: mustChange,
          ...(password ? { password } : {}),
          ...(language === "browser" ? {} : { preferredLanguage: language }),
        });
      setPassword("");
      setConfirm(false);
      setNotice(enabled ? "Login saved." : "Login disabled.");
      await query.reload();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Subcard title="Web Portal & App Login">
      <Check
        label="Enable web portal and app login"
        value={enabled}
        disabled={disabled || busy}
        onChangeValue={setEnabled}
      />
      {query.error && (
        <Notice kind="error">Unable to load employee login.</Notice>
      )}
      {enabled && (
        <>
          <Field
            label="Login email"
            value={address}
            editable={!disabled && !busy}
            onChangeText={setAddress}
          />
          <Field
            label={
              query.data?.hasLogin
                ? "New password (leave blank to preserve)"
                : "Temporary password"
            }
            value={password}
            secureTextEntry
            editable={!disabled && !busy}
            onChangeText={setPassword}
          />
          <Select
            label="Preferred language"
            value={language}
            disabled={disabled || busy}
            options={[
              { value: "browser", label: "Browser / device default" },
              ...options(["en", "es"]),
            ]}
            onChangeValue={setLanguage}
          />
          <Check
            label="Require password change at next sign-in"
            disabled={disabled || busy}
            value={mustChange}
            onChangeValue={setMustChange}
          />
        </>
      )}
      {!!error && <Notice kind="error">{error}</Notice>}
      {!!notice && <Notice kind="success">{notice}</Notice>}
      <Button
        busy={busy}
        disabled={disabled || !query.data}
        onPress={() => void save()}
      >
        Save Login
      </Button>
      <Modal
        visible={confirm}
        title="Disable employee login?"
        busy={busy}
        onClose={() => !busy && setConfirm(false)}
        actions={
          <>
            <Button disabled={busy} onPress={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button tone="danger" busy={busy} onPress={() => void save()}>
              Confirm Disable
            </Button>
          </>
        }
      >
        <Text style={styles.body}>
          Disable this employee's portal and app login?
        </Text>
      </Modal>
    </Subcard>
  );
}
export function EmployeeCredentials({
  employeeId,
  disabled,
}: {
  employeeId: number;
  disabled: boolean;
}) {
  const { api, contextKey, identity, uploadFile, downloadFile } = useAdmin();
  const canVerify =
    identity.role === "admin" ||
    (identity.role === "vendor" && identity.membershipRole === "admin");
  const path = `/api/field-employees/${employeeId}/certifications`;
  const query = useRemote<RecordData[]>(
    `credentials:${contextKey}:${employeeId}`,
    () => api.get(path),
  );
  const names = useRemote<string[]>(`credential-names:${contextKey}`, () =>
    api.get("/api/certification-names"),
  );
  const [draft, setDraft] = useState<RecordData | null>(null),
    [remove, setRemove] = useState<RecordData | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const empty = {
    name: "",
    issuer: "",
    certNumber: "",
    issuedDate: "",
    expirationDate: "",
    documentUrl: "",
    documentPath: "",
    qualificationDetails: {},
  };
  async function run(action: () => Promise<unknown>) {
    if (busy || disabled) return;
    setBusy(true);
    try {
      await action();
      setDraft(null);
      setRemove(null);
      await query.reload();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  const files = useFileSelections(!!draft);
  async function uploadCredentialDocument(
    target: "document" | "Award document" | "Completion document",
  ) {
    if (!draft || busy) return;
    setBusy(true);
    setError("");
    try {
      const file = await files.pick(target, "file", {
        accept: "image/*,application/pdf",
      });
      if (!file) return;
      const ticket = await api.post<RecordData>(
        "/api/storage/uploads/request-url",
        { name: file.name, size: file.size, contentType: file.mimeType },
      );
      files.assertCurrent(file.selectionId);
      await uploadFile(ticket.uploadURL, {}, file.selectionId);
      files.assertCurrent(file.selectionId);
      await api.post("/api/storage/uploads/finalize", {
        objectURL: ticket.uploadURL,
        visibility: "private",
      });
      files.assertCurrent(file.selectionId);
      const url = `/api/storage${ticket.objectPath}`;
      setDraft(
        target === "document"
          ? { ...draft, documentPath: ticket.objectPath, documentUrl: url }
          : {
              ...draft,
              qualificationDetails: {
                ...draft.qualificationDetails,
                [target]: url,
              },
            },
      );
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Subcard title={`Industry Certifications (${list(query.data).length})`}>
      <Button
        disabled={disabled || busy}
        onPress={() => {
          setDraft({ ...empty });
          setError("");
        }}
      >
        Add certification
      </Button>
      {query.error && (
        <Notice kind="error">Unable to load certifications.</Notice>
      )}
      {list(query.data).map((row) => (
        <Subcard key={row.id} title={row.name}>
          <TextLine label="Certificate #" value={row.certNumber || "—"} />
          <TextLine label="Expires" value={formatDate(row.expirationDate)} />
          <TextLine
            label="Verification"
            value={row.vendorVerifiedAt ? "Company verified" : "Not verified"}
          />
          <Row>
            <Button
              disabled={disabled || busy}
              onPress={() => setDraft({ ...empty, ...row })}
            >
              Edit
            </Button>
            {canVerify && (
              <Button
                disabled={disabled || busy}
                onPress={() =>
                  void run(() =>
                    api.patch(`${path}/${row.id}`, {
                      name: row.name,
                      issuer: row.issuer,
                      certNumber: row.certNumber,
                      issuedDate: row.issuedDate,
                      expirationDate: row.expirationDate,
                      documentUrl: row.documentUrl,
                      documentPath: row.documentPath,
                      vendorVerified: !row.vendorVerifiedAt,
                    }),
                  )
                }
              >
                {row.vendorVerifiedAt
                  ? "Clear verification"
                  : "Verify credential"}
              </Button>
            )}
            {row.documentUrl && (
              <Button
                onPress={() =>
                  void downloadFile(row.documentUrl, `${row.name}-document`)
                }
              >
                View document
              </Button>
            )}
            <Button
              tone="danger"
              disabled={disabled || busy}
              onPress={() => setRemove(row)}
            >
              Remove
            </Button>
          </Row>
          {canVerify && (
            <OutsideTrainingCredit
              employeeId={employeeId}
              certificate={row}
              disabled={disabled || busy}
              onSaved={query.reload}
            />
          )}
        </Subcard>
      ))}
      {!list(query.data).length && <Empty>No certifications yet.</Empty>}
      {!!error && <Notice kind="error">{error}</Notice>}
      <Modal
        visible={!!draft}
        title={draft?.id ? "Edit Certification" : "Add Certification"}
        busy={busy}
        onClose={() => !busy && setDraft(null)}
        actions={
          <Button
            busy={busy}
            disabled={
              !draft?.name.trim() ||
              (credentialRequiresRecordNumber(draft?.name ?? "") &&
                !draft?.certNumber.trim())
            }
            onPress={() =>
              void run(() =>
                api.request(
                  draft?.id ? "PATCH" : "POST",
                  `${path}${draft?.id ? `/${draft.id}` : ""}`,
                  {
                    name: draft?.name.trim(),
                    issuer: draft?.issuer || null,
                    certNumber: draft?.certNumber.trim() || null,
                    issuedDate: draft?.issuedDate || null,
                    expirationDate: draft?.expirationDate || null,
                    documentUrl: draft?.documentUrl || null,
                    documentPath: draft?.documentPath || null,
                    qualificationDetails: draft?.qualificationDetails ?? {},
                  },
                ),
              )
            }
          >
            Save Certification
          </Button>
        }
      >
        {draft && (
          <>
            <Select
              label="Certification name"
              value={draft.name}
              disabled={busy || !!draft.id}
              options={[
                { value: "", label: "Choose certification" },
                ...(names.data ?? []).map((name) => ({
                  value: name,
                  label: name,
                })),
              ]}
              onChangeValue={(name) =>
                setDraft({ ...draft, name, qualificationDetails: {} })
              }
            />
            {EXTERNAL_CERTIFICATION_CATALOG.filter(
              (item) => item.name === draft.name,
            )
              .flatMap((item) => [CREDENTIAL_HOLDER_FIELD, ...item.fields])
              .map((label) => (
                <Field
                  key={label}
                  label={label}
                  value={draft.qualificationDetails?.[label] ?? ""}
                  editable={!busy}
                  onChangeText={(value) =>
                    setDraft({
                      ...draft,
                      qualificationDetails: {
                        ...draft.qualificationDetails,
                        [label]: value,
                      },
                    })
                  }
                />
              ))}
            {EXTERNAL_CERTIFICATION_CATALOG.find(
              (item) => item.name === draft.name,
            )?.nonExpiring && (
              <Notice kind="info">
                This credential has no issuer expiry. Leave Expires blank unless
                your actual credential specifies one.
              </Notice>
            )}
            {[
              ["issuer", "Issuer"],
              ["certNumber", "Certificate #"],
              ["issuedDate", "Issued date (YYYY-MM-DD)"],
              ["expirationDate", "Expiration date (YYYY-MM-DD)"],
            ].map(([key, label]) => (
              <Field
                key={key}
                label={label}
                value={draft[key] ?? ""}
                editable={!busy}
                onChangeText={(value) => setDraft({ ...draft, [key]: value })}
              />
            ))}
            <TextLine
              label="Document"
              value={draft.documentUrl || "Not uploaded"}
            />
            <Row>
              {(
                ["Award document", "Completion document", "document"] as const
              ).map((target) => (
                <Subcard key={target}>
                  <Button
                    busy={busy}
                    onPress={() => void uploadCredentialDocument(target)}
                  >
                    {target === "document"
                      ? "Upload Document"
                      : `Upload ${target}`}
                  </Button>
                  {target !== "document" &&
                    draft.qualificationDetails?.[target] && (
                      <Button
                        onPress={() =>
                          void downloadFile(
                            draft.qualificationDetails[target],
                            `credential-${target}`,
                          )
                        }
                      >
                        View attached {target.toLowerCase()}
                      </Button>
                    )}
                </Subcard>
              ))}
            </Row>
          </>
        )}
      </Modal>
      <Modal
        visible={!!remove}
        title={`Remove ${remove?.name ?? "certification"}?`}
        busy={busy}
        onClose={() => !busy && setRemove(null)}
        actions={
          <Button
            tone="danger"
            busy={busy}
            onPress={() => void run(() => api.delete(`${path}/${remove?.id}`))}
          >
            Confirm Remove
          </Button>
        }
      >
        <Text style={styles.body}>Remove this certification record?</Text>
      </Modal>
      <EmployeeLicenses employeeId={employeeId} disabled={disabled || busy} />
    </Subcard>
  );
}
const styles = StyleSheet.create({
  body: {...typography.body},
});
