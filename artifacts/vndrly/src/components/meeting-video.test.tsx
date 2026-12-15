import { render, screen, waitFor, cleanup, fireEvent } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { MeetingSnapshot } from "@/lib/meeting-types";
const mocks = vi.hoisted(() => ({ request: vi.fn(), disconnect: vi.fn(), camera: vi.fn(), attached: [] as string[] }));
vi.mock("@/lib/work-hub-client", () => ({ workHubRequest: mocks.request }));
vi.mock("./work-hub/chrome", () => ({ WorkHubMiniCardButton: (props: any) => <button {...props} /> }));
vi.mock("livekit-client", () => {
  const person = (id: number) => ({ identity: `user-${id}`, getTrackPublication: () => ({ track: { isMuted: false, attach: () => { mocks.attached.push(String(id)); const node = document.createElement("video"); node.play = async () => {}; return node; }, detach: vi.fn() } }) });
  return { Track: { Source: { Camera: "camera" } }, RoomEvent: {}, Room: class {
    localParticipant = { ...person(1), setCameraEnabled: mocks.camera };
    remoteParticipants = new Map([["user-2", person(2)]]);
    on() { return this; }
    connect = async () => {};
    disconnect = mocks.disconnect;
  } };
});
import { MeetingVideo } from "./meeting-video";
const snapshot = (speaker: number) => ({ userId: 1, occurrence: { status: "active" }, participants: [1, 2].map(userId => ({ userId, displayName: `Person ${userId}`, present: true, speaking: userId === speaker, muted: false })) }) as MeetingSnapshot;
afterEach(() => { cleanup(); vi.clearAllMocks(); mocks.attached.length = 0; });
it("follows speaker changes, retains the last speaker through silence, and starts cameras only on request", async () => {
  mocks.request.mockResolvedValue({ url: "wss://test", token: "test" });
  const view = render(<MeetingVideo occurrenceId="meeting" data={snapshot(1)} joined />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Start video" }).hasAttribute("disabled")).toBe(false));
  expect(mocks.camera).not.toHaveBeenCalled();
  view.rerender(<MeetingVideo occurrenceId="meeting" data={snapshot(2)} joined />);
  await waitFor(() => expect(mocks.attached.at(-1)).toBe("2"));
  view.rerender(<MeetingVideo occurrenceId="meeting" data={snapshot(0)} joined />);
  expect(screen.getByText("Active speaker: Person 2")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Start video" }));
  await waitFor(() => expect(mocks.camera).toHaveBeenCalledWith(true));
  view.rerender(<MeetingVideo occurrenceId="meeting" data={snapshot(0)} joined={false} />);
  expect(mocks.disconnect).toHaveBeenCalled();
  expect(screen.queryByLabelText("Meeting video")).toBeNull();
});
it("never connects an unjoined attendee", () => {
  render(<MeetingVideo occurrenceId="meeting" data={snapshot(0)} joined={false} />);
  expect(mocks.request).not.toHaveBeenCalled();
});
