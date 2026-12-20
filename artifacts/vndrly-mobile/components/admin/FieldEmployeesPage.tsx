import React, { useEffect, useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useAdminQuery as useQuery } from "@/lib/admin-query";
import AskVPttButton from "@/components/AskVPttButton";
import DismissibleModal from "@/components/DismissibleModal";
import FinanceRoleAssignments from "@/components/FinanceRoleAssignments";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import SphereBackButton from "@/components/SphereBackButton";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { pageBack } from "@/lib/page-back";
import { pageSideInset } from "@/lib/screen-insets";
import { catalogStaffRoles, companyRoleOptions } from "../../../vndrly/src/lib/staff-role-catalog";
import type { CompanyStaffRoleCatalog } from "../../../vndrly/src/lib/staff-role-catalog";

type Person = {
  id: number; vendorId: number; vendorRole: string | null; jobTitle: string | null; firstName: string; lastName: string; email: string; phone: string | null;
  roles?: string[] | null; userId?: number | null; isActive?: boolean; preferredLanguage?: string | null; pecExpirationDate?: string | null;
};
type Access = { isAdmin: boolean; operationalRoles: string[]; siteLocationIds: number[] };
type RoleOption = { label: string; group: string; access: string[] };
const OPERATIONAL: RoleOption[] = [
  { label: "Gate Supervisor", group: "Gate Ops", access: ["gatekeeper", "gate_supervisor"] },
  { label: "Gatekeeper", group: "Gate Ops", access: ["gatekeeper"] },
  { label: "Field Worker", group: "Field Ops", access: ["field_employee"] },
  { label: "Foreman", group: "Field Ops", access: ["field_employee", "foreman"] },
  { label: "Driver", group: "Fleet Ops", access: ["field_employee"] },
  { label: "Dispatch", group: "Fleet Ops", access: ["office"] },
];
const GROUPS = [
  { category: "field", title: "Field Crew", entryRole: "Field Worker" },
  { category: "fleet", title: "Drivers", entryRole: "Driver" },
  { category: "gate", title: "Gatekeepers", entryRole: "Gatekeeper" },
] as const;

function categoriesOf(person: Person, operational: string[] = []) {
  const roles = new Set([person.vendorRole, ...(person.roles ?? []), ...operational]);
  const fleet = ["Driver", "driver", "Dispatch", "Dispatcher", "dispatch", "dispatcher"].some((role) => roles.has(role));
  const groups: string[] = [];
  if (roles.has("Field Worker") || (!fleet && ["field", "field_employee", "foreman", "both"].some((role) => roles.has(role)))) groups.push("field");
  if (fleet) groups.push("fleet");
  if (roles.has("gatekeeper") || roles.has("gate_supervisor")) groups.push("gate");
  return groups;
}

export default function FieldEmployeesPage() {
  const { user } = useAuth();
  const { primary } = useColors();
  const vendorId = user?.vendorId ?? 0;
  const adminMembership = user?.availableMemberships?.some((membership) => membership.id === user.activeMembershipId && membership.role === "admin");
  const canManage = user?.role === "admin" || (user?.role === "vendor" && !!adminMembership);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: "#3a3d42" }} contentContainerStyle={{ paddingHorizontal: pageSideInset(16), paddingTop: 12, paddingBottom: 28, gap: 12 }} keyboardShouldPersistTaps="handled">
      <View style={row}>
        <SphereBackButton size={40} onPress={() => pageBack()} />
        <Text accessibilityRole="header" style={title}>Employees</Text>
        <AskVPttButton logo testID="field-employees-askv" />
      </View>
      {vendorId ? <EmployeesBody vendorId={vendorId} primary={primary} canManage={canManage} /> : <Text style={muted}>Choose a vendor company to open this page.</Text>}
    </ScrollView>
  );
}

function EmployeesBody({ vendorId, primary, canManage }: { vendorId: number; primary: string; canManage: boolean }) {
  const cache = useQueryClient();
  const [status, setStatus] = useState<"all" | "active" | "inactive">("all");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [profile, setProfile] = useState<{ person: Person | null; type: string; role?: string } | null>(null);
  const [remove, setRemove] = useState<Person | null>(null);
  const operations = useQuery({ queryKey: ["company-operations", vendorId], queryFn: () => apiFetch<{ categories: string[] }>(`/api/company-operations?vendorId=${vendorId}`) });
  const field = useQuery({ queryKey: ["field-employees", vendorId], queryFn: () => apiFetch<Person[]>(`/api/field-employees?vendorId=${vendorId}&includeInactive=true`) });
  const office = useQuery({ queryKey: ["vendor-contacts", vendorId], queryFn: () => apiFetch<Person[]>(`/api/vendor-contacts?vendorId=${vendorId}`) });
  const access = useQuery({ queryKey: ["vendor-people-access", vendorId], queryFn: () => apiFetch<{ eligibleSites: { id: number; name: string }[]; people: { vendorPeopleId: number; isAdmin: boolean; operationalRoles: string[] }[] }>(`/api/vendors/${vendorId}/people-access`) });
  const roles = useQuery({ queryKey: ["staff-role-catalog", vendorId], queryFn: () => apiFetch<{ version: number; entries: { id: string; label: string; group: string }[]; canEdit: boolean }>(`/api/vendors/${vendorId}/staff-roles`) });
  const members = useQuery({ queryKey: ["org-members", vendorId], enabled: canManage, queryFn: () => apiFetch<{ members?: { userId: number; displayName: string; username: string; role: string }[]; items?: { userId: number; displayName: string; username: string; role: string }[] }>(`/api/orgs/vendor/${vendorId}/members`) });
  const contractors = useQuery({ queryKey: ["vendor-managed-subcontractors", vendorId], enabled: canManage, queryFn: () => apiFetch<{ items: { id: string; name: string; status: string; workers: { id: string; name: string; email: string; phone?: string | null; role: string | null; status: string; siteIds: number[] }[] }[]; sites: { id: number; name: string }[] }>(`/api/vendors/${vendorId}/managed-subcontractors`) });
  const hoursAccess = useQuery({ queryKey: ["managed-subcontractor-hours-access", vendorId], enabled: canManage, queryFn: () => apiFetch<{ items: { id: string; name: string }[] }>(`/api/vendors/${vendorId}/managed-subcontractors/hours-access`).catch(() => ({ items: [] })) });
  const people = useMemo(() => [...new Map([...(office.data ?? []), ...(field.data ?? [])].map((person) => [person.id, person])).values()], [office.data, field.data]);
  const accessById = useMemo(() => new Map((access.data?.people ?? []).map((row) => [row.vendorPeopleId, row])), [access.data]);
  const visible = people.filter((person) => status === "all" || (status === "active" ? person.isActive !== false : person.isActive === false));
  const officePeople = visible.filter((person) => {
    const grants = accessById.get(person.id);
    return grants?.isAdmin || (grants?.operationalRoles.length ? grants.operationalRoles.includes("office") : ["office", "both", "admin"].includes(person.vendorRole ?? "office"));
  }).filter((person) => !person.roles?.includes("Administrative Team"));
  const enabled = operations.data?.categories ?? ["field", "fleet", "gate"];
  const refreshPeople = () => cache.invalidateQueries({ predicate: (query) => /field-employees|vendor-contacts|people-access|org-members|staff-enrollments|managed-subcontractors/.test(JSON.stringify(query.queryKey)) });
  return (
    <>
      <Card title="Compliance Risk" icon="alert-triangle" primary={primary}>
        <Text style={body}>Credential health</Text>
        <Text style={muted}>Current, 90-day warning, and expired</Text>
        <Text style={muted}>Review role-required certifications</Text>
      </Card>
      <DefineRoles vendorId={vendorId} primary={primary} catalog={roles.data} operations={enabled} />
      <FinanceRoleAssignments />
      <Card title="Staffing" icon="user" primary={primary}>
        {canManage ? <Members vendorId={vendorId} primary={primary} members={members.data?.members ?? members.data?.items ?? []} onEdit={(member) => {
          const match = people.find((person) => person.email.toLowerCase() === member.username.toLowerCase());
          if (match) setProfile({ person: match, type: "Office Staff" });
        }} /> : null}
        <Group title="Staff Positions" count={officePeople.length} open={!!openGroups.staff} onToggle={() => setOpenGroups((value) => ({ ...value, staff: !value.staff }))} primary={primary} add="Add Office Staff" onAdd={() => setProfile({ person: null, type: "Office Staff" })}>
          {officePeople.map((person) => <PersonRow key={person.id} person={person} vendorId={vendorId} primary={primary} onOpen={() => setProfile({ person, type: "Office Staff" })} onRemove={() => setRemove(person)} />)}
          {officePeople.length === 0 ? <Text style={muted}>No office staff added yet</Text> : null}
        </Group>
        {GROUPS.filter((group) => enabled.includes(group.category)).map((group) => {
          const rows = visible.filter((person) => categoriesOf(person, accessById.get(person.id)?.operationalRoles).includes(group.category));
          return (
            <Group key={group.category} title={group.title} count={rows.length} open={!!openGroups[group.category]} onToggle={() => setOpenGroups((value) => ({ ...value, [group.category]: !value[group.category] }))} primary={primary} add={`Add ${group.entryRole}`} onAdd={() => setProfile({ person: null, type: group.category === "gate" ? "Gatekeeper" : group.category === "fleet" ? "Driver" : "Field Employee", role: group.entryRole })}>
              {rows.map((person) => <PersonRow key={person.id} person={person} vendorId={vendorId} primary={primary} onOpen={() => setProfile({ person, type: group.category === "gate" ? "Gatekeeper" : group.category === "fleet" ? "Driver" : "Field Employee" })} onRemove={() => setRemove(person)} source={office.data?.some((row) => row.id === person.id) ? "contact" : "employee"} />)}
              {rows.length === 0 ? <Text style={muted}>No {group.title.toLowerCase()} yet</Text> : null}
            </Group>
          );
        })}
        {canManage ? <Contractors vendorId={vendorId} primary={primary} data={contractors.data} /> : null}
      </Card>
      {canManage ? <Hours vendorId={vendorId} primary={primary} companies={hoursAccess.data?.items ?? []} /> : null}
      <Subscriptions primary={primary} />
      <Groups primary={primary} vendorId={vendorId} canManage={canManage} />
      <View style={{ gap: 8 }}>
        <Text style={muted}>Status</Text>
        <View style={actions}>
          {(["all", "active", "inactive"] as const).map((value) => <ProfileMiniCardButton key={value} borderColor={status === value ? primary : "#5b5b60"} onPress={() => setStatus(value)}>{value === "all" ? "All" : value === "active" ? "Active only" : "Inactive only"}</ProfileMiniCardButton>)}
        </View>
        {canManage ? <BulkLogins primary={primary} onDone={refreshPeople} /> : null}
      </View>
      <StaffProfile open={!!profile} person={profile?.person ?? null} defaultType={profile?.type ?? "Office Staff"} defaultRole={profile?.role} vendorId={vendorId} primary={primary} sites={access.data?.eligibleSites ?? []} catalog={roles.data} operations={enabled} onClose={() => setProfile(null)} onSaved={refreshPeople} />
      <ConfirmModal visible={!!remove} title="Remove this employee?" body={remove ? `${remove.firstName} ${remove.lastName} will be hidden from your portal. A VNDRLY Admin can restore them if this was a mistake.` : ""} confirm="Remove" primary={primary} onClose={() => setRemove(null)} onConfirm={async () => {
        if (!remove) return;
        const source = office.data?.some((row) => row.id === remove.id) ? "contact" : "employee";
        await apiFetch(source === "contact" ? `/api/vendors/${vendorId}/contacts/${remove.id}` : `/api/field-employees/${remove.id}`, { method: "DELETE" });
        setRemove(null);
        refreshPeople();
      }} />
    </>
  );
}

function DefineRoles({ vendorId, primary, catalog, operations }: { vendorId: number; primary: string; catalog?: { version: number; entries: { id: string; label: string; group: string }[]; canEdit: boolean }; operations: string[] }) {
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState("");
  const [label, setLabel] = useState("");
  const [group, setGroup] = useState("Office & Administration");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const entries = catalogStaffRoles(catalog as CompanyStaffRoleCatalog | undefined);
  const platform = OPERATIONAL.filter((role) => operations.includes(role.group === "Gate Ops" ? "gate" : role.group === "Fleet Ops" ? "fleet" : "field"));
  const save = async () => {
    if (!catalog || busy) return;
    const clean = label.trim();
    if (entries.some((role) => role.id !== selected && role.label.toLowerCase() === clean.toLowerCase())) { setError("That role already exists."); return; }
    const next = { id: selected || globalThis.crypto.randomUUID(), label: clean, group: group.trim() };
    setBusy(true); setError("");
    try {
      const saved = await apiFetch(`/api/vendors/${vendorId}/staff-roles`, { method: "PUT", body: JSON.stringify({ version: catalog.version, entries: selected ? entries.map((role) => role.id === selected ? next : role) : [...entries, next] }) });
      cache.setQueriesData({ queryKey: ["staff-role-catalog", vendorId] }, saved);
      setOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save staffing role"); }
    finally { setBusy(false); }
  };
  return (
    <Card title="Define Roles" icon="user" primary={primary}>
      {catalog?.canEdit ? <ProfileMiniCardButton borderColor={primary} onPress={() => { setSelected(""); setLabel(""); setGroup("Office & Administration"); setError(""); setOpen(true); }}>Add/Edit Roles</ProfileMiniCardButton> : null}
      <Text style={cardTitle}>Staff positions ({entries.length})</Text>
      {entries.map((role) => <ProfileMiniCardButton key={role.id} borderColor={primary} disabled={!catalog?.canEdit} onPress={() => { setSelected(role.id); setLabel(role.label); setGroup(role.group); setError(""); setOpen(true); }}>{role.label}</ProfileMiniCardButton>)}
      {platform.length ? <Text style={muted}>VNDRLY operational roles ({platform.length}): {platform.map((role) => role.label).join(" · ")}</Text> : null}
      <FormModal visible={open} title="Add/Edit Roles" onClose={() => { if (!busy) setOpen(false); }} primary={primary}>
        <Field label="Role name" value={label} onChangeText={setLabel} />
        <Field label="Group" value={group} onChangeText={setGroup} />
        {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
        <View style={actions}>
          <ProfileMiniCardButton borderColor={primary} disabled={busy || !label.trim()} onPress={() => void save()}>{busy ? "Saving…" : "Save Role"}</ProfileMiniCardButton>
          <ProfileMiniCardButton borderColor={primary} disabled={busy} onPress={() => setOpen(false)}>Cancel</ProfileMiniCardButton>
        </View>
      </FormModal>
    </Card>
  );
}

function Members({ vendorId, primary, members, onEdit }: { vendorId: number; primary: string; members: { userId: number; displayName: string; username: string; role: string }[]; onEdit: (member: { userId: number; displayName: string; username: string; role: string }) => void }) {
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("member");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setError("");
    try {
      await apiFetch(`/api/orgs/vendor/${vendorId}/members`, { method: "POST", body: JSON.stringify({ email: email.trim(), displayName: name.trim() || undefined, password: password || undefined, role }) });
      await cache.invalidateQueries({ queryKey: ["org-members", vendorId] });
      setOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to add member"); }
    finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 8 }}>
      <View style={serviceRow}><Text style={cardTitle}>Administrative Team ({members.filter((member) => ["admin", "member", "ap"].includes(member.role)).length})</Text><ProfileMiniCardButton borderColor={primary} onPress={() => { setEmail(""); setName(""); setPassword(""); setRole("member"); setError(""); setOpen(true); }}>Add member</ProfileMiniCardButton></View>
      {members.filter((member) => ["admin", "member", "ap"].includes(member.role)).map((member) => (
        <Pressable key={member.userId} onPress={() => onEdit(member)} style={serviceRow}><Text style={body}>{member.displayName}</Text><Text style={muted}>{member.role}</Text></Pressable>
      ))}
      <FormModal visible={open} title="Add member" onClose={() => setOpen(false)} primary={primary}>
        <Field label="Email" value={email} onChangeText={setEmail} />
        <Field label="Display name" value={name} onChangeText={setName} />
        <Field label="Password" value={password} onChangeText={setPassword} />
        <View style={actions}>{["admin", "member", "ap"].map((value) => <ProfileMiniCardButton key={value} borderColor={role === value ? primary : "#5b5b60"} onPress={() => setRole(value)}>{value}</ProfileMiniCardButton>)}</View>
        {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
        <ProfileMiniCardButton borderColor={primary} disabled={busy || !email.trim()} onPress={() => void save()}>{busy ? "Saving…" : "Add member"}</ProfileMiniCardButton>
      </FormModal>
    </View>
  );
}

function PersonRow({ person, vendorId, primary, onOpen, onRemove, source = "contact" }: { person: Person; vendorId: number; primary: string; onOpen: () => void; onRemove: () => void; source?: "contact" | "employee" }) {
  return (
    <View style={serviceRow}>
      <Pressable onPress={onOpen} style={{ flex: 1 }}><Text style={body}>{person.firstName} {person.lastName}</Text><Text style={muted}>{person.jobTitle || person.email}</Text></Pressable>
      <Enrollment vendorId={vendorId} personKey={`person:${person.id}`} name={`${person.firstName} ${person.lastName}`} email={person.email} primary={primary} />
      <ProfileMiniCardButton borderColor="#ef4444" onPress={onRemove} accessibilityLabel={`Remove ${person.firstName} ${person.lastName}`}>{source === "employee" ? "Remove" : "Remove"}</ProfileMiniCardButton>
    </View>
  );
}

function Enrollment({ vendorId, personKey, name, email, primary }: { vendorId: number; personKey: string; name: string; email: string; primary: string }) {
  const cache = useQueryClient();
  const query = useQuery({ queryKey: ["staff-enrollments", vendorId], queryFn: () => apiFetch<{ entries: Record<string, { state: string; email: string; expired: boolean; hasLogin: boolean; targetKey?: string }> }>(`/api/vendors/${vendorId}/staff-enrollments`) });
  const status = query.data?.entries?.[personKey];
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!status) return null;
  const label = status.state === "accepted" ? "ACCEPTED" : status.state === "revoked" ? "REVOKED" : status.state === "sent" && !status.expired ? "SENT" : "SEND";
  const send = async () => {
    setBusy(true); setError("");
    try {
      await apiFetch(`/api/vendors/${vendorId}/staff-enrollments/send`, { method: "POST", body: JSON.stringify({ key: status.targetKey || personKey, email: address.trim() }) });
      await cache.invalidateQueries({ queryKey: ["staff-enrollments", vendorId] });
      setOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to send enrollment"); }
    finally { setBusy(false); }
  };
  return (
    <>
      {label === "ACCEPTED" || label === "REVOKED" ? <Text style={muted}>{label}</Text> : <ProfileMiniCardButton borderColor={primary} onPress={() => { setAddress(status.email || email); setError(""); setOpen(true); }}>{label}</ProfileMiniCardButton>}
      <FormModal visible={open} title="Enrollment Invitation" onClose={() => setOpen(false)} primary={primary}>
        <Text style={body}>{`Send ${name} an enrollment invite to sign into VNDRLY.ai or use our VNDRLY app for the first time.`}</Text>
        <Field label={status.email ? "Verify email address" : "Email address"} value={address} onChangeText={setAddress} />
        <Text style={muted}>{status.hasLogin ? "Their existing password and company permissions are preserved." : "A random eight-character temporary password is included in the invitation."}</Text>
        {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
        <View style={actions}>
          <ProfileMiniCardButton borderColor={primary} disabled={busy || !address.includes("@")} onPress={() => void send()}>{busy ? "Sending…" : "Send"}</ProfileMiniCardButton>
          <ProfileMiniCardButton borderColor={primary} onPress={() => setOpen(false)}>Cancel</ProfileMiniCardButton>
        </View>
      </FormModal>
    </>
  );
}

function StaffProfile({ open, person, defaultType, defaultRole, vendorId, primary, sites, catalog, operations, onClose, onSaved }: { open: boolean; person: Person | null; defaultType: string; defaultRole?: string; vendorId: number; primary: string; sites: { id: number; name: string }[]; catalog?: { entries: { label: string; group: string }[] }; operations: string[]; onClose: () => void; onSaved: () => void }) {
  const options = companyRoleOptions(operations, catalog as CompanyStaffRoleCatalog | undefined);
  const area = defaultType === "Gatekeeper" ? "gate" : defaultType === "Driver" ? "fleet" : defaultType === "Field Employee" ? "field" : "office";
  const [form, setForm] = useState<{ firstName: string; lastName: string; email: string; phone: string; jobTitle: string; duties: string[]; sites: number[]; visitor: boolean; fingerprint: string; profileId: number | null; isAdmin: boolean } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    let live = true;
    setForm(null); setError("");
    void apiFetch<{ fingerprint: string; profile?: Person; access?: Access }>(`/api/vendors/${vendorId}/staff-profile-actions?profileId=${person?.id ?? "null"}`).then((snapshot) => {
      if (!live) return;
      const saved = person?.id ? snapshot.profile : null;
      const role = saved?.jobTitle || defaultRole || (defaultType === "Field Employee" ? "Field Worker" : defaultType);
      setForm({ firstName: saved?.firstName ?? "", lastName: saved?.lastName ?? "", email: saved?.email ?? "", phone: saved?.phone ?? "", jobTitle: role, duties: (saved?.roles ?? []).filter((value) => value !== role && value !== "Visitor Notifications"), sites: snapshot.access?.siteLocationIds ?? [], visitor: !!saved?.roles?.includes("Visitor Notifications"), fingerprint: snapshot.fingerprint, profileId: saved?.id ?? null, isAdmin: !!snapshot.access?.isAdmin });
    }).catch((cause) => { if (live) setError(cause instanceof Error ? cause.message : "Unable to load employee profile"); });
    return () => { live = false; };
  }, [open, person?.id, vendorId, defaultRole, defaultType]);
  const save = async () => {
    if (!form || busy) return;
    const chosen = options.find((role) => role.label === form.jobTitle);
    const access = [...new Set([...(chosen?.access ?? ["office"]), ...form.duties.flatMap((duty) => options.find((role) => role.label === duty)?.access ?? [])])];
    const roles = [...new Set([form.jobTitle, ...form.duties, ...(form.visitor ? ["Visitor Notifications"] : [])])];
    setBusy(true); setError("");
    try {
      const body = { operationId: globalThis.crypto.randomUUID(), profileId: form.profileId, expectedFingerprint: form.fingerprint, profile: { firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim(), phone: form.phone.replace(/\D/g, "") || null, jobTitle: form.jobTitle, photoUrl: null, roles }, access: { operationalRoles: access, siteLocationIds: form.sites } };
      await apiFetch(`/api/vendors/${vendorId}/staff-profile-actions`, { method: "POST", body: JSON.stringify(body) });
      onSaved();
      onClose();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save employee profile"); }
    finally { setBusy(false); }
  };
  return (
    <FormModal visible={open} title={person ? "Employee Profile" : `Add ${defaultRole ?? defaultType}`} onClose={onClose} primary={primary}>
      {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
      {!form ? <Text style={muted}>Loading employee profile…</Text> : (
        <View style={{ gap: 8 }}>
          <Text style={muted}>Assigned role</Text>
          <View style={actions}>{options.filter((role) => !!person || role.area === area).map((role) => <ProfileMiniCardButton key={role.label} borderColor={form.jobTitle === role.label ? primary : "#5b5b60"} onPress={() => setForm({ ...form, jobTitle: role.label, duties: form.duties.filter((duty) => duty !== role.label) })}>{role.label}</ProfileMiniCardButton>)}</View>
          {form.isAdmin ? <Text style={muted}>Company administrator. Existing administrative access is retained.</Text> : null}
          <Field label="First name" value={form.firstName} onChangeText={(firstName) => setForm({ ...form, firstName })} />
          <Field label="Last name" value={form.lastName} onChangeText={(lastName) => setForm({ ...form, lastName })} />
          <Field label="Email" value={form.email} onChangeText={(email) => setForm({ ...form, email })} />
          <Field label="Phone" value={form.phone} onChangeText={(phone) => setForm({ ...form, phone })} />
          {person ? <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: form.visitor }} onPress={() => setForm({ ...form, visitor: !form.visitor })} style={checkRow}><Feather name={form.visitor ? "check-square" : "square"} size={18} color={primary} /><Text style={body}>Receive site visitor notifications</Text></Pressable> : null}
          {(person || sites.length > 0) ? sites.map((site) => <Pressable key={site.id} accessibilityRole="checkbox" accessibilityState={{ checked: form.sites.includes(site.id) }} onPress={() => setForm({ ...form, sites: form.sites.includes(site.id) ? form.sites.filter((id) => id !== site.id) : [...form.sites, site.id] })} style={checkRow}><Feather name={form.sites.includes(site.id) ? "check-square" : "square"} size={18} color={primary} /><Text style={body}>{site.name}</Text></Pressable>) : null}
          {form.profileId ? <PortalLogin employeeId={form.profileId} email={form.email} primary={primary} /> : null}
          {form.profileId ? <Certifications employeeId={form.profileId} primary={primary} /> : <Text style={muted}>Add the employee now. Complete their photo, qualifications, enrollment, and additional roles in the employee profile.</Text>}
          <View style={actions}>
            <ProfileMiniCardButton borderColor={primary} disabled={busy || !form.firstName.trim() || !form.lastName.trim()} onPress={() => void save()}>{busy ? "Saving…" : form.profileId ? "Save Changes" : "Create Staff Profile"}</ProfileMiniCardButton>
            <ProfileMiniCardButton borderColor={primary} disabled={busy} onPress={onClose}>Cancel</ProfileMiniCardButton>
          </View>
        </View>
      )}
    </FormModal>
  );
}

function PortalLogin({ employeeId, email, primary }: { employeeId: number; email: string; primary: string }) {
  const login = useQuery({ queryKey: ["field-employee-login", employeeId], queryFn: () => apiFetch<{ hasLogin?: boolean; email?: string | null; mustChangePassword?: boolean; preferredLanguage?: string | null }>(`/api/field-employees/${employeeId}/login`) });
  const [enabled, setEnabled] = useState(false);
  const [address, setAddress] = useState(email);
  const [password, setPassword] = useState("");
  const [language, setLanguage] = useState("browser");
  const [mustChange, setMustChange] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (login.data) { setEnabled(!!login.data.hasLogin); setAddress(login.data.email || email); setMustChange(!!login.data.mustChangePassword); setLanguage(login.data.preferredLanguage || "browser"); } }, [login.data, email]);
  const save = async () => {
    setError("");
    try {
      if (!enabled) { await apiFetch(`/api/field-employees/${employeeId}/login`, { method: "DELETE" }); return; }
      await apiFetch(`/api/field-employees/${employeeId}/login`, { method: "POST", body: JSON.stringify({ email: address.trim(), portalLoginEnabled: true, mustChangePassword: mustChange, ...(password ? { password } : {}), ...(language === "browser" ? {} : { preferredLanguage: language }) }) });
      setPassword("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save login"); }
  };
  return (
    <View style={[tile, { borderColor: primary }]}>
      <Text style={cardTitle}>Portal login</Text>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: enabled }} onPress={() => setEnabled((value) => !value)} style={checkRow}><Feather name={enabled ? "check-square" : "square"} size={18} color={primary} /><Text style={body}>Enable portal login</Text></Pressable>
      {enabled ? <>
        <Field label="Email" value={address} onChangeText={setAddress} />
        <Field label="Password" value={password} onChangeText={setPassword} />
        <View style={actions}>{["browser", "en", "es"].map((value) => <ProfileMiniCardButton key={value} borderColor={language === value ? primary : "#5b5b60"} onPress={() => setLanguage(value)}>{value}</ProfileMiniCardButton>)}</View>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: mustChange }} onPress={() => setMustChange((value) => !value)} style={checkRow}><Feather name={mustChange ? "check-square" : "square"} size={18} color={primary} /><Text style={body}>Require password change</Text></Pressable>
      </> : null}
      {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
      <ProfileMiniCardButton borderColor={primary} onPress={() => void save()}>Save login</ProfileMiniCardButton>
    </View>
  );
}

function Certifications({ employeeId, primary }: { employeeId: number; primary: string }) {
  const cache = useQueryClient();
  const query = useQuery({ queryKey: ["employee-certifications", employeeId], queryFn: () => apiFetch<{ id: number; name: string; expirationDate: string | null }[]>(`/api/field-employees/${employeeId}/certifications`) });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [expires, setExpires] = useState("");
  const [error, setError] = useState("");
  const save = async () => {
    setError("");
    try {
      await apiFetch(`/api/field-employees/${employeeId}/certifications`, { method: "POST", body: JSON.stringify({ name: name.trim(), certNumber: number.trim() || null, expirationDate: expires.trim() || null }) });
      await cache.invalidateQueries({ queryKey: ["employee-certifications", employeeId] });
      setOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save certification"); }
  };
  return (
    <View style={{ gap: 6 }}>
      <View style={serviceRow}><Text style={cardTitle}>Certifications</Text><ProfileMiniCardButton borderColor={primary} onPress={() => { setName(""); setNumber(""); setExpires(""); setError(""); setOpen(true); }}>Add certification</ProfileMiniCardButton></View>
      {(query.data ?? []).map((item) => <Text key={item.id} style={body}>{item.name}{item.expirationDate ? ` · ${item.expirationDate}` : ""}</Text>)}
      {(query.data ?? []).length === 0 ? <Text style={muted}>No certifications yet.</Text> : null}
      <FormModal visible={open} title="Add certification" onClose={() => setOpen(false)} primary={primary}>
        <Field label="Name" value={name} onChangeText={setName} />
        <Field label="Number" value={number} onChangeText={setNumber} />
        <Field label="Expiration" value={expires} onChangeText={setExpires} />
        {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
        <ProfileMiniCardButton borderColor={primary} disabled={!name.trim()} onPress={() => void save()}>Save certification</ProfileMiniCardButton>
      </FormModal>
    </View>
  );
}

function Contractors({ vendorId, primary, data }: { vendorId: number; primary: string; data?: { items: { id: string; name: string; status: string; workers: { id: string; name: string; email: string; phone?: string | null; role: string | null; status: string; siteIds: number[] }[] }[]; sites: { id: number; name: string }[] } }) {
  const cache = useQueryClient();
  const [companyOpen, setCompanyOpen] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [editor, setEditor] = useState<{ companyId: string; workerId?: string; name: string; email: string; role: string; siteIds: number[]; sendInvitation: boolean } | null>(null);
  const [remove, setRemove] = useState<{ companyId: string; workerId: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = () => cache.invalidateQueries({ queryKey: ["vendor-managed-subcontractors", vendorId] });
  const saveCompany = async () => {
    setBusy(true); setError("");
    try { await apiFetch(`/api/vendors/${vendorId}/managed-subcontractors`, { method: "POST", body: JSON.stringify({ name: companyName.trim() }) }); setCompanyOpen(false); refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save contractor"); }
    finally { setBusy(false); }
  };
  const saveWorker = async () => {
    if (!editor) return;
    setBusy(true); setError("");
    try {
      const path = `/api/vendors/${vendorId}/managed-subcontractors/${editor.companyId}/workers${editor.workerId ? `/${editor.workerId}` : ""}`;
      await apiFetch(path, { method: editor.workerId ? "PATCH" : "POST", body: JSON.stringify(editor.workerId ? { role: editor.role, siteIds: editor.siteIds } : { name: editor.name.trim(), ...(editor.email.trim() ? { email: editor.email.trim() } : {}), role: editor.role, siteIds: editor.siteIds, sendInvitation: editor.sendInvitation }) });
      setEditor(null); refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save contractor"); }
    finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 8 }}>
      <View style={serviceRow}><Text style={cardTitle}>Vendor Managed ({(data?.items ?? []).reduce((count, company) => count + company.workers.filter((worker) => worker.status === "active").length, 0)})</Text><ProfileMiniCardButton borderColor={primary} onPress={() => { setCompanyName(""); setError(""); setCompanyOpen(true); }}>Add Contractor</ProfileMiniCardButton></View>
      {(data?.items ?? []).map((company) => (
        <View key={company.id} style={{ gap: 6 }}>
          <View style={serviceRow}><Text style={body}>{company.name}</Text><ProfileMiniCardButton borderColor={primary} disabled={company.status !== "managed"} onPress={() => { setError(""); setEditor({ companyId: company.id, name: "", email: "", role: "gatekeeper", siteIds: [], sendInvitation: false }); }}>Add Contract Employee</ProfileMiniCardButton></View>
          {company.workers.filter((worker) => worker.status === "active").map((worker) => (
            <View key={worker.id} style={serviceRow}>
              <Pressable style={{ flex: 1 }} onPress={() => setEditor({ companyId: company.id, workerId: worker.id, name: worker.name, email: worker.email.endsWith("@unenrolled.invalid") ? "" : worker.email, role: worker.role ?? "gatekeeper", siteIds: [...worker.siteIds], sendInvitation: false })}><Text style={body}>{worker.name}</Text></Pressable>
              <Enrollment vendorId={vendorId} personKey={`worker:${worker.id}`} name={worker.name} email={worker.email} primary={primary} />
              <ProfileMiniCardButton borderColor="#ef4444" onPress={() => setRemove({ companyId: company.id, workerId: worker.id, name: worker.name })}>Remove</ProfileMiniCardButton>
            </View>
          ))}
        </View>
      ))}
      <FormModal visible={companyOpen} title="Add Contractor" onClose={() => setCompanyOpen(false)} primary={primary}>
        <Field label="Company name" value={companyName} onChangeText={setCompanyName} />
        {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
        <ProfileMiniCardButton borderColor={primary} disabled={busy || !companyName.trim()} onPress={() => void saveCompany()}>Add Contractor</ProfileMiniCardButton>
      </FormModal>
      <FormModal visible={!!editor} title={editor?.workerId ? "Contracted Employee Profile" : "Add Contract Employee"} onClose={() => setEditor(null)} primary={primary}>
        {editor ? <>
          <Text style={muted}>Assigned role</Text>
          <View style={actions}>{[["gatekeeper", "Gatekeeper"], ["gate_supervisor", "Gate Supervisor"]].map(([value, label]) => <ProfileMiniCardButton key={value} borderColor={editor.role === value ? primary : "#5b5b60"} onPress={() => setEditor({ ...editor, role: value })}>{label}</ProfileMiniCardButton>)}</View>
          <Field label="Employee name" value={editor.name} onChangeText={(name) => setEditor({ ...editor, name })} />
          {(data?.sites ?? []).map((site) => <Pressable key={site.id} accessibilityRole="checkbox" accessibilityState={{ checked: editor.siteIds.includes(site.id) }} onPress={() => setEditor({ ...editor, siteIds: editor.siteIds.includes(site.id) ? editor.siteIds.filter((id) => id !== site.id) : [...editor.siteIds, site.id] })} style={checkRow}><Feather name={editor.siteIds.includes(site.id) ? "check-square" : "square"} size={18} color={primary} /><Text style={body}>{site.name}</Text></Pressable>)}
          {!editor.workerId ? <Field label="Email (optional)" value={editor.email} onChangeText={(email) => setEditor({ ...editor, email })} /> : null}
          {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
          <ProfileMiniCardButton borderColor={primary} disabled={busy || !editor.siteIds.length || (!editor.workerId && !editor.name.trim())} onPress={() => void saveWorker()}>{busy ? "Saving…" : editor.workerId ? "Save Changes" : "Add Contract Employee"}</ProfileMiniCardButton>
        </> : null}
      </FormModal>
      <ConfirmModal visible={!!remove} title={remove ? `Remove ${remove.name}?` : "Remove"} body="This ends their staffing relationship with your company and revokes its gate access. Their historical records and login for other companies are retained." confirm="Remove" primary={primary} onClose={() => setRemove(null)} onConfirm={async () => { if (!remove) return; await apiFetch(`/api/vendors/${vendorId}/managed-subcontractors/${remove.companyId}/workers/${remove.workerId}`, { method: "PATCH", body: JSON.stringify({ status: "terminated" }) }); setRemove(null); refresh(); }} />
    </View>
  );
}

function Hours({ vendorId, primary, companies }: { vendorId: number; primary: string; companies: { id: string; name: string }[] }) {
  const [companyId, setCompanyId] = useState(companies[0]?.id ?? "");
  const range = useMemo(() => { const start = new Date(); start.setHours(0, 0, 0, 0); const end = new Date(start); end.setDate(end.getDate() + 1); return `start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`; }, []);
  const report = useQuery({ queryKey: ["managed-subcontractor-hours", vendorId, companyId, range], enabled: !!companyId, queryFn: () => apiFetch<{ totals: { scheduledMinutes: number; actualMinutes: number; approvedMinutes: number }; lines: { shiftId: string; workerName: string; siteName: string; scheduledMinutes: number; actualMinutes: number | null }[]; approved: boolean }>(`/api/vendors/${vendorId}/managed-subcontractors/${companyId}/hours?${range}`) });
  const hoursText = (minutes: number) => (minutes / 60).toFixed(1);
  return (
    <Card title="Subcontractor hours" icon="clock" primary={primary}>
      <Text style={muted}>Scheduled, accrued, and approved hours for outside payroll reporting.</Text>
      <View style={actions}>{companies.map((company) => <ProfileMiniCardButton key={company.id} borderColor={companyId === company.id ? primary : "#5b5b60"} onPress={() => setCompanyId(company.id)}>{company.name}</ProfileMiniCardButton>)}</View>
      {report.data ? <>
        <Text style={body}>Scheduled {hoursText(report.data.totals.scheduledMinutes)} hrs · Accrued {hoursText(report.data.totals.actualMinutes)} hrs · Approved {hoursText(report.data.totals.approvedMinutes)} hrs</Text>
        {report.data.lines.map((line) => <Text key={line.shiftId} style={body}>{line.workerName} · {line.siteName}</Text>)}
        <ProfileMiniCardButton borderColor={primary} disabled={report.data.approved} onPress={() => void apiFetch(`/api/vendors/${vendorId}/managed-subcontractors/${companyId}/hours/approve?${range}`, { method: "POST", body: "{}" })}>Approve hours</ProfileMiniCardButton>
        <ProfileMiniCardButton borderColor={primary} onPress={() => void apiFetch(`/api/vendors/${vendorId}/managed-subcontractors/${companyId}/hours/email?${range}`, { method: "POST", body: "{}" })}>Email Hours Report</ProfileMiniCardButton>
      </> : null}
    </Card>
  );
}

function Subscriptions({ primary }: { primary: string }) {
  const cache = useQueryClient();
  const query = useQuery({ queryKey: ["implementation-a", "subscriptions"], queryFn: () => apiFetch<{ canManage?: boolean; employees: { key: string; name: string; email?: string }[]; subscriptions: { id: string; name: string; employeeKey: string; employeeName: string; amountCents: number; currency: string; billingInterval: string; category: string; purpose: string; renewalDate: string | null; status: string; version: number }[] }>("/api/implementation-a/subscriptions").catch(() => ({ canManage: false, employees: [], subscriptions: [] })) });
  const [draft, setDraft] = useState<{ id?: string; version?: number; name: string; employeeKey: string; amount: string; currency: string; billingInterval: string; category: string; purpose: string; renewalDate: string; status: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!draft) return;
    if (!/^\d+(?:\.\d{1,2})?$/.test(draft.amount)) { setError("Enter the subscription cost using at most two decimal places."); return; }
    const [whole, fraction = ""] = draft.amount.split(".");
    const fields = { name: draft.name, employeeKey: draft.employeeKey, amountCents: Number(whole) * 100 + Number(fraction.padEnd(2, "0")), currency: draft.currency, billingInterval: draft.billingInterval, category: draft.category, purpose: draft.purpose, renewalDate: draft.renewalDate || null, status: draft.status };
    setBusy(true); setError("");
    try {
      await apiFetch(draft.id ? `/api/implementation-a/subscriptions/${draft.id}` : "/api/implementation-a/subscriptions", { method: draft.id ? "PUT" : "POST", body: JSON.stringify({ ...fields, ...(draft.id ? { expectedVersion: draft.version } : { operationId: globalThis.crypto.randomUUID() }) }) });
      setDraft(null);
      await cache.invalidateQueries({ queryKey: ["implementation-a", "subscriptions"] });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save the subscription."); }
    finally { setBusy(false); }
  };
  const rows = query.data?.subscriptions ?? [];
  return (
    <Card title="Subscriptions" icon="credit-card" primary={primary}>
      {query.data?.canManage ? <ProfileMiniCardButton borderColor={primary} onPress={() => { setError(""); setDraft({ name: "", employeeKey: "", amount: "", currency: "USD", billingInterval: "month", category: "", purpose: "", renewalDate: "", status: "active" }); }}>Add subscription</ProfileMiniCardButton> : null}
      {rows.map((row) => <Pressable key={row.id} onPress={() => setDraft({ ...row, amount: (row.amountCents / 100).toFixed(2), renewalDate: row.renewalDate ?? "" })}><Text style={body}>{row.name} · {row.employeeName}</Text></Pressable>)}
      {query.data && rows.length === 0 ? <Text style={muted}>No subscriptions yet.</Text> : null}
      {draft ? <View style={{ gap: 8 }}>
        <Field label="Subscription name" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} />
        <Field label="Assigned employee" value={draft.employeeKey} onChangeText={(employeeKey) => setDraft({ ...draft, employeeKey })} />
        {(query.data?.employees ?? []).map((person) => <ProfileMiniCardButton key={person.key} borderColor={draft.employeeKey === person.key ? primary : "#5b5b60"} onPress={() => setDraft({ ...draft, employeeKey: person.key })}>{person.name}</ProfileMiniCardButton>)}
        <Field label="Cost per billing period" value={draft.amount} onChangeText={(amount) => setDraft({ ...draft, amount })} />
        <View style={actions}>{["week", "month", "quarter", "year", "one_time"].map((value) => <ProfileMiniCardButton key={value} borderColor={draft.billingInterval === value ? primary : "#5b5b60"} onPress={() => setDraft({ ...draft, billingInterval: value })}>{value}</ProfileMiniCardButton>)}</View>
        <Field label="Currency" value={draft.currency} onChangeText={(currency) => setDraft({ ...draft, currency: currency.toUpperCase().slice(0, 3) })} />
        <Field label="Category" value={draft.category} onChangeText={(category) => setDraft({ ...draft, category })} />
        <Field label="Next renewal (optional)" value={draft.renewalDate} onChangeText={(renewalDate) => setDraft({ ...draft, renewalDate })} />
        <View style={actions}>{["active", "paused", "cancelled"].map((value) => <ProfileMiniCardButton key={value} borderColor={draft.status === value ? primary : "#5b5b60"} onPress={() => setDraft({ ...draft, status: value })}>{value}</ProfileMiniCardButton>)}</View>
        <Field label="Work purpose / notes" value={draft.purpose} onChangeText={(purpose) => setDraft({ ...draft, purpose })} multiline />
        {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
        <View style={actions}>
          <ProfileMiniCardButton borderColor={primary} disabled={busy} onPress={() => void save()}>{busy ? "Saving…" : "Save subscription"}</ProfileMiniCardButton>
          <ProfileMiniCardButton borderColor={primary} onPress={() => setDraft(null)}>Cancel</ProfileMiniCardButton>
        </View>
      </View> : null}
    </Card>
  );
}

function Groups({ primary, vendorId, canManage }: { primary: string; vendorId: number; canManage: boolean }) {
  const cache = useQueryClient();
  const crews = useQuery({ queryKey: ["work-hub-crews", vendorId], queryFn: () => apiFetch<{ id: string; name: string }[]>("/api/work-hub/crews") });
  const [name, setName] = useState("");
  const [editor, setEditor] = useState<{ id: string; name: string } | null>(null);
  const [crewName, setCrewName] = useState("");
  const [person, setPerson] = useState("");
  const [memberRole, setMemberRole] = useState("member");
  const [error, setError] = useState("");
  const members = useQuery({ queryKey: ["work-hub-crew-members", editor?.id], enabled: !!editor, queryFn: () => apiFetch<{ userId: number; displayName: string; mode: string }[]>(`/api/work-hub/crews/${editor?.id}/members`) });
  const owner = { type: "vendor", id: vendorId };
  const refresh = () => cache.invalidateQueries({ queryKey: ["work-hub-crews", vendorId] });
  return (
    <Card title="Manage Groups" icon="users" primary={primary}>
      <Field label="New group name" value={name} onChangeText={setName} />
      {canManage ? <ProfileMiniCardButton borderColor={primary} disabled={!name.trim()} onPress={() => { setError(""); void apiFetch("/api/work-hub/crews", { method: "POST", body: JSON.stringify({ owner, name: name.trim() }) }).then(() => { setName(""); refresh(); }).catch((cause) => setError(cause instanceof Error ? cause.message : "Unable to create group")); }}>Create Group</ProfileMiniCardButton> : null}
      {(crews.data ?? []).map((item) => <ProfileMiniCardButton key={item.id} borderColor={primary} onPress={() => { setEditor(item); setCrewName(item.name); setError(""); }}>{item.name}</ProfileMiniCardButton>)}
      {crews.data && crews.data.length === 0 ? <Text style={muted}>No groups have been created yet.</Text> : null}
      {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
      <FormModal visible={!!editor} title={editor ? `Edit ${editor.name}` : "Edit group"} onClose={() => setEditor(null)} primary={primary}>
        <Text style={muted}>Rename this group, manage member roles, archive it, or delete it.</Text>
        <Field label="Group name" value={crewName} onChangeText={setCrewName} />
        <ProfileMiniCardButton borderColor={primary} disabled={!crewName.trim() || !editor} onPress={() => { if (!editor) return; void apiFetch(`/api/work-hub/crews/${editor.id}`, { method: "PATCH", body: JSON.stringify({ name: crewName }) }).then(() => { setEditor({ ...editor, name: crewName }); refresh(); }); }}>Save group name</ProfileMiniCardButton>
        {(members.data ?? []).map((member) => (
          <View key={member.userId} style={serviceRow}>
            <Text style={body}>{member.displayName}</Text>
            <ProfileMiniCardButton borderColor={primary} onPress={() => { if (!editor) return; void apiFetch(`/api/work-hub/crews/${editor.id}/members`, { method: "POST", body: JSON.stringify({ userId: member.userId, mode: member.mode === "owner" ? "member" : "owner" }) }).then(() => cache.invalidateQueries({ queryKey: ["work-hub-crew-members", editor.id] })); }}>{member.mode}</ProfileMiniCardButton>
            <ProfileMiniCardButton borderColor="#ef4444" onPress={() => { if (!editor) return; void apiFetch(`/api/work-hub/crews/${editor.id}/members/${member.userId}`, { method: "DELETE" }).then(() => cache.invalidateQueries({ queryKey: ["work-hub-crew-members", editor.id] })); }}>Remove member</ProfileMiniCardButton>
          </View>
        ))}
        <Field label="Member user id" value={person} onChangeText={setPerson} />
        <View style={actions}>{["member", "owner"].map((value) => <ProfileMiniCardButton key={value} borderColor={memberRole === value ? primary : "#5b5b60"} onPress={() => setMemberRole(value)}>{value}</ProfileMiniCardButton>)}</View>
        <ProfileMiniCardButton borderColor={primary} disabled={!person || !editor} onPress={() => { if (!editor) return; void apiFetch(`/api/work-hub/crews/${editor.id}/members`, { method: "POST", body: JSON.stringify({ userId: Number(person), mode: memberRole }) }).then(() => cache.invalidateQueries({ queryKey: ["work-hub-crew-members", editor.id] })); }}>Add or update member</ProfileMiniCardButton>
        {canManage && editor ? <ProfileMiniCardButton borderColor={primary} onPress={() => void apiFetch(`/api/work-hub/crews/${editor.id}/archive`, { method: "POST", body: "{}" }).then(() => { setEditor(null); refresh(); })}>Archive group</ProfileMiniCardButton> : null}
        {canManage && editor ? <ProfileMiniCardButton borderColor="#ef4444" onPress={() => void apiFetch(`/api/work-hub/crews/${editor.id}`, { method: "DELETE" }).then(() => { setEditor(null); refresh(); })}>Delete group</ProfileMiniCardButton> : null}
      </FormModal>
    </Card>
  );
}

function BulkLogins({ primary, onDone }: { primary: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<{ employeeId: string; email: string; password: string; displayName: string; language: string }[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const choose = () => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,text/csv";
    input.onchange = () => { const file = input.files?.[0]; void file?.text().then((text) => { const matrix = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean).map((line) => line.split(",").map((cell) => cell.trim())); const header = matrix[0]?.map((cell) => cell.toLowerCase()) ?? []; const index = (name: string) => header.indexOf(name); setRows(matrix.slice(1).map((cells) => ({ employeeId: cells[index("employeeid")] ?? "", email: cells[index("email")] ?? "", password: cells[index("password")] ?? "", displayName: cells[index("displayname")] ?? "", language: cells[index("language")] ?? "" }))); }); };
    input.click();
  };
  const upload = async () => {
    setBusy(true); setError("");
    try {
      await apiFetch("/api/field-employees/bulk-login", { method: "POST", body: JSON.stringify({ rows: rows.map((row) => ({ employeeId: Number(row.employeeId), email: row.email, password: row.password, ...(row.displayName ? { displayName: row.displayName } : {}), ...(row.language ? { language: row.language.toLowerCase() } : {}) })) }) });
      setOpen(false); onDone();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Upload failed"); }
    finally { setBusy(false); }
  };
  return (
    <>
      <ProfileMiniCardButton borderColor={primary} onPress={() => { setRows([]); setError(""); setOpen(true); }}>Bulk Upload Logins</ProfileMiniCardButton>
      <FormModal visible={open} title="Bulk Upload Field Employee Logins" onClose={() => setOpen(false)} primary={primary}>
        <Text style={muted}>Upload a CSV with columns employeeId, email, password, and optional displayName and language. Each row creates or updates the field portal login for that employee.</Text>
        <ProfileMiniCardButton borderColor={primary} onPress={choose}>Choose CSV file</ProfileMiniCardButton>
        <Text style={body}>{rows.length} ready</Text>
        {error ? <Text accessibilityRole="alert" style={alert}>{error}</Text> : null}
        <ProfileMiniCardButton borderColor={primary} disabled={busy || rows.length === 0} onPress={() => void upload()}>{busy ? "Uploading..." : `Upload ${rows.length} rows`}</ProfileMiniCardButton>
      </FormModal>
    </>
  );
}

function Group({ title, count, open, onToggle, primary, add, onAdd, children }: { title: string; count: number; open: boolean; onToggle: () => void; primary: string; add: string; onAdd: () => void; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <View style={serviceRow}>
        <Pressable onPress={onToggle} style={{ flex: 1 }}><Text style={cardTitle}>{title} ({count})</Text></Pressable>
        <ProfileMiniCardButton borderColor={primary} onPress={onAdd}>{add}</ProfileMiniCardButton>
      </View>
      {open ? children : null}
    </View>
  );
}
function Card({ title, icon, primary, children }: { title: string; icon: React.ComponentProps<typeof Feather>["name"]; primary: string; children: React.ReactNode }) {
  return <View style={[card, { borderColor: primary }]}><View style={cardHead}><Feather name={icon} size={20} color={primary} /><Text accessibilityRole="header" style={cardTitle}>{title}</Text></View><View style={{ gap: 8, paddingHorizontal: 12, paddingBottom: 12 }}>{children}</View></View>;
}
function Field({ label, value, onChangeText, multiline }: { label: string; value: string; onChangeText: (value: string) => void; multiline?: boolean }) {
  return <View style={{ gap: 4 }}><Text style={muted}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} multiline={multiline} placeholderTextColor="#b3b3b3" style={[input, multiline && { minHeight: 72 }]} /></View>;
}
function FormModal({ visible, title, onClose, primary, children }: { visible: boolean; title: string; onClose: () => void; primary: string; children: React.ReactNode }) {
  return <DismissibleModal visible={visible} transparent animationType="fade" onRequestClose={onClose} dismissLabel="close"><View style={backdrop}><View style={[modal, { borderColor: primary }]}><Text accessibilityRole="header" style={cardTitle}>{title}</Text><ScrollView style={{ maxHeight: 480 }} contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">{children}</ScrollView></View></View></DismissibleModal>;
}
function ConfirmModal({ visible, title, body: message, confirm, onClose, onConfirm, primary }: { visible: boolean; title: string; body: string; confirm: string; onClose: () => void; onConfirm: () => Promise<void>; primary: string }) {
  const [busy, setBusy] = useState(false);
  return <FormModal visible={visible} title={title} onClose={onClose} primary={primary}><Text style={body}>{message}</Text><View style={actions}><ProfileMiniCardButton borderColor={primary} onPress={onClose}>Cancel</ProfileMiniCardButton><ProfileMiniCardButton borderColor="#ef4444" disabled={busy} onPress={() => { setBusy(true); void onConfirm().finally(() => setBusy(false)); }}>{busy ? "Working…" : confirm}</ProfileMiniCardButton></View></FormModal>;
}

const row = { flexDirection: "row" as const, alignItems: "center" as const, gap: 10 };
const actions = { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 8, alignItems: "center" as const };
const title = { flex: 1, color: "#ececec", fontSize: 24, lineHeight: 29, fontWeight: "700" as const };
const card = { backgroundColor: "#242426", borderWidth: 1, borderRadius: 14, padding: 0 };
const cardHead = { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, padding: 12 };
const cardTitle = { color: "#ececec", fontSize: 17, lineHeight: 22, fontWeight: "700" as const, flexShrink: 1 };
const body = { color: "#ececec", fontSize: 14, lineHeight: 20 };
const muted = { color: "#b3b3b3", fontSize: 12, lineHeight: 18 };
const alert = { color: "#fca5a5", fontSize: 13, lineHeight: 18 };
const tile = { backgroundColor: "#303034", borderWidth: 2, borderRadius: 12, padding: 12, gap: 8 };
const input = { minHeight: 40, borderWidth: 1, borderColor: "#5b5b60", borderRadius: 8, backgroundColor: "#303034", color: "#ececec", paddingHorizontal: 12, paddingVertical: 8 };
const checkRow = { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, minHeight: 36 };
const serviceRow = { flexDirection: "row" as const, justifyContent: "space-between" as const, gap: 8, alignItems: "center" as const };
const backdrop = { flex: 1, backgroundColor: "#00000088", justifyContent: "center" as const, padding: 16 };
const modal = { backgroundColor: "#242426", borderWidth: 1, borderRadius: 14, padding: 16, gap: 12, maxHeight: "86%" as const };
