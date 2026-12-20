import { BrandedSelect } from "./work-hub/chrome";
import { useAuth } from "@/hooks/use-auth";
import { registerStaffProfileSave, registerStaffProfileDraft } from "@/lib/askv-staff-profile-save";
import { staffAuthorizationSites } from "@/lib/warwick-gate-label";
import { companyRoleOptions, currentRoleLabel, loadStaffRoleCatalog, type CompanyStaffRoleCatalog } from "@/lib/staff-role-catalog";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useGetVendor, getGetVendorQueryKey } from "@workspace/api-client-react";
import { Dialog } from "@/components/ui/dialog";
import { VendorEditFlyout } from "./vendor-edit-flyout";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { BrandedCheckbox } from "./branded-checkbox";
import EmployeeAccessEditor, { type EmployeeOperationalRole } from "./employee-access-editor";
import EmployeePortalLoginFields from "./employee-portal-login-fields";
import StaffEnrollmentControl from "./staff-enrollment-control";
import { PhotoUploadField } from "./photo-upload-field";
import { EmploymentFile, type EmploymentDocument } from "./employment-file";
import CertificationsSection from "./certifications-section";
import { useToast } from "@/hooks/use-toast";
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { stripPhone, handlePhoneInput } from "@/lib/utils";
import { siteSecurityRoleLabel, STAFF_TYPES, STAFF_DUTIES, staffTypeFor, staffRolesFor, defaultStaffAccess, legacyStaffAccess, staffPrimaryRole, accessForStaffRoles, type StaffType, type StaffRoleDefinition } from "@/lib/staff-profile";
import { useGuidedTarget } from "./guided-target";
import "./staff-profile-dialog.css";

function RoleOptions({ roles }: { roles: StaffRoleDefinition[] }) {
  return [...new Set(roles.map(role => role.group))].map(group => <optgroup key={group} label={group}>{roles.filter(role => role.group === group).map(role => <option key={role.label} value={role.label}>{siteSecurityRoleLabel(role.label)}</option>)}</optgroup>);
}

export type StaffProfilePerson = {
  id: number; vendorId?: number; userId?: number | null; accountUserId?: number; isCompanyAdmin?: boolean; firstName: string; lastName: string; email: string;
  phone?: string | null; jobTitle?: string | null; vendorRole?: string | null;
  roles?: string[] | null; photoUrl?: string | null; pecCertification?: boolean; pecExpirationDate?: string | null;
};
type Access = { isAdmin: boolean; operationalRoles: EmployeeOperationalRole[]; siteLocationIds: number[] };
export type SavedStaffProfile = { id: number; vendorId: number; firstName: string; lastName: string; userId?: number | null; access: Access };
type Form = { firstName: string; lastName: string; email: string; phone: string; jobTitle: string; photoUrl: string | null; roles: string[]; vendorRole: string; staffType: StaffType; duties: string[] };
function readEmployeeCache<T>(key: string): T | undefined {
  try {
    const raw = sessionStorage.getItem(`vndrly:employees:${key}`);
    return raw ? JSON.parse(raw) as T : undefined;
  } catch { return undefined; }
}
const jsonRequest = async (url: string, method = "GET", body?: unknown) => {
  const response = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(data?.error ?? "Unable to save employee profile"), { status: response.status });
  return data;
};

export default function StaffProfileDialog({ open, onOpenChange, vendorId, person, defaultSiteId, defaultType = "Office Staff", defaultRole, operationCategories, canVerify = false, onSaved, nextSteps }: {
  open: boolean; onOpenChange: (open: boolean) => void; vendorId: number; person?: StaffProfilePerson | null; defaultSiteId?: number; defaultType?: StaffType; defaultRole?: string; operationCategories?: readonly string[]; canVerify?: boolean;
  onSaved?: (profile: SavedStaffProfile) => void;
  nextSteps?: { siteName: string; onReturn: () => void };
}) {
  const cache = useQueryClient(), { toast } = useToast();
  const {user, isLoading: authLoading} = useAuth();
  const actorKey = !authLoading && user && !user.offlineOnly && !user.requiresContextChoice ? JSON.stringify({userId:user.userId,role:user.role,vendorId:user.vendorId,partnerId:user.partnerId,vendorPeopleId:user.vendorPeopleId,vendorRole:user.vendorRole,activeMembershipId:user.activeMembershipId,iat:user.iat,membership:user.availableMemberships?.find(membership=>membership.id===user.activeMembershipId)}) : null;
  const actionPath = `/api/vendors/${vendorId}/staff-profile-actions`;
  const operationScope = user ? `vndrly:staff-profile-pending:${user.userId}:${vendorId}` : null;
  const [canonical, setCanonical] = useState<any>(null);
  const readCanonical = async (id: number | null) => { const value = await jsonRequest(`${actionPath}?profileId=${id}`); if (!value?.ok || !value.fingerprint || !value.actor) throw new Error("Unable to verify the current employee save context"); if (!user || value.actor.userId !== user.userId || value.actor.activeMembershipId !== user.activeMembershipId || value.actor.vendorId !== vendorId || value.actor.role !== user.role || user.role === "vendor" && user.vendorId !== vendorId) throw new Error("The authenticated employee save actor or membership changed. Reload the company context"); return value; };
  const { data: vendor } = useGetVendor(vendorId, { query: { enabled: open && !!vendorId, queryKey: getGetVendorQueryKey(vendorId) } });
  const isGateGo = vendor?.name?.trim().toLowerCase() === "gatego";
  const jobTitleFor = (title: string) => isGateGo && /^gate\s+attendant$/i.test(title.trim()) ? "Gatekeeper" : title;
  const operations = operationCategories ?? (isGateGo ? ["gate"] : ["field", "fleet", "gate"]);
  const [catalog, setCatalog] = useState<CompanyStaffRoleCatalog>();
  const companyRoles = companyRoleOptions(operations, catalog);
  const definition = (label: string) => companyRoles.find(role => role.label === label);
  const catalogLabels = [...companyRoles.map(role => role.label), ...(catalog?.entries.flatMap(role => role.aliases ?? []) ?? [])];
  const [form, setForm] = useState<Form | null>(null), [access, setAccess] = useState<Access | null>(null);
  const [sites, setSites] = useState<Array<{ id: number; name: string }>>([]);
  const [employeeId, setEmployeeId] = useState<number | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [payBasis, setPayBasis] = useState<"hourly" | "daily" | "monthly" | "yearly">("hourly"), [payRate, setPayRate] = useState(""), [withholding, setWithholding] = useState(""), [documents, setDocuments] = useState<EmploymentDocument[]>([]);
  const [depositHolder, setDepositHolder] = useState(""), [depositRouting, setDepositRouting] = useState(""), [depositAccount, setDepositAccount] = useState(""), [depositType, setDepositType] = useState<"checking" | "savings">("checking"), [depositLast4, setDepositLast4] = useState("");
  const [payHistory, setPayHistory] = useState<Array<{ periodStart: string; periodEnd: string; status: string; gross: string; withholding: string; net: string }>>([]);
  const payBaseline = useRef("");
  const [profileSavedForGuide, setProfileSavedForGuide] = useState(false);
  const [savedLinkedUserId, setSavedLinkedUserId] = useState<number | null>(null);
  const saveButton = useRef<HTMLButtonElement>(null), formElement = useRef<HTMLFormElement>(null), saveLock = useRef(false), profileSession = useRef("");
  const saveContext = JSON.stringify({open,actorKey,vendorId,personId:person?.id,account:person?.accountUserId,form,access,catalog});
  const currentSaveContext = useRef(saveContext);
  currentSaveContext.current = saveContext;
  useEffect(() => () => { currentSaveContext.current = "closed"; }, []);
  const baseline = useRef(""), originalAccess = useRef<Access | null>(null);
  const depositState = { depositHolder, depositRouting, depositAccount, depositType, depositLast4 };
  const dirty = !!form && (baseline.current !== JSON.stringify({ form, access }) || payBaseline.current !== JSON.stringify({ payBasis, payRate, withholding, documents, ...depositState }));
  useUnsavedChanges(open && dirty);
  const invalidate = () => { void cache.invalidateQueries({queryKey:["account-next-steps"]}); void cache.invalidateQueries({ predicate: q => /field-employees|vendor-contacts|contacts|people-access|org-members|staff-enrollments/.test(JSON.stringify(q.queryKey)) }); };
  const close = (value: boolean) => { if (!value && busy) return false; if (!value && dirty && !window.confirm("Discard unsaved employee profile changes?")) return false; onOpenChange(value); return true; };

  useEffect(() => {
    if (!open) { profileSession.current = ""; setForm(null); setAccess(null); setError(""); return; }
    let live = true;
    const sessionKey = `${vendorId}:${person?.id ?? "new"}:${defaultType}:${defaultRole ?? ""}`;
    const fresh = profileSession.current !== sessionKey;
    profileSession.current = sessionKey;
    const cachedCatalog = readEmployeeCache<CompanyStaffRoleCatalog>(`staff-roles:${vendorId}`);
    const cachedAccess = readEmployeeCache<{ eligibleSites?: Array<{ id: number; name: string; partnerName?: string | null }> }>(`people-access:${vendorId}`);
    const seededRoles = companyRoleOptions(operations, cachedCatalog);
    const requestedRole = currentRoleLabel(defaultRole ?? (defaultType === "Field Employee" ? "Field Worker" : defaultType), cachedCatalog);
    const initialRole = person?.jobTitle ? currentRoleLabel(jobTitleFor(person.jobTitle), cachedCatalog) : seededRoles.some(role => role.label === requestedRole) ? requestedRole : defaultType === "Office Staff" ? "Office Staff" : seededRoles.find(role => role.area !== "office")?.label ?? "Office Staff";
    const type = person ? staffTypeFor(person) : seededRoles.find(role => role.label === initialRole)?.type ?? defaultType;
    const seedForm: Form = { firstName: person?.firstName ?? "", lastName: person?.lastName ?? "", email: person?.email ?? "", phone: person?.phone ?? "", jobTitle: initialRole, photoUrl: person?.photoUrl ?? null, roles: person?.roles ?? (defaultRole === "Team Member" ? ["Administrative Team"] : []), vendorRole: person?.vendorRole ?? (type === "Office Staff" ? "office" : type === "Gatekeeper" ? "gatekeeper" : "field"), staffType: type, duties: [] };
    const seedAccess: Access = { isAdmin: !!person?.isCompanyAdmin || person?.vendorRole === "admin", operationalRoles: person ? legacyStaffAccess(person.vendorRole) : seededRoles.find(role => role.label === initialRole)?.access ?? defaultStaffAccess(type), siteLocationIds: defaultSiteId ? [defaultSiteId] : [] };
    const seedFormKey = JSON.stringify(seedForm), seedAccessKey = JSON.stringify(seedAccess);
    setError(""); setEmployeeId(person?.id || null); setProfileSavedForGuide(false); setSavedLinkedUserId(person?.userId ?? person?.accountUserId ?? null);
    if (cachedCatalog) setCatalog(cachedCatalog);
    if (cachedAccess?.eligibleSites) setSites(staffAuthorizationSites(vendorId, cachedAccess.eligibleSites));
    if (fresh) {
      setCanonical(null); setForm(seedForm); setAccess(seedAccess); setPayBasis("hourly"); setPayRate(""); setWithholding(""); setDocuments([]); setDepositHolder(""); setDepositRouting(""); setDepositAccount(""); setDepositType("checking"); setDepositLast4(""); setPayHistory([]);
    }
    void (async () => {
      try {
        if (!actorKey) throw new Error("A current online company session is required");
        const [accessData, loadedCatalog, snapshot, payroll] = await Promise.all([jsonRequest(`/api/vendors/${vendorId}/people-access`), loadStaffRoleCatalog(vendorId), readCanonical(person?.id || null), person?.id ? jsonRequest(`/api/payroll/vendors/${vendorId}/employees/${person.id}/profile`).catch(() => null) : Promise.resolve(null)]);
        const loadedRoles = companyRoleOptions(operations, loadedCatalog);
        const loadedDefinition = (label: string) => loadedRoles.find(role => role.label === label);
        const saved = person?.id ? snapshot.profile : person;
        if (person?.id && (!saved || saved.id !== person.id || saved.vendorId !== vendorId)) throw new Error("This employee is no longer available in this company.");
        const requestedRole = currentRoleLabel(defaultRole ?? (defaultType === "Field Employee" ? "Field Worker" : defaultType), loadedCatalog);
        const initialRole = loadedRoles.some(role => role.label === requestedRole) ? requestedRole : defaultType === "Office Staff" ? "Office Staff" : loadedRoles.find(role => role.area !== "office")?.label ?? "Office Staff";
        const type = saved ? staffTypeFor(saved) : loadedDefinition(initialRole)?.type ?? defaultType;
        const stored = saved?.id ? snapshot.access : null;
        let nextAccess: Access = stored ? structuredClone(stored) : { isAdmin: !!saved?.isCompanyAdmin || saved?.vendorRole === "admin", operationalRoles: saved ? legacyStaffAccess(saved.vendorRole) : loadedDefinition(initialRole)?.access ?? defaultStaffAccess(type), siteLocationIds: [] };
        const eligibleSites: Array<{ id: number; name: string; partnerName?: string | null }> = accessData.eligibleSites;
        const profileSites = staffAuthorizationSites(vendorId, eligibleSites);
        const initialAccess = structuredClone(nextAccess);
        if (defaultSiteId && profileSites.some(site => site.id === defaultSiteId) && !nextAccess.siteLocationIds.includes(defaultSiteId)) nextAccess.siteLocationIds = [...nextAccess.siteLocationIds,defaultSiteId];
        const primaryRole = saved ? currentRoleLabel(jobTitleFor(staffPrimaryRole(saved, nextAccess.operationalRoles)), loadedCatalog) : initialRole;
        const primaryAccess = loadedDefinition(primaryRole)?.access ?? defaultStaffAccess(type);
        const duties = saved ? (saved.roles ?? []).map((role: string) => currentRoleLabel(role, loadedCatalog)).filter((role: string) => loadedRoles.some(value => value.label === role) && role !== primaryRole) : [];
        for (const [permission, label] of [["office", "Office Staff"], ["foreman", "Foreman"], ["gate_supervisor", "Site Security Supervisor"], ["gatekeeper", "Site Security"], ["field_employee", "Field Worker"]] as const) {
          if (nextAccess.operationalRoles.includes(permission) && !primaryAccess.includes(permission) && !duties.includes(label)) duties.push(label);
        }
        let nextForm: Form = { firstName: saved?.firstName ?? "", lastName: saved?.lastName ?? "", email: saved?.email ?? "", phone: saved?.phone ?? "", jobTitle: primaryRole, photoUrl: saved?.photoUrl ?? null, roles: saved?.roles ?? (defaultRole === "Team Member" ? ["Administrative Team"] : []), vendorRole: saved?.vendorRole ?? (type === "Office Staff" ? "office" : type === "Gatekeeper" ? "gatekeeper" : "field"), staffType: type, duties };
        const nextBasis = payroll?.payBasis === "daily" || payroll?.payBasis === "monthly" || payroll?.payBasis === "yearly" ? payroll.payBasis : "hourly";
        const nextPay = payroll?.payRate || payroll?.hourlyWage || "", nextWithholding = payroll?.withholding ?? "", nextDocuments = Array.isArray(payroll?.documents) ? payroll.documents : [];
        const deposit = payroll?.directDeposit ?? null;
        const nextDeposit = { depositHolder: deposit?.accountHolder ?? "", depositRouting: deposit?.routingNumber ?? "", depositAccount: "", depositType: deposit?.accountType === "savings" ? "savings" as const : "checking" as const, depositLast4: deposit?.accountLast4 ?? "" };
        const unresolved = operationScope ? JSON.parse(localStorage.getItem(operationScope) || "null") : null;
        if (unresolved?.userId === user?.userId && unresolved.vendorId === vendorId && unresolved.targetPersonId === (person?.id || null) && unresolved.accountUserId === (person?.accountUserId ?? null) && unresolved.form && unresolved.body?.access) {
          nextForm = unresolved.form;
          nextAccess = {...unresolved.body.access,isAdmin:unresolved.isAdmin};
        }
        if (!live) return;
        try { sessionStorage.setItem(`vndrly:employees:staff-roles:${vendorId}`, JSON.stringify(loadedCatalog)); } catch { /* the open form stays usable */ }
        setCanonical(snapshot); setCatalog(loadedCatalog); setSites(profileSites); originalAccess.current = initialAccess;
        setAccess(current => !current || JSON.stringify(current) === seedAccessKey ? nextAccess : current);
        setForm(current => !current || JSON.stringify(current) === seedFormKey ? nextForm : current);
        baseline.current = JSON.stringify({ form: nextForm, access: initialAccess });
        setPayBasis(current => current === "hourly" ? nextBasis : current); setPayRate(current => current.trim() ? current : nextPay); setWithholding(current => current.trim() ? current : nextWithholding); setDocuments(current => current.length ? current : nextDocuments);
        setDepositHolder(current => current.trim() ? current : nextDeposit.depositHolder); setDepositRouting(current => current.trim() ? current : nextDeposit.depositRouting); setDepositAccount(""); setDepositType(nextDeposit.depositType); setDepositLast4(current => current || nextDeposit.depositLast4); setPayHistory(payroll?.history ?? []); payBaseline.current = JSON.stringify({ payBasis: nextBasis, payRate: nextPay, withholding: nextWithholding, documents: nextDocuments, ...nextDeposit });
      } catch (cause) { if (live) setError(cause instanceof Error ? cause.message : "Unable to load employee profile"); }
    })();
    return () => { live = false; };
  }, [open, actorKey, vendorId, person?.id, defaultSiteId, defaultType, defaultRole, isGateGo, operationCategories?.join(",")]);

  const profileForSave = () => {
    if (!form) return null;
    const duties = [...new Set([...form.duties,...companyRoles.filter(role=>role.label===form.jobTitle).map(role=>role.label)])];
    return {firstName:form.firstName.trim(),lastName:form.lastName.trim(),email:form.email.trim(),phone:stripPhone(form.phone)||null,jobTitle:jobTitleFor(form.jobTitle).trim(),photoUrl:form.photoUrl?.trim()??null,roles:staffRolesFor(form.staffType,duties,form.roles,catalogLabels).map(role=>role.trim())};
  };
  const validProfile = () => {
    const value=profileForSave();
    return !!value && value.firstName.length>0 && value.firstName.length<=200 && value.lastName.length>0 && value.lastName.length<=200 && value.email.length<=320 && (value.phone?.length??0)<=50 && value.jobTitle.length<=200 && (value.photoUrl?.length??0)<=2000 && value.roles.length<=50 && value.roles.every(role=>role.length>0&&role.length<=200);
  };
  const saveProfile = async (_verify = false) => {
    if (!open || !actorKey || !operationScope || !canonical || !form || !access || busy || saveLock.current || !formElement.current?.checkValidity() || !validProfile()) return {ok:false,message:"Employee profile is unavailable, busy or invalid."};
    const expectedContext = currentSaveContext.current;
    const assertCurrent = () => { if (currentSaveContext.current !== expectedContext) throw new Error("Employee dialog, actor or membership changed during save. Completion is unverified"); };
    saveLock.current = true; setBusy(true); setError("");
    try {
      const profile = profileForSave()!;
      const desired = {profile,access:{operationalRoles:access.operationalRoles,siteLocationIds:access.siteLocationIds}};
      let pending = JSON.parse(localStorage.getItem(operationScope) || "null");
      const clearPending = () => { const current=JSON.parse(localStorage.getItem(operationScope)||"null"); if(current?.body?.operationId===pending.body.operationId)localStorage.removeItem(operationScope); };
      // Resolve the original operation before considering any new approval or changed authentication context.
      let receipt = pending ? await jsonRequest(`${actionPath}?operationId=${pending.body.operationId}`) : null;
      assertCurrent();
      if (pending && (pending.userId !== user?.userId || pending.vendorId !== vendorId || pending.targetPersonId !== (person?.id || null) || pending.accountUserId !== (person?.accountUserId ?? null) || pending.draft !== JSON.stringify(desired))) throw new Error("An earlier approved employee save is unresolved. Its original operation is retained; resolve that exact profile before starting another save");
      if (!pending) {
        let snapshot = canonical;
        let id = employeeId;
        if (!id && person?.accountUserId) {
          // This existing endpoint locks and reuses the account membership on retries.
          const linked = await jsonRequest(`/api/vendors/${vendorId}/staff-profile-from-account/${person.accountUserId}`, "POST", {...profile,vendorRole:form.staffType === "Office Staff" ? "office" : form.staffType === "Gatekeeper" ? "gatekeeper" : "field"});
          assertCurrent();
          if (!Number.isSafeInteger(linked?.id) || linked.id <= 0) throw new Error("Account linking is unverified. Retry the same account link; do not create another profile");
          id = linked.id; setEmployeeId(id);
          snapshot = await readCanonical(id); assertCurrent();
          if (JSON.stringify(snapshot.actor) !== JSON.stringify(canonical.actor) || !!snapshot.access?.isAdmin !== access.isAdmin) throw new Error("Linked account context changed. Review its current profile again");
        }
        if (localStorage.getItem(operationScope)) throw new Error("Another employee save is unresolved. Recover its original operation before starting another save");
        pending = {userId:user!.userId,vendorId,targetPersonId:person?.id||null,accountUserId:person?.accountUserId??null,actorKey,form:structuredClone(form),draft:JSON.stringify(desired),actor:canonical.actor,isAdmin:access.isAdmin,body:{operationId:crypto.randomUUID(),profileId:id,expectedFingerprint:snapshot.fingerprint,...desired}};
        // Preserve the original operation across tabs and login refreshes; storage never authorizes a replay.
        localStorage.setItem(operationScope,JSON.stringify(pending));
      }
      if (receipt?.status !== "committed") {
        const live = await readCanonical(pending.body.profileId); assertCurrent();
        if (pending.actorKey !== actorKey || JSON.stringify(live.actor) !== JSON.stringify(pending.actor)) throw new Error("The earlier employee save belongs to a changed authorization context. Its original operation is retained; no new save was submitted");
        const durable=JSON.parse(localStorage.getItem(operationScope)||"null");
        if(durable?.body?.operationId!==pending.body.operationId)throw new Error("The durable employee operation changed. Review its current outcome before retrying");
        try { await jsonRequest(actionPath,"POST",pending.body); }
        catch (cause) {
          receipt = await jsonRequest(`${actionPath}?operationId=${pending.body.operationId}`);
          assertCurrent();
          if (receipt?.status !== "committed") {
            if ((cause as {status?:number}).status === 409 && (cause as Error).message === "staff_profile.stale_review_read_again") {
              const refreshed = await readCanonical(pending.body.profileId); assertCurrent();
              // The API rejected this exact fingerprint before committing. Refresh requires a new explicit review.
              setCanonical(refreshed); clearPending();
            }
            throw cause;
          }
        }
        assertCurrent();
        receipt = await jsonRequest(`${actionPath}?operationId=${pending.body.operationId}`);
      }
      assertCurrent();
      const savedId = receipt?.result?.profileId;
      if (receipt?.status !== "committed" || receipt.operationId !== pending.body.operationId || receipt.result?.operationId !== pending.body.operationId || receipt.result?.status !== "committed" || !Number.isSafeInteger(savedId) || savedId <= 0) throw new Error("Employee save receipt is unverified. Retry this same approved operation");
      setEmployeeId(savedId);
      const current = await readCanonical(savedId); assertCurrent();
      const sameSet = (left: unknown[], right: unknown[]) => JSON.stringify([...left].sort()) === JSON.stringify([...right].sort());
      const contact = current.profile, permissions = current.access;
      if (JSON.stringify(current.actor) !== JSON.stringify(pending.actor) || current.vendorId !== vendorId || current.profileId !== savedId || !contact || contact.id !== savedId || contact.vendorId !== vendorId
        || Object.entries(pending.body.profile).some(([key,value]) => key === "roles" ? !sameSet(contact.roles ?? [],value as string[]) : (contact[key] ?? null) !== value)
        || !permissions || !!permissions.isAdmin !== pending.isAdmin || !sameSet(permissions.operationalRoles,pending.body.access.operationalRoles) || !sameSet(permissions.siteLocationIds,pending.body.access.siteLocationIds)) throw new Error("Saved employee readback did not match the reviewed actor, company, profile and permissions. Completion is unverified");
      clearPending(); setCanonical(current);
      originalAccess.current = access; baseline.current = JSON.stringify({ form, access });
      const directDeposit = depositHolder.trim() || depositRouting.trim() || depositAccount.trim() || depositLast4 ? { accountHolder: depositHolder.trim(), routingNumber: depositRouting.trim(), accountNumber: depositAccount.trim(), accountType: depositType } : null;
      const payroll = await jsonRequest(`/api/payroll/vendors/${vendorId}/employees/${savedId}/profile`, "PUT", { payBasis, payRate, withholding, documents, directDeposit });
      const savedDeposit = payroll.directDeposit ?? null;
      const nextDeposit = { depositHolder: savedDeposit?.accountHolder ?? "", depositRouting: savedDeposit?.routingNumber ?? "", depositAccount: "", depositType: savedDeposit?.accountType === "savings" ? "savings" as const : "checking" as const, depositLast4: savedDeposit?.accountLast4 ?? "" };
      setDepositHolder(nextDeposit.depositHolder); setDepositRouting(nextDeposit.depositRouting); setDepositAccount(""); setDepositType(nextDeposit.depositType); setDepositLast4(nextDeposit.depositLast4);
      payBaseline.current = JSON.stringify({ payBasis, payRate, withholding, documents, ...nextDeposit }); setDocuments(payroll.documents ?? documents); setPayHistory(payroll.history ?? []);
      invalidate();
      setProfileSavedForGuide(true); setSavedLinkedUserId(contact.userId ?? person?.userId ?? person?.accountUserId ?? null);
      onSaved?.({id:savedId,vendorId,firstName:contact.firstName,lastName:contact.lastName,userId:contact.userId ?? null,access:structuredClone(access)});
      toast({title:person ? "Employee profile saved" : "Staff profile created"});
      if (person && !nextSteps) onOpenChange(false);
      return {ok:true,message:`Employee ${savedId} saved and verified in company ${vendorId}.`};
    } catch (cause) {
      invalidate(); const message = cause instanceof Error ? cause.message : "Employee save is unverified. Retry the same approved operation"; setError(message); return {ok:false,message};
    } finally { saveLock.current = false; setBusy(false); }
  };

  const save = (event: React.FormEvent) => { event.preventDefault(); void saveProfile(); };

  const changeRole = (role: string) => {
    if (!form || !access) return;
    const duties = form.duties.filter(value => value !== role);
    setAccess({ ...access, operationalRoles: accessForStaffRoles([role, ...duties], [form.jobTitle, ...form.duties], access.operationalRoles, companyRoles) });
    setForm({ ...form, staffType: definition(role)?.type ?? form.staffType, jobTitle: role, duties });
  };
  const toggleDuty = (duty: string) => {
    if (!form || !access) return;
    const duties = form.duties.includes(duty) ? form.duties.filter(value => value !== duty) : [...form.duties, duty];
    const operationalRoles = accessForStaffRoles([form.jobTitle, ...duties], [form.jobTitle, ...form.duties], access.operationalRoles, companyRoles);
    setForm({ ...form, duties }); setAccess({ ...access, operationalRoles });
  };
  useEffect(() => {
    if (!open || !actorKey || !canonical || !form || !access || busy || !saveButton.current) return;
    return registerStaffProfileSave(saveButton.current, {
      snapshot: () => !saveLock.current && formElement.current?.checkValidity() && validProfile() ? JSON.stringify({actorKey,canonicalActor:canonical.actor,fingerprint:canonical.fingerprint,vendorId,person:person?.id,account:person?.accountUserId,employeeId,form,access,catalog,path:window.location.href}) : null,
      review: () => JSON.stringify({actor:canonical.actor,companyId:vendorId,accountUserId:person?.accountUserId,operation:employeeId?"update":"create",vendorRole:employeeId?"preserve existing":form.staffType === "Office Staff" ? "office" : form.staffType === "Gatekeeper" ? "gatekeeper" : "field",employeeId:employeeId ?? "new",...profileForSave(),assignedRole:profileForSave()?.jobTitle,access}),
      save: () => saveProfile(true),
    });
  }, [open,actorKey,canonical,vendorId,person?.id,person?.accountUserId,employeeId,form,access,catalog,busy]);

  useEffect(() => {
    if (!open || !actorKey || !form || !access || busy || !formElement.current) return;
    const cleanup: Array<() => void> = [];
    const bind = (id: string, kind: "choice" | "toggle" | "button", options: string[], apply: (value: string) => void) => {
      const element = formElement.current?.querySelector<HTMLElement>(`[id="${id}"]`);
      if (element) cleanup.push(registerStaffProfileDraft(element,{kind,options,apply,available:()=>!saveLock.current}));
    };
    const choices = (id: string) => [...(formElement.current?.querySelector<HTMLSelectElement>(`[id="${id}"]`)?.options ?? [])].filter(option=>!option.disabled && option.value).map(option=>option.value);
    bind("staff-assigned-role","choice",choices("staff-assigned-role"),changeRole);
    bind("staff-add-role","choice",choices("staff-add-role"),toggleDuty);
    for (const site of sites) bind(`employee-site-${site.id}`,"toggle",["on","off"],value=>setAccess({...access,siteLocationIds:value === "on" ? [...new Set([...access.siteLocationIds,site.id])].sort((a,b)=>a-b) : access.siteLocationIds.filter(id=>id!==site.id)}));
    bind("staff-visitor-notifications","toggle",["on","off"],value=>setForm({...form,roles:value === "on" ? [...new Set([...form.roles,"Visitor Notifications"])] : form.roles.filter(role=>role!=="Visitor Notifications")}));
    for (const [index,role] of additionalRoles.entries()) bind(`staff-remove-role-${index}`,"button",["activate"],()=>form.duties.includes(role)?toggleDuty(role):setForm({...form,roles:form.roles.filter(value=>value!==role)}));
    bind("staff-profile-cancel","button",["activate"],()=>{close(false);});
    return () => cleanup.forEach(dispose=>dispose());
  }, [open,actorKey,vendorId,employeeId,form,access,catalog,sites,busy]);
  const guidanceScope = `next-steps-direct-profile:${vendorId}:${employeeId ?? "new"}`;
  const guidanceId = profileSavedForGuide && !savedLinkedUserId ? "testid:staff-login-portal-enabled" : !form?.firstName.trim() ? "first-name" : !form.lastName.trim() ? "last-name" : !form.email.trim() ? "email" : !access?.operationalRoles.some(role => role === "gatekeeper" || role === "gate_supervisor") ? employeeId ? "additional-role" : "assigned-role" : defaultSiteId && !access.siteLocationIds.includes(defaultSiteId) ? "site-access" : "save";
  const guidancePrompts: Record<string, string> = { "testid:staff-login-portal-enabled": "The employee and site access were saved. Use these existing portal login controls to configure their Gate access, or the existing enrollment control if needed. No invitation is sent automatically.", "first-name": "Enter this employee’s first name.", "last-name": "Enter this employee’s last name.", email: "Enter this employee’s actual email address.", "assigned-role": "Choose Site Security as the assigned role.", "additional-role": "Add Site Security capability while keeping this employee’s existing assigned roles.", "site-access": `Review site access and select ${nextSteps?.siteName ?? "the authorized gate site"}.`, save: "Review the employee and site access, then save using this button. Nothing is saved automatically." };
  useGuidedTarget({ scopeId: guidanceScope, targetId: guidanceId, prompt: guidancePrompts[guidanceId] }, !!nextSteps && open && !!form && !!access && !busy, 100);
  const seedRole = defaultRole ?? (defaultType === "Field Employee" ? "Field Worker" : defaultType);
  const activeForm: Form = form ?? { firstName: person?.firstName ?? "", lastName: person?.lastName ?? "", email: person?.email ?? "", phone: person?.phone ?? "", jobTitle: person?.jobTitle || seedRole, photoUrl: person?.photoUrl ?? null, roles: person?.roles ?? (defaultRole === "Team Member" ? ["Administrative Team"] : []), vendorRole: person?.vendorRole ?? (defaultType === "Office Staff" ? "office" : defaultType === "Gatekeeper" ? "gatekeeper" : "field"), staffType: person ? staffTypeFor(person) : defaultType, duties: [] };
  const activeAccess: Access = access ?? { isAdmin: !!person?.isCompanyAdmin || person?.vendorRole === "admin", operationalRoles: person ? legacyStaffAccess(person.vendorRole) : defaultStaffAccess(activeForm.staffType), siteLocationIds: defaultSiteId ? [defaultSiteId] : [] };
  const additionalRoles = [...new Set([...activeForm.duties, ...activeForm.roles.filter(role => ![...STAFF_TYPES, "Field Worker", "Visitor Notifications", "Administrative Team", "office", "field", "field_employee", "foreman", "gatekeeper", "gate_supervisor", "driver", "dispatch", ...catalogLabels].includes(role))])].filter(role => role !== activeForm.jobTitle);
  return <Dialog open={open} onOpenChange={close}>
    <VendorEditFlyout className="staff-profile-editor" showCloseButton={false} protectDraft={false} dismissDisabled={busy} title={person || employeeId ? "Employee Profile" : `Add ${activeForm.jobTitle || defaultRole || defaultType}`} logoSrc={vendor?.logoSquareUrl || vendor?.logoUrl || undefined} logoAlt={`${vendor?.name ?? "Company"} logo`} onClose={() => close(false)}>

      {error && <p role="alert" className="text-red-300 mb-3">{error}</p>}
      <form ref={formElement} data-guidance-scope={guidanceScope} onSubmit={save} className="space-y-3" data-testid="shared-staff-profile">
        {(person || employeeId) && <div><Label>Employee photo</Label><PhotoUploadField miniCard value={activeForm.photoUrl} onChange={photoUrl => setForm({ ...activeForm, photoUrl })} testIdPrefix="staff-photo" /></div>}
        <div><Label htmlFor="staff-assigned-role">Assigned role</Label><BrandedSelect data-guidance-id="assigned-role" id="staff-assigned-role" value={activeForm.jobTitle} onChange={e => changeRole(e.target.value)} className="staff-type-select">
          {![...companyRoles].some(role => role.label === activeForm.jobTitle) && <option value={activeForm.jobTitle}>{siteSecurityRoleLabel(activeForm.jobTitle)}</option>}
          <RoleOptions roles={companyRoles.filter(role => person || employeeId || role.area === (defaultType === "Gatekeeper" ? "gate" : defaultType === "Driver" ? "fleet" : defaultType === "Field Employee" ? "field" : "office"))} />
        </BrandedSelect></div>
        {activeAccess.isAdmin && <p className="text-sm text-muted-foreground">Company administrator. Existing administrative access is retained.</p>}
        {(person || employeeId) && <section className="staff-additional-roles" aria-label="Additional assigned roles"><div className="staff-additional-roles-header"><Label htmlFor="staff-add-role">Additional assigned roles</Label><BrandedSelect data-guidance-id="additional-role" id="staff-add-role" aria-label="Add assigned role" className="staff-type-select" value="" onChange={event => { if (event.target.value) toggleDuty(event.target.value); }}><option value="">+ Add role…</option><RoleOptions roles={companyRoles.filter(role => role.label !== activeForm.jobTitle && role.label !== "Team Member" && !additionalRoles.includes(role.label))} /></BrandedSelect></div>
          {additionalRoles.length > 0 && <div className="staff-assigned-role-list">{additionalRoles.map(role => <span key={role} className="staff-assigned-role">{siteSecurityRoleLabel(role)}<button id={`staff-remove-role-${additionalRoles.indexOf(role)}`} type="button" aria-label={`Remove role ${role}`} onClick={() => activeForm.duties.includes(role) ? toggleDuty(role) : setForm({ ...activeForm, roles: activeForm.roles.filter(value => value !== role) })}><span aria-hidden="true">×</span></button></span>)}</div>}
        </section>}
        {(person || employeeId || defaultSiteId) && <div data-guidance-id="site-access"><EmployeeAccessEditor showOperationalRoles={false} isAdmin={activeAccess.isAdmin} operationalRoles={activeAccess.operationalRoles} siteLocationIds={activeAccess.siteLocationIds} eligibleSites={sites} onChange={value => setAccess({ ...activeAccess, ...value })} /></div>}
        <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="staff-first">First name</Label><Input data-guidance-id="first-name" id="staff-first" data-askv-draft="true" required value={activeForm.firstName} onChange={e => setForm({ ...activeForm, firstName: e.target.value })} /></div><div><Label htmlFor="staff-last">Last name</Label><Input data-guidance-id="last-name" id="staff-last" data-askv-draft="true" required value={activeForm.lastName} onChange={e => setForm({ ...activeForm, lastName: e.target.value })} /></div></div>
        <div><Label htmlFor="staff-email">Email</Label><Input data-guidance-id="email" id="staff-email" data-askv-draft="true" type="email" required value={activeForm.email} onChange={e => setForm({ ...activeForm, email: e.target.value })} /></div>
        <div><Label htmlFor="staff-phone">Phone</Label><Input id="staff-phone" data-askv-draft="true" value={activeForm.phone} onChange={e => setForm({ ...activeForm, phone: handlePhoneInput(e.target.value) })} /></div>
        <div><Label htmlFor="staff-pay-basis">Pay rate</Label><BrandedSelect id="staff-pay-basis" value={payBasis} onChange={e => setPayBasis(e.target.value as typeof payBasis)}><option value="hourly">Hourly</option><option value="daily">Day</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></BrandedSelect></div>
        <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="staff-pay-rate">Amount</Label><Input id="staff-pay-rate" inputMode="decimal" value={payRate} onChange={e => setPayRate(e.target.value)} /></div><div><Label htmlFor="staff-withholding">Withholding and other deductions</Label><Input id="staff-withholding" inputMode="decimal" value={withholding} onChange={e => setWithholding(e.target.value)} /></div></div>
        <section className="employment-file" aria-label="Direct deposit">
          <h3>Direct deposit</h3>
          <p>The bank account this employee's net pay is deposited to. Leave the account number blank to keep the saved account. Saving this does not send a deposit.</p>
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="staff-deposit-holder">Name on the account</Label><Input id="staff-deposit-holder" maxLength={22} value={depositHolder} onChange={e => setDepositHolder(e.target.value)} /></div>
            <div><Label htmlFor="staff-deposit-type">Account type</Label><BrandedSelect id="staff-deposit-type" value={depositType} onChange={e => setDepositType(e.target.value as typeof depositType)}><option value="checking">Checking</option><option value="savings">Savings</option></BrandedSelect></div>
            <div><Label htmlFor="staff-deposit-routing">Routing number</Label><Input id="staff-deposit-routing" inputMode="numeric" maxLength={9} value={depositRouting} onChange={e => setDepositRouting(e.target.value.replace(/\D/g, "").slice(0, 9))} /></div>
            <div><Label htmlFor="staff-deposit-account">Account number</Label><Input id="staff-deposit-account" inputMode="numeric" autoComplete="off" maxLength={17} placeholder={depositLast4 ? `Saved account ending ${depositLast4}` : ""} value={depositAccount} onChange={e => setDepositAccount(e.target.value.replace(/\D/g, "").slice(0, 17))} /></div>
          </div>
          {depositLast4 && <button className="vendor-mini-card-button" type="button" onClick={() => { setDepositHolder(""); setDepositRouting(""); setDepositAccount(""); setDepositLast4(""); }}>Remove bank account</button>}
        </section>
        <EmploymentFile vendorId={vendorId} employeeId={employeeId} documents={documents} onChange={setDocuments} />
        {!!payHistory.length && <div><strong>Payroll history</strong><table className="payroll-history"><thead><tr><th>Period</th><th>Gross</th><th>Withholding</th><th>Net</th></tr></thead><tbody>{payHistory.map((row) => <tr key={`${row.periodStart}:${row.periodEnd}`}><td>{row.periodStart} – {row.periodEnd}</td><td>{row.gross}</td><td>{row.withholding}</td><td>{row.net}</td></tr>)}</tbody></table></div>}
        {(person || employeeId) && <><label className="flex gap-2 items-center"><BrandedCheckbox id="staff-visitor-notifications" checked={activeForm.roles.includes("Visitor Notifications")} onCheckedChange={checked => setForm({ ...activeForm, roles: checked ? [...activeForm.roles, "Visitor Notifications"] : activeForm.roles.filter(role => role !== "Visitor Notifications") })} />Receive site visitor notifications</label>
        </>}
        {employeeId && <CertificationsSection employeeId={employeeId} variant="inline" showVendorVerify={canVerify} testIdPrefix="staff-certifications" />}
        <div className="staff-profile-editor-actions"><button ref={saveButton} id="staff-profile-save" data-askv-saves="true" data-guidance-id="save" className="vendor-mini-card-button" type="submit" disabled={busy || !canonical}>{busy ? "Saving…" : employeeId ? "Save Changes" : "Create Staff Profile"}</button><button id="staff-profile-cancel" className="vendor-mini-card-button" type="button" disabled={busy} onClick={() => close(false)}>Cancel</button></div>
      </form>
      {employeeId && <div data-guidance-scope={guidanceScope} className="mt-4"><div className="flex items-center justify-between mb-3"><strong>Enrollment</strong><StaffEnrollmentControl vendorId={vendorId} personKey={`person:${employeeId}`} name={`${activeForm.firstName} ${activeForm.lastName}`} email={activeForm.email} /></div><EmployeePortalLoginFields employeeId={employeeId} defaultEmail={activeForm.email} vendorRole={activeForm.vendorRole} variant="inline" showDisableLogin testIdPrefix="staff-login" onSaved={invalidate} /></div>}
    </VendorEditFlyout>
  </Dialog>;
}
