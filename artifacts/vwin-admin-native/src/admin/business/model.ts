export type RecordData = Record<string, any>;
export const list = (value: any, key = "items"): RecordData[] =>
  Array.isArray(value) ? value : Array.isArray(value?.[key]) ? value[key] : [];
export const options = (values: string[]) =>
  values.map((value) => ({ value, label: value.replaceAll("_", " ") }));
export const profileFields = [
  ["name", "Company name"],
  ["contactName", "Contact name"],
  ["contactEmail", "Contact email"],
  ["contactPhone", "Contact phone"],
  ["physicalAddress", "Physical Address"],
  ["billingAddress", "Billing Address"],
  ["stateTaxId", "State Tax ID"],
  ["federalTaxId", "Federal Tax ID"],
  ["businessPhone", "Business Phone"],
  ["hoursOfOperation", "Hours of Operation"],
  ["blurb", "About Us"],
  ["brandPrimaryColor", "Primary brand color"],
  ["brandAccentColor", "Accent brand color"],
] as const;
export function profileDraft(value: RecordData): Record<string, string> {
  return Object.fromEntries(
    profileFields.map(([key]) => [key, String(value[key] ?? "")]),
  );
}
export function catalogPayload(
  drafts: Record<number, RecordData>,
  rows: RecordData[],
  partner: string,
) {
  return {
    items: rows
      .filter(
        (row) =>
          drafts[row.id]?.selected &&
          (!partner || row.partnerId === Number(partner)),
      )
      .map((row) => {
        const draft = drafts[row.id];
        return {
          workTypeId: row.id,
          unitPrice: String(draft.unitPrice ?? "").trim() || null,
          unit: draft.unit || null,
          currency: String(draft.currency || "USD").trim(),
          notes: String(draft.notes ?? "").trim() || null,
        };
      }),
    ...(partner ? { partnerId: Number(partner) } : {}),
  };
}
export function subscriptionFields(draft: RecordData) {
  if (
    !draft.name?.trim() ||
    !draft.employeeKey ||
    !/^\d+(?:\.\d{1,2})?$/.test(draft.amount) ||
    !/^[A-Z]{3}$/.test(draft.currency)
  )
    throw Error("Check the name, employee, cost, and currency.");
  const [whole, fraction = ""] = draft.amount.split(".");
  const amountCents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(amountCents) || amountCents > 1000000000)
    throw Error("Enter a valid subscription cost.");
  return {
    name: draft.name.trim(),
    employeeKey: draft.employeeKey,
    amountCents,
    currency: draft.currency,
    billingInterval: draft.billingInterval,
    category: draft.category,
    purpose: draft.purpose,
    renewalDate: draft.renewalDate || null,
    status: draft.status,
  };
}
export function monthlyCost(row: RecordData): number {
  if (row.status !== "active") return 0;
  return (
    row.amountCents *
    ({ week: 52 / 12, month: 1, quarter: 1 / 3, year: 1 / 12, one_time: 0 }[
      row.billingInterval as "month"
    ] ?? 0)
  );
}
export function friendlyError(
  error: unknown,
  fallback = "The request could not be completed. Please try again.",
) {
  const message = error instanceof Error ? error.message : "";
  return message &&
    !/^(HTTP|Failed to fetch|Network request failed)|<html|SELECT |INSERT |stack|ECONN|^[a-z0-9_]+\.[a-z0-9_.]+$/i.test(
      message,
    )
    ? message
    : fallback;
}

export function utf8Base64(text: string) {
  const bytes: number[] = [];
  for (const char of text) {
    const code = char.codePointAt(0)!;
    if (code < 128) bytes.push(code);
    else if (code < 2048) bytes.push(192 | (code >> 6), 128 | (code & 63));
    else if (code < 65536)
      bytes.push(
        224 | (code >> 12),
        128 | ((code >> 6) & 63),
        128 | (code & 63),
      );
    else
      bytes.push(
        240 | (code >> 18),
        128 | ((code >> 12) & 63),
        128 | ((code >> 6) & 63),
        128 | (code & 63),
      );
  }
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i],
      b = bytes[i + 1],
      c = bytes[i + 2];
    out +=
      alphabet[a >> 2] +
      alphabet[((a & 3) << 4) | ((b ?? 0) >> 4)] +
      (b === undefined ? "=" : alphabet[((b & 15) << 2) | ((c ?? 0) >> 6)]) +
      (c === undefined ? "=" : alphabet[c & 63]);
  }
  return out;
}

/** Decode the host's bounded non-JSON response envelope without browser globals. */
export function textFromBase64(value: string) {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = value.replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 !== 0)
    return "";
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const a = alphabet.indexOf(clean[i]),
      b = alphabet.indexOf(clean[i + 1]),
      c = alphabet.indexOf(clean[i + 2]),
      d = alphabet.indexOf(clean[i + 3]);
    bytes.push((a << 2) | (b >> 4));
    if (clean[i + 2] !== "=") bytes.push(((b & 15) << 4) | (c >> 2));
    if (clean[i + 3] !== "=") bytes.push(((c & 3) << 6) | d);
  }
  try {
    return decodeURIComponent(
      bytes.map((byte) => "%" + byte.toString(16).padStart(2, "0")).join(""),
    );
  } catch {
    return "";
  }
}
