export type FrappeFinance = {
  siteUrl: string;
  billingUrl: string;
  payrollUrl: string;
};

/** ERPNext sales invoices and Frappe HR pay runs. Null until FRAPPE_SITE_URL is set. */
export function frappeFinance(raw = process.env.FRAPPE_SITE_URL): FrappeFinance | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const siteUrl = url.origin;
  return {
    siteUrl,
    billingUrl: `${siteUrl}/app/sales-invoice`,
    payrollUrl: `${siteUrl}/app/payroll-entry`,
  };
}
