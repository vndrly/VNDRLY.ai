import { CollaborationWorkspace } from "@/components/work-hub/collaboration";
import { Subscriptions } from "@/components/implementation-a/subscriptions";
import DefineStaffRoles from "@/components/define-staff-roles";
import StaffingHostCard, { type StaffingHostPanel } from "@/components/staffing-host-card";
import { WORKFORCE_GROUPS, workforceCategories, workforceDisplayRoles } from "@/lib/vendor-workforce-groups";
import StaffProfileDialog, { type StaffProfilePerson } from "@/components/staff-profile-dialog";
import { siteSecurityRoleLabel, type StaffType } from "@/lib/staff-profile";
import "./employees-page.css";
import "./vendor-profile.css";
import StaffingSummaryList from "@/components/staffing-summary-list";
import StaffEnrollmentControl from "@/components/staff-enrollment-control";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import ManagedSubcontractorHoursPanel from "@/components/managed-subcontractor-hours-panel";
import { FinanceRoleAssignments } from "@/components/work-hub/finance";
import RemovePill from "@/components/remove-pill";
import { canManageVendorSubcontractors } from "@/lib/vendor-detail-visibility";
import { AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { useState, useMemo, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useDeleteVendorContact, useDeleteFieldEmployee, useListFieldEmployees, getListFieldEmployeesQueryKey, useGetVendor, useGetPartner, useListPartnerContacts, useCreatePartnerContact, useUpdatePartnerContact, getGetPartnerQueryKey, getListPartnerContactsQueryKey } from "@workspace/api-client-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn, formatPhone, handlePhoneInput, stripPhone } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { BrandedCheckbox } from "@/components/branded-checkbox";
import EmployeeDialogContent from "@/components/employee-dialog-content";
import { PngPillButton as PillButton } from "@/components/png-pill-rollover";
import { UserCheck, ArrowUp, ArrowDown, Plus, RotateCcw, ShieldAlert } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PhotoUploadField } from "@/components/photo-upload-field";
import BrandPill from "@/components/brand-pill";
import BlueButton from "@/components/blue-button";
import { PngPillButton, brandImagePillSrc } from "@/components/png-pill-rollover";
import { pillBaker } from "@/lib/pill-palette-assets";
import addEmployeeIdle from "@assets/download_1778508804009.png";
import AccountActions, { SuspendedPill, InactivePill } from "@/components/account-actions";
import CompanyRolePill from "@/components/company-role-pill";
import { EmployeeRolePill } from "@/components/employee-role-pill";
import PecStatusBadge from "@/components/pec-status-badge";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import { useToast } from "@/hooks/use-toast";
import BulkLoginUploadDialog from "@/components/bulk-login-upload-dialog";
import ContentPaneBackLink from "@/components/content-pane-back-link";
import ManagedSubcontractorEmployeesCard from "@/components/managed-subcontractor-employees-card";
import { type EmployeeOperationalRole } from "@/components/employee-access-editor";
import NextStepsEmployeeHelper from "@/components/next-steps-employee-helper";
import { NextStepsPageHelper, useNextSteps, type SavedNextStepsWorker } from "@/components/next-steps";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

// PEC Status + Role columns use shared ImagePill status chips (PillsV1,
// pill doctrine label depth on text).

const COMPANY_ROLES = [
  "Field Worker",
  "Driver",
  "Operations Manager",
  "Drilling / Completions Engineer",
  "Procurement / Supply Chain",
  "Hotlist Coordinator",
  "Field Superintendent",
  "Company Man / Site Representative",
  "HSE / Safety Officer",
  "Ticket Approver",
  "Accounts Payable",
  "Account Owner / Executive Sponsor",
  "Visitor Notifications",
] as const;

function RoleMultiSelect({ value, onChange, testIdPrefix }: { value: string[]; onChange: (next: string[]) => void; testIdPrefix: string }) {
  const toggle = (role: string) => {
    if (value.includes(role)) onChange(value.filter((r) => r !== role));
    else onChange([...value, role]);
  };
  return (
    <div className="flex flex-wrap gap-2 items-center">
      {COMPANY_ROLES.map((role) => {
        const active = value.includes(role);
        return (
          <BrandPill
            key={role}
            active={active}
            onClick={() => toggle(role)}
            testId={`${testIdPrefix}-${role.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`}
          >
            {role}
          </BrandPill>
        );
      })}
    </div>
  );
}

type PersonRow = {
  id: number;
  vendorId: number;
  vendorRole: string | null;
  jobTitle: string | null;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  vendorName: string | null;
  vendorLogoUrl?: string | null;
  pecCertification: boolean;
  pecExpirationDate: string | null;
  photoUrl?: string | null;
  profilePhotoPath?: string | null;
  roles?: string[] | null;
  userId?: number | null;
  hasLogin?: boolean;
  suspendedAt?: string | null;
  mustChangePassword?: boolean;
  isActive?: boolean;
  // Mirror of users.preferred_language exposed by GET /field-employees so
  // the field-side table can show which UI language each employee sees.
  // Null when there's no linked login or the user hasn't picked one yet.
  preferredLanguage?: string | null;
  profilePendingReviewAt?: string | null;
};

type PersonAccessRow = {
  vendorPeopleId: number;
  isAdmin: boolean;
  operationalRoles: EmployeeOperationalRole[];
  siteAccessMode: "all_authorized" | "selected";
  siteLocationIds: number[];
};

type PeopleAccessResponse = {
  eligibleSites: Array<{ id: number; name: string }>;
  people: PersonAccessRow[];
};

function ProfileReviewDot() {
  return (
    <span
      className="relative inline-flex h-2.5 w-2.5 shrink-0"
      title="Employee updated their profile — review needed"
      data-testid="profile-pending-review-dot"
    >
      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
    </span>
  );
}

function resolveAvatarUrl(p: PersonRow): string | null {
  if (p.photoUrl) return p.photoUrl;
  const path = p.profilePhotoPath;
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `${BASE}/api/storage${path.startsWith("/") ? path : `/${path}`}`;
}

type SortKey = "jobTitle" | "name" | "email" | "phone" | "vendorName" | "vendorRole" | "pecStatus" | "language";
type SortDir = "asc" | "desc";

function getPecSortValue(exp: string | null) {
  if (!exp) return 2;
  const diff = new Date(exp + "T00:00:00").getTime() - new Date().setHours(0, 0, 0, 0);
  if (diff < 0) return 2;
  if (diff <= 30 * 86400000) return 1;
  return 0;
}

function sortRows(rows: PersonRow[], sort: { key: SortKey; dir: SortDir }) {
  const dir = sort.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (sort.key === "name") return dir * `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`);
    if (sort.key === "pecStatus") return dir * (getPecSortValue(a.pecExpirationDate) - getPecSortValue(b.pecExpirationDate));
    if (sort.key === "vendorRole") return dir * (a.vendorRole || "").localeCompare(b.vendorRole || "");
    if (sort.key === "vendorName") return dir * (a.vendorName || "").localeCompare(b.vendorName || "");
    if (sort.key === "language") return dir * (a.preferredLanguage || "").localeCompare(b.preferredLanguage || "");
    const av = (a as any)[sort.key] || "";
    const bv = (b as any)[sort.key] || "";
    return dir * String(av).localeCompare(String(bv));
  });
}

export default function FieldEmployees() { return <EmployeeWorkspace />; }

export function VendorStaffingCard() { return <EmployeeWorkspace staffingOnly />; }

function EmployeeWorkspace({ staffingOnly = false }: { staffingOnly?: boolean }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [staffOpen, setStaffOpen] = useState(false);
  const [staffNextSiteId,setStaffNextSiteId] = useState<number>();
  const nextSteps = useNextSteps();
  const [guidedStaff, setGuidedStaff] = useState(false);
  const [savedHelperWorker, setSavedHelperWorker] = useState<SavedNextStepsWorker>();
  const staffScope = `${user?.userId}:${user?.activeMembershipId}:${user?.vendorId}`;
  const staffScopeRef = useRef(staffScope); staffScopeRef.current = staffScope;
  useEffect(() => { setStaffOpen(false); setStaffTarget(null); setStaffNextSiteId(undefined); setGuidedStaff(false); setSavedHelperWorker(undefined); }, [staffScope]);
  const [staffTarget, setStaffTarget] = useState<StaffProfilePerson | null>(null);
  const [staffCompanyId, setStaffCompanyId] = useState<number | null>(null);
  const [staffDefaultType, setStaffDefaultType] = useState<StaffType>("Office Staff");
  const [staffDefaultRole, setStaffDefaultRole] = useState<string | undefined>();
  const [expandedWorkforceGroups, setExpandedWorkforceGroups] = useState<Record<string, boolean>>({});
  const toggleWorkforceGroup = (group: string) => setExpandedWorkforceGroups(previous => ({ ...previous, [group]: !previous[group] }));
  const [contractorCompanyOpen, setContractorCompanyOpen] = useState(false);
  const [contractorCompanyName, setContractorCompanyName] = useState("");
  const deleteContact = useDeleteVendorContact(), deleteEmployee = useDeleteFieldEmployee();
  const brand = useBrand();
  const accentColor = brand.isOrgBranded ? brand.primary : "#f59e0b";
  const iconStyle = { color: accentColor };
  const isVendor = user?.role === "vendor" && !!user.vendorId;
  const vendorId = isVendor ? user!.vendorId! : null;
  const isPartner = user?.role === "partner" && !!user.partnerId;
  const partnerId = isPartner ? user!.partnerId! : null;
  const canManageSubcontractors = !!vendorId && canManageVendorSubcontractors(user, vendorId);
  const managedContractors = useQuery<{ items: { id: string; name: string; status: string; workers: { id: string; name: string; email: string; phone?: string | null; role: "gatekeeper" | "gate_supervisor" | null; status: string }[] }[] }>({
    queryKey: ["vendor-managed-subcontractors", vendorId],
    enabled: canManageSubcontractors,
    queryFn: async () => {
      const response = await fetch(`/api/vendors/${vendorId}/managed-subcontractors`, { credentials: "include" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to load contractors");
      return data;
    },
  });
  const hoursCompanies = useQuery<{ items: { id: string; name: string }[] }>({
    queryKey: ["managed-subcontractor-hours-access", user?.userId, user?.activeMembershipId, vendorId],
    enabled: canManageSubcontractors,
    queryFn: async () => {
      const response = await fetch(`/api/vendors/${vendorId}/managed-subcontractors/hours-access`, { credentials: "include" });
      if (!response.ok) return { items: [] };
      return response.json();
    },
  });
  const [hoursRange] = useState(() => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(start); end.setDate(end.getDate() + 1);
    return { start: start.toISOString(), end: end.toISOString() };
  });
  const addStaff = (type: StaffType, role?: string) => { setStaffTarget(null); setStaffCompanyId(vendorId); setStaffDefaultType(type); setStaffDefaultRole(role); setStaffOpen(true); };
  const openStaffProfile = (person: StaffProfilePerson) => { setStaffTarget(person); setStaffCompanyId(person.vendorId ?? vendorId); setStaffOpen(true); };
  const isForemanOnly =
    user?.role === "field_employee" &&
    (user.vendorRole === "foreman" || user.vendorRole === "both");

  const pecIsCurrent = (form: { pecCertification: boolean; pecExpirationDate: string }) => {
    if (form.pecExpirationDate) {
      const exp = new Date(`${form.pecExpirationDate}T00:00:00`);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return exp.getTime() >= today.getTime();
    }
    return form.pecCertification;
  };

  const activeMembership = user?.availableMemberships.find(
    (m) => m.id === user.activeMembershipId,
  );
  const isVendorAdmin = isVendor && activeMembership?.role === "admin";
  const canVerifyCerts = isVendorAdmin || user?.role === "admin";

  const canEditPerson = (p: PersonRow) => !isForemanOnly || p.vendorRole !== "admin";

  const nameExtras = (p: PersonRow) => (
    <>
      {p.profilePendingReviewAt ? <ProfileReviewDot /> : null}
      {p.suspendedAt ? <SuspendedPill /> : null}
      {p.isActive === false ? <InactivePill /> : null}
    </>
  );

  const { data: vendorData } = useGetVendor(vendorId ?? 0, { query: { enabled: !!vendorId, queryKey: ["vendor", vendorId] } });
  const { data: partnerData } = useGetPartner(partnerId ?? 0, { query: { enabled: !!partnerId, queryKey: getGetPartnerQueryKey(partnerId ?? 0) } });
  const { data: partnerContacts, isLoading: isLoadingPartnerContacts } = useListPartnerContacts(partnerId ?? 0, undefined, { query: { enabled: !!partnerId, queryKey: getListPartnerContactsQueryKey(partnerId ?? 0) } });

  // The admin/vendor field-employees page legitimately surfaces deactivated
  // rows so they can be edited (or eventually reactivated). The list endpoint
  // defaults to active-only, so we opt back in here.
  const fieldQueryParams = vendorId ? { vendorId, includeInactive: true } : { includeInactive: true };
  const { data: fieldEmployees, isLoading: isLoadingField } = useListFieldEmployees(fieldQueryParams, {
    query: { queryKey: getListFieldEmployeesQueryKey(fieldQueryParams) },
  });

  const officeQueryKey = ["vendor-contacts", vendorId ?? "all"];
  const { data: officeEmployees, isLoading: isLoadingOffice } = useQuery<PersonRow[]>({
    queryKey: officeQueryKey,
    queryFn: async () => {
      const url = vendorId ? `${BASE}/api/vendor-contacts?vendorId=${vendorId}` : `${BASE}/api/vendor-contacts`;
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load office employees");
      return res.json();
    },
  });

  const { data: companyOperations, isError: operationsError } = useQuery<{ categories: string[] }>({
    queryKey: ["company-operations", vendorId], enabled: !!vendorId,
    queryFn: async () => { const response = await fetch(`/api/company-operations?vendorId=${vendorId}`, { credentials: "include" }); if (!response.ok) throw new Error("Unable to load company operations"); return response.json(); },
  });
  const accessQueryKey = ["vendor-people-access", vendorId] as const;
  const { data: peopleAccess, isLoading: isLoadingPeopleAccess } = useQuery<PeopleAccessResponse>({
    queryKey: accessQueryKey,
    enabled: !!vendorId && !isPartner,
    queryFn: async () => {
      const response = await fetch(`${BASE}/api/vendors/${vendorId}/people-access`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to load employee access");
      return response.json();
    },
  });
  const accessByPersonId = useMemo(
    () => new Map((peopleAccess?.people ?? []).map((access) => [access.vendorPeopleId, access])),
    [peopleAccess],
  );

  const createPartnerContact = useCreatePartnerContact();
  const updatePartnerContact = useUpdatePartnerContact();

  const openEditOfficeDialog = (p: PersonRow, fromFieldTable: boolean) => {
    setStaffTarget(p); setStaffCompanyId(p.vendorId); setStaffOpen(true);
  };



  const [editPartnerContactOpen, setEditPartnerContactOpen] = useState(false);
  const [editingPartnerContactId, setEditingPartnerContactId] = useState<number | null>(null);
  const [editPartnerContactForm, setEditPartnerContactForm] = useState({ jobTitle: "", name: "", email: "", phone: "", roles: [] as string[], photoUrl: null as string | null });

  const [addPartnerContactOpen, setAddPartnerContactOpen] = useState(false);
  const emptyPartnerContactForm = { jobTitle: "", name: "", email: "", phone: "", roles: [] as string[], photoUrl: null as string | null };
  const [addPartnerContactForm, setAddPartnerContactForm] = useState(emptyPartnerContactForm);

  const handleAddPartnerContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerId) return;
    createPartnerContact.mutate(
      { partnerId, data: { ...addPartnerContactForm, phone: stripPhone(addPartnerContactForm.phone) || null } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListPartnerContactsQueryKey(partnerId) });
          setAddPartnerContactOpen(false);
          setAddPartnerContactForm(emptyPartnerContactForm);
          toast({ title: t("fieldEmployees.addedToast", { defaultValue: "Employee added" }) });
        },
        onError: () => toast({ title: t("fieldEmployees.addFailed", { defaultValue: "Failed to add employee" }), variant: "destructive" }),
      },
    );
  };

  const openEditPartnerContact = (c: { id: number; jobTitle: string; name: string; email: string; phone: string | null; roles?: string[] | null; photoUrl?: string | null }) => {
    setEditingPartnerContactId(c.id);
    setEditPartnerContactForm({
      jobTitle: c.jobTitle ?? "",
      name: c.name ?? "",
      email: c.email ?? "",
      phone: c.phone ? formatPhone(c.phone) : "",
      roles: c.roles ?? [],
      photoUrl: c.photoUrl ?? null,
    });
    setEditPartnerContactOpen(true);
  };

  const handleEditPartnerContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerId || !editingPartnerContactId) return;
    updatePartnerContact.mutate(
      { partnerId, contactId: editingPartnerContactId, data: { ...editPartnerContactForm, phone: stripPhone(editPartnerContactForm.phone) || null } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListPartnerContactsQueryKey(partnerId) });
          setEditPartnerContactOpen(false);
          setEditingPartnerContactId(null);
          toast({ title: t("fieldEmployees.updatedToast") });
        },
        onError: () => toast({ title: t("fieldEmployees.updateFailed"), variant: "destructive" }),
      },
    );
  };

  const [officeSort, setOfficeSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "name", dir: "asc" });
  const [fieldSort, setFieldSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "name", dir: "asc" });
  const [gateSort, setGateSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "name", dir: "asc" });
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");

  const isAdmin = user?.role === "admin";
  const removedQueryKey = ["removed-vendor-people", isAdmin] as const;
  const { data: removedRows, isLoading: isLoadingRemoved } = useQuery<Array<PersonRow & { deletedAt: string | null; deletedBy: string | null }>>({
    queryKey: removedQueryKey,
    enabled: isAdmin,
    queryFn: async () => {
      const [field, office] = await Promise.all([
        // Soft-delete also flips isActive=false, so we must opt in to inactive
        // rows to actually surface deleted ones now that the list endpoint
        // defaults to active-only.
        fetch(`${BASE}/api/field-employees?includeDeleted=true&includeInactive=true`, { credentials: "include" }).then(r => r.ok ? r.json() : []),
        fetch(`${BASE}/api/vendor-contacts?includeDeleted=true`, { credentials: "include" }).then(r => r.ok ? r.json() : []),
      ]);
      const all = [...(field as any[]), ...(office as any[])];
      // De-duplicate by id (field-employees and vendor-contacts both query vendor_people)
      const byId = new Map<number, any>();
      for (const r of all) byId.set(r.id, r);
      return Array.from(byId.values()).filter(r => r.deletedAt) as any;
    },
  });

  const handleRestore = async (row: PersonRow) => {
    const isField = row.vendorRole === "field" || row.vendorRole === "both" || row.vendorRole === "foreman";
    const url = isField
      ? `${BASE}/api/field-employees/${row.id}/restore`
      : `${BASE}/api/vendors/${row.vendorId}/contacts/${row.id}/restore`;
    const res = await fetch(url, { method: "POST", credentials: "include" });
    if (!res.ok) {
      toast({ title: t("fieldEmployees.restoreFailed"), variant: "destructive" });
      return;
    }
    toast({ title: t("fieldEmployees.restoredToast") });
    queryClient.invalidateQueries({ queryKey: removedQueryKey });
    queryClient.invalidateQueries({ queryKey: getListFieldEmployeesQueryKey() });
    queryClient.invalidateQueries({ queryKey: ["vendor-contacts", "all"] });
  };


  const filterByStatus = (rows: PersonRow[]) => {
    if (statusFilter === "active") return rows.filter((r) => r.isActive !== false);
    if (statusFilter === "inactive") return rows.filter((r) => r.isActive === false);
    return rows;
  };
  const allStaff = [...new Map([...(officeEmployees ?? []), ...(fieldEmployees ?? [])].map(person => [person.id, person])).values()] as PersonRow[];
  const helperQuery = new URLSearchParams(window.location.search);
  const linkedSiteId = Number(helperQuery.get("siteId"));
  const guidedEmployeeRequested = helperQuery.get("nextSteps") === "first-watch" || Boolean(linkedSiteId && helperQuery.get("stationId"));
  const helperSite = peopleAccess?.eligibleSites.find(site => site.id === linkedSiteId);
  const helperContext = nextSteps?.selected?.context;
  const helperStationName = helperContext?.siteId === linkedSiteId ? helperContext.stationName : undefined;
  const startGuidedStaff = (personId?: number) => {
    if (!isVendorAdmin || !helperSite) return;
    if (personId !== undefined) {
      const person = allStaff.find(person => person.id === personId && person.vendorId === vendorId && person.isActive !== false);
      if (!person) return;
      openStaffProfile(person);
    } else addStaff("Gatekeeper", "Gatekeeper");
    setStaffNextSiteId(linkedSiteId);
    setGuidedStaff(true);
  };

  const sortedOffice = sortRows(filterByStatus(allStaff.filter(person => {
    const grants = accessByPersonId.get(person.id);
    return grants?.isAdmin || (grants?.operationalRoles.length ? grants.operationalRoles.includes("office") : ["office", "both", "admin"].includes(person.vendorRole ?? "office"));
  })), officeSort);
  const workforceCards = WORKFORCE_GROUPS.filter(group => !isVendor || companyOperations?.categories.includes(group.category)).map(group => ({
    ...group, people: sortRows(filterByStatus(allStaff.filter(person => workforceCategories(person, accessByPersonId.get(person.id)?.operationalRoles).includes(group.category))), group.category === "gate" ? gateSort : fieldSort),
  }));
  const contactIds = new Set((officeEmployees ?? []).map(person => person.id));
  const canManageAdminTeam = user?.role === "admin" || (user?.availableMemberships ?? []).some(membership => membership.orgType === "vendor" && membership.orgId === vendorId && membership.role === "admin");
  const staffingAdminPeople = sortRows(filterByStatus(allStaff.filter(person => person.roles?.includes("Administrative Team") || !!accessByPersonId.get(person.id)?.isAdmin)), officeSort);
  const staffingOfficePeople = sortedOffice.filter(person => !staffingAdminPeople.some(admin => admin.id === person.id));
  const vendorManagedPeople = (managedContractors.data?.items ?? []).flatMap(company => company.workers.filter(worker => worker.status === "active").map(worker => ({ ...worker, companyName: company.name })));
  const staffingCategories = workforceCards.filter(group => group.category !== "fleet").flatMap<{ category: "field" | "fleet" | "gate"; key: string; title: string; entryRole: string; people: PersonRow[] }>(group => group.category === "gate" ? [
    { ...group, key: "gate_supervisor", title: "Site Security Supervisors", entryRole: "Gate Supervisor", people: group.people.filter(person => workforceDisplayRoles("gate", person, accessByPersonId.get(person.id)?.operationalRoles).includes("gate_supervisor")) },
    { ...group, key: "gate", entryRole: "Gatekeeper", people: group.people.filter(person => !workforceDisplayRoles("gate", person, accessByPersonId.get(person.id)?.operationalRoles).includes("gate_supervisor")) },
  ] : [{ ...group, key: group.category, entryRole: "Field Worker" }]);
  const staffingRemoveControl = (person: { id: number; firstName: string; lastName: string }, source: "contact" | "employee") => <AlertDialog>
    <AlertDialogTrigger asChild><RemovePill aria-label={`Remove ${person.firstName} ${person.lastName}`} /></AlertDialogTrigger>
    <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remove this employee?</AlertDialogTitle><AlertDialogDescription>{person.firstName} {person.lastName} will be hidden from your portal. A VNDRLY Admin can restore them if this was a mistake.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => {
        const onSuccess = () => { void queryClient.invalidateQueries({ predicate: query => /field-employees|vendor-contacts|org-members|staff-enrollments/.test(JSON.stringify(query.queryKey)) }); toast({ title: "Employee removed" }); };
        const onError = () => toast({ title: "Unable to remove employee", variant: "destructive" });
        if (source === "contact" && vendorId) deleteContact.mutate({ vendorId, contactId: person.id }, { onSuccess, onError });
        else deleteEmployee.mutate({ id: person.id }, { onSuccess, onError });
      }}>Remove</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;



  const renderHeader = (
    cols: ReadonlyArray<readonly [SortKey, string, string]>,
    sort: { key: SortKey; dir: SortDir },
    setSort: (s: { key: SortKey; dir: SortDir }) => void,
  ) => (
    <TableHeader>
      <TableRow>
        {cols.map(([key, label, w]) => (
          <TableHead
            key={key}
            className={`${w} cursor-pointer select-none`}
            onClick={() => setSort(sort.key === key ? { key, dir: sort.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" })}
          >
            <div className="flex items-center gap-1">
              {label}
              {sort.key === key ? (sort.dir === "asc" ? <ArrowUp className="w-3 h-3" style={iconStyle} /> : <ArrowDown className="w-3 h-3" style={iconStyle} />) : null}
            </div>
          </TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );

  const officeCols: ReadonlyArray<readonly [SortKey, string, string]> = isVendor
    ? [["jobTitle", t("fieldEmployees.jobTitle"), "w-[150px]"], ["name", t("fieldEmployees.name"), "w-[20%]"], ["email", t("fieldEmployees.email"), "w-[22%]"], ["phone", t("fieldEmployees.phone"), "w-[12%]"], ["vendorRole", t("fieldEmployees.role"), "w-[80px]"], ["pecStatus", t("fieldEmployees.pecStatus"), "w-[100px]"]]
    : [["jobTitle", t("fieldEmployees.jobTitle"), "w-[140px]"], ["name", t("fieldEmployees.name"), "w-[18%]"], ["vendorName", t("fieldEmployees.vendorName"), "w-[16%]"], ["email", t("fieldEmployees.email"), "w-[20%]"], ["phone", t("fieldEmployees.phone"), "w-[11%]"], ["vendorRole", t("fieldEmployees.role"), "w-[80px]"], ["pecStatus", t("fieldEmployees.pecStatus"), "w-[100px]"]];

  // Field employees get an extra "Language" column sourced from
  // users.preferred_language (joined in GET /field-employees). Office
  // contacts don't have a linked login in every case, so the column is
  // intentionally field-only.
  const fieldCols: ReadonlyArray<readonly [SortKey, string, string]> = [
    ...officeCols,
    ["language", t("fieldEmployees.language"), "w-[80px]"],
  ];

  const renderRow = (p: PersonRow, kind: "office" | "field" | "gate" | "fleet") => {
    const avatarUrl = resolveAvatarUrl(p);
    const avatar = avatarUrl ? (
      <img
        src={avatarUrl}
        alt={`${p.firstName} ${p.lastName}`}
        className="w-6 h-6 rounded-full object-cover border border-gray-200"
        data-testid={`avatar-${kind}-${p.id}`}
      />
    ) : (
      <UserCheck className="w-4 h-4" style={iconStyle} />
    );
    return (
    <TableRow key={p.id} data-testid={`row-${kind}-${p.id}`}>
      <TableCell className="font-medium">{siteSecurityRoleLabel(p.jobTitle || "-")}</TableCell>
      <TableCell className="font-medium">
        {(kind === "field" || kind === "fleet") ? (
          canEditPerson(p) ? (
          <button
            type="button"
            onClick={() => openEditOfficeDialog(p, true)}
            className="text-gray-700 hover:[color:var(--brand-primary)] hover:[text-shadow:0_1px_2px_rgba(0,0,0,0.35)] transition-all text-left bg-transparent p-0 m-0 border-0 cursor-pointer"
            data-testid={`button-edit-field-${p.id}`}
          >
            <div className="flex items-center gap-2">{avatar}<span>{p.firstName} {p.lastName}</span>{nameExtras(p)}</div>
          </button>
          ) : (
            <div className="flex items-center gap-2">{avatar}<span>{p.firstName} {p.lastName}</span>{nameExtras(p)}</div>
          )
        ) : (
          canEditPerson(p) ? (
          <button
            type="button"
            onClick={() => openEditOfficeDialog(p, false)}
            className="text-gray-700 hover:[color:var(--brand-primary)] hover:[text-shadow:0_1px_2px_rgba(0,0,0,0.35)] transition-all text-left bg-transparent p-0 m-0 border-0 cursor-pointer"
            data-testid={`button-edit-office-${p.id}`}
          >
            <div className="flex items-center gap-2">{avatar}<span>{p.firstName} {p.lastName}</span>{nameExtras(p)}</div>
          </button>
          ) : (
            <div className="flex items-center gap-2">{avatar}<span>{p.firstName} {p.lastName}</span>{nameExtras(p)}</div>
          )
        )}
      </TableCell>
      {!isVendor && <TableCell>{p.vendorName || "-"}</TableCell>}
      <TableCell>{p.email}</TableCell>
      <TableCell>{formatPhone(p.phone)}</TableCell>
      <TableCell>
        <div className="flex flex-wrap gap-1" data-testid={`roles-${p.id}`}>
          {(() => {
            const access = accessByPersonId.get(p.id);
            const chips = kind === "office" ? [access?.isAdmin || p.vendorRole === "admin" ? "admin" : "office"] : workforceDisplayRoles(kind, p, access?.operationalRoles);
            if (chips.length === 0) return <EmployeeRolePill role={p.vendorRole} />;
            return chips.map((role) => (
              <EmployeeRolePill
                key={role}
                role={role}
              />
            ));
          })()}
        </div>
      </TableCell>
      <TableCell><PecStatusBadge expirationDate={p.pecExpirationDate} /></TableCell>
      {(kind === "field" || kind === "fleet") && (
        <TableCell data-testid={`text-language-${p.id}`}>
          {p.preferredLanguage
            ? p.preferredLanguage.toUpperCase()
            : t("fieldEmployees.languageNotSet")}
        </TableCell>
      )}
    </TableRow>
    );
  };

  const staffingCard = (vendorId && (isVendor || canManageSubcontractors) && <StaffingHostCard key={staffScope} title="Staffing" headerActions={<BulkLoginUploadDialog visible={(isAdmin || isVendor) && !isPartner} miniButton />} panels={[
        ...(canManageSubcontractors ? [{ id: "hours", label: "Subcontractor hours", content: <ManagedSubcontractorHoursPanel vendorId={vendorId} companies={hoursCompanies.data?.items ?? []} start={hoursRange.start} end={hoursRange.end} /> }] : []),
        { id: "subscriptions", label: "Subscriptions", content: <Subscriptions /> },
        { id: "groups", label: "Manage groups", content: <CollaborationWorkspace groupsEmbedded /> },
        ...(canManageAdminTeam ? [{ id: "finance", label: "Finance role assignments", content: <FinanceRoleAssignments alphabetizeRoles /> }] : []),
        { id: "roles", label: "Define roles", content: <DefineStaffRoles vendorId={vendorId} operations={companyOperations?.categories ?? []} logoSrc={vendorData?.logoSquareUrl || vendorData?.logoUrl || undefined} companyName={vendorData?.name} /> },
      ] satisfies StaffingHostPanel[]}>
      <div className="vendor-staffing-categories">
      {/* Hide the Members card unless the viewer is a system admin or
          has an admin-role membership in THIS vendor — mirrors the
          backend authz so non-admin org members don't see a card that
          would 403 on every action. */}
      {isVendor && canManageAdminTeam && <section className="vendor-staffing-category">
        <CardHeader className="flex flex-row items-center justify-between" style={{ display: "flex", flexDirection: "row", flexWrap: "nowrap", alignItems: "center", justifyContent: "space-between" }} onClick={() => toggleWorkforceGroup("admin")}>
          <div data-slot="card-title" className="app-card-heading text-[17px] font-semibold leading-none tracking-tight [&>svg]:w-5 [&>svg]:h-5 [&>svg]:shrink-0 [&>svg]:self-start [&>svg]:card-icon-drop-shadow"><UserCheck style={{ color: "var(--brand-primary)" }} />Administrative Team <span>({staffingAdminPeople.length})</span></div>
          <SiteComMiniButton icon={<Plus aria-hidden="true" />} aria-label="add team member" title="add team member" data-testid="button-add-vendor-member" data-askv-action="activate" data-askv-saves="false" onClick={event => { event.stopPropagation(); addStaff("Office Staff", "Team Member"); }} />
        </CardHeader>
        {expandedWorkforceGroups.admin && <CardContent className="p-0">
          <StaffingSummaryList emptyText="No administrative team members added yet" people={staffingAdminPeople.map(person => ({
            id: person.id, name: `${person.firstName} ${person.lastName}`, email: person.email, phone: person.phone,
            role: siteSecurityRoleLabel(person.jobTitle || "Team Member"), onOpen: () => openStaffProfile(person),
            enrollment: <StaffEnrollmentControl vendorId={vendorId} personKey={`person:${person.id}`} name={`${person.firstName} ${person.lastName}`} email={person.email} canManage={isVendor} />,
            remove: staffingRemoveControl(person, contactIds.has(person.id) ? "contact" : "employee"),
          }))} />
        </CardContent>}
      </section>}


      {isVendor && <section className="vendor-staffing-category">
        <CardHeader className="flex flex-row items-center justify-between" style={{ display: "flex", flexDirection: "row", flexWrap: "nowrap", alignItems: "center", justifyContent: "space-between" }} onClick={() => toggleWorkforceGroup("staff")}>
          <div data-slot="card-title" className="app-card-heading text-[17px] font-semibold leading-none tracking-tight [&>svg]:w-5 [&>svg]:h-5 [&>svg]:shrink-0 [&>svg]:self-start [&>svg]:card-icon-drop-shadow"><UserCheck style={{ color: "var(--brand-primary)" }} />Staff Positions <span>({staffingOfficePeople.length})</span></div>
          <SiteComMiniButton icon={<Plus aria-hidden="true" />} aria-label="add office staff" title="add office staff" data-testid="button-add-contact" data-askv-action="activate" data-askv-saves="false" onClick={event => { event.stopPropagation(); addStaff("Office Staff"); }} />
        </CardHeader>
        {expandedWorkforceGroups.staff && <CardContent className="p-0">
          <StaffingSummaryList emptyText="No office staff added yet" people={staffingOfficePeople.map(person => ({
            id: person.id, name: `${person.firstName} ${person.lastName}`, email: person.email, phone: person.phone,
            role: siteSecurityRoleLabel(person.jobTitle || "Office Staff"), onOpen: () => { if (isVendor) openStaffProfile(person); },
            enrollment: <StaffEnrollmentControl vendorId={vendorId} personKey={`person:${person.id}`} name={`${person.firstName} ${person.lastName}`} email={person.email} canManage={isVendor} />,
            remove: staffingRemoveControl(person, "contact"),
          }))} />
        </CardContent>}
      </section>}

      {isVendor && staffingCategories.map(group => <section className="vendor-staffing-category" key={group.key} data-testid={`workforce-card-${group.key}`}>
        <CardHeader className="flex flex-row items-center justify-between" style={{ display: "flex", flexDirection: "row", flexWrap: "nowrap", alignItems: "center", justifyContent: "space-between" }} onClick={() => toggleWorkforceGroup(group.key)}>
          <div data-slot="card-title" className="app-card-heading text-[17px] font-semibold leading-none tracking-tight [&>svg]:w-5 [&>svg]:h-5 [&>svg]:shrink-0 [&>svg]:self-start [&>svg]:card-icon-drop-shadow"><UserCheck style={{ color: "var(--brand-primary)" }} />{group.title} <span>({group.people.length})</span></div>
          <SiteComMiniButton icon={<Plus aria-hidden="true" />} aria-label={group.key === "field" ? "add field worker" : `add ${group.title.toLowerCase()}`} title={group.key === "field" ? "add field worker" : `add ${group.title.toLowerCase()}`} data-testid={`button-add-${group.key}-employee`} data-askv-action="activate" data-askv-saves="false" onClick={event => { event.stopPropagation(); addStaff(group.category === "gate" ? "Gatekeeper" : "Field Employee", group.entryRole); }} />
        </CardHeader>
        {expandedWorkforceGroups[group.key] && <CardContent className="p-0">
          <StaffingSummaryList showEmptyColumns={group.key === "gate_supervisor"} emptyText={`No ${group.title.toLowerCase()} yet`} people={group.people.map(person => ({
            id: person.id, name: `${person.firstName} ${person.lastName}`, email: person.email, phone: person.phone,
            role: siteSecurityRoleLabel(person.jobTitle || group.entryRole),
            onOpen: () => openStaffProfile(person),
            enrollment: <StaffEnrollmentControl vendorId={vendorId} personKey={`person:${person.id}`} name={`${person.firstName} ${person.lastName}`} email={person.email} />,
            remove: staffingRemoveControl(person, contactIds.has(person.id) ? "contact" : "employee"),
          }))} />
        </CardContent>}
      </section>)}
      {canManageSubcontractors && !guidedEmployeeRequested && <section className="vendor-staffing-category" data-testid="managed-subcontractor-employees-section">
        <CardHeader className="flex flex-row items-center justify-between" style={{ display: "flex", flexDirection: "row", flexWrap: "nowrap", alignItems: "center", justifyContent: "space-between" }} onClick={() => toggleWorkforceGroup("vendor_managed")}>
          <div data-slot="card-title" className="app-card-heading text-[17px] font-semibold leading-none tracking-tight [&>svg]:w-5 [&>svg]:h-5 [&>svg]:shrink-0 [&>svg]:self-start [&>svg]:card-icon-drop-shadow"><UserCheck style={{ color: "var(--brand-primary)" }} />Vendor Managed <span>({vendorManagedPeople.length})</span></div>
          <SiteComMiniButton icon={<Plus aria-hidden="true" />} aria-label="add vendor managed" title="add vendor managed" data-askv-action="activate" data-askv-saves="false" onClick={event => { event.stopPropagation(); setContractorCompanyName(""); setContractorCompanyOpen(true); }} />
        </CardHeader>
        {expandedWorkforceGroups.vendor_managed && <CardContent className="p-0">
          {managedContractors.isLoading ? <p className="py-2">Loading contractors…</p> : managedContractors.isError ? <p role="alert" className="py-2">Unable to load contractors.</p> : <StaffingSummaryList emptyText="No contracted employees added yet" people={vendorManagedPeople.map(worker => ({
            id: worker.id, name: worker.name, email: worker.email.endsWith("@unenrolled.invalid") ? "" : worker.email, phone: worker.phone,
            role: worker.role === "gate_supervisor" ? "Site Security Supervisor" : "Site Security",
            onOpen: () => undefined,
            enrollment: <StaffEnrollmentControl vendorId={vendorId} personKey={`worker:${worker.id}`} name={worker.name} email={worker.email} />,
            remove: <AlertDialog><AlertDialogTrigger asChild><RemovePill aria-label={`Remove ${worker.name}`} /></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Remove {worker.name}?</AlertDialogTitle><AlertDialogDescription>This ends their staffing relationship with your company and revokes its gate access. Their historical records and login for other companies are retained.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => { const company = (managedContractors.data?.items ?? []).find(item => item.workers.some(person => person.id === worker.id)); if (!company) return; void fetch(`/api/vendors/${vendorId}/managed-subcontractors/${company.id}/workers/${worker.id}`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "terminated" }) }).then(() => queryClient.invalidateQueries({ queryKey: ["vendor-managed-subcontractors", vendorId] })); }}>Remove</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>,
          }))} />}
        </CardContent>}
      </section>}
      <Dialog open={contractorCompanyOpen} onOpenChange={setContractorCompanyOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Contractor</DialogTitle></DialogHeader>
          <form className="space-y-3" onSubmit={event => { event.preventDefault(); if (!vendorId || !contractorCompanyName.trim()) return; void fetch(`/api/vendors/${vendorId}/managed-subcontractors`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: contractorCompanyName.trim() }) }).then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Unable to save contractor"); setContractorCompanyOpen(false); setContractorCompanyName(""); await queryClient.invalidateQueries({ queryKey: ["vendor-managed-subcontractors", vendorId] }); }).catch(error => toast({ title: error instanceof Error ? error.message : "Unable to save contractor", variant: "destructive" })); }}>
            <Label htmlFor="managed-company-name">Company name</Label>
            <Input id="managed-company-name" required maxLength={200} value={contractorCompanyName} onChange={event => setContractorCompanyName(event.target.value)} />
            <button type="submit" className="vendor-mini-card-button">Add Contractor</button>
          </form>
        </DialogContent>
      </Dialog>
      </div>
      </StaffingHostCard>);
  const staffProfileDialog = (staffCompanyId && <StaffProfileDialog key={staffScope} open={staffOpen && (!isVendor || staffCompanyId === vendorId)} onOpenChange={open=>{setStaffOpen(open);if(!open){setStaffNextSiteId(undefined);setGuidedStaff(false);}}} vendorId={staffCompanyId} person={staffTarget} defaultSiteId={staffNextSiteId} defaultType={staffDefaultType} defaultRole={staffDefaultRole} operationCategories={companyOperations?.categories} canVerify={canVerifyCerts} nextSteps={guidedStaff && helperSite && nextSteps?.selected?.id === "first-watch" && nextSteps.selected.action?.href.startsWith("/field-employees") ? { siteName: helperSite.name, onReturn: () => nextSteps?.show() } : undefined} onSaved={profile => {
        if (!guidedStaff || staffScopeRef.current !== staffScope) return;
        const saved: SavedNextStepsWorker = { kind: "direct", vendorPeopleId: profile.id, userId: profile.userId, name: `${profile.firstName} ${profile.lastName}` };
        setSavedHelperWorker(saved); nextSteps?.workerSaved(saved);
      }} />);
  if (staffingOnly) return <div className="employees-page current-theme-legacy" style={{ width: "100%" }}><div className="employees-page-staffing">{staffingCard}</div>{staffProfileDialog}</div>;

  return (
    <div className="employees-page current-theme-legacy" data-testid="field-employees-page">
      <header className="employees-page-header">
        <div className="employees-page-heading">
          <ContentPaneBackLink href="/" />
          <div>
          {isPartner && partnerData && <p className="text-sm font-medium text-muted-foreground" data-testid="text-partner-name">{partnerData.name}</p>}
          <h1 className="text-2xl font-bold tracking-tight" data-testid="text-page-title">{t("fieldEmployees.title")}</h1>
          {!isVendor && !isPartner && <p className="text-muted-foreground text-sm mt-1">{t("fieldEmployees.subtitleAdmin")}</p>}
          </div>
        </div>
        <div className="employees-page-toolbar">
          {!isPartner && (
            <div className="employees-page-status">
              <Label htmlFor="status-filter" className="text-sm text-muted-foreground whitespace-nowrap">{t("fieldEmployees.statusFilterLabel")}</Label>
              <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as "all" | "active" | "inactive")}>
                <SelectTrigger id="status-filter" className="w-[160px] rounded-full border-2 border-[color:var(--brand-primary)] bg-white" data-testid="select-status-filter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="employees-status-menu" align="start" sideOffset={4}>
                  <SelectItem value="all" data-testid="status-filter-all">{t("fieldEmployees.statusFilterAll")}</SelectItem>
                  <SelectItem value="active" data-testid="status-filter-active">{t("fieldEmployees.statusFilterActive")}</SelectItem>
                  <SelectItem value="inactive" data-testid="status-filter-inactive">{t("fieldEmployees.statusFilterInactive")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        <BulkLoginUploadDialog visible={isAdmin && !isVendor && !canManageSubcontractors && !isPartner} />
        </div>
      </header>

      {isVendor && vendorId && guidedEmployeeRequested && <NextStepsPageHelper><NextStepsEmployeeHelper key={`${staffScope}:${linkedSiteId}:${helperQuery.get("stationId")}:${helperQuery.get("shiftId")}`} vendorId={vendorId} siteId={linkedSiteId} siteName={helperSite?.name} stationName={helperStationName ?? undefined} canManage={!!isVendorAdmin} loading={isLoadingPeopleAccess || isLoadingOffice || isLoadingField} people={allStaff} savedWorker={savedHelperWorker} onAddDirect={() => startGuidedStaff()} onEditDirect={startGuidedStaff} onManagedSaved={(worker, companyId) => {
        if (staffScopeRef.current !== staffScope) return;
        const saved: SavedNextStepsWorker = { kind: "managed", managedWorkerId: worker.id, managedOrganizationId: companyId, userId: worker.userId, name: worker.name };
        setSavedHelperWorker(saved); nextSteps?.workerSaved(saved);
      }} /></NextStepsPageHelper>}

      <div>
      {isVendor && <Card data-testid="card-analytics-compliance-risk">
        <CardHeader className="pb-2 items-start justify-start text-left">
          <CardTitle className="flex items-center justify-start gap-2 text-left"><ShieldAlert className="w-5 h-5" style={{ color: "var(--brand-primary)" }} />Compliance Risk</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="font-semibold">Credential health</p>
          <p className="text-sm text-muted-foreground">Current, 90-day warning, and expired</p>
          <p className="mt-1 text-xs text-muted-foreground">Review role-required certifications</p>
        </CardContent>
      </Card>}

      </div>

      {!isVendor && <FinanceRoleAssignments alphabetizeRoles />}

      {isPartner ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <UserCheck className="w-5 h-5" style={iconStyle} />
              {partnerData?.name ? `${partnerData.name} ${t("fieldEmployees.title")}` : t("fieldEmployees.title")} ({partnerContacts?.length ?? 0})
            </CardTitle>
            <Dialog open={addPartnerContactOpen} onOpenChange={(open) => { setAddPartnerContactOpen(open); if (!open) setAddPartnerContactForm(emptyPartnerContactForm); }}>
              <DialogTrigger asChild>
                <PngPillButton color="brand" data-testid="button-add-partner-employee" data-askv-action="activate" data-askv-saves="false"><Plus className="w-4 h-4" />{t("fieldEmployees.addEmployee")}</PngPillButton>
              </DialogTrigger>
              <EmployeeDialogContent title={t("fieldEmployees.addEmployee")}>
                <form onSubmit={handleAddPartnerContact} className="space-y-4">
                  <div>
                    <Label>{t("fieldEmployees.photo", { defaultValue: "Photo" })}</Label>
                    <div className="mt-2"><PhotoUploadField value={addPartnerContactForm.photoUrl} onChange={(url) => setAddPartnerContactForm({ ...addPartnerContactForm, photoUrl: url })} testIdPrefix="add-partner-employee-photo" /></div>
                  </div>
                  <div>
                    <Label>{t("fieldEmployees.jobTitle")}</Label>
                    <Input value={addPartnerContactForm.jobTitle} onChange={(e) => setAddPartnerContactForm({ ...addPartnerContactForm, jobTitle: e.target.value })} placeholder={t("fieldEmployees.jobTitlePlaceholder")} data-testid="input-add-partner-contact-job-title" />
                  </div>
                  <div>
                    <Label>{t("fieldEmployees.name")}</Label>
                    <Input value={addPartnerContactForm.name} onChange={(e) => setAddPartnerContactForm({ ...addPartnerContactForm, name: e.target.value })} required data-testid="input-add-partner-contact-name" />
                  </div>
                  <div>
                    <Label>{t("fieldEmployees.email")}</Label>
                    <Input type="email" value={addPartnerContactForm.email} onChange={(e) => setAddPartnerContactForm({ ...addPartnerContactForm, email: e.target.value })} required data-testid="input-add-partner-contact-email" />
                  </div>
                  <div>
                    <Label>{t("fieldEmployees.phone")}</Label>
                    <Input value={addPartnerContactForm.phone} onChange={(e) => setAddPartnerContactForm({ ...addPartnerContactForm, phone: handlePhoneInput(e.target.value) })} data-testid="input-add-partner-contact-phone" />
                  </div>
                  <div>
                    <Label>{t("fieldEmployees.role")}</Label>
                    <p className="text-xs text-muted-foreground mb-2">{t("fieldEmployees.partnerRolesHelp")}</p>
                    <RoleMultiSelect value={addPartnerContactForm.roles} onChange={(roles) => setAddPartnerContactForm({ ...addPartnerContactForm, roles })} testIdPrefix="add-partner-role" />
                  </div>
                  <PngPillButton color="brand" type="submit" disabled={createPartnerContact.isPending} className="w-full" data-testid="button-submit-add-partner-contact">
                    {createPartnerContact.isPending ? t("fieldEmployees.adding") : t("fieldEmployees.addEmployee")}
                  </PngPillButton>
                </form>
              </EmployeeDialogContent>
            </Dialog>
          </CardHeader>
          <CardContent className="p-0">
            {isLoadingPartnerContacts ? (
              <div className="p-6 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
            ) : partnerContacts && partnerContacts.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[180px]">{t("fieldEmployees.jobTitle")}</TableHead>
                    <TableHead className="w-[20%]">{t("fieldEmployees.name")}</TableHead>
                    <TableHead className="w-[24%]">{t("fieldEmployees.email")}</TableHead>
                    <TableHead className="w-[14%]">{t("fieldEmployees.phone")}</TableHead>
                    <TableHead>{t("fieldEmployees.role")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {partnerContacts.map((c) => (
                    <TableRow key={c.id} className="group cursor-pointer hover:bg-muted/50" onClick={() => openEditPartnerContact(c)} data-testid={`row-partner-contact-${c.id}`}>
                      <TableCell className="font-medium">{siteSecurityRoleLabel(c.jobTitle || "-")}</TableCell>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2 transition-colors group-hover:[color:var(--brand-primary)]">{c.photoUrl ? <img src={c.photoUrl} alt="" className="w-6 h-6 rounded-full object-cover border border-gray-200" /> : <UserCheck className="w-4 h-4" style={iconStyle} />}{c.name}</div>
                      </TableCell>
                      <TableCell>{c.email}</TableCell>
                      <TableCell>{formatPhone(c.phone)}</TableCell>
                      <TableCell>
                        {c.roles && c.roles.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {c.roles.map((r) => (
                              <CompanyRolePill key={r}>{r}</CompanyRolePill>
                            ))}
                          </div>
                        ) : "-"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <div className="p-6 text-center text-muted-foreground text-sm">{t("fieldEmployees.noOffice")}</div>
            )}
          </CardContent>
        </Card>
      ) : isVendor && vendorId ? (
        <div className="employees-page-staffing">

      {isVendor && operationsError && <p role="alert">Unable to load workforce cards. Please refresh the page.</p>}

        </div>
      ) : (
        <>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2"><UserCheck className="w-5 h-5" style={iconStyle} />Office Staff ({sortedOffice.length})</CardTitle>
              {vendorId && <button type="button" className="vendor-mini-card-button" onClick={() => { setStaffTarget(null); setStaffCompanyId(vendorId); setStaffDefaultType("Office Staff"); setStaffOpen(true); }}>Add Office Staff</button>}
            </CardHeader>
            <CardContent className="p-0">
              {isLoadingOffice ? (
                <div className="p-6 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
              ) : sortedOffice.length > 0 ? (
                <Table>
                  {renderHeader(officeCols, officeSort, setOfficeSort)}
                  <TableBody>{sortedOffice.map((p) => renderRow(p, "office"))}</TableBody>
                </Table>
              ) : (
                <div className="p-6 text-center text-muted-foreground text-sm">{t("fieldEmployees.noOffice")}</div>
              )}
            </CardContent>
          </Card>

          {workforceCards.map(group => <Card key={group.category} data-testid={`employees-workforce-${group.category}`}>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2"><UserCheck className="w-5 h-5" style={iconStyle} />{group.title} ({group.people.length})</CardTitle>
              {vendorId && <button type="button" className="vendor-mini-card-button" onClick={() => { setStaffTarget(null); setStaffCompanyId(vendorId); setStaffDefaultType(group.category === "gate" ? "Gatekeeper" : group.category === "fleet" ? "Driver" : "Field Employee"); setStaffOpen(true); }}>Add {group.category === "gate" ? "Site Security" : group.category === "fleet" ? "Driver" : "Field Employee"}</button>}
            </CardHeader>
            <CardContent className="p-0">
              {group.people.length ? <Table>{renderHeader(group.category === "gate" ? officeCols : fieldCols, group.category === "gate" ? gateSort : fieldSort, group.category === "gate" ? setGateSort : setFieldSort)}<TableBody>{group.people.map(person => renderRow(person, group.category))}</TableBody></Table> : <p className="p-6 text-sm text-muted-foreground">No {group.title.toLowerCase()} yet</p>}
            </CardContent>
          </Card>)}
          {isVendorAdmin && vendorId && !guidedEmployeeRequested && <ManagedSubcontractorEmployeesCard vendorId={vendorId} />}

          {isAdmin && (
            <Card data-testid="removed-employees-section">
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="flex items-center gap-2">
                  <RotateCcw className="w-5 h-5" style={iconStyle} />
                  {t("fieldEmployees.removedEmployees", { count: removedRows?.length ?? 0 })}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {isLoadingRemoved ? (
                  <div className="p-6 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
                ) : (removedRows?.length ?? 0) > 0 ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[140px]">{t("fieldEmployees.jobTitle")}</TableHead>
                        <TableHead className="w-[18%]">{t("fieldEmployees.name")}</TableHead>
                        <TableHead className="w-[16%]">{t("fieldEmployees.vendorName")}</TableHead>
                        <TableHead className="w-[20%]">{t("fieldEmployees.email")}</TableHead>
                        <TableHead className="w-[110px]">{t("fieldEmployees.role")}</TableHead>
                        <TableHead className="w-[180px]">{t("fieldEmployees.removedByCol")}</TableHead>
                        <TableHead className="w-[110px]">{t("fieldEmployees.actionCol")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(removedRows ?? []).map((p) => (
                        <TableRow key={`removed-${p.id}`} data-testid={`row-removed-${p.id}`}>
                          <TableCell className="font-medium">{siteSecurityRoleLabel(p.jobTitle || "-")}</TableCell>
                          <TableCell className="font-medium">{p.firstName} {p.lastName}</TableCell>
                          <TableCell>{p.vendorName || "-"}</TableCell>
                          <TableCell>{p.email}</TableCell>
                          <TableCell><EmployeeRolePill role={p.vendorRole} /></TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {p.deletedBy || "-"}
                            {p.deletedAt ? <div>{new Date(p.deletedAt).toLocaleString()}</div> : null}
                          </TableCell>
                          <TableCell>
                            <PillButton color="red" onClick={() => handleRestore(p)} data-testid={`button-restore-${p.id}`}>
                              <RotateCcw className="w-3 h-3 mr-1" />{t("fieldEmployees.restore")}
                            </PillButton>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <div className="p-6 text-center text-muted-foreground text-sm">{t("fieldEmployees.noRemoved")}</div>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}

      {!isVendor && <><Subscriptions /><CollaborationWorkspace groupsEmbedded /></>}

      {isPartner && (
        <Dialog open={editPartnerContactOpen} onOpenChange={setEditPartnerContactOpen}>
          <EmployeeDialogContent title={t("fieldEmployees.editEmployee")}>
            <form onSubmit={handleEditPartnerContact} className="space-y-4">
              <div>
                <Label>{t("fieldEmployees.employeePhoto")}</Label>
                <div className="mt-2"><PhotoUploadField value={editPartnerContactForm.photoUrl} onChange={(url) => setEditPartnerContactForm({ ...editPartnerContactForm, photoUrl: url })} testIdPrefix="edit-partner-employee-photo" /></div>
              </div>
              <div>
                <Label>{t("fieldEmployees.jobTitle")}</Label>
                <Input value={editPartnerContactForm.jobTitle} onChange={(e) => setEditPartnerContactForm({ ...editPartnerContactForm, jobTitle: e.target.value })} data-testid="input-edit-partner-contact-job-title" />
              </div>
              <div>
                <Label>{t("fieldEmployees.name")}</Label>
                <Input value={editPartnerContactForm.name} onChange={(e) => setEditPartnerContactForm({ ...editPartnerContactForm, name: e.target.value })} required data-testid="input-edit-partner-contact-name" />
              </div>
              <div>
                <Label>{t("fieldEmployees.email")}</Label>
                <Input type="email" value={editPartnerContactForm.email} onChange={(e) => setEditPartnerContactForm({ ...editPartnerContactForm, email: e.target.value })} required data-testid="input-edit-partner-contact-email" />
              </div>
              <div>
                <Label>{t("fieldEmployees.phone")}</Label>
                <Input value={editPartnerContactForm.phone} onChange={(e) => setEditPartnerContactForm({ ...editPartnerContactForm, phone: handlePhoneInput(e.target.value) })} data-testid="input-edit-partner-contact-phone" />
              </div>
              <div>
                <Label>{t("fieldEmployees.companyRoles")}</Label>
                <p className="text-xs text-muted-foreground mb-2">{t("fieldEmployees.partnerRolesHelp")}</p>
                <RoleMultiSelect value={editPartnerContactForm.roles} onChange={(roles) => setEditPartnerContactForm({ ...editPartnerContactForm, roles })} testIdPrefix="edit-partner-role" />
              </div>
              <PngPillButton color="brand" type="submit" disabled={updatePartnerContact.isPending} className="w-full" data-testid="button-submit-edit-partner-contact">
                {updatePartnerContact.isPending ? t("fieldEmployees.saving") : t("fieldEmployees.saveChanges")}
              </PngPillButton>
            </form>
          </EmployeeDialogContent>
        </Dialog>
      )}

      {staffProfileDialog}
    </div>
  );
}
