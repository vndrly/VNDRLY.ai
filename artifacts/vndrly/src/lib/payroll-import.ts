export type PayrollImportRow = { hourlyWage: string; deductions: string };
export type PayrollImport = Record<string, PayrollImportRow>;

export function payrollImportKey(vendorId: number) {
  return `vndrly.payroll.import.${vendorId}`;
}

export function readPayrollImport(vendorId: number): PayrollImport {
  try {
    const parsed = JSON.parse(localStorage.getItem(payrollImportKey(vendorId)) ?? "{}") as PayrollImport;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function writePayrollImport(vendorId: number, rows: PayrollImport) {
  localStorage.setItem(payrollImportKey(vendorId), JSON.stringify(rows));
}
