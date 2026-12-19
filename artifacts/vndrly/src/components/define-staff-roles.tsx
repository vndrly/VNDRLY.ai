import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, UserCheck } from "lucide-react";
import { SiteComMiniButton } from "./sitecom-mini-button";
import { Card, CardHeader, CardTitle, CardContent } from "./ui/card";
import { Dialog } from "./ui/dialog";
import { VendorEditFlyout } from "./vendor-edit-flyout";

import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "./ui/select";
import { Label } from "./ui/label";
import { siteSecurityRoleLabel, STAFF_ROLE_DEFINITIONS } from "@/lib/staff-profile";
import { catalogStaffRoles, loadStaffRoleCatalog, staffRoleCatalogKey, type CompanyStaffRoleCatalog } from "@/lib/staff-role-catalog";
import "./define-staff-roles.css";

export default function DefineStaffRoles({ vendorId, operations, logoSrc, companyName }: { vendorId: number; operations: readonly string[]; logoSrc?: string; companyName?: string }) {

  const query = useQuery({
    queryKey: staffRoleCatalogKey(vendorId),
    queryFn: async () => {
      const data = await loadStaffRoleCatalog(vendorId);
      try { sessionStorage.setItem(`vndrly:employees:staff-roles:${vendorId}`, JSON.stringify(data)); } catch { /* painted roles stay in memory */ }
      return data;
    },
    placeholderData: () => {
      try {
        const raw = sessionStorage.getItem(`vndrly:employees:staff-roles:${vendorId}`);
        return raw ? JSON.parse(raw) as CompanyStaffRoleCatalog : undefined;
      } catch {
        return undefined;
      }
    },
  });
  const roles = catalogStaffRoles(query.data);
  const [open, setOpen] = useState(false), [selected, setSelected] = useState("");
  const choose = (id: string) => setSelected(id);
  const platform = STAFF_ROLE_DEFINITIONS.filter(role => role.area !== "office" && operations.includes(role.area));
  return <Card data-testid="define-roles-card" className="define-staff-roles">
    <CardHeader><CardTitle className="[&>svg]:!self-center"><UserCheck size={20} />Define Roles</CardTitle>{query.data?.canEdit && <SiteComMiniButton icon={<Plus aria-hidden="true" />} aria-label="Staff positions" title="Staff positions" onClick={() => { choose(""); setOpen(true); }} />}</CardHeader>
    <CardContent>
      {query.error && !roles.length ? <p role="alert">{query.error.message} <button type="button" onClick={() => void query.refetch()}>Retry</button></p> : <>
        <details><summary><UserCheck size={20} aria-hidden="true" /><span>Staff positions ({roles.length})</span></summary><div className="staff-role-directory">{roles.map(role => <button key={role.id} type="button" disabled={!query.data?.canEdit} onClick={() => { choose(role.id); setOpen(true); }}>{siteSecurityRoleLabel(role.label)}</button>)}</div></details>
        {platform.length > 0 && <details><summary><UserCheck size={20} aria-hidden="true" /><span>VNDRLY operational roles ({platform.length})</span></summary><p className="staff-role-platform">{platform.map(role => siteSecurityRoleLabel(role.label)).join(" · ")}</p></details>}
      </>}
    </CardContent>
    <Dialog open={open} onOpenChange={setOpen}><VendorEditFlyout className="staff-role-editor" title="Staff positions" logoSrc={logoSrc} logoAlt={`${companyName ?? "Company"} logo`} onClose={() => setOpen(false)} showDefaultFooter={false}>
      <div className="staff-role-form">
        <div><Label htmlFor="staff-role-existing">Staff positions</Label><Select value={selected} onValueChange={choose}><SelectTrigger id="staff-role-existing"><SelectValue placeholder="Select staff position" /></SelectTrigger><SelectContent className="staff-role-position-menu" align="start">{roles.map(role => <SelectItem key={role.id} value={role.id}>{siteSecurityRoleLabel(role.label)}</SelectItem>)}</SelectContent></Select></div>
      </div>
    </VendorEditFlyout></Dialog>
  </Card>;
}



