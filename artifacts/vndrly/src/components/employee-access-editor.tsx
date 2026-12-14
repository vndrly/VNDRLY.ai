import BrandPill from "@/components/brand-pill";
import { BrandedCheckbox } from "@/components/branded-checkbox";
import { Label } from "@/components/ui/label";

import type { EmployeeOperationalRole } from "@/lib/staff-profile";
export type { EmployeeOperationalRole } from "@/lib/staff-profile";

const ROLE_OPTIONS: Array<{ value: EmployeeOperationalRole; label: string }> = [
  { value: "office", label: "Office tools" },
  { value: "field_employee", label: "Field work" },
  { value: "foreman", label: "Foreman actions" },
  { value: "gatekeeper", label: "Site Security actions" },
  { value: "gate_supervisor", label: "Site Security supervision" },
];

export default function EmployeeAccessEditor({
  isAdmin,
  operationalRoles,
  siteLocationIds,
  eligibleSites,
  showOperationalRoles = true,
  onChange,
}: {
  isAdmin: boolean;
  operationalRoles: EmployeeOperationalRole[];
  siteLocationIds: number[];
  eligibleSites: Array<{ id: number; name: string }>;
  showOperationalRoles?: boolean;
  onChange: (next: {
    operationalRoles: EmployeeOperationalRole[];
    siteLocationIds: number[];
  }) => void;
}) {
  const toggleRole = (role: EmployeeOperationalRole) => {
    const next = operationalRoles.includes(role)
      ? operationalRoles.filter((current) => current !== role)
      : [...operationalRoles, role];
    onChange({ operationalRoles: next, siteLocationIds });
  };
  const toggleSite = (siteId: number) => {
    const next = siteLocationIds.includes(siteId)
      ? siteLocationIds.filter((current) => current !== siteId)
      : [...siteLocationIds, siteId].sort((a, b) => a - b);
    onChange({ operationalRoles, siteLocationIds: next });
  };

  return (
    <div className="space-y-4" data-testid="employee-access-editor">
      {showOperationalRoles && <div>
        <Label>Operational permissions</Label>
        <p className="mb-2 text-xs text-muted-foreground">
          Permissions control which operations this person can perform. Site access still applies.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {ROLE_OPTIONS.map((role) => (
            <BrandPill
              key={role.value}
              active={operationalRoles.includes(role.value)}
              onClick={() => toggleRole(role.value)}
              testId={`access-role-${role.value}`}
            >
              {role.label}
            </BrandPill>
          ))}
        </div>
      </div>}

      <div>
        <Label>Site access</Label>
        {isAdmin ? (
          <p className="mt-2 text-sm font-medium text-[color:var(--brand-primary)]">
            All authorized sites
          </p>
        ) : eligibleSites.length > 0 ? (
          <div className="mt-2 grid max-h-48 grid-cols-1 gap-2 overflow-y-auto rounded-md border p-3 sm:grid-cols-2">
            {eligibleSites.map((site) => {
              const id = `employee-site-${site.id}`;
              return (
                <div key={site.id} className="flex items-center gap-2">
                  <BrandedCheckbox
                    id={id}
                    checked={siteLocationIds.includes(site.id)}
                    onCheckedChange={() => toggleSite(site.id)}
                  />
                  <Label htmlFor={id} className="cursor-pointer text-sm">
                    {site.name}
                  </Label>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">No authorized sites are available.</p>
        )}
      </div>
    </div>
  );
}
