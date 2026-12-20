import { BULK_EMPLOYEE_LOGIN_FIELDS, bulkEmployeeLoginRowSchema } from "@workspace/api-zod/bulk-employee-login";
export const TEMPLATE_HEADERS = BULK_EMPLOYEE_LOGIN_FIELDS;
export function readCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      cell += ch;
      i++;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === ",") {
      row.push(cell);
      cell = "";
      i++;
      continue;
    }
    if (ch === "\r") {
      i++;
      continue;
    }
    if (ch === "\n") {
      row.push(cell);
      out.push(row);
      row = [];
      cell = "";
      i++;
      continue;
    }
    cell += ch;
    i++;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    out.push(row);
  }
  while (out.length > 0 && out[out.length - 1].every((c) => c.trim() === "")) {
    out.pop();
  }
  return out;
}

/**
 * Quote a single CSV cell when it contains a comma, quote, or newline.
 * Doubled quotes are used to escape literal quotes per RFC 4180.
 */
function quoteCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Serialize a 2D matrix back into CSV text. Always uses `\n` line endings
 * and a trailing newline so the output matches what the typical CSV
 * editor produces.
 */
export function writeCsv(matrix: ReadonlyArray<ReadonlyArray<string>>): string {
  return matrix.map((row) => row.map(quoteCell).join(",")).join("\n") + "\n";
}

type ParsedRow = {
  rowNumber: number;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  language: string;
  parseError?: string;
};

export function parseBulkLoginCsv(text: string): { rows: ParsedRow[]; fileError: string | null } {
  const matrix = readCsv(text.replace(/^\uFEFF/, ""));
  if (!matrix.length) return { rows: [], fileError: "CSV is empty" };
  const normalize = (value: string) => value.trim().toLowerCase().replace(/[\s_-]/g, "");
  const headers = matrix[0].map(normalize);
  if (headers.length !== TEMPLATE_HEADERS.length || new Set(headers).size !== TEMPLATE_HEADERS.length ||
      TEMPLATE_HEADERS.some(field => !headers.includes(normalize(field)))) {
    return { rows: [], fileError: "CSV must contain exactly firstName, lastName, email, password, and language" };
  }
  const rows: ParsedRow[] = [];
  for (let index = 1; index < matrix.length; index++) {
    const cells = matrix[index];
    if (cells.every(cell => !cell.trim())) continue;
    const values = Object.fromEntries(TEMPLATE_HEADERS.map(field => {
      const value = cells[headers.indexOf(normalize(field))] ?? "";
      return [field, field === "password" ? value : value.trim()];
    })) as Omit<ParsedRow, "rowNumber" | "parseError">;
    values.language = values.language.toLowerCase();
    const parsed = bulkEmployeeLoginRowSchema.safeParse(values);
    rows.push({ rowNumber: index, ...(parsed.success ? parsed.data : values),
      parseError: parsed.success ? undefined : parsed.error.issues[0]?.message });
  }
  return { rows, fileError: null };
}
