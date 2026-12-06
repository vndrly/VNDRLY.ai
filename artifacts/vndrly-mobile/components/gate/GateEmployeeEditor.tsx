import { companyRoleOptions, currentRoleLabel, type CompanyStaffRoleCatalog } from "../../../vndrly/src/lib/staff-role-catalog";
import { staffAuthorizationSites } from "../../../vndrly/src/lib/warwick-gate-label";
import React, { useEffect, useState, useRef } from "react";
import { useGateCompany } from "@/hooks/use-gate-company";
import { Text, View, Switch } from "react-native";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useGateQuery } from "@/hooks/use-gate-query";
import { apiFetch } from "@/lib/api";
import { captureAuthScope, isAuthScopeCurrent } from "@/lib/auth";
import {
  toggleGateRole,
  type GatePerson,
  type GateAccess,
  type GatePeopleAccess,
} from "@/lib/gate-staff";
import {
  GateCard,
  GateError,
  GateLoading,
  GateRow,
  gateStyle,
  useGateCopy,
} from "@/components/gate/GateChrome";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { BrandedOnboardingField } from "@/components/OnboardingControls";
import { useColors } from "@/hooks/useColors";

import { readPendingStaffSave, writePendingStaffSave, clearPendingStaffSave, type PendingStaffSave } from "@/lib/staff-save-pending";
import * as Crypto from "expo-crypto";
import { useAskVSection, type AskVSurfaceControl } from "@/lib/askv-page-surface";
import EmployeeCertificationsPanel from "@/components/EmployeeCertificationsPanel";
import EmployeePortalLoginPanel from "@/components/EmployeePortalLoginPanel";
type StaffSnapshot = { ok?: boolean; profileId: number | null; vendorId: number; profile: (GatePerson & { photoUrl?: string | null }) | null; access: GateAccess | null; fingerprint: string; actor?: unknown };
export default function GateEmployeeEditor({ id, generalStaff = false }: { id?: string; generalStaff?: boolean }) {
  const [profileExpanded, setProfileExpanded] = useState(id === "new");
  const [dutiesExpanded, setDutiesExpanded] = useState(false);
  const [permissionsExpanded, setPermissionsExpanded] = useState(false);
  const savedAccess = useRef<GateAccess | null>(null);
  const [sitesExpanded, setSitesExpanded] = useState(false);
  const { primary } = useColors();
  const c = useGateCopy(),
    { user, activeMembershipId } = useAuth(),
    vendorId = useGateCompany(),
    cache = useQueryClient(),
    scope = useRef(captureAuthScope()),
    lock = useRef(false);
  const [savedId, setSavedId] = useState(
      id && id !== "new" ? Number(id) : null,
    ),
    [form, setForm] = useState<GatePerson | null>(
      id === "new"
        ? {
            id: 0,
            vendorId: vendorId ?? 0,
            firstName: "",
            lastName: "",
            email: "",
            vendorRole: generalStaff ? "office" : "gatekeeper",
            jobTitle: generalStaff ? "Office Staff" : "Gatekeeper",
          }
        : null,
    ),
    [access, setAccess] = useState<GateAccess | null>(
      id === "new"
        ? {
            vendorPeopleId: 0,
            isAdmin: false,
            operationalRoles: [generalStaff ? "office" : "gatekeeper"],
            siteAccessMode: "selected",
            siteLocationIds: [],
          }
        : null,
    ),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [uncertain] = useState(false);
  const permissions = useGateQuery<GatePeopleAccess>(
    "/api/vendors/" + vendorId + "/people-access",
    !!vendorId,
  );
  const dutyCatalog = useGateQuery<CompanyStaffRoleCatalog>(
    "/api/vendors/" + vendorId + "/staff-roles",
    !!vendorId && (generalStaff || dutiesExpanded),
  );
  const duties = dutyCatalog.data
    ? companyRoleOptions(generalStaff ? ["field", "fleet", "gate"] : ["gate"], dutyCatalog.data).filter(({ label }) =>
        label !== "Team Member" && label !== "Office Staff")
    : [];
  const profile = useGateQuery<StaffSnapshot>(
    "/api/vendors/" + vendorId + "/staff-profile-actions?profileId=" + (savedId ?? "null"),
    !!permissions.data,
  );
  const [baseline, setBaseline] = useState<StaffSnapshot | null>(null);
  const pendingOperation = useRef<PendingStaffSave | null>(null);
  const [pendingLoaded, setPendingLoaded] = useState(false);
  const [recoveryBlocked, setRecoveryBlocked] = useState(false);
  const pendingKey = "vndrly.staff-save." + user?.id + "." + vendorId + "." + (activeMembershipId ?? "none");
  useEffect(() => {
    if (!baseline) return;
    let live = true;
    setPendingLoaded(false);
    void readPendingStaffSave(pendingKey).then(pending => {
      if (!live) return;
      pendingOperation.current = pending;
      if (pending) {
        if (pending.actor !== JSON.stringify(baseline.actor)) { setRecoveryBlocked(true); setError("An unresolved staff save belongs to a changed account or membership. Its operation is retained; inspect the original profile before creating another."); }
        else {
          const restored = JSON.parse(pending.draft) as { form: GatePerson; access: GateAccess; id?: string };
          if (restored.id !== id) { setRecoveryBlocked(true); setError("An unresolved staff save must be recovered from its original staff editor before another save."); }
          else { setForm(restored.form); setAccess(restored.access); }
        }
      }
      setPendingLoaded(true);
    }).catch(() => { if (live) { setRecoveryBlocked(true); setError("The saved operation could not be read safely. No new staff save will be sent."); setPendingLoaded(true); } });
    return () => { live = false; };
  }, [pendingKey, !!baseline]);
  useEffect(() => {
    if (!profile.data || profile.data.vendorId !== vendorId || !profile.data.fingerprint) return;
    if (!baseline) setBaseline(profile.data);
    if (form || !permissions.data) return;
    const snapshot = profile.data;
    if (snapshot.vendorId === vendorId && snapshot.profileId === savedId &&
        snapshot.profile?.id === savedId && snapshot.profile.vendorId === vendorId && Array.isArray(snapshot.profile.roles) && snapshot.access) {
      const foundAccess = { ...snapshot.access, vendorPeopleId: savedId! };
      setForm(snapshot.profile);
      setAccess(foundAccess);
      savedAccess.current = foundAccess;
    } else setError(c("This employee is no longer available in this company.", "Este empleado ya no está disponible en esta empresa."));
  }, [permissions.data, profile.data]);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const context = useRef({ vendorId, id });
  context.current = { vendorId, id };
  const current = () => mounted.current && context.current.vendorId === vendorId && context.current.id === id && isAuthScopeCurrent(scope.current);
  const save = async (): Promise<string> => {
    if (
      lock.current ||
      !form ||
      !access ||
      !vendorId ||
      !isAuthScopeCurrent(scope.current) ||
      uncertain || !pendingLoaded || recoveryBlocked || !permissions.isSuccess || !!permissions.error || !current()
    )
      return "Staff profile save is unavailable. Nothing was saved.";
    if (
      !form.firstName.trim() ||
      !form.lastName.trim() ||
      !/^.+@.+\..+$/.test(form.email.trim())
    ) {
      setError(
        c(
          "Enter first name, last name and a valid email.",
          "Ingresa nombre, apellido y correo válido.",
        ),
      );
      return "Enter first name, last name and a valid email. Nothing was saved.";
    }
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    const draft = JSON.stringify({ form, access, vendorId, id });
    try {
      if (!baseline || baseline.vendorId !== vendorId) return "The canonical staff baseline is not available. Nothing was saved.";
      if (pendingOperation.current && pendingOperation.current.draft !== draft)
        return "An earlier staff save is unresolved. Restore the reviewed draft before retrying its original operation.";
      const payload = {
        firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim(),
        phone: form.phone?.trim() || null, jobTitle: form.jobTitle?.trim() || null,
        photoUrl: baseline.profile?.photoUrl ?? null, roles: form.roles ?? baseline.profile?.roles ?? [],
      };
      if (!pendingOperation.current) pendingOperation.current = { draft, actor: JSON.stringify(baseline.actor), body: JSON.stringify({
        operationId: Crypto.randomUUID(), profileId: savedId, expectedFingerprint: baseline.fingerprint,
        profile: payload, access: { operationalRoles: access.operationalRoles, siteLocationIds: access.siteLocationIds },
      }) };
      const operation = pendingOperation.current;
      await writePendingStaffSave(pendingKey, operation); // Durable identity before any request can commit.
      if (!current()) return "The staff screen or company changed; completion was not confirmed.";
      const original = JSON.parse(operation.body) as { operationId: string; profile: typeof payload };
      const receipt = await apiFetch<{ status: string; result?: { profileId: number }; current?: StaffSnapshot }>(
        "/api/vendors/" + vendorId + "/staff-profile-actions?operationId=" + original.operationId, undefined, scope.current);
      if (!current()) return "The staff screen or company changed; completion was not confirmed.";
      let resultId = receipt.status === "committed" ? receipt.result?.profileId : undefined;
      if (!resultId) {
        const result = await apiFetch<{ ok: boolean; status: string; profileId: number }>(
          "/api/vendors/" + vendorId + "/staff-profile-actions", { method: "POST", body: operation.body }, scope.current);
        if (!result.ok || result.status !== "committed" || !Number.isSafeInteger(result.profileId) || result.profileId <= 0)
          throw new Error("The atomic staff save did not return a committed profile ID.");
        resultId = result.profileId;
      }
      if (!current()) return "The staff screen or company changed; completion was not confirmed.";
      const snapshot = await apiFetch<StaffSnapshot>("/api/vendors/" + vendorId + "/staff-profile-actions?profileId=" + resultId, undefined, scope.current);
      if (!current()) return "The staff screen or company changed; completion was not confirmed.";
      const found = snapshot.vendorId === vendorId && snapshot.profileId === resultId && snapshot.profile?.id === resultId && snapshot.profile.vendorId === vendorId ? snapshot.profile : null;
      const foundAccess = snapshot.access;
      const sameSet = (a: unknown[], b: unknown[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
      if (!found || !foundAccess || found.firstName !== original.profile.firstName || found.lastName !== original.profile.lastName ||
          found.email !== original.profile.email || (found.photoUrl || null) !== original.profile.photoUrl || (found.phone || null) !== original.profile.phone || (found.jobTitle || null) !== original.profile.jobTitle ||
          !sameSet(found.roles ?? [], original.profile.roles) || foundAccess.isAdmin !== access.isAdmin ||
          !sameSet(foundAccess.operationalRoles, access.operationalRoles) || !sameSet(foundAccess.siteLocationIds, access.siteLocationIds))
        throw new Error("Saved profile and access readback did not match. Retry inspects the original operation.");
      await clearPendingStaffSave(pendingKey);
      setSavedId(resultId);
      setBaseline(snapshot);
      pendingOperation.current = null;
      await cache.invalidateQueries({ queryKey: ["gate-release"] });
      await cache.invalidateQueries({ queryKey: ["gate-staff"] });
      setMessage("Staff profile and site access saved and verified. No login or invitation was created.");
      return "Staff profile and site access saved and verified. No login or invitation was created.";
    } catch (e) {
      if (!current()) return "The staff screen or company changed; completion was not confirmed.";
      if ((e as { code?: string }).code === "staff_profile.stale_review_read_again") {
        await clearPendingStaffSave(pendingKey);
        pendingOperation.current = null;
        const fresh = await apiFetch<StaffSnapshot>("/api/vendors/" + vendorId + "/staff-profile-actions?profileId=" + (savedId ?? "null"), undefined, scope.current);
        if (current()) setBaseline(fresh);
        return "The canonical staff record changed. No changes were saved. Request a fresh exact review.";
      }
      const detail = "Save was not verified: " + (e instanceof Error ? e.message : String(e)) + ". Retry checks the same original operation; no new create is issued.";
      setError(detail);
      return detail;
    } finally {
      lock.current = false;
      if (current()) setBusy(false);
    }
  };
  const toggleDuty = (label: string, enabled: boolean) => {
    if (!form || busy || lock.current || !current()) return;
    const matches = (role: string) => currentRoleLabel(role, dutyCatalog.data) === label;
    setForm(currentForm => {
      if (!currentForm) return currentForm;
      const otherRoles = (currentForm.roles ?? []).filter(role => !matches(role));
      return { ...currentForm, roles: enabled ? [...otherRoles, label] : otherRoles };
    });
  };
  const valid = !!form?.firstName.trim() && !!form.lastName.trim() && /^.+@.+\..+$/.test(form.email.trim());
  const unavailable = busy || lock.current || uncertain || !pendingLoaded || recoveryBlocked || !permissions.isSuccess || !!permissions.error || !baseline || !pendingLoaded || recoveryBlocked || !current();
  useAskVSection(() => {
    if (!form || !access) return null;
    const controls: AskVSurfaceControl[] = (["firstName", "lastName", "email", "phone", "jobTitle"] as const).map(field => ({
      id: "staff-" + field, label: field, kind: "text", value: form[field] ?? "", disabled: unavailable,
      run: value => { if (unavailable || lock.current || !current()) return "Staff form is unavailable."; if (value !== undefined) setForm({ ...form, [field]: value }); return true; },
    }));
    for (const [key, label, expanded, change] of [
      ["profile", "Employee profile", profileExpanded, setProfileExpanded],
      ["responsibilities", "Responsibilities", dutiesExpanded, setDutiesExpanded],
      ["permissions", "Gate permissions", permissionsExpanded, setPermissionsExpanded],
      ["sites", "Site authorizations", sitesExpanded, setSitesExpanded],
    ] as const) controls.push({ id: "staff-show-" + key, label: "Show " + label, kind: "toggle", value: expanded ? "on" : "off", disabled: unavailable,
      run: value => { if (unavailable || lock.current || !current()) return "Staff form is unavailable."; change(value === "on"); return true; } });
    if (generalStaff && dutyCatalog.data) controls.push({ id: "staff-assigned-role", label: "Assigned role", kind: "choice", value: form.jobTitle ?? "", options: companyRoleOptions(["field", "fleet", "gate"], dutyCatalog.data).map(role => role.label), disabled: unavailable,
      run: value => { const role = companyRoleOptions(["field", "fleet", "gate"], dutyCatalog.data!).find(role => role.label === value); if (!role || unavailable || lock.current) return "Choose an available staff role."; setForm({ ...form, jobTitle: role.label, vendorRole: role.type === "Office Staff" ? "office" : role.type === "Gatekeeper" ? "gatekeeper" : "field", roles: [role.label] }); setAccess({ ...access, operationalRoles: role.access }); return true; } });
    for (const { label } of duties) controls.push({ id: "staff-duty-" + label, label: "Responsibility " + label, kind: "toggle", value: form.roles?.some(role => currentRoleLabel(role, dutyCatalog.data) === label) ? "on" : "off", disabled: unavailable,
      run: value => { if (unavailable || lock.current || !current()) return "Staff responsibilities are unavailable."; toggleDuty(label, value === "on"); return true; } });
    for (const role of ["gatekeeper", "gate_supervisor"] as const) controls.push({ id: "staff-access-" + role, label: role, kind: "toggle", value: access.operationalRoles.includes(role) ? "on" : "off", disabled: unavailable || access.isAdmin,
      run: value => { if (unavailable || lock.current || access.isAdmin || !current()) return "Staff access is unavailable."; setAccess({ ...access, operationalRoles: toggleGateRole(access.operationalRoles, role, value === "on") }); return true; } });
    for (const site of staffAuthorizationSites(vendorId ?? undefined, permissions.data?.eligibleSites ?? [])) controls.push({ id: "staff-site-" + site.id, label: "Authorize " + site.name, kind: "toggle", value: access.isAdmin || access.siteLocationIds.includes(site.id) ? "on" : "off", disabled: unavailable || access.isAdmin,
      run: value => { if (unavailable || lock.current || access.isAdmin || !current()) return "Site access is unavailable."; setAccess({ ...access, siteLocationIds: value === "on" ? [...new Set([...access.siteLocationIds, site.id])] : access.siteLocationIds.filter(id => id !== site.id) }); return true; } });
    controls.push({ id: "save-staff-profile", label: generalStaff ? "Save staff profile and site access" : "Save Gate staff profile and site access", kind: "button", saves: true, disabled: unavailable || !valid,
      review: { key: JSON.stringify({ id, savedId, vendorId, user, form, access, fingerprint: baseline?.fingerprint }), summary: `Review ${generalStaff ? "staff" : "Gate staff"} profile in company ${vendorId}: ${JSON.stringify({ form, access })}. No login or invitation will be created.` }, run: () => save() });
    return { id: "staff-profile", title: generalStaff ? "Staff profile" : "Gate staff profile", lines: [message || "Unsaved staff profile", error], controls };
  });
  const sites = staffAuthorizationSites(vendorId ?? undefined, permissions.data?.eligibleSites ?? []);
  return (
    <>
      <GateError
        message={
          error ||
          permissions.error?.message ||
          profile.error?.message
        }
        retry={() => {
          void permissions.refetch();
          void profile.refetch();
        }}
      />
      {!vendorId && (
        <GateRow
          label={c("Select company context", "Selecciona empresa")}
          onPress={() => router.push("/profile")}
        />
      )}
      {permissions.isLoading && <GateLoading />}
      {form && access && permissions.isSuccess && (
        <>
          <GateCard
            title={c("Employee profile", "Perfil del empleado")}
            expanded={profileExpanded}
            onHeaderPress={() => setProfileExpanded(open => !open)}
            icon="user"
          >
            {generalStaff && dutyCatalog.data && companyRoleOptions(["field", "fleet", "gate"], dutyCatalog.data).map(role => <GateRow key={role.label} label={role.label} detail={form.jobTitle === role.label ? "Assigned role" : undefined} onPress={() => { if (busy) return; setForm({ ...form, jobTitle: role.label, vendorRole: role.type === "Office Staff" ? "office" : role.type === "Gatekeeper" ? "gatekeeper" : "field", roles: [role.label] }); setAccess({ ...access, operationalRoles: role.access }); }} />)}
            {profileExpanded && (
              <>
                <BrandedOnboardingField
                  label={c("First name", "Nombre")}
                  editable={!busy}
                  value={form.firstName}
                  onChangeText={(v) => setForm({ ...form, firstName: v })}
                />
                <BrandedOnboardingField
                  label={c("Last name", "Apellido")}
                  editable={!busy}
                  value={form.lastName}
                  onChangeText={(v) => setForm({ ...form, lastName: v })}
                />
                <BrandedOnboardingField
                  label={c("Email", "Correo")}
                  editable={!busy}
                  value={form.email}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  onChangeText={(v) => setForm({ ...form, email: v })}
                />
                <BrandedOnboardingField
                  label={c("Phone", "Teléfono")}
                  editable={!busy}
                  value={form.phone ?? ""}
                  keyboardType="phone-pad"
                  onChangeText={(v) => setForm({ ...form, phone: v })}
                />
                <BrandedOnboardingField
                  label={c("Job title", "Puesto")}
                  editable={!busy}
                  value={form.jobTitle ?? ""}
                  onChangeText={(v) => setForm({ ...form, jobTitle: v })}
                />
              </>
            )}
          </GateCard>
          <GateCard
            title={c("Responsibilities", "Responsabilidades")}
            icon="briefcase"
            expanded={dutiesExpanded}
            onHeaderPress={() => setDutiesExpanded(open => !open)}
          >
            {dutiesExpanded && (
              <>
                <GateError message={dutyCatalog.error?.message} retry={() => void dutyCatalog.refetch()} />
                {dutyCatalog.isLoading && <GateLoading />}
                {duties.map(({ label }) => {
                  const matches = (role: string) => currentRoleLabel(role, dutyCatalog.data) === label;
                  return (
                    <View key={label} style={gateStyle.row}>
                      <Text style={[gateStyle.text, { flex: 1 }]}>{label}</Text>
                      <Switch
                        trackColor={{ false: "#6b7280", true: primary }}
                        accessibilityLabel={label}
                        disabled={busy}
                        value={form.roles?.some(matches) ?? false}
                        onValueChange={enabled => toggleDuty(label, enabled)}
                      />
                    </View>
                  );
                })}
              </>
            )}
          </GateCard>
          <GateCard
            title={c("Gate permissions", "Permisos de acceso")}
            expanded={permissionsExpanded}
            onHeaderPress={() => setPermissionsExpanded(open => !open)}
            icon="shield"
          >
            {permissionsExpanded && (["gatekeeper", "gate_supervisor"] as const).map((role) => (
              <View key={role} style={gateStyle.row}>
                <Text style={[gateStyle.text, { flex: 1 }]}>
                  {role === "gatekeeper"
                    ? c("Gatekeeper", "Guardia")
                    : c("Gate supervisor", "Supervisor de acceso")}
                </Text>
                <Switch
                  trackColor={{ false: "#6b7280", true: primary }}
                  accessibilityLabel={role}
                  disabled={busy || access.isAdmin}
                  value={access.operationalRoles.includes(role)}
                  onValueChange={(v) =>
                    setAccess({
                      ...access,
                      operationalRoles: toggleGateRole(
                        access.operationalRoles,
                        role,
                        v,
                      ),
                    })
                  }
                />
              </View>
            ))}
            {permissionsExpanded && access.isAdmin && (
              <Text style={gateStyle.muted}>
                {c(
                  "Company administrators retain all authorized company sites.",
                  "Los administradores conservan todos los sitios autorizados de la empresa.",
                )}
              </Text>
            )}
          </GateCard>
          <GateCard
            title={c("Site Authorizations", "Autorizaciones de sitios")}
            expanded={sitesExpanded}
            onHeaderPress={() => setSitesExpanded(open => !open)}
            subtitle={c(
              "Assigning an employee to a site authorizes access.",
              "Asignar un empleado al sitio autoriza su acceso.",
            )}
            headerAction={!uncertain && (
                <ProfileMiniCardButton
                  borderColor={primary}
                  inHeader
                  disabled={busy}
                  loading={busy}
                  onPress={() => void save()}
                >
                  {c("Save employee and site access", "Guardar empleado y acceso")}
                </ProfileMiniCardButton>
            )}
            icon="map-pin"
          >
            {sitesExpanded && sites.map((site) => (
              <View key={site.id} style={gateStyle.row}>
                <View style={{ flex: 1 }}>
                  <Text style={gateStyle.text}>{site.name}</Text>
                  <Text style={gateStyle.muted}>{site.partnerName}</Text>
                </View>
                <Switch
                  trackColor={{ false: "#6b7280", true: primary }}
                  accessibilityLabel={c("Authorize ", "Autorizar ") + site.name}
                  disabled={busy || access.isAdmin}
                  value={
                    access.isAdmin || access.siteLocationIds.includes(site.id)
                  }
                  onValueChange={(v) =>
                    setAccess({
                      ...access,
                      siteLocationIds: v
                        ? [...new Set([...access.siteLocationIds, site.id])]
                        : access.siteLocationIds.filter((x) => x !== site.id),
                    })
                  }
                />
              </View>
            ))}
            {sitesExpanded && !sites.length && (
              <Text style={gateStyle.muted}>
                {c(
                  "Your company has no authorized Gate sites. A site owner must authorize the company first.",
                  "Tu empresa no tiene sitios autorizados. El propietario debe autorizar primero a la empresa.",
                )}
              </Text>
            )}
          </GateCard>
          {message && (
            <Text accessibilityRole="alert" style={gateStyle.text}>
              {message}
            </Text>
          )}
          {uncertain && (
            <GateRow
              label={c(
                "Check staff list before creating again",
                "Revisa la lista antes de crear nuevamente",
              )}
              detail={c(
                "Creation was not confirmed. The employee may already exist.",
                "No se confirmó la creación. El empleado podría existir.",
              )}
              onPress={() => router.replace("/gate-staff")}
            />
          )}
          {savedId && <EmployeeCertificationsPanel employeeId={savedId} />}
          {savedId && (
            <EmployeePortalLoginPanel
              collapsible
              key={savedId}
              employeeId={savedId}
              defaultEmail={form.email}
              vendorId={vendorId ?? undefined}
              vendorRole={
                access.operationalRoles.includes("gate_supervisor")
                  ? "gate_supervisor"
                  : form.vendorRole
              }
            />
          )}
        </>
      )}
    </>
  );
}
