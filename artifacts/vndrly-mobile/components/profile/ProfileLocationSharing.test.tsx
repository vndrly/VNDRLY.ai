import React, { useState } from "react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ generation:0, sharing:false, consent: "not_accepted", declined: false, native: false, current: true,
  foreground: vi.fn(), background: vi.fn(), requestForeground: vi.fn(), requestBackground: vi.fn(),
  accept: vi.fn(), revoke: vi.fn(), setDeclined: vi.fn(), updateNative: vi.fn(), start: vi.fn(), stop: vi.fn(), api: vi.fn(), saved: vi.fn() }));
vi.mock("expo-location", () => ({ getForegroundPermissionsAsync: m.foreground, getBackgroundPermissionsAsync: m.background,
  requestForegroundPermissionsAsync: m.requestForeground, requestBackgroundPermissionsAsync: m.requestBackground }));
vi.mock("@/lib/auth", () => ({ captureAuthScope: () => ({ generation: m.generation }), isAuthScopeCurrent: () => m.current }));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{id:7},activeMembershipId:9})}));
vi.mock("react-native",async()=>({...await vi.importActual<typeof import("react-native")>("react-native-web"),Platform:{OS:"ios"}}));
vi.mock("@/lib/api", () => ({ apiFetch: m.api }));
vi.mock("@/lib/locationConsent", () => ({ getDeviceConsentStatus: async () => m.consent, isConsentDeclined: async () => m.declined,
  acceptConsent: m.accept, revokeConsent: m.revoke, setConsentDeclined: m.setDeclined }));
vi.mock("@/lib/native-operations", () => ({ readNativeOperations: async () => ({ consent: { locationSharing: m.native } }), updateNativeConsent: m.updateNative }));
vi.mock("@/lib/liveLocationReporter", () => ({ startLiveLocationReporter: m.start, stopLiveLocationReporter: m.stop }));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ primary: "blue" }) }));
vi.mock("@/components/gate/GateChrome", () => ({ gateStyle: { text: {} }, useGateCopy: () => (en: string) => en,
  GateRow: ({ label, expanded, trailing, onPress }: any) => <div><button aria-expanded={expanded} onClick={onPress}>{label}</button>{trailing}</div> }));
vi.mock("@/components/ProfileMiniCardButton", () => ({ default: ({ children, disabled, onPress }: any) => <button disabled={disabled} onClick={onPress}>{children}</button> }));
import ProfileLocationSharing from "./ProfileLocationSharing";

function Profile({ vendorContext = true }: { vendorContext?: boolean }) {
  const [open, setOpen] = useState<"location" | "stop" | null>(null);
  return <QueryClientProvider client={React.useMemo(()=>new QueryClient({defaultOptions:{queries:{retry:false}}}),[])}><ProfileLocationSharing open={open} onOpenChange={setOpen} header={title => <h2>{title}</h2>}
    vendorContext={vendorContext} agreementVersion="2026-11-14" onSaved={m.saved} /></QueryClientProvider>;
}
const enableSharing = async () => { fireEvent.click(screen.getByRole("button", { name: "Location Sharing Agreement" })); await waitFor(()=>expect((screen.getByRole("button", { name: "Turn sharing on" }) as HTMLButtonElement).disabled).toBe(false)); fireEvent.click(screen.getByRole("button", { name: "Turn sharing on" })); };
beforeEach(() => {
  vi.clearAllMocks(); m.generation++; m.sharing=false; m.consent = "not_accepted"; m.declined = false; m.native = false; m.current = true;
  m.foreground.mockResolvedValue({ status: "granted" }); m.background.mockResolvedValue({ status: "granted" });
  m.requestForeground.mockResolvedValue({ status: "granted" }); m.requestBackground.mockResolvedValue({ status: "granted" });
  m.accept.mockImplementation(async () => { m.consent = "accepted"; });
  m.revoke.mockImplementation(async () => { m.consent = "not_accepted"; });
  m.setDeclined.mockImplementation(async value => { m.declined = value; });
  m.updateNative.mockImplementation(async value => { m.native = value; m.sharing=value; });
  m.start.mockResolvedValue(undefined); m.stop.mockResolvedValue(undefined); m.api.mockImplementation(async(path:string)=>{if(path==="/api/location-consents/me")return {consents:m.sharing?[{deviceId:"fixture",revokedAt:null}]:[]};return {};}); m.saved.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("Profile inline location controls", () => {
  it("expands and closes without requesting permission or writing consent", async () => {
    render(<Profile />);
    fireEvent.click(screen.getByRole("button",{name:"Location Sharing Agreement"}));
    await screen.findByText("No devices are sharing location.");
    fireEvent.click(screen.getByRole("button",{name:"Location Sharing Agreement"}));
    expect(screen.queryByRole("button",{name:"Turn sharing on"})).toBeNull();
    expect(m.requestForeground).not.toHaveBeenCalled();expect(m.accept).not.toHaveBeenCalled();
    expect(m.api.mock.calls.every(([path])=>path==="/api/location-consents/me")).toBe(true);
  });
  it("starts device and company sharing only after explicit acceptance",async()=>{
    render(<Profile/>);await enableSharing();await waitFor(()=>expect(m.saved).toHaveBeenCalledOnce());
    expect(m.accept).toHaveBeenCalledOnce();expect(m.updateNative).toHaveBeenCalledWith(true);
    expect(m.setDeclined).toHaveBeenCalledWith(false);expect(m.start).toHaveBeenCalledOnce();
    expect(m.api).toHaveBeenCalledWith("/api/personal-agreements",expect.objectContaining({body:JSON.stringify({document:"location_sharing",version:"2026-11-14",accepted:true})}),expect.anything());
    await screen.findByRole("button",{name:"Turn sharing off"});
  });
  it("does not save or start after denied foreground permission",async()=>{
    m.foreground.mockResolvedValue({status:"denied"});m.requestForeground.mockResolvedValue({status:"denied"});
    render(<Profile/>);await enableSharing();expect((await screen.findByRole("alert")).textContent).toContain("Location unavailable");
    expect(m.accept).not.toHaveBeenCalled();expect(m.updateNative).not.toHaveBeenCalled();expect(m.start).not.toHaveBeenCalled();
  });
  it("allows foreground reporting when background permission is declined",async()=>{
    m.background.mockResolvedValue({status:"denied"});m.requestBackground.mockResolvedValue({status:"denied"});
    render(<Profile/>);await enableSharing();await waitFor(()=>expect(m.start).toHaveBeenCalledOnce());
    expect(m.requestBackground).toHaveBeenCalledOnce();
  });
  it("stops local reporting before revoking server consent",async()=>{
    m.sharing=true;render(<Profile/>);fireEvent.click(screen.getByRole("button",{name:"Location Sharing Agreement"}));
    fireEvent.click(await screen.findByRole("button",{name:"Turn sharing off"}));
    await waitFor(()=>expect(m.api).toHaveBeenCalledWith("/api/location-consents",{method:"DELETE"},expect.anything()));
    expect(m.stop).toHaveBeenCalledOnce();expect(m.updateNative).toHaveBeenCalledWith(false);expect(m.setDeclined).toHaveBeenCalledWith(true);
    const index=m.api.mock.calls.findIndex(([path])=>path==="/api/location-consents");
    expect(m.stop.mock.invocationCallOrder[0]).toBeLessThan(m.api.mock.invocationCallOrder[index]);
    await screen.findByRole("button",{name:"Turn sharing on"});
  });
  it("keeps local reporting stopped if server revocation fails",async()=>{
    m.sharing=true;const normal=m.api.getMockImplementation()!;
    m.api.mockImplementation(async(...args:any[])=>{if(args[0]==="/api/location-consents")throw Error("Offline");return normal(...args);});
    render(<Profile/>);fireEvent.click(screen.getByRole("button",{name:"Location Sharing Agreement"}));
    fireEvent.click(await screen.findByRole("button",{name:"Turn sharing off"}));
    expect((await screen.findByRole("alert")).textContent).toContain("Offline");
    expect(m.stop).toHaveBeenCalledOnce();expect(m.native).toBe(false);expect(m.declined).toBe(true);
  });
  it("does not invoke company-only consent outside vendor context",async()=>{
    render(<Profile vendorContext={false}/>);await enableSharing();await waitFor(()=>expect(m.saved).toHaveBeenCalledOnce());
    expect(m.accept).toHaveBeenCalledOnce();expect(m.updateNative).not.toHaveBeenCalled();
  });
  it("fences a changed account after the OS permission prompt",async()=>{
    m.foreground.mockResolvedValue({status:"denied"});m.requestForeground.mockImplementation(async()=>{m.current=false;return {status:"granted"};});
    render(<Profile/>);await enableSharing();expect((await screen.findByRole("alert")).textContent).toContain("Account changed");
    expect(m.accept).not.toHaveBeenCalled();expect(m.updateNative).not.toHaveBeenCalled();expect(m.start).not.toHaveBeenCalled();
  });
});
