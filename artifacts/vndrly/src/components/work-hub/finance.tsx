import { EquipmentSelect } from "@/components/equipment/equipment-select";
import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import InvoicesPage from "@/pages/invoices";
import PayrollPage from "@/pages/payroll";
import { useAuth } from "@/hooks/use-auth";
import {
  ownerForUser,
  commandEnvelope,
  createWorkHubOperationId,
  workHubRequest,
} from "@/lib/work-hub-client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Receipt, Save, ShieldCheck } from "lucide-react";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { WorkHubCardTitle, WorkHubPageHeading } from "./chrome";
import "./finance-administration.css";
import "./compact-forms.css";
import "./finance.css";
import "@/pages/office-sot.css";
type Row = { id: string; data: Record<string, any> };
type Finance = {
  permissions: Record<string, boolean>;
  providers: { message: string; email: boolean };
  invoices: Row[];
  payroll: Row[];
  grants: Row[];
  members: { userId: number; displayName: string; role: string }[];
  canonicalInvoices: {
    id: number;
    invoiceNumber: string;
    total: string;
    status: string;
  }[];
  fee: { basisPoints: number; capCents: number | null };
  frappe: { siteUrl: string; billingUrl: string; payrollUrl: string } | null;
};
function useFinance() {
  const { user } = useAuth();
  const owner = ownerForUser(user);
  const cache = useQueryClient();
  const queryKey = [
    "work-hub-finance",
    user?.userId,
    user?.activeMembershipId,
    owner?.type,
    owner?.id,
  ];
  const query = useQuery({
    queryKey,
    enabled: !!owner,
    queryFn: () =>
      workHubRequest<Finance>(
        `/finance?orgType=${owner!.type}&orgId=${owner!.id}`,
      ),
  });
  const retryOperations = useRef(new Map<string, string>());
  const mutation = useMutation({
    mutationFn: async ({
      action,
      payload,
    }: {
      action: string;
      payload: unknown;
    }) => {
      const key = `${user?.userId}:${owner?.type}:${owner?.id}:${action}:${JSON.stringify(payload)}`;
      if (!retryOperations.current.has(key))
        retryOperations.current.set(key, createWorkHubOperationId());
      const result = await workHubRequest(`/finance/${action}`, {
        method: "POST",
        headers: { "x-vndrly-client": "web" },
        body: JSON.stringify(
          commandEnvelope(owner!, payload, retryOperations.current.get(key)),
        ),
      });
      retryOperations.current.delete(key);
      return result;
    },
    onSuccess: () => cache.invalidateQueries({ queryKey }),
  });
  return { owner, query, mutation };
}
function AccountingConnections({ vendorId }: { vendorId: number }) {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const connections = useQuery({
    queryKey: ["accounting-connections", vendorId],
    queryFn: async () => {
      const response = await fetch(`${base}/api/accounting/connections?vendorId=${vendorId}`, { credentials: "include" });
      if (!response.ok) throw new Error("Accounting connections could not be loaded.");
      return response.json() as Promise<{ connections: { id: number; provider: string; companyName?: string | null; displayName?: string | null }[] }>;
    },
  });
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.data && typeof event.data === "object" && (event.data as { type?: string }).type === "vndrly.accounting.connected") void connections.refetch();
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [connections]);
  const open = (provider: "qbo" | "oa") => {
    window.open(`${base}/api/accounting/${provider}/connect?vendorId=${vendorId}`, `${provider}-connect`, "width=720,height=820");
  };
  const named = (provider: string) => connections.data?.connections.find((row) => row.provider === provider);
  const label = (provider: string, name: string) => {
    const row = named(provider);
    return row ? `${name} connected${row.companyName || row.displayName ? `: ${row.companyName || row.displayName}` : ""}` : `${name} not connected`;
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle><WorkHubCardTitle icon={Receipt}>Optional port</WorkHubCardTitle></CardTitle>
      </CardHeader>
      <CardContent className="finance-optional-port">
        <p>Invoices and payroll stay here. Connect only when you want to send them to QuickBooks or OpenAccountant.</p>
        {connections.error && <p role="alert">{connections.error.message}</p>}
        <div className="finance-port-row">
          <p>{connections.isLoading ? "Loading connections…" : label("qbo", "QuickBooks")}</p>
          <button type="button" className="vendor-mini-card-button" onClick={() => open("qbo")}>Port to QuickBooks</button>
        </div>
        <div className="finance-port-row">
          <p>{connections.isLoading ? "Loading connections…" : label("oa", "OpenAccountant")}</p>
          <button type="button" className="vendor-mini-card-button" onClick={() => open("oa")}>Port to OpenAccountant</button>
        </div>
      </CardContent>
    </Card>
  );
}

const billingWorkflows = [
  ["Partners", "/partners"],
  ["Products and services", "/vendor-catalog#service-catalog-finder"],
  ["Tickets", "/tickets#all-tickets-history"],
  ["Invoices", "/admin/billing"],
  ["Receive payment", "/invoices"],
  ["Credit memos", "/invoices"],
  ["Statements", "/statement"],
  ["Bills", "/bills-to-pay"],
  ["Pay bills", "/bills-to-pay"],
  ["Sales tax", "/reports"],
  ["Who owes you", "/reports"],
  ["1099", "/reports"],
] as const;
const payrollWorkflows = [
  ["Employees", "/field-employees"],
  ["Time", "/tickets"],
  ["Run payroll", "/admin/payroll"],
  ["Payroll summary", "/reports"],
  ["Payroll detail", "/admin/payroll"],
  ["Deductions", "/admin/payroll"],
  ["1099", "/reports"],
  ["Crew cost", "/reports"],
] as const;
function Workflows({ page }: { page: "billing" | "payroll" }) {
  const items = page === "billing" ? billingWorkflows : payrollWorkflows;
  return (
    <nav className="finance-workflows" aria-label={page === "billing" ? "Billing workflows" : "Payroll workflows"}>
      {items.map(([label, href]) => <a key={label} href={href}>{label}</a>)}
    </nav>
  );
}
export function WorkHubFinance({ page }: { page: "billing" | "payroll" }) {
  const { user } = useAuth();
  const { owner, query } = useFinance();
  const title = page === "billing" ? "Billing / Invoicing" : "Payroll";
  if (!owner && user?.role !== "admin") return <p>Select a company to open {title}.</p>;
  const data = query.data;
  return (
    <div className="office-sot-page current-theme-page current-theme-legacy billing-payroll-page hub-compact-forms space-y-4">
      <WorkHubPageHeading module="finance" title={title} backFallbackHref="/" />
      {data?.frappe && (
        <p className="finance-provider-notice">
          <a href={page === "billing" ? data.frappe.billingUrl : data.frappe.payrollUrl} target="_blank" rel="noreferrer">{page === "billing" ? "Open invoices in Frappe" : "Open payroll in Frappe"}</a>
        </p>
      )}
      <Workflows page={page} />
      {query.error ? <p role="alert">{query.error.message}</p> : null}
      {page === "billing" ? <InvoicesPage embedded /> : <PayrollPage embedded />}
      {owner?.type === "vendor" && <AccountingConnections vendorId={owner.id} />}
    </div>
  );
}
const financeAssignmentRoles = [
  "billing_manager",
  "payroll_viewer",
  "payroll_preparer",
  "payroll_approver",
];

export function FinanceRoleAssignments({ alphabetizeRoles = false }: { alphabetizeRoles?: boolean } = {}) {
  const { owner, query, mutation } = useFinance();
  const [userId, setUserId] = useState("");
  const [roles, setRoles] = useState<string[]>([]);
  if (!owner) return null;
  if (query.error) return <p role="alert">{query.error.message}</p>;
  if (!query.data) return (
    <div className="finance-administration space-y-5">
      <Card>
        <CardHeader>
          <CardTitle><WorkHubCardTitle icon={ShieldCheck}>Finance role assignments</WorkHubCardTitle></CardTitle>
        </CardHeader>
        <CardContent className="finance-role-fields" />
      </Card>
    </div>
  );
  if (!query.data.permissions.administer)
    return null;
  return (
    <div className="finance-administration space-y-5">
    <Card>
      <CardHeader>
        <CardTitle><WorkHubCardTitle icon={ShieldCheck}>Finance role assignments</WorkHubCardTitle></CardTitle>
      </CardHeader>
      <CardContent className="finance-role-fields">

        {mutation.error && <p role="alert">{mutation.error.message}</p>}
        <div className="finance-member-field">
          Company member
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <EquipmentSelect
                aria-label="Company member"
                value={userId}
                onChange={(e) => {
                  setUserId(e.target.value);
                  setRoles(
                    query.data!.grants.find(
                      (g) => g.data.userId === Number(e.target.value),
                    )?.data.roles ?? [],
                  );
                }}
              >
                <option value="">Select member</option>
                {query.data.members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.displayName} ({m.role})
                  </option>
                ))}
              </EquipmentSelect>
            </span>
            <SiteComMiniButton
              icon={<Save aria-hidden="true" />}
              aria-label="Save finance roles"
              title="Save finance roles"
              disabled={!userId || mutation.isPending}
              onClick={() =>
                mutation.mutate({
                  action: "grant",
                  payload: { userId: Number(userId), roles },
                })
              }
            />
          </span>
        </div>
        <p>
          Assign explicit payroll permissions independently of company
          administration. Saving replaces this person's finance assignments.
        </p>
        <div className="finance-role-options">
        {(alphabetizeRoles ? [...financeAssignmentRoles].sort() : financeAssignmentRoles).map((role) => (
          <label key={role} className="finance-role-option">
            <input
              type="checkbox"
              className="mr-2"
              checked={roles.includes(role)}
              onChange={(e) =>
                setRoles(
                  e.target.checked
                    ? [...roles, role]
                    : roles.filter((r) => r !== role),
                )
              }
            />
            {role.replaceAll("_", " ")}
          </label>
        ))}
        </div>

        {mutation.isSuccess && <p role="status">Finance assignments saved.</p>}
      </CardContent>
    </Card>
    </div>
  );
}
