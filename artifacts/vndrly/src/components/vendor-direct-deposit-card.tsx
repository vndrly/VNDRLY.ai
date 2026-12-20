import { useEffect, useState } from "react";
import { Landmark } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BrandedInput, BrandedSelect } from "@/components/work-hub/chrome";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
type Company = { companyName: string; ein: string; bankName: string; routingNumber: string; accountLast4: string; accountType: "checking" | "savings"; status: string; lastTestAt: string | null };
const empty: Company = { companyName: "", ein: "", bankName: "", routingNumber: "", accountLast4: "", accountType: "checking", status: "", lastTestAt: null };
async function request(path: string, method = "GET", body?: unknown) {
  const response = await fetch(`${BASE}/api${path}`, { method, credentials: "include", headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "Direct deposit could not be saved");
  return data;
}

export default function VendorDirectDepositCard({ vendorId, embedded = false }: { vendorId: number; embedded?: boolean }) {
  const [company, setCompany] = useState<Company>(empty);
  const [accountNumber, setAccountNumber] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    setAccountNumber(""); setMessage(""); setError(""); setCompany(empty);
    void request(`/payroll/vendors/${vendorId}/direct-deposit`).then((data: Company) => { if (live) setCompany({ ...empty, ...data }); }).catch((cause: Error) => { if (live) setError(cause.message); });
    return () => { live = false; };
  }, [vendorId]);
  const body = { companyName: company.companyName, ein: company.ein, bankName: company.bankName, routingNumber: company.routingNumber, accountNumber, accountType: company.accountType };
  async function save() {
    setBusy(true); setError(""); setMessage("");
    try { const saved = await request(`/payroll/vendors/${vendorId}/direct-deposit`, "PUT", body) as Company; setCompany({ ...empty, ...saved }); setAccountNumber(""); setMessage(saved.accountLast4 ? `Company account ending ${saved.accountLast4} is saved.` : "Company setup saved."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Direct deposit could not be saved"); }
    finally { setBusy(false); }
  }
  async function testFile() {
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await request(`/payroll/vendors/${vendorId}/direct-deposit/test`, "POST", {}) as { file: string; fileName: string; employeeCount: number; message: string };
      const url = URL.createObjectURL(new Blob([result.file], { type: "text/plain" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = result.fileName; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      setCompany((current) => ({ ...current, status: "tested", lastTestAt: new Date().toISOString() }));
      setMessage(`${result.message} ${result.employeeCount} employee account${result.employeeCount === 1 ? "" : "s"} included.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The test file could not be created"); }
    finally { setBusy(false); }
  }
  const fields = <>
      <p>This is the company bank account that funds payroll. The test file is a zero-amount prenote for this account and for every employee who has direct deposit saved. Give that file to the bank. VNDRLY does not submit it or move money.</p>
      <div className="vendor-direct-deposit-grid">
        <label>Company name on the bank file<BrandedInput maxLength={16} value={company.companyName} onChange={(event) => setCompany({ ...company, companyName: event.target.value })} /></label>
        <label>EIN<BrandedInput inputMode="numeric" maxLength={11} value={company.ein} onChange={(event) => setCompany({ ...company, ein: event.target.value })} /></label>
        <label>Bank name<BrandedInput maxLength={23} value={company.bankName} onChange={(event) => setCompany({ ...company, bankName: event.target.value })} /></label>
        <label>Account type<BrandedSelect value={company.accountType} onChange={(event) => setCompany({ ...company, accountType: event.target.value as Company["accountType"] })}><option value="checking">Checking</option><option value="savings">Savings</option></BrandedSelect></label>
        <label>Bank routing number<BrandedInput inputMode="numeric" maxLength={9} value={company.routingNumber} onChange={(event) => setCompany({ ...company, routingNumber: event.target.value.replace(/\D/g, "").slice(0, 9) })} /></label>
        <label>Funding account number<BrandedInput inputMode="numeric" autoComplete="off" maxLength={17} placeholder={company.accountLast4 ? `Saved account ending ${company.accountLast4}` : ""} value={accountNumber} onChange={(event) => setAccountNumber(event.target.value.replace(/\D/g, "").slice(0, 17))} /></label>
      </div>
      {company.lastTestAt && <p>Last test file created {new Date(company.lastTestAt).toLocaleString()}.</p>}
      {error && <p role="alert">{error}</p>}
      {message && <p>{message}</p>}
      <div className="vendor-direct-deposit-actions">
        <button type="button" className="vendor-mini-card-button" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save company setup"}</button>
        <button type="button" className="vendor-mini-card-button" disabled={busy} onClick={() => void testFile()}>Create test file</button>
      </div>
    </>;
  if (embedded) return fields;
  return <Card>
    <CardHeader className="vendor-profile-info-header">
      <CardTitle><Landmark className="w-5 h-5" style={{ color: "var(--brand-primary)" }} />Direct deposit</CardTitle>
    </CardHeader>
    <CardContent className="vendor-direct-deposit hub-form-inline">{fields}</CardContent>
  </Card>;
}
