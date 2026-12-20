import StaffingSelect from './StaffingSelect';
import AuthedImage from '@/components/AuthedImage';
import React,{useEffect,useRef,useState} from 'react';
import {Alert,Image,Modal,Pressable,ScrollView,StyleSheet,Switch,Text,TextInput,View} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import {useQueryClient} from '@tanstack/react-query';
import {useGetVendor,getGetVendorQueryKey} from '@workspace/api-client-react';
import {useAuth} from '@/hooks/use-auth';
import {apiFetch} from '@/lib/api';
import {useAskVSection,type AskVSurfaceControl} from '@/lib/askv-page-surface';
import {staffAuthorizationSites} from '../../../vndrly/src/lib/warwick-gate-label';
import {companyRoleOptions,currentRoleLabel,type CompanyStaffRoleCatalog} from './StaffingRoleRules';
import {siteSecurityRoleLabel,STAFF_TYPES,staffTypeFor,staffRolesFor,defaultStaffAccess,legacyStaffAccess,staffPrimaryRole,accessForStaffRoles,type StaffType,type EmployeeOperationalRole} from './StaffingProfileRules';
import StaffingEnrollment from './StaffingEnrollment';
import StaffingLogin from './StaffingLogin';
import StaffingCertifications from './StaffingCertifications';
import StaffingProfileFiles,{StaffingPhoto,type EmploymentDocument} from './StaffingProfileFiles';
const stripPhone=(value:string)=>value.replace(/\D/g,'');
const loadStaffRoleCatalog=(vendorId:number)=>apiFetch<CompanyStaffRoleCatalog>(`/api/vendors/${vendorId}/staff-roles`);
function useToast(){return {toast:({title}:{title:string})=>Alert.alert(title)}}
export type StaffProfilePerson = {
  id: number; vendorId?: number; userId?: number | null; accountUserId?: number; isCompanyAdmin?: boolean; firstName: string; lastName: string; email: string;
  phone?: string | null; jobTitle?: string | null; vendorRole?: string | null;
  roles?: string[] | null; photoUrl?: string | null; pecCertification?: boolean; pecExpirationDate?: string | null;
};
type Access = { isAdmin: boolean; operationalRoles: EmployeeOperationalRole[]; siteLocationIds: number[] };
export type SavedStaffProfile = { id: number; vendorId: number; firstName: string; lastName: string; userId?: number | null; access: Access };
type Form = { firstName: string; lastName: string; email: string; phone: string; jobTitle: string; photoUrl: string | null; roles: string[]; vendorRole: string; staffType: StaffType; duties: string[] };

const jsonRequest=async(url:string,method='GET',body?:unknown)=>apiFetch<any>(url,{method,...(body===undefined?{}:{body:JSON.stringify(body)})});

export default function StaffProfileDialog({ open, onOpenChange, vendorId, person, defaultSiteId, defaultType = "Office Staff", defaultRole, operationCategories, canVerify = false, onSaved, nextSteps }: {
  open: boolean; onOpenChange: (open: boolean) => void; vendorId: number; person?: StaffProfilePerson | null; defaultSiteId?: number; defaultType?: StaffType; defaultRole?: string; operationCategories?: readonly string[]; canVerify?: boolean;
  onSaved?: (profile: SavedStaffProfile) => void;
  nextSteps?: { siteName: string; onReturn: () => void };
}) {
  const cache = useQueryClient(), { toast } = useToast();
  function readEmployeeCache<T>(key:string):T|undefined {const [kind,id]=key.split(':');return cache.getQueryData<T>([kind==='staff-roles'?'staff-role-catalog':'vendor-people-access',Number(id)]);}
  const auth=useAuth(),authLoading=auth.isLoading; const user=auth.user?{...auth.user,userId:auth.user.id,activeMembershipId:auth.activeMembershipId}:null;
  const actorKey = !authLoading && user && !(user as typeof user & {offlineOnly?:boolean}).offlineOnly && !auth.requiresContextChoice ? JSON.stringify({userId:user.userId,role:user.role,vendorId:user.vendorId,partnerId:user.partnerId,vendorPeopleId:user.vendorPeopleId,vendorRole:user.vendorRole,activeMembershipId:user.activeMembershipId,iat:(user as any).iat,membership:auth.availableMemberships?.find(membership=>membership.id===user.activeMembershipId)}) : null;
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
  const saveLock = useRef(false), profileSession = useRef("");
  const saveContext = JSON.stringify({open,actorKey,vendorId,personId:person?.id,account:person?.accountUserId,form,access,catalog});
  const currentSaveContext = useRef(saveContext);
  currentSaveContext.current = saveContext;
  useEffect(() => () => { currentSaveContext.current = "closed"; }, []);
  const baseline = useRef(""), originalAccess = useRef<Access | null>(null);
  const depositState = { depositHolder, depositRouting, depositAccount, depositType, depositLast4 };
  const dirty = !!form && (baseline.current !== JSON.stringify({ form, access }) || payBaseline.current !== JSON.stringify({ payBasis, payRate, withholding, documents, ...depositState }));

  const invalidate = () => { void cache.invalidateQueries({queryKey:["account-next-steps"]}); void cache.invalidateQueries({ predicate: q => /field-employees|vendor-contacts|contacts|people-access|org-members|staff-enrollments/.test(JSON.stringify(q.queryKey)) }); };
  const close = (value: boolean) => { if (!value && busy) return false; if(!value&&dirty){Alert.alert('Discard unsaved employee profile changes?','',[{text:'Cancel',style:'cancel'},{text:'Discard',style:'destructive',onPress:()=>onOpenChange(false)}]);return false;} onOpenChange(value); return true; };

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
        const unresolved = operationScope ? JSON.parse(await AsyncStorage.getItem(operationScope) || "null") : null;
        if (unresolved?.userId === user?.userId && unresolved.vendorId === vendorId && unresolved.targetPersonId === (person?.id || null) && unresolved.accountUserId === (person?.accountUserId ?? null) && unresolved.form && unresolved.body?.access) {
          nextForm = unresolved.form;
          nextAccess = {...unresolved.body.access,isAdmin:unresolved.isAdmin};
        }
        if (!live) return;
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
    if (!open || !actorKey || !operationScope || !canonical || !form || !access || busy || saveLock.current || !validProfile()) return {ok:false,message:"Employee profile is unavailable, busy or invalid."};
    const expectedContext = currentSaveContext.current;
    const assertCurrent = () => { if (currentSaveContext.current !== expectedContext) throw new Error("Employee dialog, actor or membership changed during save. Completion is unverified"); };
    saveLock.current = true; setBusy(true); setError("");
    try {
      const profile = profileForSave()!;
      const desired = {profile,access:{operationalRoles:access.operationalRoles,siteLocationIds:access.siteLocationIds}};
      let pending = JSON.parse(await AsyncStorage.getItem(operationScope) || "null");
      const clearPending = async () => { const current=JSON.parse(await AsyncStorage.getItem(operationScope)||"null"); if(current?.body?.operationId===pending.body.operationId)await AsyncStorage.removeItem(operationScope); };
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
        if (await AsyncStorage.getItem(operationScope)) throw new Error("Another employee save is unresolved. Recover its original operation before starting another save");
        pending = {userId:user!.userId,vendorId,targetPersonId:person?.id||null,accountUserId:person?.accountUserId??null,actorKey,form:structuredClone(form),draft:JSON.stringify(desired),actor:canonical.actor,isAdmin:access.isAdmin,body:{operationId:Crypto.randomUUID(),profileId:id,expectedFingerprint:snapshot.fingerprint,...desired}};
        // Preserve the original operation across tabs and login refreshes; storage never authorizes a replay.
        await AsyncStorage.setItem(operationScope,JSON.stringify(pending));
      }
      if (receipt?.status !== "committed") {
        const live = await readCanonical(pending.body.profileId); assertCurrent();
        if (pending.actorKey !== actorKey || JSON.stringify(live.actor) !== JSON.stringify(pending.actor)) throw new Error("The earlier employee save belongs to a changed authorization context. Its original operation is retained; no new save was submitted");
        const durable=JSON.parse(await AsyncStorage.getItem(operationScope)||"null");
        if(durable?.body?.operationId!==pending.body.operationId)throw new Error("The durable employee operation changed. Review its current outcome before retrying");
        try { await jsonRequest(actionPath,"POST",pending.body); }
        catch (cause) {
          receipt = await jsonRequest(`${actionPath}?operationId=${pending.body.operationId}`);
          assertCurrent();
          if (receipt?.status !== "committed") {
            if ((cause as {status?:number}).status === 409 && (cause as Error).message === "staff_profile.stale_review_read_again") {
              const refreshed = await readCanonical(pending.body.profileId); assertCurrent();
              // The API rejected this exact fingerprint before committing. Refresh requires a new explicit review.
              setCanonical(refreshed); await clearPending();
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
      await clearPending(); setCanonical(current);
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
  const additionalRoles=form?[...new Set([...form.duties,...form.roles.filter(role=>![...STAFF_TYPES,'Field Worker','Visitor Notifications','Administrative Team','office','field','field_employee','foreman','gatekeeper','gate_supervisor','driver','dispatch',...catalogLabels].includes(role))])].filter(role=>role!==form.jobTitle):[];
  const roleOptions=companyRoles.filter(role=>person||employeeId||role.area===(defaultType==='Gatekeeper'?'gate':defaultType==='Driver'?'fleet':defaultType==='Field Employee'?'field':'office'));
  const [roleMenu,setRoleMenu]=useState(false),[additionalMenu,setAdditionalMenu]=useState(false),[basisMenu,setBasisMenu]=useState(false),[depositMenu,setDepositMenu]=useState(false);
  useAskVSection(()=>{
    if(!open||!actorKey||!form||!access)return null;
    const unavailable=busy||!canonical||saveLock.current;
    const controls:AskVSurfaceControl[]=(['firstName','lastName','email','phone'] as const).map(field=>({id:'staff-'+field,label:field,kind:'text',value:form[field],disabled:unavailable,run:value=>{if(unavailable)return 'Staff form is unavailable.';if(value!==undefined)setForm({...form,[field]:value});return true;}}));
    controls.push({id:'staff-assigned-role',label:'Assigned role',kind:'choice',value:form.jobTitle,options:roleOptions.map(role=>role.label),disabled:unavailable,run:value=>{if(value)changeRole(value);return true;}});
    controls.push({id:'staff-add-role',label:'Additional assigned roles',kind:'choice',options:companyRoles.filter(role=>role.label!==form.jobTitle&&role.label!=='Team Member'&&!additionalRoles.includes(role.label)).map(role=>role.label),disabled:unavailable,run:value=>{if(value)toggleDuty(value);return true;}});
    controls.push({id:'staff-visitor-notifications',label:'Receive site visitor notifications',kind:'toggle',value:form.roles.includes('Visitor Notifications')?'on':'off',disabled:unavailable,run:value=>{setForm({...form,roles:value==='on'?[...new Set([...form.roles,'Visitor Notifications'])]:form.roles.filter(role=>role!=='Visitor Notifications')});return true;}});
    for(const [index,role]of additionalRoles.entries())controls.push({id:'staff-remove-role-'+index,label:'Remove role '+role,kind:'button',disabled:unavailable,run:()=>{form.duties.includes(role)?toggleDuty(role):setForm({...form,roles:form.roles.filter(value=>value!==role)});return true;}});
    for(const site of sites)controls.push({id:'employee-site-'+site.id,label:'Authorize '+site.name,kind:'toggle',value:access.isAdmin||access.siteLocationIds.includes(site.id)?'on':'off',disabled:unavailable||access.isAdmin,run:value=>{setAccess({...access,siteLocationIds:value==='on'?[...new Set([...access.siteLocationIds,site.id])]:access.siteLocationIds.filter(id=>id!==site.id)});return true;}});
    controls.push({id:'save-staff-profile',label:'Save staff profile and site access',kind:'button',saves:true,disabled:unavailable||!validProfile(),review:{key:JSON.stringify({actorKey,canonicalActor:canonical?.actor,fingerprint:canonical?.fingerprint,vendorId,person:person?.id,account:person?.accountUserId,employeeId,form,access,catalog}),summary:JSON.stringify({actor:canonical?.actor,companyId:vendorId,accountUserId:person?.accountUserId,operation:employeeId?'update':'create',vendorRole:employeeId?'preserve existing':form.staffType==='Office Staff'?'office':form.staffType==='Gatekeeper'?'gatekeeper':'field',employeeId:employeeId??'new',...profileForSave(),assignedRole:form.jobTitle,access})},run:async()=>{const result=await saveProfile(true);return result.message;}});
    controls.push({id:'staff-profile-cancel',label:'Cancel',kind:'button',disabled:busy,run:()=>{close(false);return true;}});
    return {id:'staff-profile',title:'Staff profile',lines:[error||'Unsaved staff profile'],controls};
  });
  const seedRole = defaultRole ?? (defaultType === "Field Employee" ? "Field Worker" : defaultType);
  const activeForm: Form = form ?? { firstName: person?.firstName ?? "", lastName: person?.lastName ?? "", email: person?.email ?? "", phone: person?.phone ?? "", jobTitle: person?.jobTitle || seedRole, photoUrl: person?.photoUrl ?? null, roles: person?.roles ?? (defaultRole === "Team Member" ? ["Administrative Team"] : []), vendorRole: person?.vendorRole ?? (defaultType === "Office Staff" ? "office" : defaultType === "Gatekeeper" ? "gatekeeper" : "field"), staffType: person ? staffTypeFor(person) : defaultType, duties: [] };
  const activeAccess: Access = access ?? { isAdmin: !!person?.isCompanyAdmin || person?.vendorRole === "admin", operationalRoles: person ? legacyStaffAccess(person.vendorRole) : defaultStaffAccess(activeForm.staffType), siteLocationIds: defaultSiteId ? [defaultSiteId] : [] };
  const field=(label:string,value:string,change:(value:string)=>void,options:Partial<React.ComponentProps<typeof TextInput>>={})=><View style={styles.field}><Text style={styles.text}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={change} style={styles.input} {...options}/></View>;
  const button=(label:string,run:()=>void,disabled=false)=><Pressable accessibilityRole="button" disabled={disabled} style={[styles.button,disabled&&{opacity:0.5}]} onPress={run}><Text style={styles.buttonText}>{label}</Text></Pressable>;
  const title=person||employeeId?'Employee Profile':`Add ${form?.jobTitle||defaultRole||defaultType}`;
  return <Modal transparent visible={open} onRequestClose={()=>close(false)}><View style={styles.overlay}><View style={styles.dialog}><View style={styles.heading}>{(vendor?.logoSquareUrl||vendor?.logoUrl)&&<AuthedImage uri={vendor.logoSquareUrl||vendor.logoUrl||undefined} accessibilityLabel={`${vendor?.name??'Company'} logo`} style={{width:40,height:40}}/>}<Text style={styles.title}>{title}</Text>{button('×',()=>close(false),busy)}</View><ScrollView contentContainerStyle={{gap:12}}>
    {!!error&&<Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {<>
      {(person||employeeId)&&<View><Text style={styles.text}>Employee photo</Text><StaffingPhoto value={activeForm.photoUrl} onChange={photoUrl=>setForm({...activeForm,photoUrl})}/></View>}
      <Text style={styles.text}>Assigned role</Text><StaffingSelect label="Assigned role" value={activeForm.jobTitle} options={[...(!companyRoles.some(role=>role.label===activeForm.jobTitle)?[{value:activeForm.jobTitle,label:siteSecurityRoleLabel(activeForm.jobTitle)}]:[]),...roleOptions.map(role=>({value:role.label,label:siteSecurityRoleLabel(role.label),group:role.group}))]} onChange={changeRole}/>
      {activeAccess.isAdmin&&<Text style={styles.text}>Company administrator. Existing administrative access is retained.</Text>}
      {(person||employeeId)&&<View><Text style={styles.text}>Additional assigned roles</Text><StaffingSelect label="Add assigned role" value="" options={[{value:'',label:'+ Add role…'},...companyRoles.filter(role=>role.label!==activeForm.jobTitle&&role.label!=='Team Member'&&!additionalRoles.includes(role.label)).map(role=>({value:role.label,label:siteSecurityRoleLabel(role.label),group:role.group}))]} onChange={value=>{if(value)toggleDuty(value);}}/><View style={styles.actions}>{additionalRoles.map(role=><View key={role} style={styles.actions}><Text style={styles.text}>{siteSecurityRoleLabel(role)}</Text>{button('×',()=>activeForm.duties.includes(role)?toggleDuty(role):setForm({...activeForm,roles:activeForm.roles.filter(value=>value!==role)}))}</View>)}</View></View>}
      {(person||employeeId||defaultSiteId)&&<View><Text style={styles.sectionTitle}>Site access</Text>{activeAccess.isAdmin?<Text style={styles.text}>All authorized sites</Text>:!sites.length?<Text style={styles.text}>No authorized sites are available.</Text>:sites.map(site=><View key={site.id} style={styles.actions}><Switch disabled={activeAccess.isAdmin} value={activeAccess.isAdmin||activeAccess.siteLocationIds.includes(site.id)} onValueChange={checked=>setAccess({...activeAccess,siteLocationIds:checked?[...activeAccess.siteLocationIds,site.id].sort((a,b)=>a-b):activeAccess.siteLocationIds.filter(id=>id!==site.id)})}/><Text style={styles.text}>{site.name}</Text></View>)}</View>}
      <View style={styles.actions}>{field('First name',activeForm.firstName,firstName=>setForm({...activeForm,firstName}),{maxLength:200})}{field('Last name',activeForm.lastName,lastName=>setForm({...activeForm,lastName}),{maxLength:200})}</View>
      {field('Email',activeForm.email,email=>setForm({...activeForm,email}),{keyboardType:'email-address',autoCapitalize:'none'})}{field('Phone',activeForm.phone,phone=>setForm({...activeForm,phone}),{keyboardType:'phone-pad'})}
      <Text style={styles.text}>Pay rate</Text><StaffingSelect label="Pay rate" value={payBasis} options={(['hourly','daily','monthly','yearly'] as const).map(value=>({value,label:({hourly:'Hourly',daily:'Day',monthly:'Monthly',yearly:'Yearly'})[value]}))} onChange={value=>setPayBasis(value as typeof payBasis)}/>
      <View style={styles.actions}>{field('Amount',payRate,setPayRate,{keyboardType:'decimal-pad'})}{field('Withholding and other deductions',withholding,setWithholding,{keyboardType:'decimal-pad'})}</View>
      <View style={styles.section}><Text style={styles.sectionTitle}>Direct deposit</Text><Text style={styles.text}>The bank account this employee's net pay is deposited to. Leave the account number blank to keep the saved account. Saving this does not send a deposit.</Text><View style={styles.actions}>{field('Name on the account',depositHolder,setDepositHolder,{maxLength:22})}<View><Text style={styles.text}>Account type</Text><StaffingSelect label="Account type" value={depositType} options={[{value:'checking',label:'Checking'},{value:'savings',label:'Savings'}]} onChange={value=>setDepositType(value as typeof depositType)}/></View></View><View style={styles.actions}>{field('Routing number',depositRouting,value=>setDepositRouting(value.replace(/\D/g,'').slice(0,9)),{keyboardType:'number-pad',maxLength:9})}{field('Account number',depositAccount,value=>setDepositAccount(value.replace(/\D/g,'').slice(0,17)),{keyboardType:'number-pad',maxLength:17,autoComplete:'off',placeholder:depositLast4?`Saved account ending ${depositLast4}`:''})}</View>{!!depositLast4&&button('Remove bank account',()=>{setDepositHolder('');setDepositRouting('');setDepositAccount('');setDepositLast4('');})}</View>
      <StaffingProfileFiles vendorId={vendorId} employeeId={employeeId} documents={documents} onChange={setDocuments}/>
      {!!payHistory.length&&<View><Text style={styles.sectionTitle}>Payroll history</Text><View style={styles.actions}>{['Period','Gross','Withholding','Net'].map(label=><Text key={label} style={styles.tableCell}>{label}</Text>)}</View>{payHistory.map(row=><View key={`${row.periodStart}:${row.periodEnd}`} style={styles.actions}>{[`${row.periodStart} – ${row.periodEnd}`,row.gross,row.withholding,row.net].map((value,index)=><Text key={index} style={styles.tableCell}>{value}</Text>)}</View>)}</View>}
      {(person||employeeId)&&<View style={styles.actions}><Switch value={activeForm.roles.includes('Visitor Notifications')} onValueChange={checked=>setForm({...activeForm,roles:checked?[...activeForm.roles,'Visitor Notifications']:activeForm.roles.filter(role=>role!=='Visitor Notifications')})}/><Text style={styles.text}>Receive site visitor notifications</Text></View>}
      {!!employeeId&&<StaffingCertifications employeeId={employeeId} showVendorVerify={canVerify}/>}
      <View style={styles.actions}>{button(busy?'Saving…':employeeId?'Save Changes':'Create Staff Profile',()=>{if(validProfile()&&/^.+@.+\..+$/.test(activeForm.email))void saveProfile();},busy||!canonical)}{button('Cancel',()=>close(false),busy)}</View>
      {!!employeeId&&<View><View style={styles.actions}><Text style={styles.sectionTitle}>Enrollment</Text><StaffingEnrollment vendorId={vendorId} personKey={`person:${employeeId}`} name={`${activeForm.firstName} ${activeForm.lastName}`} email={activeForm.email}/></View><StaffingLogin employeeId={employeeId} defaultEmail={activeForm.email} vendorRole={activeForm.vendorRole} onSaved={invalidate}/></View>}
    </>}
  </ScrollView></View></View></Modal>;
}
const styles=StyleSheet.create({overlay:{flex:1,padding:16,justifyContent:'center',backgroundColor:'#0009'},dialog:{maxHeight:'90%',backgroundColor:'#242426',borderRadius:14,borderWidth:2,borderColor:'#555',padding:12,gap:12},heading:{flexDirection:'row',alignItems:'center',gap:8},title:{flex:1,fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22,color:'#ececec'},text:{fontFamily:'Inter_400Regular',fontSize:12,color:'#ececec'},sectionTitle:{fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22,color:'#ececec'},section:{gap:12,paddingVertical:12},actions:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8},field:{flexGrow:1,minWidth:120,gap:6},input:{borderWidth:1,borderColor:'#555',borderRadius:6,padding:8,color:'#ececec',fontFamily:'Inter_400Regular',fontSize:12},button:{height:32,paddingHorizontal:8,minWidth:32,borderWidth:1,borderColor:'#555',borderRadius:6,alignItems:'center',justifyContent:'center'},buttonText:{fontFamily:'Inter_400Regular',fontSize:12,fontWeight:'400',color:'#ececec'},error:{fontFamily:'Inter_400Regular',fontSize:12,color:'#ef4444'},tableCell:{fontFamily:'Inter_400Regular',fontSize:12,color:'#ececec',minWidth:70,flex:1}});
