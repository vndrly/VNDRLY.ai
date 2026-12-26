import { SiteSecurityCardHeader as CardHeader } from "@/components/site-security-card-header";
import { CardHeadingIcon } from "@/components/ui/card-heading";
import { Link } from "wouter";
import { FileSpreadsheet } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent } from "@/components/ui/card";

export function PayrollReportCard() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const allowed = !user || user.role === "admin" || (user.role === "vendor" && (user.vendorRole === "office" || user.vendorRole === "both" || user.availableMemberships.some((membership) => membership.id === user.activeMembershipId && membership.role === "admin")));
  if (!allowed) return null;
  return <Card data-testid="card-payroll-report"><CardHeader leading={<h2 className="hub-administration-sitecom-title"><FileSpreadsheet aria-hidden="true" />{t("payrollDraft.reportsLink")}</h2>} /><CardContent className="hub-settings-cards"><div className="gate-entry-actions"><Link href="/payroll" className="vendor-mini-card-button current-theme-mini">{t("payrollDraft.reportsLink")}</Link></div></CardContent></Card>;
}
