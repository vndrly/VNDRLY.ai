export type AchAccountType = "checking" | "savings";
export type AchParty = { name: string; routingNumber: string; accountNumber: string; accountType: AchAccountType; identification: string };

export function routingNumberValid(value: string): boolean {
  if (!/^\d{9}$/.test(value) || /^0{9}$/.test(value)) return false;
  const digit = value.split("").map(Number);
  const sum = 3 * (digit[0] + digit[3] + digit[6]) + 7 * (digit[1] + digit[4] + digit[7]) + (digit[2] + digit[5] + digit[8]);
  return sum % 10 === 0;
}

function text(value: string, length: number): string {
  return value.toUpperCase().replace(/[^A-Z0-9 .&/-]/g, " ").trim().slice(0, length).padEnd(length, " ");
}
function digits(value: string | number, length: number): string {
  return String(value).replace(/\D/g, "").slice(-length).padStart(length, "0");
}
function nextBusinessDay(now: Date): Date {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6) date.setUTCDate(date.getUTCDate() + 1);
  return date;
}
function yymmdd(date: Date): string {
  return `${String(date.getUTCFullYear()).slice(2)}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`;
}

/** A NACHA PPD prenote. Amounts are zero. The file is for the company's bank to test; it is not submitted here. */
export function buildPrenoteFile(company: AchParty & { ein: string; bankName: string }, employees: AchParty[], now: Date): string {
  if (!/^\d{9}$/.test(company.ein) || !routingNumberValid(company.routingNumber) || !/^\d{4,17}$/.test(company.accountNumber)) throw new Error("Company ACH setup is incomplete");
  const parties = [company, ...employees];
  for (const party of parties) {
    if (!party.name.trim() || !routingNumberValid(party.routingNumber) || !/^\d{4,17}$/.test(party.accountNumber)) throw new Error("An account on this test is incomplete");
  }
  const created = yymmdd(now);
  const effective = yymmdd(nextBusinessDay(now));
  const time = `${String(now.getUTCHours()).padStart(2, "0")}${String(now.getUTCMinutes()).padStart(2, "0")}`;
  const origin = `1${company.ein}`;
  const odfi = company.routingNumber.slice(0, 8);
  const code = (party: AchParty, debit: boolean) => (party.accountType === "savings" ? (debit ? "38" : "33") : (debit ? "28" : "23"));
  const entries = parties.map((party, index) => [
    "6", code(party, index === 0), party.routingNumber.slice(0, 8), party.routingNumber.slice(8),
    party.accountNumber.slice(0, 17).padEnd(17, " "), "0000000000", text(party.identification, 15), text(party.name, 22), "  ", "0", `${odfi}${digits(index + 1, 7)}`,
  ].join(""));
  const hash = parties.reduce((sum, party) => sum + Number(party.routingNumber.slice(0, 8)), 0) % 10_000_000_000;
  const count = parties.length;
  const records = [
    ["1", "01", ` ${company.routingNumber}`, origin, created, time, "A", "094", "10", "1", text(company.bankName, 23), text(company.name, 23), "        "].join(""),
    ["5", "200", text(company.name, 16), " ".repeat(20), origin, "PPD", text("PRENOTE", 10), effective, effective, "   ", "1", odfi, "0000001"].join(""),
    ...entries,
    ["8", "200", digits(count, 6), digits(hash, 10), digits(0, 12), digits(0, 12), origin, " ".repeat(19), " ".repeat(6), odfi, "0000001"].join(""),
    ["9", digits(1, 6), digits(Math.ceil((4 + count) / 10), 6), digits(count, 8), digits(hash, 10), digits(0, 12), digits(0, 12), " ".repeat(39)].join(""),
  ];
  if (records.some((record) => record.length !== 94)) throw new Error("ACH record was not 94 characters");
  const padding = (10 - (records.length % 10)) % 10;
  return `${[...records, ...Array.from({ length: padding }, () => "9".repeat(94))].join("\n")}\n`;
}
