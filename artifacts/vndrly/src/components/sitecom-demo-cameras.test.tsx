// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import SiteComDemoCameras, { type DemoCamera } from "./sitecom-demo-cameras";
import { executeAskVSurfaceControl, readAskVSurfaceControls } from "@/lib/askv-surface-controls";

vi.mock("@/hooks/use-askv-voice-session",()=>({useAskVVoiceSession:()=>({recording:false,state:"idle"})}));
vi.mock("@/lib/sitecom-truck-demo-audio",()=>({createTruckDemoAudio:()=>({start:vi.fn().mockResolvedValue(undefined),stop:vi.fn(),setPlaying:vi.fn(),dispose:vi.fn().mockResolvedValue(undefined)})}));
vi.mock("./gate-dropdown",()=>({GateDropdown:(props:any)=><select aria-label={props["aria-label"]} value={props.value} onChange={event=>props.onValueChange(event.target.value)}>{props.options.map((o:any)=><option key={o.value} value={o.value}>{o.label}</option>)}</select>}));
const { players } = vi.hoisted(() => ({ players: new Map<string, { muted: boolean; failed: boolean }>() }));
vi.mock("./sitecom-youtube-video", async () => {
  const { useEffect } = await import("react");
  return { default: (props: any) => {
    useEffect(() => {
      const state = { muted: true, failed: false }; players.set(props.id, state);
      props.attach({ mute: () => { state.muted = true; }, unMute: () => { state.muted = false; }, isMuted: () => state.muted,
        playVideo: () => { if (state.failed) throw new Error("blocked"); }, pauseVideo: vi.fn(), getPlayerState: () => 1 });
      props.onState(true);
      return () => { props.attach(null); players.delete(props.id); };
    }, [props.id]);
    return <div data-testid="demo-player" data-camera={props.id} />;
  } };
});
const cameras: DemoCamera[] = Array.from({ length: 6 }, (_, i) => ({ id: `cam${i + 1}`, name: `Camera ${i + 1}`, source: "https://example.test/source", credit: "Test fixture" }));
beforeEach(() => players.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
describe("recorded camera views", () => {
  it("loads only four unique views and swaps an already displayed view without duplicating streams", () => {
    render(<SiteComDemoCameras cameras={cameras} />);
    expect(screen.getAllByTestId("demo-player")).toHaveLength(4);
    fireEvent.change(screen.getByLabelText("Camera view 1"), { target: { value: "cam2" } });
    const sources = screen.getAllByTestId("demo-player").map(player => player.getAttribute("data-camera"));
    expect(new Set(sources).size).toBe(4);
    expect(sources.slice(0, 2)).toEqual(["cam2", "cam1"]);
    expect(sources).not.toContain("cam5");
  });
  it("transfers audio exclusively, brands only the playing audio button, and supports mute all", async () => {
    render(<SiteComDemoCameras cameras={cameras} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Listen to Camera 1" })));
    expect([...players.values()].map(player => player.muted)).toEqual([true, true, true, true]);
    expect(screen.getByRole("button", { name: "Mute Camera 1" }).getAttribute("data-audio-active")).toBe("true");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Listen to Camera 3" })));
    expect([...players.values()].map(player => player.muted)).toEqual([true, true, true, true]);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Mute Camera 3" })));
    expect([...players.values()].every(player => player.muted)).toBe(true);
  });
  it("reports blocked audio honestly and leaves every view muted", async () => {
    render(<SiteComDemoCameras cameras={cameras} />);
    players.get("cam1")!.failed = true;
    let result;
    await act(async () => { result = await executeAskVSurfaceControl("demo-camera-audio", "Camera 1"); });
    expect(result).toMatchObject({ ok: false });
    expect([...players.values()].every(player => player.muted)).toBe(true);
  });
  it("exposes six exact V choices, rejects invented options, and unregisters when fullscreen closes", async () => {
    const { unmount } = render(<SiteComDemoCameras cameras={cameras} />);
    expect(readAskVSurfaceControls().find(control => control.id === "demo-camera-view-1")?.options).toHaveLength(6);
    expect(await executeAskVSurfaceControl("demo-camera-view-1", "Invented camera")).toMatchObject({ ok: false });
    await act(async () => { await executeAskVSurfaceControl("demo-camera-view-1", "Camera 6"); });
    expect(screen.getAllByTestId("demo-player")[0].getAttribute("data-camera")).toBe("cam6");
    unmount();
    expect(readAskVSurfaceControls().filter(control => control.id.startsWith("demo-camera"))).toHaveLength(0);
  });
});
