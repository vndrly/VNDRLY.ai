import { useFileSelections } from "./fileSelections";
import React, { useState } from "react";
import { Text, StyleSheet } from "react-native";
import { useAdmin, pickFile } from "../../shared/context";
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
import {
  PROFILE_LICENSE_TYPES,
  ProfileLicenseBody,
  type ProfileLicenseInput,
} from "../../../../../lib/api-zod/src/profile-licenses";
import { RecordData, list, friendlyError } from "./model";
const blank: ProfileLicenseInput = {
  type: "driver",
  issuer: "",
  jurisdiction: "",
  number: "",
  scope: "",
  restrictions: "",
  issuedDate: "",
  expirationDate: "",
  noExpiration: false,
  documentUrl: "",
  evaluationDate: "",
  evaluator: "",
  trainingReference: "",
  holderName: "",
  licenseClass: "",
  endorsements: "",
  frontPhotoUrl: "",
  backPhotoUrl: "",
};
export function EmployeeLicenses({
  employeeId,
  disabled,
}: {
  employeeId: number;
  disabled: boolean;
}) {
  const { api, contextKey, locale, uploadFile, downloadFile } = useAdmin(),
    path = `/api/field-employees/${employeeId}/licenses`;
  const query = useRemote<RecordData[]>(
    `licenses:${contextKey}:${employeeId}`,
    () => api.get(path),
  );
  const [expanded, setExpanded] = useState(false),
    [draft, setDraft] = useState<
      (ProfileLicenseInput & { id?: number }) | null
    >(null),
    [remove, setRemove] = useState<RecordData | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const type = PROFILE_LICENSE_TYPES.find((type) => type.id === draft?.type),
    employer = type?.kind === "employer",
    equipment = type && "equipment" in type;
  const files = useFileSelections(!!draft);
  async function run(work: () => Promise<unknown>) {
    if (busy || disabled) return false;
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
      setBusy(false);
    }
  }
  async function upload(
    target: "documentUrl" | "frontPhotoUrl" | "backPhotoUrl",
  ) {
    if (!draft) return;
    await run(async () => {
      const file = await files.pick(
        target,
        target === "documentUrl" ? "file" : "image",
        {
          accept:
            target === "documentUrl" ? "image/*,application/pdf" : "image/*",
        },
      );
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
      setDraft({ ...draft, [target]: `/api/storage${ticket.objectPath}` });
    });
  }
  const field = (key: keyof ProfileLicenseInput, label: string) =>
    draft && (
      <Field
        key={key}
        label={label}
        value={String(draft[key] ?? "")}
        editable={!busy && !disabled}
        onChangeText={(value) => setDraft({ ...draft, [key]: value })}
      />
    );
  return (
    <Subcard
      title={`Licenses & Regulatory Credentials (${list(query.data).length})`}
    >
      <Row>
        <Button onPress={() => setExpanded(!expanded)}>
          {expanded ? "Collapse" : "Expand"} license records
        </Button>
        <Button
          disabled={disabled || busy}
          onPress={() => {
            setDraft({ ...blank });
            setError("");
          }}
        >
          Add Record
        </Button>
      </Row>
      {query.error && (
        <Notice kind="error">Could not load credential records.</Notice>
      )}
      {expanded && (
        <>
          <Text style={styles.body}>
            Add licenses or other regulatory credentials. Training completion
            does not issue a government license or employer permission to
            operate equipment.
          </Text>
          {[false, true].map((employerGroup) => (
            <Subcard
              key={String(employerGroup)}
              title={
                employerGroup
                  ? "Employer Equipment Authorizations"
                  : "Licenses & Regulatory Credentials"
              }
            >
              {list(query.data)
                .filter(
                  (row) =>
                    (row.type === "equipment-authorization") === employerGroup,
                )
                .map((row) => {
                  const definition = PROFILE_LICENSE_TYPES.find(
                    (type) => type.id === row.type,
                  );
                  return (
                    <Subcard
                      key={row.id}
                      title={
                        locale.startsWith("es")
                          ? definition?.es
                          : definition?.name
                      }
                    >
                      <TextLine label="Issuer" value={row.issuer || "—"} />
                      <TextLine
                        label="Jurisdiction"
                        value={row.jurisdiction || "—"}
                      />
                      <TextLine label="Number" value={row.number || "—"} />
                      <TextLine
                        label="Expires"
                        value={
                          row.noExpiration
                            ? "No expiration stated by issuer"
                            : formatDate(row.expirationDate)
                        }
                      />
                      {!!row.holderName && (
                        <TextLine
                          label="Name on license"
                          value={row.holderName}
                        />
                      )}{" "}
                      {row.type === "driver" && (
                        <>
                          <TextLine
                            label="License class"
                            value={row.licenseClass || "—"}
                          />
                          <TextLine
                            label="Endorsements"
                            value={row.endorsements || "—"}
                          />
                        </>
                      )}
                      {!!row.scope && (
                        <TextLine label="Scope" value={row.scope} />
                      )}{" "}
                      {!!row.restrictions && (
                        <TextLine
                          label="Restrictions"
                          value={row.restrictions}
                        />
                      )}{" "}
                      {!!row.evaluationDate && (
                        <TextLine
                          label="Evaluation"
                          value={`${formatDate(row.evaluationDate)} · ${row.evaluator}`}
                        />
                      )}{" "}
                      {!!row.trainingReference && (
                        <TextLine
                          label="Supporting evidence"
                          value={row.trainingReference}
                        />
                      )}
                      <Row>
                        {[
                          ["documentUrl", "View Document"],
                          ["frontPhotoUrl", "View License Front"],
                          ["backPhotoUrl", "View License Back"],
                        ]
                          .filter(([key]) => row[key])
                          .map(([key, label]) => (
                            <Button
                              key={key}
                              onPress={() =>
                                void downloadFile(
                                  row[key],
                                  `credential-${employeeId}-${row.id}-${key}`,
                                )
                              }
                            >
                              {label}
                            </Button>
                          ))}
                        <Button
                          disabled={disabled || busy}
                          onPress={() => {
                            setDraft({ ...blank, ...row });
                            setError("");
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          tone="danger"
                          disabled={disabled || busy}
                          onPress={() => setRemove(row)}
                        >
                          Remove
                        </Button>
                      </Row>
                    </Subcard>
                  );
                })}
            </Subcard>
          ))}
          {!list(query.data).length && <Empty>No records added.</Empty>}
        </>
      )}
      <Modal
        visible={!!draft}
        title="License or Authorization Record"
        busy={busy}
        onClose={() => !busy && setDraft(null)}
        actions={
          <>
            <Button disabled={busy} onPress={() => setDraft(null)}>
              Cancel
            </Button>
            <Button
              busy={busy}
              disabled={disabled}
              onPress={() =>
                void (async () => {
                  if (!draft) return;
                  const body = Object.fromEntries(
                    Object.keys(blank).map((key) => [
                      key,
                      draft[key as keyof ProfileLicenseInput] ??
                        blank[key as keyof ProfileLicenseInput],
                    ]),
                  );
                  const checked = ProfileLicenseBody.safeParse(body);
                  if (!checked.success) {
                    setError(
                      checked.error.issues[0]?.message || "Check the form.",
                    );
                    return;
                  }
                  if (
                    await run(() =>
                      api.request(
                        draft.id ? "PUT" : "POST",
                        path + (draft.id ? `/${draft.id}` : ""),
                        checked.data,
                      ),
                    )
                  )
                    setDraft(null);
                })()
              }
            >
              Save Record
            </Button>
          </>
        }
      >
        {!!error && <Notice kind="error">{error}</Notice>}
        {draft && (
          <>
            <Select
              label="Record type"
              value={draft.type}
              disabled={busy}
              options={PROFILE_LICENSE_TYPES.map((type) => ({
                value: type.id,
                label: locale.startsWith("es") ? type.es : type.name,
              }))}
              onChangeValue={(type) => setDraft({ ...draft, type })}
            />
            <Text style={styles.body}>
              Add the details you have. All fields below are optional.
            </Text>
            {equipment && (
              <Notice kind="info">
                {employer
                  ? "Employer equipment authorization, separate from a government license."
                  : "Record the equipment classes and operating scope stated by the issuer."}
              </Notice>
            )}
            <Grid columns={2}>
              {field(
                "issuer",
                employer ? "Authorizing employer" : "Issuing authority",
              )}
              {field(
                "jurisdiction",
                employer
                  ? "Site / jurisdiction"
                  : draft.type === "driver"
                    ? "Issuing state / territory"
                    : "Issuing jurisdiction",
              )}
              {field(
                "number",
                employer
                  ? "Authorization number"
                  : "License / credential number",
              )}
              {draft.type === "driver" && (
                <>
                  {field("holderName", "Name on license")}
                  {field("licenseClass", "License class (A, B, C or other)")}
                  {field("endorsements", "Endorsements")}
                </>
              )}
              {field(
                "scope",
                equipment
                  ? "Equipment classes / models / capacities"
                  : "Class / endorsements / scope",
              )}
              {field("restrictions", "Restrictions")}
              {field("issuedDate", "Issue date (YYYY-MM-DD)")}
              {!draft.noExpiration &&
                field("expirationDate", "Expiration date (YYYY-MM-DD)")}
              {employer && (
                <>
                  {field(
                    "evaluationDate",
                    "Equipment evaluation date (YYYY-MM-DD)",
                  )}
                  {field("evaluator", "Evaluator / authorizing person")}
                  {field(
                    "trainingReference",
                    "Training / evaluation evidence reference",
                  )}
                </>
              )}
            </Grid>
            <Check
              label="No expiration stated by issuer"
              disabled={busy}
              value={draft.noExpiration}
              onChangeValue={(noExpiration) =>
                setDraft({ ...draft, noExpiration, expirationDate: "" })
              }
            />
            <Row>
              {!employer && (
                <>
                  <Button
                    busy={busy}
                    onPress={() => void upload("frontPhotoUrl")}
                  >
                    Upload License Front
                  </Button>
                  <Button
                    busy={busy}
                    onPress={() => void upload("backPhotoUrl")}
                  >
                    Upload License Back
                  </Button>
                </>
              )}
              <Button busy={busy} onPress={() => void upload("documentUrl")}>
                Upload Supporting Document
              </Button>
            </Row>
            {!!draft.documentUrl && (
              <Text style={styles.body}>Document attached</Text>
            )}
          </>
        )}
      </Modal>
      <Modal
        visible={!!remove}
        title="Remove credential record?"
        busy={busy}
        onClose={() => !busy && setRemove(null)}
        actions={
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
        }
      >
        <Text style={styles.body}>
          Remove this recorded license or authorization?
        </Text>
      </Modal>
    </Subcard>
  );
}
export function OutsideTrainingCredit({
  employeeId,
  certificate,
  disabled,
  onSaved,
}: {
  employeeId: number;
  certificate: RecordData;
  disabled: boolean;
  onSaved: () => Promise<unknown>;
}) {
  const { api, contextKey } = useAdmin();
  const [open, setOpen] = useState(false),
    [selected, setSelected] = useState<string[]>(
      (certificate.trainingCredit?.families ?? []).map(
        (row: RecordData) => row.familyId,
      ),
    ),
    [note, setNote] = useState(certificate.trainingCredit?.reviewNote ?? ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const query = useRemote<RecordData[]>(
    `outside-topics:${contextKey}:${employeeId}:${open}`,
    () =>
      open
        ? api.get(
            `/api/field-employees/${employeeId}/certification-training-topics`,
          )
        : Promise.resolve([]),
  );
  return (
    <Subcard title="Outside Training Credit">
      <Button onPress={() => setOpen(!open)}>
        {open ? "Hide" : "Review"} outside training credit
      </Button>
      {open && (
        <>
          <Text style={styles.body}>
            Select only topics whose full coverage you verified against this
            certificate and its syllabus. This does not grant practical
            authorization or another issuer’s credential.
          </Text>
          {query.error && (
            <Notice kind="error">Could not load training topics.</Notice>
          )}
          {list(query.data).map((topic) => (
            <Subcard
              key={topic.familyId}
              title={`${topic.familyId} | ${topic.title}`}
            >
              <Check
                label="Verified complete coverage"
                disabled={disabled || busy}
                value={selected.includes(topic.familyId)}
                onChangeValue={(checked) =>
                  setSelected(
                    checked
                      ? [...selected, topic.familyId]
                      : selected.filter((id) => id !== topic.familyId),
                  )
                }
              />
              <Text style={styles.body}>{topic.purpose}</Text>
              <Text style={styles.muted}>{topic.practicalBoundary}</Text>
            </Subcard>
          ))}
          <Field
            label="Evidence reviewed (syllabus, version, and verification source)"
            value={note}
            editable={!busy && !disabled}
            multiline
            onChangeText={(value) => setNote(value.slice(0, 2000))}
          />
          {!!error && <Notice kind="error">{error}</Notice>}
          <Button
            busy={busy}
            disabled={disabled || note.trim().length < 10 || !query.data}
            onPress={() =>
              void (async () => {
                if (busy) return;
                setBusy(true);
                try {
                  await api.put(
                    `/api/field-employees/${employeeId}/certifications/${certificate.id}/training-credit`,
                    { familyIds: selected, reviewNote: note },
                  );
                  await onSaved();
                  setOpen(false);
                } catch (e) {
                  setError(friendlyError(e));
                } finally {
                  setBusy(false);
                }
              })()
            }
          >
            Save Review
          </Button>
        </>
      )}
    </Subcard>
  );
}
const styles = StyleSheet.create({
  body: { fontSize: 14, color: "#ececec", lineHeight: 21 },
  muted: { fontSize: 12, color: "#b7b7bb", lineHeight: 18 },
});
