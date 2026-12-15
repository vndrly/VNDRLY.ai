import { WorkHubFullscreenProvider } from "@/components/work-hub/sitecom-fullscreen";
import { SiteComSelect } from "@/components/work-hub/sitecom-select";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { AppModalHeader } from "@/components/app-modal-header";
import { MeetingRequirements } from "@/components/work-hub/meeting-requirements";
import { MeetingDateTimeRange } from "@/components/work-hub/meeting-date-time-field";
import { editableMeeting, MeetingsTree, type MeetingEntry } from "@/components/work-hub/meetings-tree";
import { MeetingEditControl } from "@/components/work-hub/meeting-edit-control";
import { canUseOfficeNavigation } from "@/lib/office-navigation";
import "@/components/work-hub/compact-forms.css";
import { Dialog } from "@/components/ui/dialog";
import { VendorEditFlyout } from "@/components/vendor-edit-flyout";
import { ModalDismissButton } from "@/components/modal-dismiss-button";
import { useBrand } from "@/hooks/use-brand";
import MeetingPreview from "@/components/work-hub/meeting-preview";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { WorkHubMiniCardButton } from "@/components/work-hub/chrome";
import { ContentCardHeader } from "@/components/ui/card";
import { CardHeading } from "@/components/ui/card-heading";
import AssignedCards from "@/components/work-hub/library/assigned-cards";
import FormCampaignsArea from "@/components/work-hub/form-campaigns";
import { useOperationalCalendar } from "@/hooks/use-operational-calendar";
import WorkdayControls from "@/components/workday-controls";
import { embeddedIosGatePage } from "@/lib/gate-dashboard-session";
import GateTaskHopper from "@/components/gate-task-hopper";
import { ProfileActionButton } from "@/components/gate-profile-chrome";
import NativeOperations from "@/components/work-hub/native-operations";
import WorkHubAvailability from "@/components/work-hub/work-availability";
import { ManagedCrews } from "@/components/implementation-a/managed-crews";
import { Assets } from "@/components/implementation-a/assets";
import { Subscriptions } from "@/components/implementation-a/subscriptions";
import { ImportExportTools } from "@/components/work-hub/import-export";

import { FilesAndNotes } from "@/components/work-hub/files-and-notes";
import { WorkHubExactItem } from "@/components/work-hub/exact-item";
import { WorkPlanDetail, isWorkPlanDescription } from "@/components/work-hub/plan-detail";
import { WorkHubCalls } from "@/components/work-hub/calls";
import { MeetingParticipants } from "@/components/work-hub/meeting-participants";
import { useTranslation } from "react-i18next";
import { WorkHubAwaySettings } from "@/components/work-hub/away-settings";
import NativeTodaySlot from "@/components/work-hub/native-today-slot";
import { CollaborationWorkspace } from "@/components/work-hub/collaboration";
import { WorkHubHome as ActivityWorkspace } from "@/components/work-hub/home";
import WorkCalendar, { monthCalendarDays } from "@/components/work-hub/work-calendar";
import { localDateKey } from "@/components/work-hub/calendar-views";
import { calendarDayFromSearch, calendarWorkerFromSearch } from "@/lib/calendar-day-link";
import { readDashboardShiftHours, readEmployeeCalendarContext } from "@/lib/dashboard-shift-hours";
import CalendarSummaryCards from "@/components/work-hub/calendar-summary-cards";
import SiteShiftAdministration from "@/components/work-hub/site-shift-administration";
import {RequestShiftCoverage} from "@/components/work-hub/request-shift-coverage";
import {CoverageAcknowledgments} from "@/components/work-hub/coverage-acknowledgments";
import ProjectTimeline from "@/components/work-hub/project-timeline";
import CalendarCreateCards from "@/components/work-hub/calendar-create-cards";
import CalendarTaskFlyout from "@/components/work-hub/calendar-task-flyout";
import GateCalendarScheduling from "@/components/work-hub/gate-calendar-scheduling";
import GateCalendarStaffingWatch from "@/components/gate-calendar-staffing-watch";
import { canAdministerCalendar } from "@/lib/calendar-action-permissions";
import DayAgendaDialog from "@/components/work-hub/day-agenda-dialog";
import "@/components/current-theme-page.css";
import { AssistantPanel } from "@/components/assistant-panel";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Redirect, useLocation, useSearch } from "wouter";
import {
  CalendarDays,
  Eye,
  CheckSquare2,
  FileText,
  Link2,
  MessageSquare,
  Search,
  Headphones,
  ClipboardList,
  ListChecks,
  Library,
  CalendarClock,
  UserRoundCheck,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import MeetingWorkspace from "@/components/meeting-workspace";
import { LiveMeetingsPanel,LiveMeetingLobby } from "@/components/work-hub/live-meetings";
import MeetingInvitationResponse from "@/components/meeting-invitation-response";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/use-auth";
import {
  canManageWorkHubChannels,
  commandEnvelope,
  createWorkHubOperationId,
  isWorkHubAdmin,
  isWorkHubScheduler,
  ownerForUser,
  normalizeWorkHubSearchResponse,
  workHubModulePath,
  workHubRequest,
  type WorkHubSearchResponse,
} from "@/lib/work-hub-client";
import {
  BrandedInput,
  BrandedSelect,
  WorkHubCardTitle,
  WorkHubPageHeading,
  WorkHubSurface,

} from "@/components/work-hub/chrome";

const MODULES = {
  channels: [
    "Channels",
    "Contextual conversations and durable notes.",
    MessageSquare,
  ],
  calendar: [
    "Calendar",
    "Shifts, tasks, and meetings in one operational timeline.",
    CalendarDays,
  ],
  files: [
    "File Library",
    "Tenant-owned files and versioned working notes.",
    FileText,
  ],
  meetings: [
    "Meetings",
    "Scheduling, attendance, consent, chat, and catch-up records.",
    Headphones,
  ],
  search: ["Search", "Permission-filtered discovery across Work Hub.", Search],
  settings: [
    "Import & Export",
    "Move billing and payroll files in and out of VNDRLY.",
    Link2,
  ],
} as const;
type ModuleKey = keyof typeof MODULES;
type Row = Record<string, any>;
const parseIds = (value: string) =>
  value
    .split(",")
    .map(Number)
    .filter((v) => Number.isInteger(v) && v > 0);
const displayDate = (value: unknown) =>
  value ? new Date(String(value)).toLocaleString() : "No date";

function Notice({ error }: { error: unknown }) {
  return error ? (
    <p
      role="alert"
      className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900"
    >
      {error instanceof Error ? error.message : "Request failed"}
    </p>
  ) : null;
}
function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Shell({
  module,
  children,
  titleOverride,
}: {
  module: ModuleKey;
  children: ReactNode;
  titleOverride?: string;
}) {
  const [title, description] = MODULES[module];
  return (
    <section
      className={`mx-auto max-w-7xl p-4 ${["settings", "search"].includes(module) ? "md:p-6 hub-compact-forms" : "md:p-8"}`}
      data-testid={`work-hub-${module}`}
    >
      <WorkHubPageHeading
        module={module}
        title={titleOverride ?? title}
        description={module === "calendar" && embeddedIosGatePage ? undefined : description}
        className="mb-6"
      />
      {module === "settings" ? <div className="hub-settings-cards">{children}</div> : children}
    </section>
  );
}
function useOwner() {
  const { user } = useAuth();
  return ownerForUser(user);
}
function useCommand(path: string, key: unknown[]) {
  const owner = useOwner();
  const qc = useQueryClient();
  return {
    owner,
    command: useMutation({
      mutationFn: ({
        payload,
        expectedVersion,
        context,
        method = "POST",
      }: Row) =>
        workHubRequest(path, {
          method,
          body: JSON.stringify(
            commandEnvelope(
              owner!,
              payload,
              createWorkHubOperationId(),
              expectedVersion,
              context,
            ),
          ),
        }),
      onSuccess: () => qc.invalidateQueries({ queryKey: key }),
    }),
  };
}

function Channels() {
  const { user } = useAuth();
  const owner = ownerForUser(user);
  const canManageChannels = canManageWorkHubChannels(user);
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string>();
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<
    "organization" | "private" | "group"
  >("organization");
  const [body, setBody] = useState("");
  const [note, setNote] = useState({ title: "", body: "" });
  const [inviteEmail, setInviteEmail] = useState("");
  const [guidance, setGuidance] = useState<string>();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const channels = useQuery<Row[]>({
    queryKey: ["work-hub", "channels"],
    queryFn: () => workHubRequest("/channels"),
  });
  const active = selected;
  const messages = useQuery<Row[]>({
    queryKey: ["work-hub", "messages", active],
    queryFn: () => workHubRequest(`/channels/${active}/messages`),
    enabled: !!active,
  });
  const notes = useQuery<Row[]>({
    queryKey: ["work-hub", "notes", active],
    queryFn: () => workHubRequest(`/channels/${active}/notes`),
    enabled: !!active,
  });
  const members = useQuery<Row[]>({
    queryKey: ["work-hub", "channel-members", active],
    queryFn: () => workHubRequest(`/channels/${active}/members`),
    enabled: !!active,
  });
  const create = useMutation({
    mutationFn: () =>
      workHubRequest("/channels", {
        method: "POST",
        body: JSON.stringify(commandEnvelope(owner!, { name, visibility })),
      }),
    onSuccess: (result: Row) => {
      setName("");
      setGuidance(undefined);
      if (result?.resource?.id) setSelected(result.resource.id);
      qc.invalidateQueries({ queryKey: ["work-hub", "channels"] });
    },
  });
  const invite = useMutation({
    mutationFn: () =>
      workHubRequest(`/channels/${active}/members`, {
        method: "POST",
        body: JSON.stringify({ email: inviteEmail }),
      }),
    onSuccess: () => {
      setInviteEmail("");
      setGuidance(
        "Participant added. The channel will appear in their Work Hub.",
      );
      qc.invalidateQueries({
        queryKey: ["work-hub", "channel-members", active],
      });
    },
  });
  const send = useMutation({
    mutationFn: () =>
      workHubRequest(`/channels/${active}/messages`, {
        method: "POST",
        body: JSON.stringify(
          commandEnvelope(owner!, { body, mentionUserIds: [] }),
        ),
      }),
    onSuccess: () => {
      setBody("");
      qc.invalidateQueries({ queryKey: ["work-hub", "messages", active] });
    },
  });
  const saveNote = useMutation({
    mutationFn: () =>
      workHubRequest(`/channels/${active}/notes`, {
        method: "POST",
        body: JSON.stringify(commandEnvelope(owner!, note)),
      }),
    onSuccess: () => {
      setNote({ title: "", body: "" });
      qc.invalidateQueries({ queryKey: ["work-hub", "notes", active] });
    },
  });
  const remove = useMutation({
    mutationFn: () =>
      workHubRequest(`/channels/${active}`, {
        method: "DELETE",
        body: JSON.stringify(commandEnvelope(owner!, {})),
      }),
    onSuccess: () => {
      setDeleteOpen(false);
      setSelected(undefined);
      setGuidance("Channel deleted.");
      qc.invalidateQueries({ queryKey: ["work-hub", "channels"] });
    },
  });
  return (
    <Shell module="channels">
      <div className="grid gap-4">
        <Card>
          <CardHeader>
            <CardTitle><WorkHubCardTitle icon={MessageSquare}>Channels</WorkHubCardTitle></CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            <form
              className="grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!canManageChannels) {
                  setGuidance(
                    "Only an organization administrator can create a channel.",
                  );
                  return;
                }
                if (!owner) {
                  setGuidance(
                    "Choose an organization before creating a channel.",
                  );
                  return;
                }
                if (!name.trim()) {
                  setGuidance("Enter a channel name first.");
                  return;
                }
                create.mutate();
              }}
            >
              <div className="flex gap-2">
                <Input
                  aria-label="Channel name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="New channel"
                />
                <WorkHubMiniCardButton
                  type="submit"
                  data-tone="brand"
                  disabled={create.isPending}
                  className="min-w-20"
                >
                  Add
                </WorkHubMiniCardButton>
              </div>
              <select
                aria-label="Channel access"
                className="h-9 rounded-md border bg-background px-3 text-sm"
                value={visibility}
                onChange={(e) =>
                  setVisibility(e.target.value as typeof visibility)
                }
              >
                <option value="organization">
                  Everyone in this organization
                </option>
                <option value="private">Private channel</option>
                <option value="group">Invited group</option>
              </select>
            </form>
            <Notice error={channels.error ?? create.error} />
            {guidance && (
              <p role="status" className="text-xs text-muted-foreground">
                {guidance}
              </p>
            )}
            {channels.data?.map((c) => (
              <WorkHubMiniCardButton
                key={c.id}
                data-tone="brand"
                className="w-full justify-start"
                onClick={() => setSelected(c.id)}
              >
                # {c.name}
              </WorkHubMiniCardButton>
            ))}
            {!channels.data?.length && <Empty>No channels yet.</Empty>}
            {active && canManageChannels && (
              <form
                className="mt-3 grid gap-2 border-t pt-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!inviteEmail.trim()) {
                    setGuidance("Enter the participant's VNDRLY email first.");
                    return;
                  }
                  invite.mutate();
                }}
              >
                <p className="text-xs font-semibold">Invite participants</p>
                <Input
                  type="email"
                  aria-label="Participant email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="name@company.com"
                />
                <WorkHubMiniCardButton
                  type="submit"
                  data-tone="brand"
                  disabled={invite.isPending}
                >
                  Invite
                </WorkHubMiniCardButton>
                <Notice error={invite.error} />
                {members.data?.map((member) => (
                  <p
                    key={member.id}
                    className="truncate text-xs text-muted-foreground"
                  >
                    {member.displayName} · {member.email ?? "VNDRLY user"}
                  </p>
                ))}
              </form>
            )}
          </CardContent>
        </Card>
        {active && (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <CardTitle><WorkHubCardTitle icon={MessageSquare}>Conversation</WorkHubCardTitle></CardTitle>
                {canManageChannels && (
                  <WorkHubMiniCardButton
                    data-tone="red"
                    aria-label="Delete channel"
                    onClick={() => setDeleteOpen(true)}
                  >
                    Delete channel
                  </WorkHubMiniCardButton>
                )}
              </div>
            </CardHeader>
            <CardContent className="grid gap-3">
              <Notice error={messages.error ?? send.error} />
              <div className="max-h-[52vh] space-y-2 overflow-auto">
                {messages.data?.map((m) => (
                  <article key={m.id} className="rounded-lg border p-3">
                    <p className="whitespace-pre-wrap text-sm">{m.body}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      User {m.authorUserId} · {displayDate(m.createdAt)} · v
                      {m.version}
                    </p>
                  </article>
                ))}
              </div>
              <form
                className="grid gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!active) {
                    setGuidance(
                      "Create or select a channel before sending a message.",
                    );
                    return;
                  }
                  if (!body.trim()) {
                    setGuidance("Write a message first.");
                    return;
                  }
                  send.mutate();
                }}
              >
                <Textarea
                  aria-label="Message"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write a message…"
                />
                <WorkHubMiniCardButton
                  type="submit"
                  data-tone="brand"
                  disabled={send.isPending}
                >
                  Send message
                </WorkHubMiniCardButton>
              </form>
            </CardContent>
          </Card>
        )}
        {active && (
          <Card>
            <CardHeader>
              <CardTitle><WorkHubCardTitle icon={FileText}>Channel notes</WorkHubCardTitle></CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              {notes.data?.map((n) => (
                <article key={n.id} className="rounded-lg border p-3">
                  <strong>{n.title}</strong>
                  <p className="text-sm text-muted-foreground">{n.body}</p>
                </article>
              ))}
              <form
                className="grid gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!active) {
                    setGuidance(
                      "Create or select a channel before saving a note.",
                    );
                    return;
                  }
                  if (!note.title.trim() || !note.body.trim()) {
                    setGuidance("Add both a note title and note text first.");
                    return;
                  }
                  saveNote.mutate();
                }}
              >
                <Input
                  aria-label="Note title"
                  value={note.title}
                  onChange={(e) => setNote({ ...note, title: e.target.value })}
                  placeholder="Note title"
                />
                <Textarea
                  aria-label="Note body"
                  value={note.body}
                  onChange={(e) => setNote({ ...note, body: e.target.value })}
                  placeholder="Durable context"
                />
                <WorkHubMiniCardButton
                  type="submit"
                  data-tone="brand"
                  disabled={saveNote.isPending}
                >
                  Save note
                </WorkHubMiniCardButton>
              </form>
            </CardContent>
          </Card>
        )}
        <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <AlertDialogContent className="hub-form-dialog">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this channel?</AlertDialogTitle>
              <AlertDialogDescription>
                The channel will be removed from participant views. Its audit
                history is retained.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel asChild>
                <WorkHubMiniCardButton data-tone="image">Cancel</WorkHubMiniCardButton>
              </AlertDialogCancel>
              <AlertDialogAction asChild>
                <WorkHubMiniCardButton
                  data-tone="red"
                  onClick={() => remove.mutate()}
                  disabled={remove.isPending}
                >
                  {remove.isPending ? "Deleting…" : "Delete channel"}
                </WorkHubMiniCardButton>
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </Shell>
  );
}

function PrivateStash() {
  const {user}=useAuth();
  const access=useQuery<{allowed:boolean}>({queryKey:["work-hub","private-stash",user?.userId,user?.activeMembershipId],queryFn:()=>workHubRequest("/stash"),enabled:!!user,retry:false,staleTime:0,gcTime:0});
  if(access.isPending)return null;
  if(!access.data?.allowed)return <Redirect to="/work-hub" replace />;
  return <CalendarModule stash />;
}

export function CalendarModule({stash=false,dashboard=false}:{stash?:boolean;dashboard?:boolean}={}) {
  const { user } = useAuth();
  const search = useSearch(), employeeLink = calendarWorkerFromSearch(search), employeeView = employeeLink.requested;
  const canManage = canAdministerCalendar(user) && !employeeView;
  const companyOperations = useQuery<{ categories: string[] }>({ queryKey: ["company-operations", user?.vendorId], enabled: !!user?.vendorId && !["gatekeeper", "gate_supervisor"].includes(user?.vendorRole ?? ""),
    queryFn: async () => { const response = await fetch(`/api/company-operations?vendorId=${user!.vendorId}`, { credentials: "include" }); if (!response.ok) throw new Error("Company operations unavailable"); return response.json(); } });
  const gateCompany = ["gatekeeper", "gate_supervisor"].includes(user?.vendorRole ?? "") || companyOperations.data?.categories.includes("gate") === true;
  const canDefineGateShifts = gateCompany && (canManage || user?.vendorRole === "gate_supervisor" && !user.managedSubcontractor);
  const personalGatekeeper = !isWorkHubAdmin(user) && (user?.vendorRole === "gatekeeper" || user?.role === "field_employee");
  const context = [user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId];
  const clockOwner = ownerForUser(user);
  const employeeContext = useQuery({
    queryKey: ["work-hub", "employee-calendar-context", ...context, employeeLink.userId],
    queryFn: ({ signal }) => readEmployeeCalendarContext({ userId: user!.userId, owner: clockOwner! }, employeeLink.userId!, path => workHubRequest(path, { signal, cache: "no-store" })),
    enabled: Boolean(employeeView && employeeLink.userId && user && clockOwner), retry: false, refetchInterval: 15000,
  });
  const calendarReady = !employeeView || Boolean(employeeContext.data && !employeeContext.isError && employeeLink.userId);
  const clockWorkerId = employeeView ? employeeLink.userId : user?.userId;
  const linkedDay = calendarDayFromSearch(search);
  const [month, setMonth] = useState(() => { const date = linkedDay ? new Date(`${linkedDay}T12:00:00`) : new Date(); return new Date(date.getFullYear(), date.getMonth(), 1); });
  const [selectedDay, setSelectedDay] = useState(() => linkedDay ?? localDateKey(new Date()));
  useEffect(() => {
    if (linkedDay) { const date = new Date(`${linkedDay}T12:00:00`); setSelectedDay(linkedDay); setMonth(new Date(date.getFullYear(), date.getMonth(), 1)); }
  }, [linkedDay]);
  const [agendaOpen, setAgendaOpen] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const visibleDays = monthCalendarDays(month);
  const start = visibleDays[0];
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 42);
  const calendar = useQuery<Row>({
    queryKey: ["work-hub", "calendar", ...context, employeeLink.userId, start.toISOString(), end.toISOString()],
    enabled: calendarReady,
    queryFn: () =>
      workHubRequest(
        `/calendar?start=${start.toISOString()}&end=${end.toISOString()}${employeeView || personalGatekeeper ? `&workerUserId=${employeeView ? employeeLink.userId : user?.userId}` : ""}`,
      ),
  });
  const operations = useOperationalCalendar(start.toISOString(), end.toISOString(), !employeeView && !personalGatekeeper);
  const filterPeople = useQuery<Row[]>({queryKey:["work-hub","calendar-filter-people",...context],queryFn:()=>workHubRequest("/people"),enabled:!employeeView && !personalGatekeeper,retry:false});
  const recordedHours = useQuery({
    queryKey: ["work-hub", "calendar-recorded-shifts", ...context, clockWorkerId, start.toISOString(), end.toISOString()],
    queryFn: ({ signal }) => readDashboardShiftHours({ userId: clockWorkerId!, owner: clockOwner!, start: start.toISOString(), end: end.toISOString() }, path => workHubRequest(path, { signal, cache: "no-store" })),
    enabled: Boolean(user && clockOwner && calendarReady && clockWorkerId), retry: false, refetchInterval: 15000,
  });
  const channelSummary = useQuery<Row[]>({
    queryKey: ["work-hub", "channels", ...context],
    enabled: !employeeView,
    queryFn: () => workHubRequest("/channels"),
  });
  const { owner, command } = useCommand("/shifts", ["work-hub", "calendar"]);
  const [form, setForm] = useState({
    title: "",
    startsAt: "",
    endsAt: "",
    assignees: "",
    calendarType: "company",
    projectName: "",
    milestoneStatus: "upcoming",
    percentComplete: "0",
    sharedWith: "",
    siteId: "",
    instructions: "",
    dependencyTitle: "",
    blockers: "",
    ownerUserId: "",
    afeCode: "",
    ticketNumber: "",
    budgetAmount: "",
    budgetUsedAmount: "",
    invoicedAmount: "",
    invoiceReference: "",
  });
  const [calendarFilters, setCalendarFilters] = useState({
    search: "",
    employee: "all",
    site: "all",
    kind: "all",
    status: "all",
  });
  const items = useMemo(
    () =>
      [
        ...(calendarReady ? recordedHours.data?.shifts ?? [] : []).map(shift => ({ id: `workday-${shift.id}`, workdayId: shift.id, workerUserId: clockWorkerId, employeeName: employeeView ? employeeContext.data?.employee.name : user?.displayName, recordedShift: true, title: employeeView ? `${employeeContext.data?.employee.name} — recorded shift` : "My recorded shift", kind: "Shift", startsAt: shift.startedAt, endsAt: shift.endedAt, timezone: shift.timezone, status: shift.state, recordedMilliseconds: shift.milliseconds })),
        ...(!employeeView && !personalGatekeeper ? operations.data?.items ?? [] : []).map(item => ({ ...item, kind: item.kind === "field_ticket" ? "Field Ticket" : "Fleet Run" })),
        ...(calendarReady ? calendar.data?.shifts ?? [] : []).map((x: Row) => ({
          ...x.item,
          kind: "Shift",
        })),
        ...(calendarReady ? calendar.data?.tasks ?? [] : []).map((x: Row) => ({
          ...x.item,
          startsAt: x.item.gateHopper?.completedAt ?? x.item.dueAt,
          description: x.item.gateHopper?.completionNote ?? x.item.description,
          employeeName: x.item.employeeName,
          kind: "Task",
        })),
        ...(calendarReady ? calendar.data?.meetings ?? [] : []).map((x: Row) => ({
          ...x.item.occurrence,
          title: x.item.meeting.title,
          kind: "Meeting",
        })),
      ].sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt))),
    [calendar.data, operations.data, recordedHours.data, calendarReady, employeeView, personalGatekeeper, clockWorkerId, employeeContext.data, user?.displayName],
  );
  const filteredItems = useMemo(() => {
    const needle = calendarFilters.search.trim().toLowerCase();
    return items.filter((item) => {
      const site = String(item.siteName ?? item.locationName ?? "");
      const status = String(item.scheduleStatus ?? item.status ?? item.milestoneStatus ?? "");
      const searchable = [
        item.title,
        item.projectName,
        item.employeeName,
        item.crewName,
        item.subcontractorName,
        site,
      ].filter(Boolean).join(" ").toLowerCase();
      return (!needle || searchable.includes(needle))
        && (calendarFilters.employee === "all" || item.assigneeUserIds?.includes(Number(calendarFilters.employee)) || item.assigneeUserId === Number(calendarFilters.employee) || item.workerUserId === Number(calendarFilters.employee))
        && (calendarFilters.site === "all" || site === calendarFilters.site)
        && (calendarFilters.kind === "all" || item.kind === calendarFilters.kind)
        && (calendarFilters.status === "all" || status === calendarFilters.status || item.assignmentStatuses?.includes(calendarFilters.status));
    });
  }, [calendarFilters, items]);
  const calendarSites = Array.from(new Set(items.map((item) => String(item.siteName ?? item.locationName ?? "")).filter(Boolean))).sort();
  const calendarEmployees = [...new Map([...(filterPeople.data ?? []).map((person:Row)=>({userId:person.id,name:person.displayName ?? person.name ?? person.email})),...items.flatMap(item => item.assignees ?? (item.assigneeUserId && item.employeeName ? [{userId:item.assigneeUserId,name:item.employeeName}] : []))].filter((person:Row)=>person.userId && person.name).map((person: Row)=>[String(person.userId),person])).values()].sort((a:Row,b:Row)=>String(a.name).localeCompare(String(b.name))) as Row[];
  const calendarStatuses = Array.from(new Set(items.flatMap((item) => [String(item.scheduleStatus ?? item.status ?? item.milestoneStatus ?? ""), ...(item.assignmentStatuses ?? [])]).filter(Boolean))).sort();
  const dateKey = (value: unknown) => value ? localDateKey(new Date(String(value))) : "";
  const selectedItems = filteredItems.filter((item) => dateKey(item.startsAt) === selectedDay);
  const nativeAway = embeddedIosGatePage && new URLSearchParams(search).get("gateNativeAway") === "1";
  const nativeProjectTimeline = embeddedIosGatePage && new URLSearchParams(search).get("gateNativeProjectTimeline") === "1";
  const showShelved = stash || embeddedIosGatePage;
  const awayReplies = showShelved && !employeeView && user?.userId && clockOwner ? nativeAway ? <NativeTodaySlot card="away" /> : (
    <WorkHubAwaySettings miniCard key={`${user.userId}:${user.role}:${user.activeMembershipId}:${user.vendorId}:${user.partnerId}`}
      identity={`${user.userId}:${user.role}:${user.activeMembershipId}:${user.vendorId}:${user.partnerId}`}
      actorId={user.userId} owner={clockOwner} />
  ) : null;
  const content = (
      <WorkHubFullscreenProvider><div className="hub-calendar-page" data-testid="work-hub-calendar-layout">
        {!stash && <>
        {!dashboard && !employeeView && <WorkdayControls />}
        {!dashboard && !employeeView && <GateCalendarStaffingWatch search={search} />}
        {!dashboard && user?.vendorId && <CoverageAcknowledgments owner={{type:"vendor",id:user.vendorId}} userId={user.userId} />}
        {employeeView && <p role={employeeContext.isError || !employeeLink.userId ? "alert" : "status"}>{employeeContext.isError || !employeeLink.userId ? "Employee calendar is unavailable or your access has changed." : employeeContext.data ? `${employeeContext.data.employee.name} — employee calendar` : "Loading employee calendar…"}</p>}
        {dashboard && <WorkCalendar month={month} selectedDay={selectedDay} items={filteredItems}
          beforeFilters={!employeeView && <CalendarSummaryCards scheduleUnavailable={calendar.isError || calendar.isPending} shifts={filteredItems.filter(item=>item.kind==="Shift")} meetings={filteredItems.filter(item=>item.kind==="Meeting")}/>}
          afterCalendar={embeddedIosGatePage ? awayReplies : undefined}
          showInlineDay={employeeView || personalGatekeeper || Boolean(linkedDay)}
          scheduleControl={!employeeView && clockOwner ? <><GateCalendarScheduling key={`${user?.userId}:${clockOwner.type}:${clockOwner.id}`} owner={clockOwner} canDefine={canDefineGateShifts} selectedDay={selectedDay} />{!gateCompany && canManage && <SiteComMiniButton icon={<Eye aria-hidden="true" />} aria-label="Shift scheduler" title="Shift scheduler" aria-expanded={scheduling} onClick={() => setScheduling(current => !current)} />}</> : undefined}
          taskControl={!employeeView && clockOwner && canManage ? <CalendarTaskFlyout key={`${user?.userId}:${clockOwner.type}:${clockOwner.id}`} owner={clockOwner} canAssign iconOnly /> : undefined}
          personalShifts={personalGatekeeper && !employeeView && user?.vendorId ? <RequestShiftCoverage key={`${user.userId}:${selectedDay}`} userId={user.userId} owner={{type:"vendor",id:user.vendorId}} day={selectedDay} /> : undefined}
          onSelectDay={day => { setSelectedDay(day); const date = new Date(`${day}T12:00:00`); setMonth(new Date(date.getFullYear(), date.getMonth(), 1)); }}
          onOpenDay={() => setAgendaOpen(true)}
          onSchedule={canManage ? () => setScheduling(current => !current) : undefined}
          scheduling={scheduling} loading={(employeeView && Boolean(employeeLink.userId) && employeeContext.isPending) || (calendarReady && (calendar.isPending || (!employeeView && Boolean(user?.vendorId) && operations.isPending) || (Boolean(clockOwner) && recordedHours.isPending)))}
          unavailable={(employeeView && (employeeContext.isError || !employeeLink.userId)) || calendar.isError || (!employeeView && (operations.isError || Boolean(operations.data?.unavailable.length))) || recordedHours.isError}
          filters={<>
      <Card className="border-0 bg-white shadow-none" style={{ borderColor: "var(--brand-primary)" }} data-testid="calendar-operational-filters">
        <ContentCardHeader title="Filter schedules" spanish="Filtrar horarios" />
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
          <BrandedInput aria-label="Filter employees, crews, or subcontractors" placeholder="Employee, crew, or subcontractor" value={calendarFilters.search} onChange={(event) => setCalendarFilters({ ...calendarFilters, search: event.target.value })} />
          <SiteComSelect aria-label="Filter by employee" value={calendarFilters.employee} onChange={event=>setCalendarFilters({...calendarFilters,employee:event.target.value})}>
            <option value="all">All employees</option>
            {calendarEmployees.map(person=><option key={person.userId} value={person.userId}>{person.name}</option>)}
          </SiteComSelect>
          <SiteComSelect aria-label="Filter by site" value={calendarFilters.site} onChange={(event) => setCalendarFilters({ ...calendarFilters, site: event.target.value })}>
            <option value="all">All sites</option>
            {calendarSites.map((site) => <option key={site} value={site}>{site}</option>)}
          </SiteComSelect>
          <SiteComSelect aria-label="Filter by calendar item type" value={calendarFilters.kind} onChange={(event) => setCalendarFilters({ ...calendarFilters, kind: event.target.value })}>
            <option value="all">All work</option>
            <option value="Shift">Shifts</option>
            <option value="Meeting">Meetings</option>
            <option value="Task">Tasks</option><option value="Field Ticket">Field Tickets</option><option value="Fleet Run">Fleet Runs</option>
          </SiteComSelect>
          <SiteComSelect aria-label="Filter by status" value={calendarFilters.status} onChange={(event) => setCalendarFilters({ ...calendarFilters, status: event.target.value })}>
            <option value="all">All statuses</option>
            {calendarStatuses.map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}
          </SiteComSelect>
        </CardContent>
      </Card>
          </>}
        />}
        </>}
        {stash && !employeeView && <SiteShiftAdministration gateDefinitions={companyOperations.data?.categories.includes("gate")===true} />}
        <div className="hub-calendar-create-cards grid gap-4">
          {scheduling && form.calendarType === "project" && canManage && (
            <Card id="create-shift-card" className="border-2 border-[color:var(--brand-primary)] bg-white">
              <CardHeader>
                <CardTitle><WorkHubCardTitle icon={CalendarDays}>{stash ? "Create project milestone" : "Create shift"}</WorkHubCardTitle></CardTitle>
              </CardHeader>
              <CardContent>
                <form
                  className="grid gap-3 [&_input]:rounded-full [&_input]:border-2 [&_input]:border-[color:var(--brand-primary)] [&_input]:bg-white [&_select]:rounded-full [&_select]:border-2 [&_select]:border-[color:var(--brand-primary)] [&_select]:bg-white"
                  onSubmit={(e) => {
                    e.preventDefault();
                    command.mutate({
                      context:
                        user?.vendorRole === "gate_supervisor"
                          ? { kind: "gate", id: Number(form.siteId) }
                          : undefined,
                      payload: {
                        title: form.title,
                        startsAt: new Date(form.startsAt).toISOString(),
                        endsAt: new Date(form.endsAt).toISOString(),
                        timezone:
                          Intl.DateTimeFormat().resolvedOptions().timeZone,
                        open: false,
                        assigneeUserIds: parseIds(form.assignees),
                        qualificationCodes: [],
                        calendarType: form.calendarType,
                        projectName: form.projectName || null,
                        milestoneStatus: form.milestoneStatus,
                        percentComplete: Number(form.percentComplete) || 0,
                        sharedWithUserIds: parseIds(form.sharedWith),
                        instructions: form.instructions || null,
                        dependencyTitle: form.dependencyTitle || null,
                        blockers: form.blockers || null,
                        ownerUserId: form.ownerUserId ? Number(form.ownerUserId) : null,
                        afeCode: form.afeCode || null,
                        ticketNumber: form.ticketNumber || null,
                        budgetAmount: form.budgetAmount ? Number(form.budgetAmount) : null,
                        budgetUsedAmount: form.budgetUsedAmount ? Number(form.budgetUsedAmount) : null,
                        invoicedAmount: form.invoicedAmount ? Number(form.invoicedAmount) : null,
                        invoiceReference: form.invoiceReference || null,
                      },
                    });
                  }}
                >
                  <Field label="Title">
                    <Input
                      value={form.title}
                      onChange={(e) =>
                        setForm({ ...form, title: e.target.value })
                      }
                      required
                    />
                  </Field>
                  <Field label="Starts">
                    <Input
                      type="datetime-local"
                      value={form.startsAt}
                      onChange={(e) =>
                        setForm({ ...form, startsAt: e.target.value })
                      }
                      required
                    />
                  </Field>
                  <Field label="Ends">
                    <Input
                      type="datetime-local"
                      value={form.endsAt}
                      onChange={(e) =>
                        setForm({ ...form, endsAt: e.target.value })
                      }
                      required
                    />
                  </Field>
                  <Field label="Assignee user IDs">
                    <Input
                      value={form.assignees}
                      onChange={(e) =>
                        setForm({ ...form, assignees: e.target.value })
                      }
                      placeholder="12,18"
                    />
                  </Field>
                  {user?.vendorRole === "gate_supervisor" && (
                    <Field label="Assigned site ID">
                      <Input
                        type="number"
                        min="1"
                        value={form.siteId}
                        onChange={(e) =>
                          setForm({ ...form, siteId: e.target.value })
                        }
                        required
                      />
                    </Field>
                  )}
                  <Field label="Calendar">
                    <select
                      className="h-10 rounded-full border-2 border-[color:var(--brand-primary)] bg-white px-3"
                      value={form.calendarType}
                      onChange={(e) =>
                        setForm({ ...form, calendarType: e.target.value })
                      }
                    >
                      <option value="company">Internal company</option>
                      <option value="project">Shared project</option>
                    </select>
                  </Field>
                  {form.calendarType === "project" && (
                    <>
                      <Field label="Project name">
                        <Input
                          value={form.projectName}
                          onChange={(e) =>
                            setForm({ ...form, projectName: e.target.value })
                          }
                          required
                        />
                      </Field>
                      <Field label="Milestone status">
                        <select
                          className="h-10 rounded-full border-2 border-[color:var(--brand-primary)] bg-white px-3"
                          value={form.milestoneStatus}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              milestoneStatus: e.target.value,
                            })
                          }
                        >
                          <option value="upcoming">Upcoming</option>
                          <option value="in_progress">In progress</option>
                          <option value="completed">Completed</option>
                          <option value="blocked">Blocked</option>
                          <option value="overdue">Overdue</option>
                        </select>
                      </Field>
                      <Field label="Percent complete">
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          value={form.percentComplete}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              percentComplete: e.target.value,
                            })
                          }
                        />
                      </Field>
                      <Field label="Share with user IDs">
                        <Input
                          value={form.sharedWith}
                          onChange={(e) =>
                            setForm({ ...form, sharedWith: e.target.value })
                          }
                          placeholder="Invited partner or vendor users"
                        />
                      </Field>
                      <Field label="Milestone owner user ID">
                        <Input type="number" min="1" value={form.ownerUserId} onChange={(e) => setForm({ ...form, ownerUserId: e.target.value })} placeholder="Person responsible" />
                      </Field>
                      <Field label="Instructions">
                        <Input value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} placeholder="What must be completed" />
                      </Field>
                      <Field label="Immediate dependency or handoff">
                        <Input value={form.dependencyTitle} onChange={(e) => setForm({ ...form, dependencyTitle: e.target.value })} placeholder="What comes before or after" />
                      </Field>
                      <Field label="Blockers">
                        <Input value={form.blockers} onChange={(e) => setForm({ ...form, blockers: e.target.value })} placeholder="Known blockers" />
                      </Field>
                      <Field label="Linked ticket number">
                        <Input value={form.ticketNumber} onChange={(e) => setForm({ ...form, ticketNumber: e.target.value })} />
                      </Field>
                      <Field label="AFE code">
                        <Input value={form.afeCode} onChange={(e) => setForm({ ...form, afeCode: e.target.value })} />
                      </Field>
                      <Field label="Project budget">
                        <Input type="number" min="0" step="0.01" value={form.budgetAmount} onChange={(e) => setForm({ ...form, budgetAmount: e.target.value })} />
                      </Field>
                      <Field label="Budget used">
                        <Input type="number" min="0" step="0.01" value={form.budgetUsedAmount} onChange={(e) => setForm({ ...form, budgetUsedAmount: e.target.value })} />
                      </Field>
                      <Field label="Invoiced amount">
                        <Input type="number" min="0" step="0.01" value={form.invoicedAmount} onChange={(e) => setForm({ ...form, invoicedAmount: e.target.value })} />
                      </Field>
                      <Field label="Invoice reference">
                        <Input value={form.invoiceReference} onChange={(e) => setForm({ ...form, invoiceReference: e.target.value })} />
                      </Field>
                    </>
                  )}
                  <Notice error={command.error} />
                  <WorkHubMiniCardButton
                    type="submit"
                    data-tone="brand"
                    disabled={!owner || command.isPending}
                  >
                    {form.calendarType === "project" ? "Create project milestone" : "Publish shift"}
                  </WorkHubMiniCardButton>
                </form>
              </CardContent>
            </Card>
          )}
          {scheduling && canManage && !gateCompany && <CalendarCreateCards owner={owner} />}
        </div>
        <DayAgendaDialog open={agendaOpen} onOpenChange={setAgendaOpen} day={selectedDay} items={selectedItems}
          staffingOwner={canDefineGateShifts && !employeeView && clockOwner?.type === "vendor" ? clockOwner : undefined} />
        {!embeddedIosGatePage && awayReplies}
        {showShelved && !employeeView && (nativeProjectTimeline ? <NativeTodaySlot card="project-timeline" data={{
          start: start.toISOString(), end: end.toISOString(), filters: calendarFilters,
          workerUserId: personalGatekeeper ? user?.userId : undefined,
        }} onAction={({ action }) => { if (action === "invalidate") void calendar.refetch(); }} />
          : <ProjectTimeline unavailable={calendar.isError || calendar.isPending}
          items={filteredItems} canManage={canManage} onCreate={() => {
            setScheduling(true);
            setForm(current => ({ ...current, calendarType: "project" }));
            requestAnimationFrame(() => document.getElementById("create-shift-card")?.scrollIntoView({ behavior: "smooth", block: "start" }));
          }} />)}
        {!dashboard && !stash && !employeeView && <div className="hub-calendar-extras">
          <WorkHubAvailability />
        </div>}
      </div></WorkHubFullscreenProvider>
  );
  return dashboard ? <WorkHubSurface>{content}</WorkHubSurface> : <Shell module="calendar" titleOverride={stash ? "John’s Stash" : undefined}>{content}</Shell>;
}

function TasksModule({ management = false, assignmentsOnly = false }: { management?: boolean; assignmentsOnly?: boolean }) {
  const [showCompleted,setShowCompleted]=useState(false);
  const brand = useBrand();
  const taskSearch = useSearch(), linkedTask = new URLSearchParams(taskSearch).get("task");
  const focusedTask = useRef<HTMLElement>(null);
  const { t } = useTranslation();
  const { user } = useAuth();
  const canManage = isWorkHubAdmin(user) || user?.vendorRole === "office" || user?.vendorRole === "both";
  const [modifyOpen, setModifyOpen] = useState(false);
  const owner = useOwner();
  const qc = useQueryClient();
  const tasks = useQuery<Row[]>({
    queryKey: ["work-hub", "tasks", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, linkedTask],
    queryFn: () => workHubRequest(`/tasks${linkedTask ? `?task=${encodeURIComponent(linkedTask)}` : ""}`),
  });
  useEffect(() => {
    const selected = tasks.data?.find(row => row.id === linkedTask);
    if (!selected) return;
    const completed = selected.status === "completed";
    if (showCompleted !== completed) { setShowCompleted(completed); return; }
    if (assignmentsOnly && !selected.gateHopper) return;
    focusedTask.current?.scrollIntoView({ block: "center" });
    focusedTask.current?.focus({ preventScroll: true });
  }, [assignmentsOnly, linkedTask, tasks.data, showCompleted]);
  const admin = useQuery<Row>({
    queryKey: ["work-hub", "admin", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId],
    queryFn: () => workHubRequest("/admin/checklists"),
    enabled: management && canManage,
    retry: false,
  });
  const required = useQuery<Row>({
    queryKey: ["work-hub", "required-actions"],
    queryFn: () => workHubRequest("/required-actions"),
    enabled: !management,
  });
  const [checklistCreatorOpen, setChecklistCreatorOpen] = useState(false);
  const [selectedChecklist, setSelectedChecklist] = useState("");
  const [editingChecklist, setEditingChecklist] = useState<Row | null>(null);
  const [checklistActionsOpen, setChecklistActionsOpen] = useState(false);
  const removeChecklist = useMutation({
    mutationFn: () => workHubRequest(`/admin/checklists/${selectedChecklist}`, { method: "DELETE", body: JSON.stringify(commandEnvelope(owner!, {})) }),
    onSuccess: () => { setSelectedChecklist(""); void qc.invalidateQueries({ queryKey: ["work-hub", "admin"] }); },
  });
  const [template, setTemplate] = useState({
    kind: "checklist",
    workTypeId: "",
    name: "",
    fields: "Inspect equipment\nConfirm PPE\nRecord exceptions",
  });
  const [formValues, setFormValues] = useState<
    Record<string, Record<string, string>>
  >({});
  const respond = useMutation({
    mutationFn: ({ kind, instance, values, decision, stepId }: Row) =>
      workHubRequest(
        kind === "approval"
          ? `/admin/approvals/${instance.id}/decide`
          : `/${kind}s/${instance.id}/${kind === "form" ? "submit" : "respond"}`,
        {
          method: "POST",
          body: JSON.stringify(
            kind === "approval"
              ? commandEnvelope(owner!, { decision, stepId, ...(formValues[`approval:${stepId}`]?.comment ? { comment: formValues[`approval:${stepId}`].comment } : {}) })
              : commandEnvelope(
                  owner!,
                  kind === "form"
                    ? { values }
                    : { responses: values, complete: true },
                ),
          ),
        },
      ),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ["work-hub", "required-actions"] }),
  });
  const update = useMutation({
    mutationFn: ({ row, status }: Row) =>
      workHubRequest(`/tasks/${row.id}`, {
        method: "PATCH",
        body: JSON.stringify(
          commandEnvelope(owner!, { status }, crypto.randomUUID(), row.version),
        ),
      }),
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: ["work-hub", "tasks"] }),
      qc.invalidateQueries({ queryKey: ["account-next-steps"] }),
    ]),
  });
  const publish = useMutation({
    mutationFn: () =>
      workHubRequest(editingChecklist ? `/admin/checklists/${editingChecklist.id}` : "/admin/checklists", {
        method: editingChecklist ? "PATCH" : "POST",
        body: JSON.stringify(
          commandEnvelope(owner!, {
            name: template.name,
            workTypeId: template.workTypeId === "other" ? null : Number(template.workTypeId),
            definition: template.fields
              .split("\n")
              .filter(Boolean)
              .map((label, index) => ({
                id: `field-${index + 1}`,
                label,
                type: "checkbox",
                required: true,
              })),
          }, crypto.randomUUID(), editingChecklist?.currentVersion),
        ),
      }),
    onSuccess: () => { setChecklistCreatorOpen(false); setEditingChecklist(null); setTemplate(current => ({ ...current, name: "", fields: "", workTypeId: "" })); void qc.invalidateQueries({ queryKey: ["work-hub", "admin"] }); },
  });
  const companyWorkTypes = new Map<string, Row>();
  for (const workType of [...(admin.data?.workTypes ?? [])].sort((a: Row, b: Row) => a.id - b.id)) {
    const name = workType.name.trim().toLocaleLowerCase();
    if (!companyWorkTypes.has(name)) companyWorkTypes.set(name, workType);
  }
  const workTypes = [...companyWorkTypes.values()].sort((a, b) => a.name.localeCompare(b.name));
  const workTypesById = new Map(workTypes.map(workType => [workType.id, workType]));
  const assignmentsCard = (<Card>
          <CardHeader>
            <CardTitle><WorkHubCardTitle icon={ClipboardList}>{assignmentsOnly ? "My Tasks" : t("workHubLibrary.myAssignments")}</WorkHubCardTitle></CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {tasks.data?.filter(row=>row.assigneeUserId === user?.userId && (showCompleted?row.status === "completed":!["completed","cancelled"].includes(row.status))).map((row) => (
              <article data-card-layout key={row.id} ref={row.id === linkedTask ? focusedTask : undefined} tabIndex={row.id === linkedTask ? -1 : undefined} className="rounded-lg border-2 border-primary bg-card p-4">
                <div className="flex justify-between gap-3">
                  <div>
                    <span className="text-xs uppercase text-muted-foreground">
                      {row.priority} · {row.status}
                    </span>
                    <CardHeading as="h2" className="font-semibold">{row.title}</CardHeading>
                    {isWorkPlanDescription(row.description) ? <WorkPlanDetail key={`${user?.userId}:${user?.role}:${user?.activeMembershipId}:${owner?.type}:${owner?.id}:${row.id}`} taskId={row.id} taskVersion={row.version} identity={`${user?.userId}:${user?.role}:${user?.activeMembershipId}:${owner?.type}:${owner?.id}`} /> : <p className="text-sm text-muted-foreground">{row.description}</p>}
                    <p className="text-xs">
                      Assignee {row.assigneeUserId ?? "unassigned"} · Due{" "}
                      {displayDate(row.dueAt)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {row.gateHopper && <Link href={`/work-hub/tasks?task=${row.id}`}>Open gate task</Link>}
                    {row.status === "open" && !row.gateHopper && !isWorkPlanDescription(row.description) && (
                      <ProfileActionButton
                        color="brand"
                        onClick={() =>
                          update.mutate({ row, status: "in_progress" })
                        }
                      >
                        Start
                      </ProfileActionButton>
                    )}
                    {row.status !== "completed" && !row.gateHopper && !isWorkPlanDescription(row.description) && (
                      <ProfileActionButton
                        color="green"
                        onClick={() =>
                          update.mutate({ row, status: "completed" })
                        }
                      >
                        Complete
                      </ProfileActionButton>
                    )}
                  </div>
                </div>
              </article>
            ))}
            {tasks.isError && <Empty>Could not load tasks. Refresh to try again.</Empty>}
          </CardContent>
        </Card>);
  const requiredActionsCard = (<Card className="mt-4">
        <CardHeader className={assignmentsOnly ? "hub-checklists-header" : "flex flex-row flex-wrap items-start justify-between gap-3"} data-card-header-row={assignmentsOnly || undefined}>
          <CardTitle><WorkHubCardTitle icon={ListChecks}>{assignmentsOnly ? "My Checklists" : "My checklists, forms, and approvals"}</WorkHubCardTitle></CardTitle>
          {assignmentsOnly && canManage && <WorkHubMiniCardButton onClick={() => setModifyOpen(true)}>Modify</WorkHubMiniCardButton>}
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {required.data?.checklists?.map(({ instance, template }: Row) => (
            <article data-card-layout key={instance.id} className="rounded-lg border p-4">
              <span className="text-xs uppercase text-muted-foreground">
                Checklist · {instance.status}
              </span>
              <CardHeading as="h3" className="font-semibold">{template.name}</CardHeading>
              <p className="text-xs">
                {instance.snapshot?.length ?? 0} items · Due{" "}
                {displayDate(instance.dueAt)}
              </p>
              {instance.status !== "completed" && (
                <ProfileActionButton
                  className="mt-3"
                  color="green"
                  onClick={() =>
                    respond.mutate({
                      kind: "checklist",
                      instance,
                      values: Object.fromEntries(
                        (instance.snapshot ?? []).map((field: Row) => [
                          field.id,
                          true,
                        ]),
                      ),
                    })
                  }
                >
                  Complete checklist
                </ProfileActionButton>
              )}
            </article>
          ))}
          {!assignmentsOnly && required.data?.forms?.filter(({template}:Row)=>!template.campaignConfig).map(({ instance, template }: Row) => (
            <article data-card-layout key={instance.id} className="rounded-lg border p-4">
              <span className="text-xs uppercase text-muted-foreground">
                Form
              </span>
              <CardHeading as="h3" className="font-semibold">{template.name}</CardHeading>
              <div className="mt-2 grid gap-2">
                {(instance.definitionSnapshot ?? []).map((field: Row) => (
                  <Field key={field.id} label={field.label}>
                    <Input
                      value={formValues[instance.id]?.[field.id] ?? ""}
                      onChange={(e) =>
                        setFormValues({
                          ...formValues,
                          [instance.id]: {
                            ...formValues[instance.id],
                            [field.id]: e.target.value,
                          },
                        })
                      }
                      required={field.required}
                    />
                  </Field>
                ))}
              </div>
              <ProfileActionButton
                className="mt-3"
                color="brand"
                onClick={() =>
                  respond.mutate({
                    kind: "form",
                    instance,
                    values: formValues[instance.id] ?? {},
                  })
                }
              >
                Submit form
              </ProfileActionButton>
            </article>
          ))}
          {!assignmentsOnly && required.data?.approvals?.map(({ request: row, step, ready, definition }: Row) => (
            <article data-card-layout key={step.id} className="rounded-lg border p-4">
              <span className="text-xs uppercase text-muted-foreground">
                Approval · {step.decision ?? "pending"}
              </span>
              <CardHeading as="h3" className="font-semibold">
                {row.subjectType} · {row.subjectId}
                {definition?.stages?.find((stage: Row) => stage.stepOrder === step.stepOrder && stage.approverUserId === step.approverUserId)?.label && ` · ${definition.stages.find((stage: Row) => stage.stepOrder === step.stepOrder && stage.approverUserId === step.approverUserId).label}`}
              </CardHeading>
              {!step.decision && row.status === "pending" && ready !== false && (
                <div className="mt-3">
                  <label className="block text-sm">{t("ticketApproval.comment")}
                    <Input value={formValues[`approval:${step.id}`]?.comment ?? ""} onChange={event => setFormValues(current => ({ ...current, [`approval:${step.id}`]: { comment: event.target.value } }))} />
                  </label>
                <div className="mt-3 flex gap-2">
                  <ProfileActionButton
                    color="green"
                    onClick={() =>
                      respond.mutate({
                        kind: "approval",
                        instance: row,
                        decision: "approved",
                        stepId: step.id,
                      })
                    }
                  >
                    Approve
                  </ProfileActionButton>
                  <ProfileActionButton
                    color="red"
                    disabled={!formValues[`approval:${step.id}`]?.comment?.trim()}
                    onClick={() =>
                      respond.mutate({
                        kind: "approval",
                        instance: row,
                        decision: "rejected",
                        stepId: step.id,
                      })
                    }
                  >
                    Reject
                  </ProfileActionButton>
                </div>
                </div>
              )}
            </article>
          ))}
          {!required.data?.checklists?.length &&
            (assignmentsOnly || (!required.data?.forms?.length && !required.data?.approvals?.length)) && (
              <Empty>{assignmentsOnly ? "No checklists assigned." : "No required actions."}</Empty>
            )}
        </CardContent>
      </Card>);
  if (assignmentsOnly) return <>
    {linkedTask && tasks.data?.some(row => row.id === linkedTask && row.gateHopper && row.assigneeUserId === user?.userId) && <GateTaskHopper taskId={linkedTask} allowCreate={false} personalOnly />}
    {assignmentsCard}{requiredActionsCard}
    {canManage && <Dialog open={modifyOpen} onOpenChange={setModifyOpen}>
      <VendorEditFlyout className="managed-crews-dialog" title="Modify checklists" logoSrc={brand.logoSquareUrl || brand.logoUrl || undefined} logoAlt={`${brand.name} logo`} onClose={() => setModifyOpen(false)}>
        <div className="managed-crews-page"><TasksModule management /></div>
      </VendorEditFlyout>
    </Dialog>}
  </>;
  return (
    <div className="space-y-4" data-testid={management ? "work-hub-task-management" : "work-hub-personal-tasks"}>
      {!management && linkedTask && tasks.data?.some(row => row.id === linkedTask && row.gateHopper && row.assigneeUserId === user?.userId) && <GateTaskHopper taskId={linkedTask} allowCreate={false} personalOnly />}
      {!management && <div className="flex gap-2">{[false,true].map(value=><button key={String(value)} aria-pressed={showCompleted===value} className={showCompleted===value?"font-bold text-primary":"text-foreground"} onClick={()=>setShowCompleted(value)}>{value?"| ":""}{t(value?"workHubLibrary.complete":"workHubLibrary.incomplete")}</button>)}</div>}
      {!management && <AssignedCards completed={showCompleted}/>}
      {!management && <FormCampaignsArea management={false} completed={showCompleted}/>}
      {!management && assignmentsCard}
      {!management && requiredActionsCard}
      {management && canManage && (
        <>
        <Card role="region" aria-label="Created checklists">
          <CardHeader className="hub-checklists-header" data-card-header-row>
            <CardTitle><WorkHubCardTitle icon={ListChecks}>Created checklists</WorkHubCardTitle></CardTitle>
            <div className="crew-dialog-actions">
              <WorkHubMiniCardButton onClick={() => { publish.reset(); setEditingChecklist(null); setTemplate({ kind: "checklist", name: "", fields: "", workTypeId: "" }); setChecklistCreatorOpen(true); }}>Create checklist</WorkHubMiniCardButton>
              <Popover open={checklistActionsOpen} onOpenChange={setChecklistActionsOpen}>
                <PopoverTrigger asChild><WorkHubMiniCardButton disabled={!selectedChecklist || removeChecklist.isPending}>Edit/Delete</WorkHubMiniCardButton></PopoverTrigger>
                <PopoverContent align="end" className="w-40 crew-checklist-actions-menu">
                  <WorkHubMiniCardButton onClick={() => {
                    const row = admin.data?.checklists?.find((item: Row) => item.id === selectedChecklist);
                    if (!row) return;
                    publish.reset(); setEditingChecklist(row);
                    const workType = workTypes.find(item => item.id === row.workTypeId || item.name === row.workTypeName);
                    setTemplate({ kind: "checklist", name: row.name, fields: (row.definition ?? []).map((item: Row) => item.label).join("\n"), workTypeId: row.workTypeId == null ? "other" : String(workType?.id ?? row.workTypeId) });
                    setChecklistActionsOpen(false); setChecklistCreatorOpen(true);
                  }}>Edit</WorkHubMiniCardButton>
                  <WorkHubMiniCardButton onClick={() => { setChecklistActionsOpen(false); removeChecklist.mutate(); }}>Delete</WorkHubMiniCardButton>
                </PopoverContent>
              </Popover>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <Notice error={admin.error} />
            <Notice error={removeChecklist.error} />
            {admin.isPending && <p role="status" className="text-sm text-muted-foreground">Loading checklists…</p>}
            {!admin.isPending && !admin.isError && !admin.data?.checklists?.length && (
              <p className="text-sm text-muted-foreground">No created checklists yet.</p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {(admin.data?.checklists ?? []).map((item: Row) => {
                const row: Row = { ...item, kind: "Checklist" };
                return (
                  <label data-card-layout key={row.id} className="block cursor-pointer rounded-lg border p-4">
                    <input type="radio" name="selected-checklist" aria-label={`Select ${row.name}`} checked={selectedChecklist === row.id} onChange={() => { setSelectedChecklist(row.id); removeChecklist.reset(); }} className="mr-2" />
                    <span className="text-xs uppercase text-muted-foreground">Checklist · v{row.currentVersion}</span>
                    <CardHeading as="h3" className="font-semibold">{row.name}</CardHeading>
                    <p className="text-xs text-muted-foreground">{row.definition?.length ?? 0} items</p>
                    <p className="mt-2 text-sm text-muted-foreground">Work type: {workTypesById.get(row.workTypeId)?.name ?? row.workTypeName ?? "Other"}</p>
                  </label>
                );
              })}
            </div>
          </CardContent>
        </Card>
        <Dialog open={checklistCreatorOpen} onOpenChange={value => { if (!publish.isPending) setChecklistCreatorOpen(value); }}>
          <VendorEditFlyout
            className="managed-crews-dialog"
            title={editingChecklist ? "Edit checklist" : "Create checklist"}
            logoSrc={brand.logoSquareUrl || brand.logoUrl || undefined}
            logoAlt={`${brand.name} logo`}
            onClose={() => setChecklistCreatorOpen(false)}
            dismissDisabled={publish.isPending}
            showDefaultFooter={false}
          >
          <div className="managed-crews-page">
            <form
              className="crew-dialog-form"
              onSubmit={(e) => {
                e.preventDefault();
                publish.mutate();
              }}
            >
              <label className="crew-dialog-field">
                <span>Name</span>
                <Input
                  value={template.name}
                  onChange={(e) =>
                    setTemplate({ ...template, name: e.target.value })
                  }
                  required
                />
              </label>
              <label className="crew-dialog-field">
                <span>Fields (one per line)</span>
                <Textarea
                  rows={5}
                  value={template.fields}
                  onChange={(e) =>
                    setTemplate({ ...template, fields: e.target.value })
                  }
                />
              </label>
              <Notice error={publish.error} />
              <label className="crew-dialog-field">
                <span>Work type</span>
                <BrandedSelect value={template.workTypeId} required disabled={admin.isPending || admin.isError} onChange={(event) => setTemplate({ ...template, workTypeId: event.target.value })}>
                  <option value="">Select work type</option>
                  <option value="other">Other</option>
                  {workTypes.map(workType => <option key={workType.id} value={workType.id}>{workType.name}</option>)}
                </BrandedSelect>
                {template.workTypeId === "other" && <p className="text-sm text-muted-foreground">No work type attached.</p>}
                {!admin.isPending && !admin.isError && !workTypes.length && <p className="text-sm text-muted-foreground">No work types are available in your company catalog.</p>}
              </label>
              <footer className="crew-dialog-actions">
                <ProfileActionButton type="submit" color="brand" disabled={!owner || publish.isPending || !template.workTypeId}>
                  {editingChecklist ? "Save changes" : "Create checklist"}
                </ProfileActionButton>
                <ModalDismissButton disabled={publish.isPending} onClick={() => setChecklistCreatorOpen(false)} />
              </footer>
            </form>
          </div>
          </VendorEditFlyout>
        </Dialog>
        </>
      )}
    </div>
  );
}

function MeetingPanelFrame({ embedded, children }: { embedded: boolean; children: ReactNode }) {
  return embedded ? <div className="hub-meeting-panel-content">{children}</div> : <Shell module="meetings">{children}</Shell>;
}
const emptyScheduledMeeting = () => ({
  title: "",
  agenda: "",
  startsAt: "",
  endsAt: "",
  participants: [] as number[],
  mandatoryAttendance: false,
});

export function MeetingsModule({ embedded = false }: { embedded?: boolean }) {
  const { user } = useAuth();
  return <MeetingsContent embedded={embedded} key={`${user?.userId}:${user?.role}:${user?.activeMembershipId}:${user?.vendorId}:${user?.partnerId}`} />;
}
function MeetingsContent({ embedded = false }: { embedded?: boolean }) {
  const { user } = useAuth();
  const canManage = isWorkHubAdmin(user);
  const owner = useOwner();
  const qc = useQueryClient();
  const now = new Date();
  const end = new Date(now);
  end.setMonth(end.getMonth() + 3);
  const calendar = useQuery<Row>({
    queryKey: ["work-hub", "meetings"],
    enabled: !embedded,
    queryFn: () =>
      workHubRequest(
        `/calendar?start=${now.toISOString()}&end=${end.toISOString()}`,
      ),
  });
  const [form, setForm] = useState(emptyScheduledMeeting);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [participantsReady, setParticipantsReady] = useState(false);
  const agendaInput = useRef<HTMLInputElement>(null);
  const [agendaReading, setAgendaReading] = useState(false);
  const meetingIdentity = `${user?.userId}:${user?.activeMembershipId}:${owner?.type}:${owner?.id}`;
  async function importAgenda(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file || !/\.(txt|md)$/i.test(file.name) || file.size > 200_000) return;
    setAgendaReading(true);
    try {
      const agenda = await file.text();
      if (agenda.length <= 50_000 && agendaInput.current === input) setForm(current => ({ ...current, agenda }));
    } catch {
      // Keep the existing agenda if the selected file cannot be read.
    } finally {
      setAgendaReading(false);
    }
  }
  const [selected, setSelected] = useState<string | undefined>(() => new URLSearchParams(window.location.search).get("meeting") ?? undefined);
  const meetingSearch = useSearch();
  const [, navigateMeeting] = useLocation();
  useEffect(() => { setSelected(new URLSearchParams(meetingSearch).get("meeting") ?? undefined); }, [meetingSearch]);
  const catchUp = useQuery<MeetingEntry["item"] & Pick<MeetingEntry, "editableParticipants">>({
    queryKey: ["work-hub", "meeting-catch-up", selected],
    queryFn: () => workHubRequest(`/meetings/${selected}/catch-up`),
    enabled: !!selected,
    refetchInterval: selected ? 5_000 : false,
  });
  const editOpenMeeting = catchUp.data?.meeting && catchUp.data.occurrence
    ? editableMeeting({ item: catchUp.data, editableParticipants: catchUp.data.editableParticipants })
    : null;
  const create = useMutation({
    mutationFn: (command: ReturnType<typeof commandEnvelope>) =>
      workHubRequest("/meetings", {
        method: "POST",
        body: JSON.stringify(command),
      }),
    onSuccess: () => {
      setScheduleOpen(false);
      setForm(emptyScheduledMeeting());
      return Promise.all([
        qc.invalidateQueries({ queryKey: ["work-hub", "meetings"] }),
        qc.invalidateQueries({ queryKey: ["comms-meeting-invitations"] }),
      ]);
    },
  });
  const startNow = useMutation({
    mutationFn: () => {
      const startsAt = new Date();
      const endsAt = new Date(startsAt.getTime() + 60 * 60 * 1000);
      return workHubRequest("/meetings", {
        method: "POST",
        body: JSON.stringify(
          commandEnvelope(owner!, {
            title: form.title || "Audio meeting",
            agenda: form.agenda,
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            recordingAllowed: false,
            participantUserIds: form.participants,
          }),
        ),
      });
    },
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["work-hub", "meetings"] }),
        qc.invalidateQueries({ queryKey: ["comms-meeting-invitations"] }),
      ]),
  });
  const createStatus = (create.error as (Error & { status?: number }) | null)?.status;
  const createUncertain = create.isError && (createStatus === undefined || createStatus >= 500);
  const previousCommand = createUncertain ? create.variables : undefined;
  const scheduleBlocked = !participantsReady || agendaReading || create.isPending || startNow.isPending || startNow.isError;
  const scheduleControl = canManage ? (<Popover open={scheduleOpen} onOpenChange={setScheduleOpen}><PopoverTrigger asChild><WorkHubMiniCardButton>Schedule meeting</WorkHubMiniCardButton></PopoverTrigger><PopoverContent align="end" collisionPadding={12} className="hub-meeting-flyout">          <section id="schedule-meeting" aria-label="Schedule meeting" className="hub-meeting-form">
            <AppModalHeader compact className="hub-meeting-titlebar" settings={
              <MeetingRequirements checked={form.mandatoryAttendance}
                onChange={mandatoryAttendance => setForm(current => ({ ...current, mandatoryAttendance }))} />
            }><h3>Schedule meeting</h3></AppModalHeader>
            <div>
              <form
                className="hub-meeting-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!owner || scheduleBlocked || !form.title.trim() || !form.startsAt) return;
                  const payload = {
                    title: form.title,
                    agenda: form.agenda,
                    startsAt: new Date(form.startsAt).toISOString(),
                    endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
                    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                    recordingAllowed: false,
                    participantUserIds: form.participants,
                    mandatoryAttendance: form.mandatoryAttendance,
                    attendanceConfirmationRequired: form.mandatoryAttendance,
                  };
                  create.mutate(previousCommand && JSON.stringify(previousCommand.payload) === JSON.stringify(payload)
                    ? previousCommand : commandEnvelope(owner, payload));
                }}
              >
                <Field label="Title">
                  <BrandedInput
                    value={form.title}
                    onChange={e => setForm({ ...form, title: e.target.value })}
                    required
                  />
                </Field>
                <fieldset className="hub-meeting-agenda">
                  <legend>Agenda</legend>
                  <textarea className="hub-branded-field"
                    aria-label="Agenda"
                    placeholder="Type or paste the meeting agenda"
                    rows={5}
                    maxLength={50000}
                    value={form.agenda}
                    readOnly={agendaReading}
                    onChange={e => setForm({ ...form, agenda: e.target.value })}
                  />
                </fieldset>
                <MeetingDateTimeRange startsAt={form.startsAt} endsAt={form.endsAt}
                  onStartChange={startsAt => setForm(current => ({ ...current, startsAt }))}
                  onEndChange={endsAt => setForm(current => ({ ...current, endsAt }))} />
                <MeetingParticipants identity={meetingIdentity} selected={form.participants} onChange={participants => setForm(current => ({ ...current, participants }))} onReady={setParticipantsReady} />
                <input ref={agendaInput} type="file" hidden accept=".txt,.md" aria-label="Agenda file"
                  onChange={event => void importAgenda(event.currentTarget)} />
                <div className="hub-meeting-actions">
                  <WorkHubMiniCardButton type="submit" disabled={!owner || scheduleBlocked || !form.startsAt || !form.title.trim()}>
                    Schedule meeting
                  </WorkHubMiniCardButton>
                  <WorkHubMiniCardButton type="button" disabled={agendaReading || create.isPending} onClick={() => agendaInput.current?.click()}>Upload agenda</WorkHubMiniCardButton>
                  <WorkHubMiniCardButton type="button" onClick={() => setScheduleOpen(false)}>Close</WorkHubMiniCardButton>
                </div>
              </form>
            </div>
          </section></PopoverContent></Popover>) : null;
  return (
    <MeetingPanelFrame embedded={embedded}>
      {import.meta.env.DEV && new URLSearchParams(meetingSearch).get("preview") === "meeting" ? <MeetingPreview onExit={() => navigateMeeting("/work-hub/chat?view=meetings")} /> : selected ? <section aria-label="Meeting panel" className="space-y-3">
        {editOpenMeeting && <div className="hub-meeting-actions"><MeetingEditControl meeting={editOpenMeeting} identity={meetingIdentity} /></div>}
        <LiveMeetingLobby occurrenceId={selected} owner={owner}><MeetingInvitationResponse occurrenceId={selected}
          mandatoryAttendance={catchUp.data?.occurrence?.mandatoryAttendance} /><MeetingWorkspace key={selected} occurrenceId={selected} onReturn={() => { setSelected(undefined); navigateMeeting("/work-hub/chat?view=meetings"); }} /></LiveMeetingLobby></section> : <>
      <LiveMeetingsPanel owner={owner} canManage={canManage} onOpen={setSelected} headerActions={scheduleControl} showBroadcastIcon={embedded}/>
      {canManage && owner?.type === "partner" && <div className="hub-meeting-actions">
        {scheduleControl}
        {owner?.type === "partner" && <WorkHubMiniCardButton disabled={startNow.isPending || startNow.isError || create.isPending || create.isError} onClick={() => startNow.mutate()}>Start meeting now</WorkHubMiniCardButton>}

      </div>}
      {embedded ? <MeetingsTree standalone onOpen={setSelected} /> : <div className="space-y-3">
        <section aria-label="Scheduled meetings" className="space-y-3 border-t border-[#454548] pt-4">
          <header>
            <h3><WorkHubCardTitle icon={CalendarClock}>Scheduled meetings</WorkHubCardTitle></h3>
          </header>
          <div className="grid gap-2">
            {calendar.data?.meetings?.map(({ item: { meeting, occurrence } }: Row) => (
              <article data-card-layout key={occurrence.id} className="rounded-lg border p-4">
                <CardHeading as="h2" className="font-semibold">{meeting.title}</CardHeading>
                <p className="text-sm text-muted-foreground">
                  {meeting.agenda}
                </p>
                <p className="text-xs">
                  {displayDate(occurrence.startsAt)} · Recording{" "}
                  {meeting.recordingAllowed ? "requires consent" : "disabled"}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <WorkHubMiniCardButton
                    onClick={() => setSelected(occurrence.id)}
                  >
                    Open meeting
                  </WorkHubMiniCardButton>
                  <WorkHubMiniCardButton
                    onClick={() => setSelected(occurrence.id)}
                  >
                    View notes
                  </WorkHubMiniCardButton>
                </div>
              </article>
            ))}
            {!calendar.data?.meetings?.length && (
              <p className="text-sm text-muted-foreground">No meetings scheduled.</p>
            )}
          </div>
        </section>

      </div>}
      </>}
    </MeetingPanelFrame>
  );
}
function FilesModule() {
  const owner = useOwner();
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const files = useQuery<Row[]>({
    queryKey: ["work-hub", "files"],
    queryFn: () => workHubRequest("/files"),
  });
  const channels = useQuery<Row[]>({
    queryKey: ["work-hub", "channels"],
    queryFn: () => workHubRequest("/channels"),
  });
  const [category, setCategory] = useState("All");
  const [channelId, setChannelId] = useState(() => new URLSearchParams(window.location.search).get("channel") ?? "");
  const [accessLevel, setAccessLevel] = useState("internal");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const upload = useMutation({
    mutationFn: async () => {
      if (!owner || !uploadFile || !channelId)
        throw new Error("Choose a channel and file first.");
      const checksum = [
        ...new Uint8Array(
          await crypto.subtle.digest("SHA-256", await uploadFile.arrayBuffer()),
        ),
      ]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
      const reserved = await workHubRequest<Row>("/files/reserve", {
        method: "POST",
        body: JSON.stringify(
          commandEnvelope(owner, {
            channelId,
            fileName: uploadFile.name,
            contentType: uploadFile.type || "application/octet-stream",
            byteSize: uploadFile.size,
            checksumSha256: checksum,
            category,
            accessLevel,
            tags: [],
          }),
        ),
      });
      const descriptor = reserved.resource ?? reserved;
      const response = await fetch(descriptor.uploadURL, {
        method: "PUT",
        body: uploadFile,
        headers: {
          "Content-Type": uploadFile.type || "application/octet-stream",
        },
      });
      if (!response.ok) throw new Error("The file upload did not complete.");
      return workHubRequest(`/files/${descriptor.file.id}/finalize`, {
        method: "POST",
        body: JSON.stringify({ objectURL: descriptor.uploadURL }),
      });
    },
    onSuccess: () => {
      setUploadFile(null);
      void qc.invalidateQueries({ queryKey: ["work-hub", "files"] });
    },
  });
  const categories = [
    "Meeting Notes",
    "Safety & Compliance",
    "Site & Project Documents",
    "Procedures & Checklists",
    "Photos & Field Reports",
    "Contracts & Approvals",
    "Training Materials",
    "General Notes",
  ];
  const visibleFiles = (files.data ?? []).filter(
    (file) => category === "All" || file.mediaMetadata?.category === category,
  );
  return (
    <Shell module="files">
      <Card className="mb-4">
        <CardHeader>
          <CardTitle><WorkHubCardTitle icon={FileText}>Add an authorized file</WorkHubCardTitle></CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(event) => {
              event.preventDefault();
              upload.mutate();
            }}
          >
            <select
              aria-label="File channel"
              className="h-10 rounded-md border bg-background px-3"
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
            >
              <option value="">Choose channel</option>
              {channels.data?.map((channel) => (
                <option key={channel.id} value={channel.id}>
                  {channel.name}
                </option>
              ))}
            </select>
            <select
              aria-label="File category"
              className="h-10 rounded-md border bg-background px-3"
              value={category === "All" ? "General Notes" : category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {categories.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
            <select
              aria-label="File access"
              className="h-10 rounded-md border bg-background px-3"
              value={accessLevel}
              onChange={(e) => setAccessLevel(e.target.value)}
            >
              <option value="internal">Internal</option>
              <option value="shared">Shared with channel</option>
            </select>
            <div className="flex min-w-0 items-center gap-2">
              <input
                ref={fileInputRef}
                data-testid="work-hub-file-input"
                aria-label="Choose file"
                className="sr-only"
                type="file"
                onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
              />
              <WorkHubMiniCardButton
                type="button"
                data-tone="brand"
                onClick={() => fileInputRef.current?.click()}
              >
                Choose file
              </WorkHubMiniCardButton>
              {uploadFile && (
                <span className="truncate text-xs text-muted-foreground">
                  {uploadFile.name}
                </span>
              )}
            </div>
            <Notice error={upload.error} />
            <WorkHubMiniCardButton
              type="submit"
              data-tone="brand"
              disabled={!channelId || !uploadFile || upload.isPending}
            >
              Upload file
            </WorkHubMiniCardButton>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle><WorkHubCardTitle icon={Library}>Files and notes library</WorkHubCardTitle></CardTitle>
            <select
              aria-label="Filter file category"
              className="h-10 rounded-md border bg-background px-3"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option>All</option>
              {categories.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </div>
        </CardHeader>
        <CardContent className="grid gap-2">
          <Notice error={files.error} />
          {visibleFiles.map((f) => (
            <article data-card-layout
              key={f.id}
              className="flex justify-between rounded-lg border p-4"
            >
              <div>
                <CardHeading as="h2" className="font-semibold">{f.fileName}</CardHeading>
                <p className="text-xs text-muted-foreground">
                  {f.contentType} · {Math.ceil(f.byteSize / 1024)} KB ·{" "}
                  {displayDate(f.finalizedAt)}
                </p>
                <p className="text-xs">
                  {f.mediaMetadata?.category ?? "General Notes"} ·{" "}
                  {f.mediaMetadata?.accessLevel ?? "internal"}
                </p>
              </div>
              <span className="text-xs uppercase">{f.state}</span>
            </article>
          ))}
          {!visibleFiles.length && (
            <Empty>
              No finalized files. Upload files from an authorized channel so
              access follows channel membership.
            </Empty>
          )}
        </CardContent>
      </Card>
    </Shell>
  );
}
function SearchModule() {
  const params = new URLSearchParams(window.location.search);
  const [q, setQ] = useState(params.get("q") ?? "");
  const [term, setTerm] = useState(params.get("q") ?? "");
  const [start, setStart] = useState(params.get("start")?.slice(0, 10) ?? "");
  const [end, setEnd] = useState(params.get("end")?.slice(0, 10) ?? "");
  const [type, setType] = useState(params.get("type") ?? "");
  const results = useQuery<WorkHubSearchResponse<Row>>({
    queryKey: ["work-hub", "search", term, start, end, type],
    queryFn: async () => {
      const params = new URLSearchParams({ q: term });
      if (start)
        params.set("start", new Date(`${start}T00:00:00`).toISOString());
      if (end) params.set("end", new Date(`${end}T23:59:59.999`).toISOString());
      if (type) params.set("type", type);
      return normalizeWorkHubSearchResponse(await workHubRequest<Row[] | WorkHubSearchResponse<Row>>(`/search?${params.toString()}`));
    },
    enabled: term.length >= 2,
  });
  if (params.has("item")) return <Shell module="search"><WorkHubExactItem key={params.toString()} subjectType={params.get("type") ?? ""} itemId={params.get("item") ?? ""} /></Shell>;
  return (
    <Shell module="search">
      <Card>
        <CardHeader>
          <CardTitle><WorkHubCardTitle icon={Search}>Search authorized records</WorkHubCardTitle></CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <form
            className="hub-search-fields"
            onSubmit={(e) => {
              e.preventDefault();
              setTerm(q.trim());
            }}
          >
            <Input
              aria-label="Search Work Hub"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Messages, files, tasks, forms, meetings"
            />
            {([
              ["Search start date", start, setStart],
              ["Search end date", end, setEnd],
            ] as const).map(([label, value, setValue]) => (
              <div className="hub-search-date" key={label}>
                <Input aria-label={label} type="date" value={value} data-empty={!value} onChange={event => setValue(event.target.value)} />
                <button type="button" aria-label={`Open ${label.toLowerCase()} calendar`} onClick={event => {
                  const input = event.currentTarget.previousElementSibling as HTMLInputElement;
                  input.focus();
                  input.showPicker?.();
                }}><CalendarDays aria-hidden="true" /></button>
              </div>
            ))}
            <BrandedSelect
              aria-label="Search record type"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="">All records</option>
              <option value="message">Messages</option>
              <option value="file">Files</option>
              <option value="task">Tasks</option>
              <option value="form">Forms</option>
              <option value="meeting">Meetings</option>
              <option value="announcement">Announcements</option>
              <option value="note">Notes</option>
              <option value="transcript">Transcripts</option>
              <option value="asset">Inventory</option>
            </BrandedSelect>
            <WorkHubMiniCardButton type="submit" data-tone="brand">
              Search
            </WorkHubMiniCardButton>
          </form>
          {results.data?.results.map((r) => (
            <a
              key={r.id}
              href={workHubModulePath(r.subjectType, r.subjectType === "meeting" ? r.contextId : r.subjectId)}
              className="rounded-lg border p-4 hover:bg-muted"
            >
              <span className="text-xs uppercase text-muted-foreground">
                {r.subjectType} · {r.contextKind}
              </span>
              <h2 className="font-semibold">{r.title || "Untitled record"}</h2>
              <p className="text-xs">Updated {displayDate(r.updatedAt)}</p>
            </a>
          ))}
          {!!results.data?.cappedSources.length && <p className="text-xs text-muted-foreground">Results may be limited for {results.data.cappedSources.join(", ")} because a source was capped. Narrow your dates or content type for a more precise search.</p>}
          {term && !results.data?.results.length && (
            <Empty>No authorized results found.</Empty>
          )}
        </CardContent>
      </Card>
    </Shell>
  );
}
export function AdminImportExportPage() {
  const { user } = useAuth();
  if (!canUseOfficeNavigation(user)) return <p className="p-6">Import & Export requires administrative access.</p>;
  return <WorkHubSurface legacyTheme><div className="import-export-page"><Shell module="settings"><ImportExportTools /></Shell></div></WorkHubSurface>;
}

function Home() {
  const home = useQuery<Row>({
    queryKey: ["work-hub", "home"],
    queryFn: () => workHubRequest("/home"),
    retry: false,
  });
  return (
    <section
      className="mx-auto max-w-7xl p-4 md:p-8"
      data-testid="work-hub-home"
    >
      <p className="text-xs font-semibold uppercase tracking-[.2em] text-muted-foreground">
        Work Hub
      </p>
      <h1 className="mt-1 text-3xl font-bold">
        One place for the work around the work.
      </h1>
      <p className="mt-2 text-muted-foreground">
        Coordinate conversations, schedules, tasks, files, forms, and meetings
        inside VNDRLY.
      </p>
      <Notice error={home.error} />
      <div className="mt-6 grid gap-3 sm:grid-cols-4">
        {[
          ["Active tasks", home.data?.tasks],
          ["Announcements", home.data?.announcements],
          ["Upcoming shifts", home.data?.shifts],
          ["Meetings", home.data?.meetings],
        ].map(([label, rows]) => (
          <Card key={String(label)}>
            <CardContent className="p-4">
              <CardHeading as="h3" className="text-xs">{String(label)}</CardHeading>
              <strong>{Array.isArray(rows) ? rows.length : 0}</strong>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Object.entries(MODULES).filter(([key]) => key !== "settings").map(([key, [title, description, Icon]]) => (
          <Link key={key} href={`/work-hub/${key}`}>
            <Card className="h-full hover:-translate-y-0.5">
              <CardHeader>
                <Icon className="h-5 w-5 text-[var(--brand-primary)]" />
                <CardTitle>{title}</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                {description}
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </section>
  );
}
export function AskVWorkspace() {
  return (
    <section className="current-theme-page mx-auto max-w-7xl space-y-5 p-4 md:p-8">
      <WorkHubPageHeading
        module="askv"
          title="Consult V"
        description="Ask about your work by text or voice. AskV uses your current company permissions."
      />
      <div data-work-hub-card className="askv-conversation-frame overflow-hidden rounded-xl border-2 border-[color:var(--brand-primary)] bg-[#242426]">
        <AssistantPanel open onOpenChange={() => undefined} embedded />
      </div>
    </section>
  );
}
function WorkHubContent() {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const [location, navigate] = useLocation();
  const moduleName = location.split("/")[2];
  const module = moduleName as ModuleKey | undefined;
  useEffect(() => {
    if (moduleName !== "channels") return;
    const channel = new URLSearchParams(window.location.search).get("channel");
    if (channel) navigate(`/work-hub/chat?channel=${encodeURIComponent(channel)}`, { replace: true });
  }, [moduleName, navigate]);
  if (moduleName === "tasks") {
    const params = new URLSearchParams(window.location.search);
    const taskId = location.split("/")[3] ?? params.get("taskId");
    if (taskId && !params.has("task")) params.set("task", taskId);
    return <Redirect to={`/work-hub/managed-crews${params.size ? `?${params}` : ""}`} replace />;
  }
  if (!module || moduleName === "activity") return <ActivityWorkspace />;
  if (moduleName === "stash") return <PrivateStash />;
  if (moduleName === "native-work") return <NativeOperations />;
  if (moduleName === "implementation-exports") return <WorkHubSurface legacyTheme><Shell module="settings"><ImportExportTools /></Shell></WorkHubSurface>;
  if (moduleName === "managed-crews") return <ManagedCrews personalTasks={<TasksModule assignmentsOnly />} />;
  if (moduleName === "assets") return <Assets />;
  if (moduleName === "subscriptions") return <Subscriptions key={`${user?.userId}:${user?.activeMembershipId}`} />;
  if (module === ("chat" as ModuleKey)) return <CollaborationWorkspace chat callsList={<WorkHubCalls listOnly />} meetingsPanel={<MeetingsModule embedded />} />;
  if (module === ("calls" as ModuleKey)) return <Redirect to={`/work-hub/chat?view=calls&${new URLSearchParams(window.location.search)}`} replace />;
  if (module === ("finance" as ModuleKey)) return <Redirect to="/admin/billing" replace />;
  if (moduleName === "administration") return <Redirect to="/work-hub" replace />;
  if (["coverage", "workforce-coverage", "site-presence", "safety-response"].includes(moduleName)) return <Redirect to="/work-hub" replace />;
  if (module === ("askv" as ModuleKey)) return <AskVWorkspace />;
  const pages: Record<ModuleKey, ReactNode> = {
    channels: <Redirect to="/field-employees#manage-groups" replace />,
    calendar: <Redirect to={`/work-hub${window.location.search}`} replace />,
    files: <FilesAndNotes />,
    meetings: <Redirect to={`/work-hub/chat?view=meetings&${new URLSearchParams(window.location.search)}`} replace />,
    search: <SearchModule />,
    settings: <AdminImportExportPage />,
  };
  return pages[module] ?? <Home />;
}

const legacyHubModules = new Set([
  "channels", "files", "tasks", "meetings", "search", "settings", "calls", "finance",
  "administration", "askv", "managed-crews",
  "subscriptions", "implementation-exports", "native-work",
]);

export default function WorkHubPage() {
  const { user } = useAuth();
  const [location] = useLocation();
  const legacyTheme = legacyHubModules.has(location.split("/")[2]);
  return (
    <WorkHubSurface legacyTheme={legacyTheme}>
      <WorkHubContent key={`${user?.userId}:${user?.activeMembershipId}:${user?.vendorId}:${user?.partnerId}`} />
    </WorkHubSurface>
  );
}
