import type { AssistantMessage } from "@/hooks/use-assistant";

type Result = Record<string, unknown>;

function record(value: unknown): value is Result {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const dateFormat = new Intl.DateTimeFormat(undefined, {
  month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
});
const currency = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });
const revenueFields = {
  site: ["siteName", "amount"],
  work_type: ["workTypeName", "amount"],
  partner: ["partnerName", "total"],
  vendor: ["vendorName", "total"],
} as const;

function date(value: unknown) {
  if (typeof value !== "string") return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? dateFormat.format(time) : null;
}

function GateLog({ result, rows }: { result: Result; rows: Result[] }) {
  const from = date(result.from);
  const to = date(result.to);
  return (
    <section className="v-win-result">
      <h2>Gate Log</h2>
      {from && to && <p>{from} – {to}</p>}
      {typeof result.total === "number" && <p>{rows.length} of {result.total} matching records</p>}
      {rows.length > 0 && (
        <div className="v-win-table-scroll" role="region" aria-label="Gate Log records" tabIndex={0}>
          <table aria-label="Gate Log">
            <thead><tr><th scope="col">Name</th><th scope="col">Company</th><th scope="col">Gate</th><th scope="col">Check-in</th><th scope="col">Check-out</th></tr></thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={typeof row.id === "string" ? row.id : index}>
                  <td>{typeof row.name === "string" && row.name ? row.name : "—"}</td>
                  <td>{typeof row.company === "string" && row.company ? row.company : "—"}</td>
                  <td>{typeof row.gateName === "string" && row.gateName ? row.gateName : "—"}</td>
                  <td>{date(row.checkInTime) ?? "—"}</td>
                  <td>{date(row.checkOutTime) ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function RevenueChart({ result, rows }: { result: Result; rows: Result[] }) {
  if (typeof result.breakdown !== "string" || !Object.hasOwn(revenueFields, result.breakdown)) return null;
  const breakdown = result.breakdown as keyof typeof revenueFields;
  const [labelField, valueField] = revenueFields[breakdown];
  const points = rows.flatMap((row) => {
    const label = row[labelField];
    const raw = row[valueField];
    const value = typeof raw === "number" || (typeof raw === "string" && /^-?\d+(\.\d+)?$/.test(raw)) ? Number(raw) : NaN;
    return Number.isFinite(value) ? [{ label: typeof label === "string" ? label : "Unassigned", value }] : [];
  });
  if (rows.length > 0 && !points.length) return null;
  const title = breakdown === "vendor" ? "Spend by vendor" : `Revenue by ${breakdown.replace("_", " ")}`;
  const min = Math.min(0, ...points.map(({ value }) => value));
  const max = Math.max(0, ...points.map(({ value }) => value));
  const range = max - min || 1;
  return (
    <figure className="v-win-result">
      <figcaption>{title}{typeof result.periodLabel === "string" && ` · ${result.periodLabel}`}</figcaption>
      {points.length ? (
        <ul className="v-win-chart">
          {points.map(({ label, value }, index) => (
            <li key={index}>
              <span>{label}</span>
              <span className="v-win-chart-track" aria-hidden>
                <span style={{ insetInlineStart: `${((Math.min(0, value) - min) / range) * 100}%`, width: `${(Math.abs(value) / range) * 100}%` }} />
              </span>
              <span>{currency.format(value)}</span>
            </li>
          ))}
        </ul>
      ) : <p>No matching revenue records.</p>}
    </figure>
  );
}

export function VWinResults({ calls }: { calls?: AssistantMessage["toolCalls"] }) {
  return calls?.map(({ name, output }, index) => {
    if (name !== "query_gate_log" && name !== "query_revenue_summary") return null;
    let result: unknown;
    try { result = JSON.parse(output); } catch { return null; }
    if (!record(result) || !Array.isArray(result.rows)) return null;
    const rows = result.rows.filter(record);
    return name === "query_gate_log"
      ? <GateLog key={index} result={result} rows={rows} />
      : <RevenueChart key={index} result={result} rows={rows} />;
  });
}
