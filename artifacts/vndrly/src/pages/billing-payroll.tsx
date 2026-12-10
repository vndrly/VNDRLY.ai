import { WorkHubFinance } from "@/components/work-hub/finance";
import { WorkHubSurface } from "@/components/work-hub/chrome";
import "@/components/work-hub/compact-forms.css";
import "@/components/current-theme-page.css";
export default function BillingPayrollPage({ page }: { page: "billing" | "payroll" }) {
  return <WorkHubSurface legacyTheme><WorkHubFinance page={page} /></WorkHubSurface>;
}
