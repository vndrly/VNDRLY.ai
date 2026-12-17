import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Home, Mic } from "lucide-react";
import voiceOverlay from "@assets/white-circle-voice-overlay.png?inline";

const mockState = vi.hoisted(() => ({
  toggleRecording: vi.fn(),
  user: null as Record<string, unknown> | null,
  vendorRatings: null as { items: Array<{ rating: number }> } | null,
  fetchMock: vi.fn(),
  voiceState: "stopped",
  finishingUtterance: false,
  paused: false, asleep: false, setPaused: vi.fn(),
  setMuted: vi.fn(),
  startConversation: vi.fn(),
  stopVoice: vi.fn(),
  finishUtterance: vi.fn(async()=>true),
}));

vi.mock("@/hooks/use-askv-voice-session", () => ({
  useAskVVoiceSession: () => ({
    state: mockState.voiceState,
    recording: false, toggleRecording: mockState.toggleRecording,
    finishingUtterance: mockState.finishingUtterance,
    paused: mockState.paused, asleep: mockState.asleep, setPaused: mockState.setPaused,
    muted: mockState.voiceState === "muted",
    availabilityStatus: "available",
    error: null,
    setMuted: mockState.setMuted,
    startConversation: mockState.startConversation,
    stop: mockState.stopVoice,
    finishUtterance: mockState.finishUtterance,
  }),
}));

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: mockState.user,
    logout: vi.fn(),
  }),
}));

vi.mock("@/hooks/use-theme", () => ({
  useTheme: () => ({
    resolved: "dark",
    setMode: vi.fn(),
  }),
}));

vi.mock("@/hooks/use-brand", () => ({
  useBrand: () => ({
    name: "Winchester Demo",
    isOrgBranded: true,
    primary: "#f59e0b",
    accent: "#d97706",
    logoUrl: null,
    logoSquareUrl: null,
  }),
  brandStyleVars: () => ({}),
}));

vi.mock("@workspace/api-client-react", () => ({
  useGetVendor: () => ({ data: { name: "Winchester Demo" } }),
  useGetVendorRatings: () => ({ data: mockState.vendorRatings }),
  getGetVendorQueryKey: (id: number) => ["vendor", id],
  getGetVendorRatingsQueryKey: (id: number) => ["vendor-ratings", id],
}));

vi.mock("@/components/notifications-bell", () => ({
  default: () => <div data-testid="notifications-bell" />,
}));

vi.mock("@/components/assistant-panel", () => ({
  AssistantLauncher: ({ placement }: { placement: string }) => (
    <div data-testid="assistant-launcher" data-placement={placement} />
  ),
}));

vi.mock("@/components/refer-to-vndrly-dialog", () => ({
  default: ({ trigger }: { trigger: React.ReactNode }) => <>{trigger}</>,
}));

vi.mock("@/components/language-toggle", () => ({
  default: () => <div data-testid="language-toggle" />,
}));


vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));

vi.stubGlobal(
  "fetch",
  (...args: Parameters<typeof fetch>) => mockState.fetchMock(...args),
);

import { FieldOpsPortalShell, GateVoiceEntryCircle, type FieldOpsTabDef } from "./field-ops-portal-shell";

const TABS = [
  {
    href: "/foreman",
    icon: Home,
    labelKey: "foremanNav.home",
    testId: "tab-foreman-home",
    match: (p: string) => p === "/foreman",
  },
];

function renderShell(tabs: FieldOpsTabDef[] = TABS) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <FieldOpsPortalShell
        tabs={tabs}
        portalLabelKey="foremanHome.portal"
        navAriaKey="foremanNav.aria"
      >
        <div data-testid="page-content">content</div>
      </FieldOpsPortalShell>
    </QueryClientProvider>,
  );
}

function renderGateVoice(_tabs?:FieldOpsTabDef[]){return render(<GateVoiceEntryCircle testId="button-gate-voice"/>);}

beforeEach(() => {
  mockState.user = {
    userId: 1,
    role: "field_employee",
    vendorId: 42,
    displayName: "Pat Foreman",
    availableMemberships: [],
  };
  mockState.vendorRatings = {
    items: [{ rating: 5 }, { rating: 4 }],
  };
  mockState.fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({
      vendorName: "Winchester Demo",
      firstName: "Pat",
      lastName: "Foreman",
    }),
  });
  mockState.voiceState = "stopped";
  mockState.finishingUtterance = false;
  mockState.paused = false; mockState.asleep = false;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FieldOpsPortalShell", () => {
  it("mirrors vendor portal chrome: AskV pane, nav sign-out, star rating", async () => {
    renderShell();

    expect(screen.getByTestId("askv-pane")).toBeTruthy();
    expect(screen.getByTestId("askv-status-toggle").closest('[data-testid="askv-pane"]')).toBe(screen.getByTestId("askv-pane"));
    const voiceButtons = screen.getAllByRole("button", { name: "Start recording for V" });
    expect(voiceButtons).toHaveLength(1);
    for (const button of voiceButtons) expect(button.closest('[data-testid="askv-pane"]')).toBe(screen.getByTestId("askv-pane"));
    for (const button of voiceButtons) fireEvent.click(button);
    expect(mockState.toggleRecording).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("button-askv-pane-refer-to-vndrly")).toBeTruthy();
    expect(screen.getByTestId("nav-sign-out-sidebar")).toBeTruthy();
    expect(screen.getByTestId("sidebar-vendor-rating")).toBeTruthy();
    expect(screen.getByTestId("notifications-bell")).toBeTruthy();
    expect(screen.getByTestId("img-sidebar-logo")).toBeTruthy();
    expect(screen.queryByTestId("nav-field-portal-sign-out")).toBeNull();
  });

  it.each(["paused","asleep"] as const)("resumes the %s Gate after a save before finishing its next utterance",state=>{
    mockState.voiceState="listening";mockState[state]=true;
    const tabs=[{href:"/gate",icon:Mic,labelKey:"gateNav.voice",testId:"button-gate-voice",voiceEntry:true,match:()=>false}];
    const first=renderGateVoice(tabs);
    const resume=screen.getByTestId("button-gate-voice");
    expect(resume.getAttribute("aria-label")).toBe("Resume Gate Voice");
    resume.click();
    expect(mockState.setPaused).toHaveBeenCalledWith(false);
    expect(mockState.finishUtterance).not.toHaveBeenCalled();expect(mockState.stopVoice).not.toHaveBeenCalled();
    mockState.paused=false;mockState.asleep=false;
    first.unmount();renderGateVoice(tabs);
    const finish=screen.getByTestId("button-gate-voice");
    expect(finish.getAttribute("aria-label")).toBe("Finish Gate Voice");
    finish.click();expect(mockState.finishUtterance).toHaveBeenCalledOnce();
  });
  it("ignores a second Gate tap while its current utterance is finishing",()=>{
    mockState.voiceState="thinking";mockState.finishingUtterance=true;
    renderGateVoice([{href:"/gate",icon:Mic,labelKey:"gateNav.voice",testId:"button-gate-voice",voiceEntry:true,match:()=>false}]);
    screen.getByTestId("button-gate-voice").click();
    expect(mockState.stopVoice).not.toHaveBeenCalled();expect(mockState.finishUtterance).not.toHaveBeenCalled();
  });
  it("finishes the current listening Gate utterance instead of aborting the session",()=>{
    mockState.voiceState="listening";
    renderGateVoice([{href:"/gate",icon:Mic,labelKey:"gateNav.voice",testId:"button-gate-voice",voiceEntry:true,match:()=>false}]);
    screen.getByTestId("button-gate-voice").click();
    expect(mockState.finishUtterance).toHaveBeenCalledOnce();
    expect(mockState.stopVoice).not.toHaveBeenCalled();
  });
  it("renders Gate voice entry with branded circle artwork and an accessible button", () => {
    renderGateVoice([
      {
        href: "/gate",
        icon: Mic,
        labelKey: "gateNav.voice",
        testId: "button-gate-voice",
        voiceEntry: true,
        match: () => false,
      },
    ]);

    const button = screen.getByTestId("button-gate-voice");
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("aria-label")).toBe("Start Gate Voice");
    expect(screen.getAllByTestId("askv-waveform").some((wave) => wave.getAttribute("data-active") === "false")).toBe(true);
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(button.getAttribute("data-state")).toBe("idle");
    expect(screen.getByTestId("gate-voice-brand-layer").style.backgroundColor).toBe(
      "var(--brand-primary)",
    );
    expect(screen.getByTestId("gate-voice-overlay").getAttribute("src")).toBe(voiceOverlay);
    expect(screen.getByTestId("gate-voice-circle").className).toContain(
      "group-hover:scale-[1.04]",
    );
    expect(button.textContent).toContain("Start Gate Voice");

    const gateVoice = vi.fn();
    const askVOpen = vi.fn();
    window.addEventListener("vndrly:gate-voice", gateVoice);
    window.addEventListener("askv:open-panel", askVOpen);
    button.click();
    expect(gateVoice).not.toHaveBeenCalled();
    expect(mockState.setMuted).toHaveBeenCalledWith(false);
    expect(mockState.startConversation).toHaveBeenCalledWith(undefined, "/gate");
    expect(askVOpen).not.toHaveBeenCalled();
    window.removeEventListener("vndrly:gate-voice", gateVoice);
    window.removeEventListener("askv:open-panel", askVOpen);
  });
});
