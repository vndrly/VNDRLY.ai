import {Text, typography} from '../../shared/appearance';
import { useFileSelections } from "./fileSelections";
import React, { useState } from "react";
import {StyleSheet} from "react-native";
import { useAdmin, pickFile, readFile, saveFile } from "../../shared/context";
import { useRemote } from "../../shared/data";
import {
  Card,
  Subcard,
  Row,
  Grid,
  Field,
  Select,
  Button,
  Notice,
  Modal,
  TextLine,
  Metric,
} from "../../shared/ui";
import { RecordData, list, options, friendlyError, utf8Base64 } from "./model";
import { readCsv } from "../../../../../artifacts/vndrly/src/lib/csv";
export function BulkLogins({
  onSaved,
  employeeIds,
}: {
  onSaved: () => void;
  employeeIds: number[];
}) {
  const { api } = useAdmin();
  const [open, setOpen] = useState(false),
    [rows, setRows] = useState<RecordData[]>([]),
    [errors, setErrors] = useState<string[]>([]),
    [result, setResult] = useState<RecordData | null>(null),
    [busy, setBusy] = useState(false);
  const files = useFileSelections(open);
  async function choose() {
    try {
      const file = await files.pick("csv", "file", { accept: ".csv,text/csv" });
      if (!file) return;
      const text = await readFile(file.selectionId);
      const matrix = readCsv(text.replace(/^\uFEFF/, ""));
      const header = (matrix.shift() ?? []).map((cell) =>
        cell
          .trim()
          .toLowerCase()
          .replace(/[\s_-]/g, ""),
      );
      const field = (row: string[], key: string) =>
        row[header.indexOf(key)]?.trim() ?? "";
      const parsed = matrix.map((row, index) => ({
        rowNumber: index + 2,
        employeeId: Number(field(row, "employeeid")),
        email: field(row, "email"),
        password: row[header.indexOf("password")] ?? "",
        displayName: field(row, "displayname") || field(row, "name"),
        language:
          field(row, "language") ||
          field(row, "preferredlanguage") ||
          field(row, "lang"),
      }));
      const issues = parsed.flatMap((row) =>
        !Number.isSafeInteger(row.employeeId) ||
        row.employeeId <= 0 ||
        !employeeIds.includes(row.employeeId) ||
        !/^\S+@\S+\.\S+$/.test(row.email) ||
        row.password.length < 8 ||
        (row.language && !["en", "es"].includes(row.language.toLowerCase()))
          ? [
              `Row ${row.rowNumber}: check the selected company’s employee ID, email, password (8+ characters), and language.`,
            ]
          : [],
      );
      if (parsed.length > 500)
        issues.push("Upload no more than 500 employees at a time.");
      setRows(parsed);
      setErrors(issues);
      setResult(null);
    } catch (e) {
      setErrors([friendlyError(e)]);
    }
  }
  return (
    <>
      <Button icon="upload" onPress={() => setOpen(true)}>
        Bulk Login Upload
      </Button>
      <Modal
        visible={open}
        title="Bulk Employee Login Upload"
        busy={busy}
        onClose={() => !busy && setOpen(false)}
        actions={
          <>
            <Button
              disabled={busy}
              onPress={() =>
                void saveFile(
                  "field-employee-logins-template.csv",
                  utf8Base64(
                    "employeeId,email,password,displayName,language\n123,alice@example.com,TempPass!2026,Alice Rivera,en\n",
                  ),
                  "text/csv",
                )
              }
            >
              Download Template
            </Button>
            <Button disabled={busy} onPress={() => void choose()}>
              Choose CSV
            </Button>
            <Button
              busy={busy}
              disabled={!rows.length || !!errors.length || !!result}
              onPress={() =>
                void (async () => {
                  if (busy) return;
                  setBusy(true);
                  try {
                    const response = await api.post<RecordData>(
                      "/api/field-employees/bulk-login",
                      {
                        rows: rows.map(
                          ({
                            employeeId,
                            email,
                            password,
                            displayName,
                            language,
                          }) => ({
                            employeeId,
                            email,
                            password,
                            ...(displayName ? { displayName } : {}),
                            ...(language
                              ? { language: language.toLowerCase() }
                              : {}),
                          }),
                        ),
                      },
                    );
                    setResult(response);
                    setRows([]);
                    await files.clear();
                    onSaved();
                  } catch (e) {
                    setErrors([friendlyError(e)]);
                  } finally {
                    setBusy(false);
                  }
                })()
              }
            >
              Apply reviewed rows
            </Button>
          </>
        }
      >
        <Text style={styles.body}>
          CSV columns: employeeId, email, password, displayName, language.
          Passwords are used only for this reviewed import and are cleared after
          submission.
        </Text>
        {errors.map((error) => (
          <Notice key={error} kind="error">
            {error}
          </Notice>
        ))}
        {rows.map((row) => (
          <TextLine
            key={row.rowNumber}
            label={`Row ${row.rowNumber} · Employee ${row.employeeId}`}
            value={`${row.email} · ${row.displayName || "—"} · ${row.language || "Device default"}`}
          />
        ))}
        {result && (
          <Subcard title="Import Results">
            <TextLine label="Created" value={String(result.created ?? 0)} />
            <TextLine label="Updated" value={String(result.updated ?? 0)} />
            <TextLine label="Errors" value={String(result.errors ?? 0)} />
            {list(result, "results").map((row) => (
              <TextLine
                key={row.index}
                label={`Employee ${row.employeeId ?? row.index}`}
                value={`${row.status}${row.message ? ` · ${row.message}` : ""}`}
              />
            ))}
          </Subcard>
        )}
      </Modal>
    </>
  );
}
export function ContractorHours({ vendorId }: { vendorId: number }) {
  const { api, contextKey } = useAdmin();
  const companies = useRemote<RecordData>(`hours-companies:${contextKey}`, () =>
    api.get(`/api/vendors/${vendorId}/managed-subcontractors/hours-access`),
  );
  const [company, setCompany] = useState("");
  if (!list(companies.data).length) return null;
  return (
    <HoursReport
      key={company || list(companies.data)[0].id}
      vendorId={vendorId}
      companies={list(companies.data)}
      company={company || list(companies.data)[0].id}
      onChange={setCompany}
    />
  );
}
function HoursReport({
  vendorId,
  companies,
  company,
  onChange,
}: {
  vendorId: number;
  companies: RecordData[];
  company: string;
  onChange: (value: string) => void;
}) {
  const { api, contextKey, downloadFile } = useAdmin();
  const [start, setStart] = useState(() => {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      return date.toISOString();
    }),
    [end, setEnd] = useState(() => {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() + 1);
      return date.toISOString();
    }),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const path = `/api/vendors/${vendorId}/managed-subcontractors/${company}/hours`,
    range = `start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`;
  const query = useRemote<RecordData>(
    `contractor-hours:${contextKey}:${company}:${range}`,
    () => api.get(`${path}?${range}`),
  );
  async function command() {
    if (busy) return;
    setBusy(true);
    try {
      await api.post(`${path}/${confirm}?${range}`, {});
      setConfirm("");
      setNotice("Saved.");
      await query.reload();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card
      title="Subcontractor Hours"
      icon="clock"
      subtitle="Scheduled, accrued, and approved hours for outside payroll reporting."
    >
      <Select
        label="Subcontractor"
        value={company}
        onChangeValue={onChange}
        options={companies.map((row) => ({ value: row.id, label: row.name }))}
      />
      <Text style={styles.body}>
        Today’s scheduled and accrued contractor hours
      </Text>
      {query.error && (
        <Notice kind="error">Unable to load subcontractor hours.</Notice>
      )}
      {!!error && <Notice kind="error">{error}</Notice>}
      {!!notice && <Notice kind="success">{notice}</Notice>}
      {query.data && (
        <>
          <Grid columns={3}>
            {[
              ["scheduledMinutes", "Scheduled"],
              ["actualMinutes", "Accrued"],
              ["approvedMinutes", "Approved"],
            ].map(([key, label]) => (
              <Metric
                key={key}
                label={label}
                value={`${((query.data?.totals?.[key] ?? 0) / 60).toFixed(2)} hrs`}
              />
            ))}
          </Grid>
          {list(query.data, "lines").map((row) => (
            <TextLine
              key={row.shiftId}
              label={`${row.workerName} · ${row.siteName}`}
              value={`${(row.scheduledMinutes / 60).toFixed(2)} scheduled · ${row.actualMinutes === null ? "Pending" : (row.actualMinutes / 60).toFixed(2)} accrued${row.exceptions?.length ? " · Needs review" : ""}`}
            />
          ))}
          <Row>
            <Button
              disabled={
                busy ||
                query.data.approved ||
                list(query.data, "lines").some((row) => row.exceptions?.length)
              }
              onPress={() => setConfirm("approve")}
            >
              Approve hours
            </Button>
            <Button disabled={busy} onPress={() => setConfirm("email")}>
              Email Hours Report
            </Button>
            <Button
              onPress={() =>
                void downloadFile(
                  `${path}/pdf?${range}`,
                  `subcontractor-hours-${company}.pdf`,
                )
              }
            >
              Download PDF
            </Button>
          </Row>
        </>
      )}
      <Modal
        visible={!!confirm}
        title={
          confirm === "email"
            ? "Email Hours Report?"
            : "Approve subcontractor hours?"
        }
        busy={busy}
        onClose={() => !busy && setConfirm("")}
        actions={
          <>
            <Button disabled={busy} onPress={() => setConfirm("")}>
              Cancel
            </Button>
            <Button busy={busy} onPress={() => void command()}>
              Confirm
            </Button>
          </>
        }
      >
        <Text style={styles.body}>
          {confirm === "email"
            ? `Send the hours report to ${(query.data?.recipients ?? []).join(", ") || "configured recipients"}?`
            : "Approve these reviewed hours for outside payroll reporting?"}
        </Text>
      </Modal>
    </Card>
  );
}
const styles = StyleSheet.create({
  body: {...typography.body},
});
