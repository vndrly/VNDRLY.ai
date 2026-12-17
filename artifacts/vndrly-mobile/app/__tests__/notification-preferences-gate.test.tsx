vi.mock("@/components/work-hub/WorkHubAwaySettings",()=>({default:()=>null}));
vi.mock("@/hooks/use-brand",()=>({useBrand:()=>({primary:"#08b5d5",name:"Synthetic company"})}));
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../lib/locales/en.json";

const { apiFetch, auth } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  auth: { generation: 0, listeners: new Set<() => void>() },
}));
vi.mock("@/lib/api", () => ({ apiFetch }));
vi.mock("@/lib/auth", () => ({
  captureAuthScope: () => ({ generation: auth.generation }),
  isAuthScopeCurrent: (scope: { generation: number }) => scope.generation === auth.generation,
  subscribeUser: (cb: () => void) => { auth.listeners.add(cb); return () => auth.listeners.delete(cb); },
  subscribeToken: () => () => {},
}));
vi.mock("expo-router", () => ({ Stack: { Screen: () => null }, usePathname: () => "/notification-preferences" }));
vi.mock("@/components/PortalPageHeader", () => ({ default: () => null }));
vi.mock("@/components/InPageHeader", () => ({ default: () => null }));
vi.mock("@/components/AmberButton", () => ({
  default: ({ children, disabled, onPress }: any) => <button disabled={disabled} onClick={onPress}>{children}</button>,
}));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({}) }));
function translate(key: string) { return key.split(".").reduce<any>((value, part) => value?.[part], en) ?? key; }
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: translate }) }));
import { NotificationPreferences as NotificationPreferencesScreen } from "../notification-preferences";

const gate = {
  mode: "gate", scheduleEnabled: true, gateCrewEnabled: true, messagesEnabled: true,
  handoffsEnabled: true, tasksEnabled: true, complianceEnabled: true, alertsEnabled: true,
  pushEnabled: true, dndStartHour: null, dndEndHour: null,
  alertsEmailEnabled: true, alertsSmsEnabled: false, alertsSmsAvailable: true,
};
const office = {
  ticketsEnabled: true, hotlistEnabled: true, complianceEnabled: true, crewEnabled: true,
  systemEnabled: true, commentsEnabled: true, commentMentionEmailEnabled: true,
  commentReplyEmailEnabled: true, pushEnabled: true, dndStartHour: null, dndEndHour: null,
};
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>((r) => { resolve = r; }); return { promise, resolve }; }
async function switchAccount() { await act(async () => { auth.generation++; auth.listeners.forEach((cb) => cb()); }); }
beforeEach(() => { apiFetch.mockReset(); auth.generation = 0; });
afterEach(cleanup);

describe("role-specific notification preferences", () => {
  it("saves the current account's Work Hub message mute without changing other categories", async () => {
    apiFetch.mockResolvedValue({ ...office, workHubMessagesEnabled: true });
    render(<NotificationPreferencesScreen inline />);
    fireEvent.click(await screen.findByRole("switch", { name: "Work Hub messages" }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(apiFetch.mock.calls[1][1].body)).toEqual({ ...office, workHubMessagesEnabled: false });
  });
  it("shows seven gate categories and sends only editable gate fields", async () => {
    apiFetch.mockResolvedValue({ ...gate, userId: 123, ticketsEnabled: true });
    render(<NotificationPreferencesScreen inline />);
    await screen.findByRole("switch", { name: "Schedule" });
    for (const label of ["Schedule", "Gate Crew", "Messages", "Handoffs", "Tasks", "Compliance", "Alerts"]) {
      expect(screen.getByRole("switch", { name: label })).toBeTruthy();
    }
    for (const label of ["Tickets", "Hotlist", "Crew", "Comments & mentions", "System", "All"]) expect(screen.queryByText(label)).toBeNull();
    expect(screen.getAllByRole("switch")).toHaveLength(12);
    fireEvent.click(screen.getByRole("switch", { name: "Messages" }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(2));
    const { mode: _mode, alertsSmsEnabled: _sms, alertsSmsAvailable: _available, ...editable } = gate;
    expect(JSON.parse(apiFetch.mock.calls[1][1].body)).toEqual({ ...editable, messagesEnabled: false });
  });

  it("requires a saved phone and explicit SMS interaction before submitting consent", async () => {
    apiFetch.mockResolvedValue({ ...gate, alertsSmsAvailable: false });
    const view = render(<NotificationPreferencesScreen inline />);
    const sms = await screen.findByRole("switch", { name: "SMS urgent alerts" });
    expect(sms.getAttribute("aria-disabled") === "true").toBe(true);
    expect(screen.getByText(/Reply STOP.*HELP/)).toBeTruthy();
    view.unmount();
    apiFetch.mockResolvedValue(gate);
    render(<NotificationPreferencesScreen inline />);
    fireEvent.click(await screen.findByRole("switch", { name: "SMS urgent alerts" }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(apiFetch.mock.calls.some(c => c[1]?.method === "PATCH")).toBe(true));
    const patch = apiFetch.mock.calls.find(c => c[1]?.method === "PATCH");
    expect(JSON.parse(patch![1].body).alertsSmsEnabled).toBe(true);
    expect(JSON.parse(patch![1].body)).not.toHaveProperty("alertsSmsOptedInAt");
  });

  it("keeps existing office controls and does not write unshown email preferences", async () => {
    apiFetch.mockResolvedValue({ ...office, userId: 123, ticketsEmailEnabled: false });
    render(<NotificationPreferencesScreen inline />);
    await screen.findByRole("switch", { name: "Tickets" });
    for (const label of ["Tickets", "Hotlist", "Crew", "System", "Comments & mentions"]) expect(screen.getByRole("switch", { name: label })).toBeTruthy();
    expect(screen.queryByText("Handoffs")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(apiFetch.mock.calls[1][1].body)).toEqual({ ...office, workHubMessagesEnabled: true });
  });

  it("keeps failed preferences noneditable without notices and loads them when reopened", async () => {
    apiFetch.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(gate);
    const view=render(<NotificationPreferencesScreen inline />);
    await waitFor(()=>expect(apiFetch).toHaveBeenCalledOnce());
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,0));});
    expect(screen.queryByRole("switch")).toBeNull();expect(screen.queryByText("Couldn't load notification settings.")).toBeNull();
    view.unmount();render(<NotificationPreferencesScreen inline />);
    await screen.findByRole("switch", { name: "Schedule" });
  });

  it("retains the draft after server rejection and accepts the server's saved values on retry", async () => {
    apiFetch.mockResolvedValueOnce(gate).mockRejectedValueOnce(new Error("validation failed"))
      .mockResolvedValueOnce({ ...gate, messagesEnabled: true });
    render(<NotificationPreferencesScreen inline />);
    fireEvent.click(await screen.findByRole("switch", { name: "Messages" }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(()=>expect(apiFetch).toHaveBeenCalledTimes(2));
    await waitFor(()=>expect((screen.getByRole("button",{name:"Save preferences"}) as HTMLButtonElement).disabled).toBe(false));expect(screen.queryByText("Couldn't save preferences.")).toBeNull();
    expect(screen.getByRole("switch", { name: "Messages" }).getAttribute("aria-checked") === "true").toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(()=>expect(apiFetch).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Messages" }).getAttribute("aria-checked") === "true").toBe(true));
  });

  it("disables editing while saving so a late response cannot overwrite a newer draft", async () => {
    const pending = deferred<typeof gate>();
    apiFetch.mockResolvedValueOnce(gate).mockReturnValueOnce(pending.promise);
    render(<NotificationPreferencesScreen inline />);
    await screen.findByRole("switch", { name: "Schedule" });
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(screen.getByRole("switch", { name: "Schedule" }).getAttribute("aria-disabled") === "true").toBe(true);
    expect((screen.getByRole("button", { name: "Save preferences" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => pending.resolve(gate));
  });

  it.each(["load", "save"])("ignores a previous account's pending %s response", async (kind) => {
    const pending = deferred<typeof gate>();
    if (kind === "load") apiFetch.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(office);
    else apiFetch.mockResolvedValueOnce(gate).mockReturnValueOnce(pending.promise).mockResolvedValueOnce(office);
    render(<NotificationPreferencesScreen inline />);
    if (kind === "save") { await screen.findByRole("switch", { name: "Schedule" }); fireEvent.click(screen.getByRole("button", { name: "Save preferences" })); }
    await switchAccount();
    await screen.findByRole("switch", { name: "Tickets" });
    await act(async () => pending.resolve(gate));
    expect(screen.queryByText("Schedule")).toBeNull();
    expect(screen.getByRole("switch", { name: "Tickets" })).toBeTruthy();
  });

  it("does not submit an old draft if the account changes just before Save is handled", async () => {
    apiFetch.mockResolvedValueOnce(gate).mockResolvedValue(office);
    render(<NotificationPreferencesScreen inline />);
    await screen.findByRole("switch", { name: "Schedule" });
    const save = screen.getByRole("button", { name: "Save preferences" });
    await act(async () => {
      auth.generation++;
      auth.listeners.forEach((cb) => cb());
      fireEvent.click(save);
    });
    await screen.findByRole("switch", { name: "Tickets" });
    expect(apiFetch.mock.calls.filter((call) => call[1]?.method === "PATCH")).toHaveLength(0);
  });

  it.each([null, { ...gate, scheduleEnabled: "yes" }, { ...gate, dndStartHour: 30 }])("keeps malformed server preferences noneditable without a status notice %#", async (response) => {
    apiFetch.mockResolvedValue(response);
    render(<NotificationPreferencesScreen inline />);
    await waitFor(()=>expect(apiFetch).toHaveBeenCalled());await act(async()=>{await new Promise(resolve=>setTimeout(resolve,0));});expect(screen.queryByText("Couldn't load notification settings.")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("keeps the draft when the save response is malformed", async () => {
    apiFetch.mockResolvedValueOnce(gate).mockResolvedValueOnce(null);
    render(<NotificationPreferencesScreen inline />);
    fireEvent.click(await screen.findByRole("switch", { name: "Messages" }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(()=>expect(apiFetch).toHaveBeenCalledTimes(2));
    await waitFor(()=>expect((screen.getByRole("button",{name:"Save preferences"}) as HTMLButtonElement).disabled).toBe(false));expect(screen.queryByText("Couldn't save preferences.")).toBeNull();
    expect(screen.getByRole("switch", { name: "Messages" }).getAttribute("aria-checked") === "true").toBe(false);
  });
});
