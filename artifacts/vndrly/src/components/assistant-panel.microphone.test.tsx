import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Router } from 'wouter';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  muted: false,
  startConversation: vi.fn(async () => {}), closePanel: vi.fn(),
  assistant: { messages: [] as Array<{id:string;role:'user'|'assistant';content:string;confirmationReference?:string}>, conversationId: null as number | null, streaming: false, activeTool: null, error: null, send: vi.fn(), clear: vi.fn(),
    startNew: vi.fn(), loadLatest: vi.fn(), resetRestoreGuard: vi.fn(), adoptSignupHistory: vi.fn(), submitFeedback: vi.fn() },
}));
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ user: { userId: 11, role: 'vendor', displayName: 'John' } }) }));
vi.mock('@/hooks/use-brand', () => ({ useBrand: () => ({ primary: '#3260CD', name: 'VNDRLY' }) }));
vi.mock('@/hooks/use-assistant', () => ({ useAssistant: () => state.assistant, readPendingSignupChat: () => null, clearPendingSignupChat: vi.fn() }));
vi.mock('@/hooks/use-askv-voice-session', () => ({ useAskVVoiceSession: () => ({
  muted: state.muted, state: 'error', error: null, acrossVndrly: false, wakeReady: false,
  startConversation: state.startConversation, closePanel: state.closePanel, stop: vi.fn(), setMuted: vi.fn(),
}) }));
import { AssistantLauncher, AssistantPanel, OnboardingMiniStepper } from './assistant-panel';
import { getAskVMicrophoneState, selectAskVMicrophone } from '@/lib/askv-microphone';

class Recorder {
  static isTypeSupported() { return true; }
  state = 'inactive'; mimeType = 'audio/webm'; onstop: (() => void) | null = null;
  start() { this.state = 'recording'; }
  stop() { this.state = 'inactive'; this.onstop?.(); }
}
let track: { stop: ReturnType<typeof vi.fn>; label: string };
beforeEach(() => {
  state.assistant.messages = []; state.assistant.conversationId = null;
  state.startConversation.mockClear(); state.closePanel.mockClear();
  localStorage.clear(); state.muted = false; state.assistant.streaming = false; selectAskVMicrophone('headset');
  track = { stop: vi.fn(), label: 'Wired headset' };
  vi.stubGlobal('MediaRecorder', Recorder);
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
    getUserMedia: vi.fn(async () => ({ getTracks: () => [track] })), enumerateDevices: vi.fn(async () => []),
  } });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
it('attaches a private screenshot from the left composer control and sends its verified reference', async () => {
  const objectPath='/objects/uploads/11111111-1111-4111-8111-111111111111';
  state.assistant.send.mockClear();
  vi.stubGlobal('fetch',vi.fn(async (url: string) => {
    if(String(url).endsWith('/uploads/request-url'))return new Response(JSON.stringify({uploadURL:'/api/storage/upload/11111111-1111-4111-8111-111111111111?signature=test',objectPath}));
    if(String(url).includes('/storage/upload/'))return new Response('');
    if(String(url).endsWith('/uploads/finalize'))return new Response(JSON.stringify({objectPath}));
    return new Response('{}',{status:404});
  }));
  render(<QueryClientProvider client={new QueryClient()}><AssistantPanel open embedded onOpenChange={vi.fn()} /></QueryClientProvider>);
  expect(screen.getByRole('button',{name:'Attach screenshots, pictures or documents'})).toBeTruthy();
  fireEvent.change(screen.getByTestId('assistant-attachment-input'),{target:{files:[new File(['screenshot'],'Site.png',{type:'image/png'})]}});
  await waitFor(()=>expect(screen.getByRole('button',{name:'Remove Site.png'})).toBeTruthy());
  await waitFor(()=>expect((screen.getByTestId('assistant-send') as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByTestId('assistant-send'));
  expect(state.assistant.send).toHaveBeenCalledWith(expect.stringContaining(`[Site.png](${objectPath})`));
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
});
it('loads an open embedded AskV page without automatically engaging its microphone', () => {
  render(<QueryClientProvider client={new QueryClient()}><AssistantPanel open embedded onOpenChange={vi.fn()} /></QueryClientProvider>);
  expect(state.startConversation).not.toHaveBeenCalled();
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
});

it.each(['/work-hub/askv', '/work-hub/askv/'])('keeps automatic results inline on %s while allowing an explicit open', (path) => {
  sessionStorage.clear();
  const client = new QueryClient();
  render(<Router hook={() => [path, () => {}]}><QueryClientProvider client={client}><AssistantLauncher /></QueryClientProvider></Router>);
  act(() => window.dispatchEvent(new CustomEvent('askv:show-results')));
  expect(screen.queryByTestId('assistant-panel')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Open Ask V' }));
  expect(screen.getByTestId('assistant-panel')).not.toBeNull();
  sessionStorage.clear();
});

it('ignores automatic open events and saved open state until the icon is clicked', () => {
  sessionStorage.setItem('vndrly.askv.panelOpen', 'true');
  const client = new QueryClient();
  render(<Router hook={() => ['/gate/change-over', () => {}]}><QueryClientProvider client={client}><AssistantLauncher /></QueryClientProvider></Router>);
  expect(screen.queryByTestId('assistant-panel')).toBeNull();
  act(() => { window.dispatchEvent(new CustomEvent('askv:show-results')); window.dispatchEvent(new CustomEvent('askv:open-panel')); });
  expect(screen.queryByTestId('assistant-panel')).toBeNull();
  fireEvent.click(screen.getByRole('button', {name:'Open Ask V'}));
  expect(screen.getByTestId('assistant-panel')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', {name:'Close Ask V'}));
  act(() => window.dispatchEvent(new CustomEvent('askv:show-results')));
  expect(screen.queryByTestId('assistant-panel')).toBeNull();
  sessionStorage.clear();
});

it('keeps page actions outside the conversation and lets readers stay in earlier history', () => {
  const queryClient = new QueryClient();
  const panel = () => <QueryClientProvider client={queryClient}><AssistantPanel embedded open onOpenChange={() => {}} /></QueryClientProvider>;
  const view = render(panel());
  const list = screen.getByTestId('assistant-conversation-scroll');
  expect(list.contains(screen.getByTestId('assistant-page-toolbar'))).toBe(false);
  expect(screen.queryByTestId('assistant-header')).toBeNull();
  Object.defineProperties(list, { scrollHeight: { configurable: true, value: 1000 }, clientHeight: { configurable: true, value: 300 } });
  list.scrollTop = 100;
  fireEvent.scroll(list);
  state.assistant.streaming = true;
  view.rerender(panel());
  expect(list.scrollTop).toBe(100);
  list.scrollTop = 700;
  fireEvent.scroll(list);
  Object.defineProperty(list, 'scrollHeight', { configurable: true, value: 1200 });
  state.assistant.streaming = false;
  view.rerender(panel());
  expect(list.scrollTop).toBe(1200);
});

it('keeps the composer enabled for empty drafts and while replies stream', () => {
  const queryClient = new QueryClient();
  render(<QueryClientProvider client={queryClient}><AssistantPanel embedded open onOpenChange={() => {}} /></QueryClientProvider>);
  const send = screen.getByRole('button', { name: 'Send message' }) as HTMLButtonElement;
  expect(send.disabled).toBe(false);
  expect(send.className).not.toContain('pointer-events-none');
  expect(send.querySelector('svg.lucide-arrow-up')).not.toBeNull();
  fireEvent.change(screen.getByTestId('assistant-input'), { target: { value: 'Hello' } });
  expect(send.disabled).toBe(false);
  state.assistant.streaming = true;
  fireEvent.change(screen.getByTestId('assistant-input'), { target: { value: 'Keep typing' } });
  expect((screen.getByTestId('assistant-input') as HTMLTextAreaElement).disabled).toBe(false);
  expect(send.disabled).toBe(false);
});

it('submits typed text from the embedded page when voice is unavailable', () => {
  state.assistant.send.mockClear();
  render(<QueryClientProvider client={new QueryClient()}><AssistantPanel embedded open onOpenChange={() => {}} /></QueryClientProvider>);
  fireEvent.change(screen.getByTestId('assistant-input'), { target: { value: 'Open Gate Map' } });
  fireEvent.click(screen.getByTestId('assistant-send'));
  expect(state.assistant.send).toHaveBeenCalledWith('Open Gate Map');
});

it('uses the system default input and releases it when AskV is muted', async () => {
  const queryClient = new QueryClient();
  const panel = () => <QueryClientProvider client={queryClient}><AssistantPanel open onOpenChange={() => {}} /></QueryClientProvider>;
  const view = render(panel());
  fireEvent.click(screen.getByTestId('assistant-voice'));
  await waitFor(() => expect(getAskVMicrophoneState().active).toBe(true));
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({ audio: {
    echoCancellation: true, noiseSuppression: true, autoGainControl: true,
  }, video: false });
  state.muted = true; view.rerender(panel());
  await waitFor(() => expect(getAskVMicrophoneState().active).toBe(false));
  expect(track.stop).toHaveBeenCalled();
  expect(screen.queryByTestId('assistant-voice')).toBeNull();
});

it('extends the full AskV panel downward without changing its top-right anchor', () => {
  const queryClient = new QueryClient();
  render(<QueryClientProvider client={queryClient}><AssistantPanel open onOpenChange={() => {}} /></QueryClientProvider>);

  const panel = screen.getByTestId('assistant-panel');
  expect(panel.className).toContain('sm:right-6');
  expect(panel.className).toContain('sm:top-6');
  expect(panel.className).toContain('h-[min(86vh,768px)]');
  const accent = screen.getByTestId('modal-accent-header');
  expect(accent.style.backgroundSize).toBe('100%');
  expect(accent.style.position).toBe('absolute');
  expect(accent.style.height).toBe('118px');
  expect(accent.style.maskImage).toContain('transparent 100%');
  expect(screen.getByTestId('assistant-header').className).toContain('min-h-[86px]');
});

it('hides the AskV onboarding stepper after every current vendor step is complete', () => {
  render(<OnboardingMiniStepper progress={{
    orgType: 'vendor',
    currentStep: 'first-employee',
    completedSteps: ['company-basics', 'platform-eula', 'legal-consent', 'branding', 'tax-ids', 'work-types', 'first-employee'],
    skippedSteps: [],
  }} />);

  expect(screen.queryByTestId('assistant-mini-stepper')).toBeNull();
});

it('omits settings and shows New, Archived, archive-current and PDF controls', () => {
  localStorage.setItem('askv:microphone-setup-complete', 'true');
  const queryClient = new QueryClient();
  render(<QueryClientProvider client={queryClient}><AssistantPanel open onOpenChange={() => {}} /></QueryClientProvider>);

  expect(screen.queryByRole('button', { name: 'Microphone setup' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Enable AskV across VNDRLY/ })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Ask V settings' })).toBeNull();
  expect(screen.queryByTestId('askv-microphone-settings')).toBeNull();
  expect(screen.getByRole('button', {name: 'New conversation'})).toBeTruthy();
  expect(screen.getByRole('combobox', {name: 'Archived conversations'})).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Archive current conversation'})).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Download conversation PDF'})).toBeTruthy();
  expect(screen.getAllByRole('button', { name: 'Start voice conversation' })).toHaveLength(1);
  expect(within(screen.getByTestId('assistant-brand-controls')).getAllByRole('button', { name: 'Start voice conversation' })).toHaveLength(1);
});

it('opens the exact archive read-only without replacing the current chat or replaying its confirmation', async () => {
  state.assistant.messages=[{id:'current',role:'user',content:'Current conversation draft'}];
  vi.stubGlobal('fetch',vi.fn(async (url: string) => String(url).endsWith('?archived=true')
    ? new Response(JSON.stringify({conversations:[{id:55,title:'Saved Gate discussion'}]}))
    : String(url).endsWith('/conversations/55')
      ? new Response(JSON.stringify({id:55,messages:[{id:1,role:'assistant',content:'Archived Gate layout',confirmationReference:'must-not-replay'}]}))
      : new Response('{}',{status:404})));
  render(<QueryClientProvider client={new QueryClient()}><AssistantPanel open embedded onOpenChange={vi.fn()} /></QueryClientProvider>);
  await screen.findByRole('option',{name:'Saved Gate discussion'});
  fireEvent.change(screen.getByRole('combobox',{name:'Archived conversations'}),{target:{value:'55'}});
  await screen.findByText('Archived Gate layout');
  expect(screen.queryByRole('button',{name:'Confirm'})).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Return to current chat'}));
  expect(screen.getByText('Current conversation draft')).toBeTruthy();
  expect(state.assistant.send).not.toHaveBeenCalledWith('Confirm');
});

it('verifies the exact archived conversation before starting a fresh chat', async () => {
  state.assistant.conversationId=22; state.assistant.messages=[{id:'current',role:'user',content:'Gate plan'}];
  state.assistant.startNew.mockClear(); let archived=false;
  vi.stubGlobal('fetch',vi.fn(async (url:string,init?:RequestInit)=>{
    if(String(url).endsWith('/conversations/22/archive')&&init?.method==='PATCH'){
      expect(JSON.parse(String(init.body))).toEqual({archived:true}); archived=true;
      return new Response(JSON.stringify({id:22,archivedAt:'2026-12-06T15:00:00Z'}));
    }
    if(String(url).endsWith('?archived=true')) return new Response(JSON.stringify({conversations:archived?[{id:22,title:'Gate plan'}]:[]}));
    return new Response('{}',{status:404});
  }));
  render(<QueryClientProvider client={new QueryClient()}><AssistantPanel open embedded onOpenChange={vi.fn()} /></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button',{name:'Archive current conversation'}));
  await waitFor(()=>expect(state.assistant.startNew).toHaveBeenCalledOnce());
  expect(screen.getByRole('option',{name:'Gate plan'})).toBeTruthy();
});

it('keeps mandatory privacy consent current and offers no skip action', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('/onboarding/me') ? { ok: true, json: async () => ({ progress: { orgType: 'partner', currentStep: 'legal-consent', completedSteps: ['company-basics', 'platform-eula', 'branding', 'first-site', 'tax-billing', 'preferences', 'invite-team'], skippedSteps: [] } }) } : { ok: false }));
  render(<QueryClientProvider client={new QueryClient()}><AssistantPanel open onOpenChange={() => {}} /></QueryClientProvider>);
  await waitFor(() => expect(screen.getByTestId('assistant-mini-stepper')).not.toBeNull());
  expect(screen.queryByRole('button', { name: 'Skip this step' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Help with: Privacy & Messaging' })).not.toBeNull();
});
