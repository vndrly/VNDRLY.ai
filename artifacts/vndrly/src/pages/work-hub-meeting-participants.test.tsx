import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MeetingsModule } from "./work-hub";
const env = vi.hoisted(() => ({
  request: vi.fn(),
  user: {
    userId: 1069,
    role: "partner",
    partnerId: 609,
    membershipRole: "admin",
    activeMembershipId: 1,
  },
}));
vi.mock("wouter", () => ({
  useLocation: () => ["/work-hub/meetings", vi.fn()],
  Redirect: () => null,
  useSearch: () => "",
}));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: env.user }) }));
vi.mock("@/lib/work-hub-client", async (original) => ({
  ...(await original<any>()),
  workHubRequest: env.request,
}));
beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("opens the scheduler from the plus mini button without creating a meeting", async () => {
  env.request.mockReset().mockImplementation(async (path: string) => path === "/people" ? [] : []);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><MeetingsModule embedded scheduleOnly /></QueryClientProvider>);
  const button = screen.getByRole("button", { name: "Schedule meeting" });
  expect(button.querySelector("svg.lucide-plus")).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Schedule meeting" })).toBeNull();
  fireEvent.click(button);
  expect(await screen.findByRole("region", { name: "Schedule meeting" })).toBeTruthy();
  expect(env.request.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
});
it("an uncertain start-now also blocks the scheduled creation entrypoint", async () => {
  env.request.mockReset().mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method === "POST") throw Error("Response lost");
    if (path.startsWith("/people")) return [{ id: 1074, displayName: "Joe", sameCompany: true }];
    if (path.startsWith("/calendar")) return { meetings: [] };
    return [];
  });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><MeetingsModule embedded /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Start meeting now" }));
  fireEvent.click(screen.getByRole("button", { name: "Schedule meeting" }));
  await screen.findByRole("checkbox", { name: "Joe" });
  await waitFor(() => expect((screen.getAllByRole("button", { name: "Schedule meeting" }).find(button => button.getAttribute("type") === "submit") as HTMLButtonElement).disabled).toBe(true));
  fireEvent.submit(document.getElementById("schedule-meeting")!.querySelector("form")!);
  expect(screen.queryByRole("button", { name: "Save reviewed meeting" })).toBeNull();
  expect(env.request.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
});
it("reuses the command on an unchanged resubmission and clears the form after success", async () => {
  let loseResponse = true;
  env.request.mockReset().mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      if (loseResponse) throw Error("Response lost");
      return {};
    }
    if (path.startsWith("/people"))
      return [
        { id: 1074, displayName: "Joe", sameCompany: true },
        { id: 999, displayName: "Foreign", sameCompany: false },
      ];
    if (path.startsWith("/calendar")) return { meetings: [] };
    return [];
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
          },
        })
      }
    >
      <MeetingsModule embedded />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Schedule meeting" }));
  fireEvent.click(await screen.findByRole("checkbox", { name: "Joe" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Mandatory / acknowledgement required" }));
  expect(screen.queryByText("Foreign")).toBeNull();
  expect(screen.queryByText("Participant user IDs")).toBeNull();
  const form = document
    .getElementById("schedule-meeting")!
    .querySelector("form")!;
  fireEvent.change(screen.getByRole("textbox", { name: "Title" }), { target: { value: "Synthetic meeting" } });
  const starts = screen.getByRole("button", { name: "Choose starts date and time" });
  const ends = screen.getByRole("button", { name: "Choose ends date and time" });
  expect(starts.textContent).toBe("Choose date");
  fireEvent.click(starts);
  const startRegion = screen.getByRole("region", { name: "Starts date and time picker" });
  expect(startRegion.getAttribute("data-align")).toBe("start");
  const startPicker = within(startRegion);
  fireEvent.click(startPicker.getByRole("button", { name: /^Today/ }));
  fireEvent.change(startPicker.getByRole("combobox", { name: "Hour" }), { target: { value: "10" } });
  fireEvent.change(startPicker.getByRole("combobox", { name: "Minute" }), { target: { value: "15" } });
  fireEvent.click(ends);
  expect(starts.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("region", { name: "Starts date and time picker" })).toBeNull();
  const endRegion = screen.getByRole("region", { name: "Ends date and time picker" });
  expect(endRegion.getAttribute("data-align")).toBe("end");
  const endPicker = within(endRegion);
  fireEvent.click(endPicker.getByRole("button", { name: /^Today/ }));
  fireEvent.change(endPicker.getByRole("combobox", { name: "Hour" }), { target: { value: "11" } });
  const startTime = new Date();
  startTime.setHours(10, 15, 0, 0);
  const endTime = new Date(startTime);
  endTime.setHours(11, 0, 0, 0);
  expect(starts.textContent).toBe(startTime.toLocaleString(undefined, {
    year: "2-digit", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit",
  }));
  fireEvent.click(starts);
  expect(ends.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("region", { name: "Ends date and time picker" })).toBeNull();
  const agenda = screen.getByRole("textbox", { name: "Agenda" }) as HTMLTextAreaElement;
  const file = Object.assign(new File(["Imported agenda"], "agenda.txt"), {
    text: async () => "Imported agenda",
  });
  const fileInput = screen.getByLabelText("Agenda file");
  const chooseFile = vi.spyOn(fileInput, "click");
  fireEvent.click(screen.getByRole("button", { name: "Upload agenda" }));
  expect(chooseFile).toHaveBeenCalledOnce();
  fireEvent.change(fileInput, { target: { files: [file] } });
  await waitFor(() => expect(agenda.value).toBe("Imported agenda"));
  expect(screen.queryByRole("button", { name: "Edit agenda" })).toBeNull();
  fireEvent.change(agenda, { target: { value: "Updated agenda" } });
  expect(screen.queryByRole("button", { name: "Save reviewed meeting" })).toBeNull();
  expect(
    env.request.mock.calls.filter(([, init]) => init?.method === "POST"),
  ).toHaveLength(0);
  const schedule = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
  fireEvent.click(schedule);
  await waitFor(() => expect(schedule.disabled).toBe(false));
  const calls = env.request.mock.calls.filter(
    ([, init]) => init?.method === "POST",
  );
  expect(calls).toHaveLength(1);
  expect(JSON.parse(calls[0][1].body)).toMatchObject({
    owner: { type: "partner", id: 609 },
    payload: {
      title: "Synthetic meeting",
      agenda: "Updated agenda",
      startsAt: startTime.toISOString(),
      endsAt: endTime.toISOString(),
      participantUserIds: [1074],
      recordingAllowed: false,
      mandatoryAttendance: true,
      attendanceConfirmationRequired: true,
    },
    operationId: expect.any(String),
  });
  expect(form.querySelector("[role=alert]")).toBeNull();
  expect(screen.queryByRole("button", { name: "Retry original request" })).toBeNull();
  expect((screen.getByRole("button", { name: "Start meeting now" }) as HTMLButtonElement).disabled).toBe(true);
  loseResponse = false;
  fireEvent.click(schedule);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const retry = env.request.mock.calls.filter(([, init]) => init?.method === "POST")[1];
  expect(retry[1].body).toBe(calls[0][1].body);
  fireEvent.click(screen.getByRole("button", { name: "Schedule meeting" }));
  expect((screen.getByRole("textbox", { name: "Title" }) as HTMLInputElement).value).toBe("");
  expect((screen.getByRole("textbox", { name: "Agenda" }) as HTMLTextAreaElement).value).toBe("");
  expect(screen.getByRole("button", { name: "Choose starts date and time" }).textContent).toBe("Choose date");
  expect(screen.getByRole("button", { name: "Choose ends date and time" }).textContent).toBe("Choose date");
  expect((await screen.findByRole("checkbox", { name: "Joe" })).getAttribute("aria-checked")).toBe("false");
  expect(screen.getByRole("checkbox", { name: "Mandatory / acknowledgement required" }).getAttribute("aria-checked")).toBe("false");
});

it.each(["update", "cancel"] as const)("can %s a saved meeting through the saved-meeting editor", async action => {
  const upcoming = new Date(Date.now() + 86_400_000);
  env.request.mockReset().mockImplementation(async (path: string) => {
    if (path.startsWith("/calendar")) return { meetings: [{
      item: {
        meeting: { title: "Saved meeting", agenda: "Original agenda", ownerOrgType: "partner", ownerOrgId: 609, createdById: env.user.userId },
        occurrence: { id: "saved-meeting", startsAt: upcoming.toISOString(), status: "scheduled", mandatoryAttendance: action === "update" },
      },
      editableParticipants: [1074],
      inviteeResponses: [{ name: "Joe", acknowledged: false }, { name: "Zoe", acknowledged: true }],
    }] };
    if (path.startsWith("/people")) return [
      { id: 1075, displayName: "Zoe", sameCompany: true },
      { id: 1074, displayName: "Joe", sameCompany: true },
    ];
    return {};
  });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MeetingsModule embedded />
  </QueryClientProvider>);
  const row = await screen.findByText(upcoming.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }));
  fireEvent.click(row.closest("summary")!);
  const roster = screen.getByRole("list", { name: "Attendees" });
  if (action === "update") {
    expect(screen.getByText("Acknowledgement required").querySelector("svg")).toBeTruthy();
    expect(within(roster).getByRole("img", { name: "Attendance confirmed" }).closest("li")?.textContent).toBe("Zoe");
    expect(within(roster).getByRole("img", { name: "Not yet acknowledged" }).closest("li")?.textContent).toBe("Joe");
  } else {
    expect(screen.queryByText("Acknowledgement required")).toBeNull();
    expect(within(roster).queryByRole("img")).toBeNull();
  }
  expect(screen.getByRole("button", { name: "Begin meeting: Saved meeting" }).classList.contains("hub-call-log-action")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Edit meeting" }));
  const editor = within(screen.getByRole("region", { name: "Edit meeting" }));
  if (action === "update") {
    const requirements = editor.getByRole("checkbox", { name: "Mandatory / acknowledgement required" });
    expect(requirements.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(requirements);
    fireEvent.change(editor.getByRole("textbox", { name: "Location" }), { target: { value: "Conference room" } });
    fireEvent.change(editor.getByRole("textbox", { name: "Meeting type" }), { target: { value: "Project review" } });
    fireEvent.change(editor.getByRole("textbox", { name: "Agenda" }), { target: { value: "Revised agenda" } });
    fireEvent.click(await editor.findByRole("checkbox", { name: "Zoe" }));
    fireEvent.click(editor.getByRole("button", { name: "Save changes" }));
  } else {
    fireEvent.click(editor.getByRole("button", { name: "Cancel meeting" }));
  }
  await waitFor(() => expect(env.request.mock.calls.some(
    ([path, init]) => path === "/meetings/saved-meeting" && init?.method === "PATCH",
  )).toBe(true));
  const request = env.request.mock.calls.find(([, init]) => init?.method === "PATCH")![1];
  expect(JSON.parse(request.body)).toMatchObject({
    owner: { type: "partner", id: 609 },
    payload: action === "update"
      ? { action, location: "Conference room", meetingType: "Project review", agenda: "Revised agenda", participantUserIds: [1074, 1075], mandatoryAttendance: false, attendanceConfirmationRequired: false }
      : { action },
  });
});

it("saves only the signed-in invitee's check and renders it as confirmed after the receipt", async () => {
  const id = "10000000-0000-4000-8000-000000000001";
  const fingerprint = "a".repeat(64);
  const startsAt = new Date(Date.now() + 86_400_000).toISOString();
  const userId = env.user.userId;
  let saved = false;
  env.request.mockReset().mockImplementation(async (path: string, init?: RequestInit) => {
    if (path.startsWith("/calendar?")) return { meetings: [{
      item: {
        meeting: { title: "Team meeting", attendanceConfirmationRequired: true },
        occurrence: { id, startsAt, status: "scheduled" },
      },
      inviteeResponses: [{ name: "Current invitee", acknowledged: saved, canAcknowledge: true }, { name: "Other invitee" }],
    }] };
    if (path.endsWith("/snapshot")) return {
      snapshot: {
        occurrenceId: id, meetingId: "10000000-0000-4000-8000-000000000002",
        ownerType: "partner", ownerId: 609, title: "Team meeting", agenda: null, timezone: "UTC",
        createdById: 1074, startsAt, endsAt: null, status: "scheduled", participantUserIds: [userId, 1074],
      },
      fingerprint, actorUserId: userId, canManage: false,
      responses: [{ userId, response: "pending", recordedResponse: "pending", scheduleResponseVerified: false, recordedAt: null }],
      source: "saved_work_hub_participant_response", physicalAttendanceVerified: false, externalAttendeeAcceptanceVerified: false,
    };
    if (path === "/calendar-response/execute") {
      const input = JSON.parse(String(init?.body));
      saved = true;
      return {
        replayed: false,
        receipt: {
          operationId: input.operationId, occurrenceId: id, actorUserId: userId, response: "accepted",
          commandFingerprint: "b".repeat(64), scheduleFingerprint: fingerprint, recordedAt: new Date().toISOString(),
          status: "response_recorded", physicalAttendanceVerified: false, recordingConsentGranted: false, externalAttendeeAcceptanceVerified: false,
        },
      };
    }
    return {};
  });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MeetingsModule embedded />
  </QueryClientProvider>);
  fireEvent.click((await screen.findByText("Team meeting")).closest("summary")!);
  const roster = within(screen.getByRole("list", { name: "Attendees" }));
  expect(roster.getAllByRole("button").map(button => button.getAttribute("aria-label"))).toEqual(["Acknowledge attendance for Current invitee"]);
  fireEvent.click(roster.getByRole("button", { name: "Acknowledge attendance for Current invitee" }));
  expect((await roster.findByRole("img", { name: "Attendance confirmed" })).closest("li")?.textContent).toBe("Current invitee");
  const request = env.request.mock.calls.find(([path]) => path === "/calendar-response/execute")![1];
  expect(JSON.parse(request.body)).toEqual({
    operationId: expect.any(String), occurrenceId: id, expectedFingerprint: fingerprint, response: "accepted",
  });
});
