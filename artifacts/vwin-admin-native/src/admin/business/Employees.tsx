import { AdministrativeTeam } from "./employeeMemberships";
import React, { useRef, useState } from "react";
import { Text, StyleSheet } from "react-native";
import { useAdmin, createOperationId, secureStore } from "../../shared/context";
import { useRemote } from "../../shared/data";
import { AdminRequestError } from "../../shared/api";
import {
  Page,
  Card,
  Subcard,
  Row,
  Grid,
  Field,
  Select,
  Check,
  Button,
  Notice,
  Modal,
  TextLine,
  Empty,
  Loading,
  Logo,
  formatPhone,
  formatMoney,
} from "../../shared/ui";
import {
  RecordData,
  list,
  options,
  friendlyError,
  subscriptionFields,
  monthlyCost,
} from "./model";
import { BulkLogins, ContractorHours } from "./employeeOperations";
import { EmployeeCredentials, EmployeeLogin } from "./employeeProfileDetails";
import {
  FinanceAssignments,
  EmployeePhoto,
  Enrollment,
  ManagedContractors,
} from "./employeeExtras";
import {
  workforceCategories,
  workforceDisplayRoles,
  WORKFORCE_GROUPS,
} from "./workforceModel";
import {
  STAFF_ROLE_DEFINITIONS,
  staffRolesFor,
  staffTypeFor,
  staffPrimaryRole,
  accessForStaffRoles,
} from "./staffModel";
export default function Employees() {
  const { contextKey } = useAdmin();
  return <Roster key={contextKey} />;
}
function Roster() {
  const { api, identity, contextKey } = useAdmin(),
    vendorId = identity.vendorId;
  const roster = useRemote<RecordData>(`roster:${contextKey}`, async () => {
    const [field, office, access, roles, operations, vendor] =
      await Promise.all([
        api.get(
          `/api/field-employees?vendorId=${vendorId}&includeInactive=true`,
        ),
        api.get(`/api/vendor-contacts?vendorId=${vendorId}`),
        api.get(`/api/vendors/${vendorId}/people-access`),
        api.get(`/api/vendors/${vendorId}/staff-roles`),
        api.get(`/api/company-operations?vendorId=${vendorId}`),
        api.get(`/api/vendors/${vendorId}`),
      ]);
    return { field, office, access, roles, operations, vendor };
  });
  const [person, setPerson] = useState<RecordData | null | undefined>(
      undefined,
    ),
    [type, setType] = useState("Office Staff"),
    [defaultRole, setDefaultRole] = useState<string | undefined>(),
    [search, setSearch] = useState(""),
    [statusFilter, setStatusFilter] = useState("all"),
    [expanded, setExpanded] = useState<Record<string, boolean>>({}),
    [error, setError] = useState(""),
    [remove, setRemove] = useState<RecordData | null>(null),
    [busy, setBusy] = useState(false);
  const all = [
    ...new Map(
      [...list(roster.data?.office), ...list(roster.data?.field)].map((row) => [
        row.id,
        row,
      ]),
    ).values(),
  ];
  const access = (id: number) =>
    list(roster.data?.access, "people").find((row) => row.vendorPeopleId === id)
      ?.operationalRoles ?? [];
  const filtered = all.filter(
    (row) =>
      (statusFilter === "all" ||
        (row.isActive !== false) === (statusFilter === "active")) &&
      `${row.firstName} ${row.lastName} ${row.email} ${row.jobTitle}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  function add(nextType: string, nextRole?: string) {
    setType(nextType);
    setDefaultRole(nextRole);
    setPerson(null);
  }
  if (!vendorId)
    return (
      <Page title="Employees" icon="users">
        <Empty>Select a company to manage employees.</Empty>
      </Page>
    );
  return (
    <Page
      title="Employees"
      icon="users"
      actions={
        <>
          <BulkLogins
            onSaved={() => void roster.reload()}
            employeeIds={all.map((person) => person.id)}
          />
          <Button onPress={() => add("Office Staff")}>Add Employee</Button>
        </>
      }
    >
      {roster.error && (
        <>
          <Notice kind="error">Unable to load company staffing.</Notice>
          <Button onPress={() => void roster.reload()}>Retry</Button>
        </>
      )}
      {!!error && <Notice kind="error">{error}</Notice>}
      <Grid columns={2}>
        <Card title="Compliance Risk" icon="shield-alert">
          <Text style={styles.heading}>Credential health</Text>
          <Text style={styles.muted}>Current, 90-day warning, and expired</Text>
          <Text style={styles.muted}>Review role-required certifications</Text>
        </Card>
        <DefineRoles
          source={roster.data?.roles}
          vendorId={vendorId}
          onSaved={() => void roster.reload()}
        />
      </Grid>
      <FinanceAssignments vendorId={vendorId} />
      <Card
        title={`${roster.data?.vendor?.name || identity.orgName || "Company"} Staffing`}
        icon="user-check"
        testID="company-staffing"
      >
        <Row>
          <Field
            label="Search employees"
            value={search}
            onChangeText={setSearch}
          />
          <Select
            label="Status"
            value={statusFilter}
            onChangeValue={setStatusFilter}
            options={options(["all", "active", "inactive"])}
          />
        </Row>
        <AdministrativeTeam
          vendorId={vendorId}
          pendingProfiles={list(roster.data?.office).filter((person) =>
            person.roles?.includes("Administrative Team"),
          )}
          onEditPending={setPerson}
          onRemovePending={setRemove}
          onAdd={() => add("Office Staff", "Team Member")}
          onEdit={(row) => {
            const found = all.find(
              (person) =>
                person.email?.toLowerCase() === row.username?.toLowerCase(),
            );
            setPerson(
              found ?? {
                id: 0,
                accountUserId: row.userId,
                firstName: row.displayName?.split(" ")[0] ?? "",
                lastName: row.displayName?.split(" ").slice(1).join(" ") ?? "",
                email: row.username,
              },
            );
          }}
        />
        {[
          { category: "staff", title: "Staff Positions", type: "Office Staff" },
          ...WORKFORCE_GROUPS.flatMap((row) =>
            row.category === "gate"
              ? [
                  {
                    category: "gate_supervisor",
                    title: "Gate Supervisors",
                    type: "Gatekeeper",
                  },
                  { ...row, type: "Gatekeeper" },
                ]
              : [
                  {
                    ...row,
                    type:
                      row.category === "fleet" ? "Driver" : "Field Employee",
                  },
                ],
          ),
        ]
          .filter(
            (group) =>
              group.category === "staff" ||
              (roster.data?.operations?.categories ?? []).includes(
                group.category === "gate_supervisor" ? "gate" : group.category,
              ),
          )
          .map((group) => {
            const rows = filtered.filter((row) =>
              group.category === "staff"
                ? workforceCategories(row, access(row.id)).length === 0 &&
                  !row.roles?.includes("Administrative Team")
                : group.category === "gate_supervisor"
                  ? workforceDisplayRoles("gate", row, access(row.id)).includes(
                      "gate_supervisor",
                    )
                  : group.category === "gate"
                    ? workforceCategories(row, access(row.id)).includes(
                        "gate",
                      ) &&
                      !workforceDisplayRoles(
                        "gate",
                        row,
                        access(row.id),
                      ).includes("gate_supervisor")
                    : workforceCategories(row, access(row.id)).includes(
                        group.category,
                      ),
            );
            return (
              <Subcard
                key={group.category}
                title={`${group.title} (${rows.length})`}
              >
                <Row>
                  <Button
                    onPress={() =>
                      setExpanded({
                        ...expanded,
                        [group.category]: !expanded[group.category],
                      })
                    }
                  >
                    {expanded[group.category] ? "Collapse" : "Expand"}
                  </Button>
                  <Button
                    onPress={() =>
                      add(
                        group.type,
                        group.category === "gate_supervisor"
                          ? "Gate Supervisor"
                          : undefined,
                      )
                    }
                  >
                    Add{" "}
                    {group.category === "staff"
                      ? "Office Staff"
                      : group.category === "fleet"
                        ? "Driver"
                        : group.category === "gate"
                          ? "Gatekeeper"
                          : group.category === "gate_supervisor"
                            ? "Gate Supervisor"
                            : "Field Employee"}
                  </Button>
                </Row>
                {expanded[group.category] &&
                  (roster.loading ? (
                    <Loading />
                  ) : rows.length ? (
                    rows.map((row) => (
                      <Subcard
                        key={row.id}
                        title={`${row.firstName} ${row.lastName}`}
                      >
                        <Row>
                          <Logo uri={row.photoUrl} size={40} />
                          <TextLine
                            label={row.jobTitle || "Position"}
                            value={row.email || "No email"}
                          />
                          <Text style={styles.muted}>
                            {formatPhone(row.phone)}
                          </Text>
                          <Enrollment
                            vendorId={vendorId}
                            personKey={`person:${row.id}`}
                            name={`${row.firstName} ${row.lastName}`}
                            email={row.email}
                          />
                          <Button onPress={() => setPerson(row)}>
                            Edit profile
                          </Button>
                          <Button tone="danger" onPress={() => setRemove(row)}>
                            Remove
                          </Button>
                        </Row>
                        <Text style={styles.muted}>
                          {(row.roles ?? []).join(" · ")}
                        </Text>
                      </Subcard>
                    ))
                  ) : (
                    <Empty>No staff added yet.</Empty>
                  ))}
              </Subcard>
            );
          })}
        {identity.role === "vendor" && identity.membershipRole === "admin" && (
          <ManagedContractors vendorId={vendorId} />
        )}
      </Card>
      {identity.role === "vendor" && identity.membershipRole === "admin" && (
        <ContractorHours vendorId={vendorId} />
      )}
      <Subscriptions />
      <Groups vendorId={vendorId} />
      <StaffEditor
        person={person}
        defaultType={type}
        defaultRole={defaultRole}
        vendorId={vendorId}
        roleCatalog={roster.data?.roles}
        operations={roster.data?.operations?.categories ?? []}
        onClose={() => setPerson(undefined)}
        onSaved={async () => {
          setPerson(undefined);
          await roster.reload();
        }}
      />
      <Modal
        visible={!!remove}
        title="Remove employee?"
        busy={busy}
        onClose={() => !busy && setRemove(null)}
        actions={
          <>
            <Button disabled={busy} onPress={() => setRemove(null)}>
              Cancel
            </Button>
            <Button
              tone="danger"
              busy={busy}
              onPress={() =>
                void (async () => {
                  if (!remove || busy) return;
                  setBusy(true);
                  try {
                    await api.delete(
                      list(roster.data?.office).some(
                        (row) => row.id === remove.id,
                      )
                        ? `/api/vendors/${vendorId}/contacts/${remove.id}`
                        : `/api/field-employees/${remove.id}`,
                    );
                    setRemove(null);
                    await roster.reload();
                  } catch (e) {
                    setError(friendlyError(e));
                  } finally {
                    setBusy(false);
                  }
                })()
              }
            >
              Confirm Remove
            </Button>
          </>
        }
      >
        <Text style={styles.body}>
          Remove {remove?.firstName} {remove?.lastName} from this roster?
        </Text>
      </Modal>
    </Page>
  );
}
function DefineRoles({
  source,
  vendorId,
  onSaved,
}: {
  source?: RecordData;
  vendorId: number;
  onSaved: () => void;
}) {
  const { api } = useAdmin();
  const defaults = STAFF_ROLE_DEFINITIONS.filter(
    (row) => row.area === "office",
  ).map((row) => ({
    id: `common:${row.label}`,
    label: row.label,
    group: row.group,
  }));
  const roles: RecordData[] = source?.version ? source.entries : defaults;
  const [draft, setDraft] = useState<RecordData | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [expanded, setExpanded] = useState(false);
  return (
    <Card
      title="Define Roles"
      icon="user-check"
      actions={
        source?.canEdit ? (
          <Button
            onPress={() =>
              setDraft({ id: "", label: "", group: "Office & Administration" })
            }
          >
            Add/Edit Roles
          </Button>
        ) : undefined
      }
    >
      <Button onPress={() => setExpanded(!expanded)}>
        Staff positions ({roles.length})
      </Button>
      {expanded &&
        roles.map((row) => (
          <Button
            key={row.id}
            disabled={!source?.canEdit}
            onPress={() => setDraft({ ...row })}
          >
            {row.label}
          </Button>
        ))}
      <Modal
        visible={!!draft}
        title="Add/Edit Roles"
        busy={busy}
        onClose={() => !busy && setDraft(null)}
        actions={
          <Button
            busy={busy}
            onPress={() =>
              void (async () => {
                if (!draft?.label.trim() || !draft.group.trim() || busy) return;
                if (
                  roles.some(
                    (row) =>
                      row.id !== draft.id &&
                      row.label.toLowerCase() ===
                        draft.label.trim().toLowerCase(),
                  )
                ) {
                  setError("That role already exists.");
                  return;
                }
                setBusy(true);
                try {
                  const next = {
                    id: draft.id || (await createOperationId()),
                    label: draft.label.trim(),
                    group: draft.group.trim(),
                  };
                  await api.put(`/api/vendors/${vendorId}/staff-roles`, {
                    version: source?.version ?? 0,
                    entries: draft.id
                      ? roles.map((row) => (row.id === draft.id ? next : row))
                      : [...roles, next],
                  });
                  setDraft(null);
                  onSaved();
                } catch (e) {
                  setError(friendlyError(e));
                } finally {
                  setBusy(false);
                }
              })()
            }
          >
            Save Role
          </Button>
        }
      >
        {draft && (
          <>
            <Select
              label="Staff position"
              value={draft.id}
              options={[
                { value: "", label: "Create new role" },
                ...roles.map((row) => ({ value: row.id, label: row.label })),
              ]}
              onChangeValue={(id) =>
                setDraft(
                  roles.find((row) => row.id === id) ?? {
                    id: "",
                    label: "",
                    group: "Office & Administration",
                  },
                )
              }
            />
            <Field
              label="Role name"
              value={draft.label}
              editable={!busy}
              onChangeText={(label) => setDraft({ ...draft, label })}
            />
            <Field
              label="Group"
              value={draft.group}
              editable={!busy}
              onChangeText={(group) => setDraft({ ...draft, group })}
            />
          </>
        )}
        {!!error && <Notice kind="error">{error}</Notice>}
      </Modal>
    </Card>
  );
}
function StaffEditor({
  person,
  defaultType,
  defaultRole,
  vendorId,
  roleCatalog,
  operations,
  onClose,
  onSaved,
}: {
  person: RecordData | null | undefined;
  defaultType: string;
  defaultRole?: string;
  vendorId: number;
  roleCatalog?: RecordData;
  operations: string[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  if (person === undefined) return null;
  return (
    <StaffForm
      key={`${person?.id ?? "new"}:${person?.accountUserId ?? ""}`}
      person={person}
      defaultType={defaultType}
      defaultRole={defaultRole}
      vendorId={vendorId}
      roleCatalog={roleCatalog}
      operations={operations}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}
function StaffForm({
  person,
  defaultType,
  defaultRole,
  vendorId,
  roleCatalog,
  operations,
  onClose,
  onSaved,
}: any) {
  const { api, identity, contextKey, recoveryKey } = useAdmin();
  const actionPath = `/api/vendors/${vendorId}/staff-profile-actions`,
    scope = `${recoveryKey}:staff-profile:${vendorId}`;
  const roles = [
    ...(roleCatalog?.version
      ? roleCatalog.entries.map((row: RecordData) => ({
          ...row,
          type: "Office Staff",
          area: "office",
          access: ["office"],
        }))
      : STAFF_ROLE_DEFINITIONS.filter((row) => row.area === "office")),
    ...STAFF_ROLE_DEFINITIONS.filter(
      (row) => row.area !== "office" && operations.includes(row.area),
    ),
  ];
  const [form, setForm] = useState<RecordData | null>(null),
    [access, setAccess] = useState<RecordData | null>(null),
    [canonical, setCanonical] = useState<RecordData | null>(null),
    [photoBusy, setPhotoBusy] = useState(false),
    [sites, setSites] = useState<RecordData[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [discard, setDiscard] = useState(false);
  const pending = useRef<RecordData | null>(null),
    lock = useRef(false),
    baseline = useRef("");
  async function read(id: number | null) {
    const value = await api.get<RecordData>(`${actionPath}?profileId=${id}`);
    if (
      !value.ok ||
      !value.fingerprint ||
      value.actor?.userId !== identity.userId ||
      value.actor?.activeMembershipId !== identity.activeMembershipId ||
      value.actor?.vendorId !== vendorId ||
      value.actor?.role !== identity.role
    )
      throw Error(
        "The employee save actor or membership changed. Reload the company context.",
      );
    return value;
  }
  React.useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [snapshot, people, stored] = await Promise.all([
          read(person?.id || null),
          api.get<RecordData>(`/api/vendors/${vendorId}/people-access`),
          secureStore.get(scope),
        ]);
        const saved = snapshot.profile ?? person;
        const type = saved ? staffTypeFor(saved) : defaultType;
        const requestedPrimary = saved
          ? staffPrimaryRole(saved, snapshot.access?.operationalRoles ?? [])
          : (defaultRole ??
            (type === "Field Employee" ? "Field Worker" : type));
        const primary =
          roles.find(
            (row) =>
              row.label === requestedPrimary ||
              row.aliases?.includes(requestedPrimary),
          )?.label ?? requestedPrimary;
        const draft = {
          firstName: saved?.firstName ?? "",
          lastName: saved?.lastName ?? "",
          email: saved?.email ?? "",
          phone: saved?.phone ?? "",
          jobTitle: primary,
          photoUrl: saved?.photoUrl ?? null,
          roles:
            saved?.roles ??
            (defaultRole === "Team Member" ? ["Administrative Team"] : []),
          staffType: type,
          duties: (saved?.roles ?? []).filter(
            (label: string) =>
              roles.some((row) => row.label === label) && label !== primary,
          ),
        };
        const grants = snapshot.access ?? {
          isAdmin: false,
          operationalRoles: roles.find((row) => row.label === primary)
            ?.access ?? ["office"],
          siteLocationIds: [],
        };
        const unresolved = stored ? JSON.parse(stored) : null;
        if (
          unresolved &&
          (unresolved.targetPersonId !== (person?.id || null) ||
            unresolved.accountUserId !== (person?.accountUserId ?? null))
        )
          throw Error(
            "An earlier employee save is unresolved. Resolve its original profile before opening another employee.",
          );
        if (!live) return;
        pending.current = unresolved;
        setCanonical(snapshot);
        setSites(people.eligibleSites ?? []);
        setForm(unresolved?.form ?? draft);
        setAccess(unresolved?.access ?? grants);
        baseline.current = JSON.stringify({
          form: unresolved?.form ?? draft,
          access: unresolved?.access ?? grants,
        });
      } catch (e) {
        if (live) setError(friendlyError(e));
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  const disabled = busy || photoBusy || !!pending.current;
  function close() {
    if (disabled) return;
    if (!form || !access || !baseline.current) { onClose(); return; }
    if (JSON.stringify({ form, access }) !== baseline.current) setDiscard(true);
    else onClose();
  }
  function roleChange(jobTitle: string) {
    if (!form || !access || disabled) return;
    const next = roles.find((row) => row.label === jobTitle);
    setAccess({
      ...access,
      operationalRoles: accessForStaffRoles(
        [jobTitle, ...form.duties],
        [form.jobTitle, ...form.duties],
        access.operationalRoles,
        roles,
      ),
    });
    setForm({ ...form, jobTitle, staffType: next?.type ?? form.staffType });
  }
  async function save() {
    if (photoBusy || lock.current || !form || !access || !canonical) return;
    if (
      !form.firstName.trim() ||
      !form.lastName.trim() ||
      !/^\S+@\S+\.\S+$/.test(form.email)
    ) {
      setError("Enter first and last name and a valid email.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      let command = pending.current;
      const raw = await secureStore.get(scope);
      if (raw && !command)
        throw Error(
          "Another employee save is unresolved. Recover it before approving another change.",
        );
      if (!command) {
        let snapshot = canonical,
          id = person?.id || null;
        const profile = {
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          email: form.email.trim(),
          phone: form.phone.replace(/\D/g, "") || null,
          jobTitle: form.jobTitle.trim(),
          photoUrl: form.photoUrl || null,
          roles: staffRolesFor(
            form.staffType,
            [form.jobTitle, ...form.duties],
            form.roles,
            roles.flatMap((row) => [row.label, ...(row.aliases ?? [])]),
          ),
        };
        if (!id && person?.accountUserId) {
          const linked = await api.post<RecordData>(
            `/api/vendors/${vendorId}/staff-profile-from-account/${person.accountUserId}`,
            {
              ...profile,
              vendorRole:
                form.staffType === "Office Staff"
                  ? "office"
                  : form.staffType === "Gatekeeper"
                    ? "gatekeeper"
                    : "field",
            },
          );
          id = linked.id;
          if (!Number.isSafeInteger(id) || id <= 0)
            throw Error(
              "Account linking is unverified. Retry the same account.",
            );
          snapshot = await read(id);
          if (
            JSON.stringify(snapshot.actor) !==
              JSON.stringify(canonical.actor) ||
            !!snapshot.access?.isAdmin !== !!access.isAdmin
          )
            throw Error(
              "Linked account context changed. Review the current profile again.",
            );
        }
        command = {
          targetPersonId: person?.id || null,
          accountUserId: person?.accountUserId ?? null,
          recoveryKey,
          actor: canonical.actor,
          form,
          access,
          body: {
            operationId: await createOperationId(),
            profileId: id,
            expectedFingerprint: snapshot.fingerprint,
            profile,
            access: {
              operationalRoles: access.operationalRoles,
              siteLocationIds: access.siteLocationIds,
            },
          },
        };
        await secureStore.set(scope, JSON.stringify(command));
        pending.current = command;
      }
      let receipt = await api.get<RecordData>(
        `${actionPath}?operationId=${command.body.operationId}`,
      );
      if (receipt.status !== "committed") {
        const live = await read(command.body.profileId);
        if (
          command.recoveryKey !== recoveryKey ||
          JSON.stringify(live.actor) !== JSON.stringify(command.actor)
        )
          throw Error(
            "The retained approval belongs to a changed authorization context. No new save was submitted.",
          );
        try {
          await api.post(actionPath, command.body);
        } catch (cause) {
          receipt = await api.get(
            `${actionPath}?operationId=${command.body.operationId}`,
          );
          if (receipt.status !== "committed") {
            if (
              (cause as any).status === 409 &&
              (cause as any).details?.error ===
                "staff_profile.stale_review_read_again"
            ) {
              const refreshed = await read(command.body.profileId);
              setCanonical(refreshed);
              await secureStore.remove(scope);
              pending.current = null;
              throw Error(
                "The employee profile changed. Review it again before saving the refreshed request.",
              );
            }
            throw cause;
          }
        }
        receipt = await api.get(
          `${actionPath}?operationId=${command.body.operationId}`,
        );
      }
      const id = receipt.result?.profileId;
      if (
        receipt.status !== "committed" ||
        receipt.operationId !== command.body.operationId ||
        receipt.result?.operationId !== command.body.operationId ||
        receipt.result?.status !== "committed" ||
        !Number.isSafeInteger(id) ||
        id <= 0
      )
        throw Error(
          "Employee receipt is unverified. Retry the same approved operation.",
        );
      const current = await read(id),
        same = (a: any[], b: any[]) =>
          JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
      if (
        JSON.stringify(current.actor) !== JSON.stringify(command.actor) ||
        current.vendorId !== vendorId ||
        current.profileId !== id ||
        current.profile?.vendorId !== vendorId ||
        Object.entries(command.body.profile).some(([key, value]) =>
          key === "roles"
            ? !same(current.profile?.roles ?? [], value as any[])
            : (current.profile?.[key] ?? null) !== value,
        ) ||
        !!current.access?.isAdmin !== !!command.access.isAdmin ||
        !same(
          current.access?.operationalRoles ?? [],
          command.body.access.operationalRoles,
        ) ||
        !same(
          current.access?.siteLocationIds ?? [],
          command.body.access.siteLocationIds,
        )
      )
        throw Error(
          "Saved employee readback does not match the reviewed profile and permissions. Completion is unverified.",
        );
      await secureStore.remove(scope);
      pending.current = null;
      await onSaved();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <Modal
        visible
        title={person ? "Edit Staff Profile" : "Add Staff"}
        busy={busy}
        onClose={close}
        actions={
          <>
            <Button disabled={disabled} onPress={close}>
              Cancel
            </Button>
            <Button
              busy={busy}
              disabled={!form || !access || photoBusy}
              onPress={() => void save()}
            >
              {pending.current
                ? "Retry original employee save"
                : "Save Profile"}
            </Button>
          </>
        }
      >
        {!!error && <Notice kind="error">{error}</Notice>}
        {pending.current && (
          <Notice>
            The approved profile is retained. Its fields remain locked until the
            original operation is verified.
          </Notice>
        )}
        {!form ? (
          <Loading />
        ) : (
          <>
            <EmployeePhoto
              value={form.photoUrl}
              onBusyChange={setPhotoBusy}
              disabled={disabled}
              onChange={(photoUrl) => setForm({ ...form, photoUrl })}
            />
            <Grid columns={2}>
              {[
                ["firstName", "First name"],
                ["lastName", "Last name"],
                ["email", "Email"],
                ["phone", "Phone"],
              ].map(([key, label]) => (
                <Field
                  key={key}
                  label={label}
                  value={form[key]}
                  required={key !== "phone"}
                  editable={!disabled}
                  onChangeText={(value) => setForm({ ...form, [key]: value })}
                />
              ))}
            </Grid>
            <Check
              label="Receive site visitor notifications"
              disabled={disabled}
              value={form.roles.includes("Visitor Notifications")}
              onChangeValue={(checked) =>
                setForm({
                  ...form,
                  roles: checked
                    ? [...form.roles, "Visitor Notifications"]
                    : form.roles.filter(
                        (role: string) => role !== "Visitor Notifications",
                      ),
                })
              }
            />
            <Select
              label="Assigned role"
              value={form.jobTitle}
              options={roles.map((row) => ({
                value: row.label,
                label: row.label,
              }))}
              disabled={disabled}
              onChangeValue={roleChange}
            />
            <Subcard title="Additional duties">
              {roles
                .filter((row) => row.label !== form.jobTitle)
                .map((row) => (
                  <Check
                    key={row.label}
                    label={row.label}
                    disabled={disabled}
                    value={form.duties.includes(row.label)}
                    onChangeValue={(checked) => {
                      if (disabled) return;
                      const duties = checked
                        ? [...form.duties, row.label]
                        : form.duties.filter(
                            (value: string) => value !== row.label,
                          );
                      setForm({ ...form, duties });
                      setAccess({
                        ...access,
                        operationalRoles: accessForStaffRoles(
                          [form.jobTitle, ...duties],
                          [form.jobTitle, ...form.duties],
                          access?.operationalRoles ?? [],
                          roles,
                        ),
                      });
                    }}
                  />
                ))}
            </Subcard>
            <Subcard title="Permissions">
              <Text style={styles.muted}>
                Company-admin membership is managed separately and is preserved
                by this profile.
              </Text>
              {[
                "office",
                "field_employee",
                "foreman",
                "gatekeeper",
                "gate_supervisor",
              ].map((role) => (
                <Check
                  key={role}
                  label={role.replaceAll("_", " ")}
                  disabled={disabled}
                  value={access?.operationalRoles.includes(role) ?? false}
                  onChangeValue={(checked) => {
                    if (!disabled)
                      setAccess({
                        ...access,
                        operationalRoles: checked
                          ? [...(access?.operationalRoles ?? []), role]
                          : (access?.operationalRoles ?? []).filter(
                              (value: string) => value !== role,
                            ),
                      });
                  }}
                />
              ))}
            </Subcard>
            <Subcard title="Authorized Sites">
              {sites.map((site) => (
                <Check
                  key={site.id}
                  label={site.name}
                  disabled={disabled}
                  value={access?.siteLocationIds.includes(site.id) ?? false}
                  onChangeValue={(checked) => {
                    if (!disabled)
                      setAccess({
                        ...access,
                        siteLocationIds: checked
                          ? [...(access?.siteLocationIds ?? []), site.id]
                          : (access?.siteLocationIds ?? []).filter(
                              (id: number) => id !== site.id,
                            ),
                      });
                  }}
                />
              ))}
            </Subcard>
            {!!person?.id && (
              <>
                <EmployeeCredentials
                  employeeId={person.id}
                  disabled={disabled}
                />
                <Enrollment
                  vendorId={vendorId}
                  personKey={`person:${person.id}`}
                  name={`${form.firstName} ${form.lastName}`}
                  email={form.email}
                />
                <EmployeeLogin
                  employeeId={person.id}
                  email={form.email}
                  disabled={disabled}
                />
              </>
            )}
          </>
        )}
      </Modal>
      <Modal
        visible={discard}
        title="Discard profile changes?"
        onClose={() => setDiscard(false)}
        actions={
          <>
            <Button onPress={() => setDiscard(false)}>Keep editing</Button>
            <Button tone="danger" onPress={onClose}>
              Discard
            </Button>
          </>
        }
      >
        <Text style={styles.body}>
          Unsaved profile changes will be discarded.
        </Text>
      </Modal>
    </>
  );
}
function Subscriptions() {
  const { api, contextKey } = useAdmin();
  const query = useRemote<RecordData>(`subscriptions:${contextKey}`, () =>
    api.get("/api/implementation-a/subscriptions"),
  );
  const [draft, setDraft] = useState<RecordData | null>(null),
    [search, setSearch] = useState(""),
    [employee, setEmployee] = useState(""),
    [category, setCategory] = useState(""),
    [status, setStatus] = useState("active"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const pending = useRef<RecordData | null>(null),
    lock = useRef(false);
  const all = list(query.data, "subscriptions"),
    rows = all.filter(
      (row) =>
        (!employee || row.employeeKey === employee) &&
        (!category || row.category === category) &&
        (!status || row.status === status) &&
        `${row.name} ${row.employeeName} ${row.category} ${row.purpose}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    );
  async function save() {
    if (!draft || lock.current) return;
    let fields;
    try {
      fields = subscriptionFields(draft);
    } catch (e) {
      setError(friendlyError(e));
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      pending.current ??= {
        path: `/api/implementation-a/subscriptions${draft.id ? `/${draft.id}` : ""}`,
        method: draft.id ? "PUT" : "POST",
        body: {
          ...fields,
          ...(draft.id
            ? { expectedVersion: draft.version }
            : { operationId: await createOperationId() }),
        },
      };
      await api.request(
        pending.current.method,
        pending.current.path,
        pending.current.body,
      );
      pending.current = null;
      setDraft(null);
      await query.reload();
    } catch (e) {
      // These exact server responses precede any committed subscription write.
      // Transport failures and operation conflicts must retain the original command.
      if (
        e instanceof AdminRequestError &&
        ((e.status === 400 && e.code === "subscription.invalid_fields") ||
          (e.status === 409 && e.code === "subscription.version_conflict"))
      ) {
        pending.current = null;
        if (e.code === "subscription.version_conflict") {
          try {
            const current = await api.get<RecordData>(
              "/api/implementation-a/subscriptions",
            );
            const saved = list(current, "subscriptions").find(
              (row) => row.id === draft.id,
            );
            if (saved)
              setDraft({
                ...saved,
                amount: (saved.amountCents / 100).toFixed(2),
              });
          } catch {
            /* Keep the editable draft and its stale version; never silently overwrite. */
          }
          setError(
            "This subscription changed. Review the current details before saving again.",
          );
          return;
        }
      }
      setError(friendlyError(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function edit(row?: RecordData) {
    setError("");
    setDraft(
      row
        ? { ...row, amount: (row.amountCents / 100).toFixed(2) }
        : {
            name: "",
            employeeKey: "",
            amount: "",
            currency: "USD",
            billingInterval: "month",
            category: "",
            purpose: "",
            renewalDate: "",
            status: "active",
          },
    );
  }
  return (
    <Card
      title="Subscriptions"
      icon="credit-card"
      testID="employee-subscriptions"
      actions={
        query.data?.canManage ? (
          <Button disabled={!!pending.current || busy} onPress={() => edit()}>
            Add subscription
          </Button>
        ) : undefined
      }
    >
      {query.error && (
        <Notice kind="error">Unable to load subscriptions.</Notice>
      )}
      <Field
        label="Search subscriptions"
        value={search}
        onChangeText={setSearch}
      />
      <Grid columns={3}>
        <Select
          label="Employee"
          value={employee}
          onChangeValue={setEmployee}
          options={[
            { value: "", label: "All employees" },
            ...list(query.data, "employees").map((row) => ({
              value: row.key,
              label: row.name,
            })),
          ]}
        />
        <Select
          label="Category"
          value={category}
          onChangeValue={setCategory}
          options={[
            { value: "", label: "All categories" },
            ...[...new Set(all.map((row) => row.category).filter(Boolean))].map(
              (value) => ({ value, label: value }),
            ),
          ]}
        />
        <Select
          label="Status"
          value={status}
          onChangeValue={setStatus}
          options={[
            { value: "", label: "All statuses" },
            ...options(["active", "paused", "cancelled"]),
          ]}
        />
      </Grid>
      <Row>
        <Text style={styles.body}>{rows.length} subscriptions</Text>
        {[...new Set(rows.map((row) => row.currency))].map((currency) => (
          <TextLine
            key={currency}
            label="Monthly equivalent"
            value={formatMoney(
              rows
                .filter((row) => row.currency === currency)
                .reduce((sum, row) => sum + monthlyCost(row), 0) / 100,
              currency,
            )}
          />
        ))}
      </Row>
      {rows.map((row) => (
        <Subcard key={row.id} title={row.name}>
          <Row>
            <TextLine label="Assigned employee" value={row.employeeName} />
            <TextLine
              label={row.billingInterval.replaceAll("_", " ")}
              value={formatMoney(row.amountCents / 100, row.currency)}
            />
            <Text style={styles.muted}>{row.status}</Text>
            {query.data?.canManage && (
              <Button
                disabled={busy || !!pending.current}
                onPress={() => edit(row)}
              >
                Edit
              </Button>
            )}
          </Row>
          {!!row.category && <Text style={styles.muted}>{row.category}</Text>}
          {!!row.purpose && <Text style={styles.body}>{row.purpose}</Text>}
          {!!row.renewalDate && (
            <TextLine label="Next renewal" value={row.renewalDate} />
          )}
        </Subcard>
      ))}
      {!rows.length && <Empty>No subscriptions match these filters.</Empty>}
      <Modal
        visible={!!draft}
        title={draft?.id ? "Edit subscription" : "Add subscription"}
        busy={busy}
        onClose={() => !busy && !pending.current && setDraft(null)}
        actions={
          <>
            <Button
              disabled={busy || !!pending.current}
              onPress={() => setDraft(null)}
            >
              Cancel
            </Button>
            <Button busy={busy} onPress={() => void save()}>
              {pending.current
                ? "Retry original subscription"
                : "Save subscription"}
            </Button>
          </>
        }
      >
        {!!error && <Notice kind="error">{error}</Notice>}
        {draft && (
          <>
            <Field
              label="Subscription name"
              value={draft.name}
              editable={!busy && !pending.current}
              onChangeText={(name) => setDraft({ ...draft, name })}
            />
            <Select
              label="Assigned employee"
              disabled={busy || !!pending.current}
              value={draft.employeeKey}
              onChangeValue={(employeeKey) =>
                setDraft({ ...draft, employeeKey })
              }
              options={[
                { value: "", label: "Choose employee" },
                ...list(query.data, "employees").map((row) => ({
                  value: row.key,
                  label: row.name,
                })),
              ]}
            />
            <Field
              label="Cost per billing period"
              value={draft.amount}
              keyboardType="decimal-pad"
              editable={!busy && !pending.current}
              onChangeText={(amount) => setDraft({ ...draft, amount })}
            />
            <Select
              label="Billing period"
              value={draft.billingInterval}
              disabled={busy || !!pending.current}
              options={options([
                "week",
                "month",
                "quarter",
                "year",
                "one_time",
              ])}
              onChangeValue={(billingInterval) =>
                setDraft({ ...draft, billingInterval })
              }
            />
            {[
              ["currency", "Currency"],
              ["category", "Category"],
              ["renewalDate", "Next renewal (YYYY-MM-DD)"],
              ["purpose", "Work purpose / notes"],
            ].map(([key, label]) => (
              <Field
                key={key}
                label={label}
                value={draft[key] ?? ""}
                multiline={key === "purpose"}
                editable={!busy && !pending.current}
                onChangeText={(value) =>
                  setDraft({
                    ...draft,
                    [key]: key === "currency" ? value.toUpperCase() : value,
                  })
                }
              />
            ))}
            <Select
              label="Status"
              value={draft.status}
              disabled={busy || !!pending.current}
              options={options(["active", "paused", "cancelled"])}
              onChangeValue={(status) => setDraft({ ...draft, status })}
            />
          </>
        )}
      </Modal>
    </Card>
  );
}
function Groups({ vendorId }: { vendorId: number }) {
  const { api, contextKey } = useAdmin();
  const query = useRemote<RecordData>(`groups:${contextKey}`, () =>
    api.get("/api/work-hub/crews"),
  );
  const directory = useRemote<RecordData>(`group-people:${contextKey}`, () =>
    api.get("/api/work-hub/people"),
  );
  const [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const pending = useRef<RecordData | null>(null),
    lock = useRef(false);
  return (
    <Card title="Manage Groups" icon="users" testID="manage-groups">
      <Row>
        <Field
          label="New group name"
          value={name}
          editable={!busy && !pending.current}
          onChangeText={setName}
        />
        <Button
          busy={busy}
          disabled={!name.trim()}
          onPress={() =>
            void (async () => {
              if (lock.current) return;
              lock.current = true;
              setBusy(true);
              try {
                pending.current ??= {
                  owner: { type: "vendor", id: vendorId },
                  name: name.trim(),
                  operationId: await createOperationId(),
                };
                await api.post("/api/work-hub/crews", pending.current);
                pending.current = null;
                setName("");
                await query.reload();
              } catch (e) {
                setError(friendlyError(e));
              } finally {
                lock.current = false;
                setBusy(false);
              }
            })()
          }
        >
          {pending.current ? "Retry original group" : "Create group"}
        </Button>
      </Row>
      {!!error && <Notice kind="error">{error}</Notice>}
      {query.error && <Notice kind="error">Unable to load groups.</Notice>}
      {list(query.data).map((row) => (
        <Group
          key={row.id}
          row={row}
          people={list(directory.data)}
          onSaved={() => void query.reload()}
        />
      ))}
      {!list(query.data).length && <Empty>No groups yet.</Empty>}
    </Card>
  );
}
function Group({
  row,
  people,
  onSaved,
}: {
  row: RecordData;
  people: RecordData[];
  onSaved: () => void;
}) {
  const { api, contextKey } = useAdmin();
  const [open, setOpen] = useState(false),
    [name, setName] = useState(row.name),
    [selected, setSelected] = useState(""),
    [mode, setMode] = useState("member"),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const path = `/api/work-hub/crews/${encodeURIComponent(row.id)}`;
  const members = useRemote<RecordData>(
    `members:${contextKey}:${row.id}:${open}`,
    () => (open ? api.get(`${path}/members`) : Promise.resolve({ items: [] })),
  );
  const editable = ["admin", "owner"].includes(row.role);
  async function action(method: string, suffix: string, body?: unknown) {
    if (busy) return;
    setBusy(true);
    try {
      await api.request(method, path + suffix, body);
      setConfirm("");
      await members.reload();
      onSaved();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Subcard title={row.name}>
      <Row>
        <TextLine label="Your role" value={row.role} />
        <Button onPress={() => setOpen(!open)}>
          {open ? "Hide members" : "Manage members"}
        </Button>
      </Row>
      {!!error && <Notice kind="error">{error}</Notice>}
      {open && (
        <>
          {editable && (
            <Row>
              <Field
                label="Group name"
                value={name}
                editable={!busy}
                onChangeText={setName}
              />
              <Button
                disabled={busy || !name.trim()}
                onPress={() => void action("PATCH", "", { name: name.trim() })}
              >
                Save name
              </Button>
            </Row>
          )}
          {list(members.data).map((member) => (
            <Row key={member.userId}>
              <TextLine
                label={member.name || member.displayName}
                value={member.mode}
              />
              {editable && (
                <>
                  <Button
                    disabled={busy}
                    onPress={() =>
                      void action("POST", "/members", {
                        userId: member.userId,
                        mode: member.mode === "owner" ? "member" : "owner",
                      })
                    }
                  >
                    {member.mode === "owner" ? "Make member" : "Make owner"}
                  </Button>
                  <Button
                    tone="danger"
                    disabled={busy}
                    onPress={() => setConfirm(`member:${member.userId}`)}
                  >
                    Remove member
                  </Button>
                </>
              )}
            </Row>
          ))}
          {editable && (
            <>
              <Select
                label="Employee"
                value={selected}
                onChangeValue={setSelected}
                disabled={busy}
                options={[
                  { value: "", label: "Choose employee" },
                  ...people.map((person) => ({
                    value: String(person.userId ?? person.id),
                    label: person.name || person.displayName,
                  })),
                ]}
              />
              <Select
                label="Member role"
                value={mode}
                onChangeValue={setMode}
                options={options(["member", "owner"])}
              />
              <Button
                disabled={busy || !selected}
                onPress={() =>
                  void action("POST", "/members", {
                    userId: Number(selected),
                    mode,
                  })
                }
              >
                Add member
              </Button>
            </>
          )}
          {row.role === "admin" && (
            <Row>
              <Button disabled={busy} onPress={() => setConfirm("archive")}>
                Archive group
              </Button>
              <Button
                tone="danger"
                disabled={busy}
                onPress={() => setConfirm("delete")}
              >
                Delete group
              </Button>
            </Row>
          )}
        </>
      )}
      <Modal
        visible={!!confirm}
        title={
          confirm === "delete"
            ? "Delete group?"
            : confirm === "archive"
              ? "Archive group?"
              : "Remove member?"
        }
        busy={busy}
        onClose={() => !busy && setConfirm("")}
        actions={
          <>
            <Button disabled={busy} onPress={() => setConfirm("")}>
              Cancel
            </Button>
            <Button
              tone="danger"
              busy={busy}
              onPress={() =>
                void action(
                  confirm === "archive" ? "POST" : "DELETE",
                  confirm === "delete"
                    ? ""
                    : confirm === "archive"
                      ? "/archive"
                      : `/members/${confirm.split(":")[1]}`,
                  confirm === "archive" ? {} : undefined,
                )
              }
            >
              Confirm
            </Button>
          </>
        }
      >
        <Text style={styles.body}>
          Confirm this change to {row.name}. Audit history is retained.
        </Text>
      </Modal>
    </Subcard>
  );
}
const styles = StyleSheet.create({
  body: { fontSize: 14, color: "#ececec", lineHeight: 21, flexShrink: 1 },
  heading: { fontSize: 14, fontWeight: "600", color: "#ececec" },
  muted: { fontSize: 12, color: "#b7b7bb", lineHeight: 18 },
});
