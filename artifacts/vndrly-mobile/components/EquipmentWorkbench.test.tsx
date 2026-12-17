import {act} from "@testing-library/react";
import {executeAskVClientIntent} from "@/lib/askv-client-tools";
import React from "react";
import { cleanup, fireEvent, render as renderComponent, screen, waitFor,within } from "@testing-library/react";
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as ImagePicker from "expo-image-picker";
import * as Location from 'expo-location';
import { ActionSheetIOS } from "react-native";
const env = vi.hoisted(() => ({ api: vi.fn(), refetch: vi.fn(), manage: false, held: false, parent: null as string | null, uuid: 0, cataloguePhotos: [] as string[], photoRequired: false }));
vi.mock("@/lib/api", () => ({ apiFetch: env.api, getApiBase: () => "https://vndrly.ai" }));
vi.mock("@/lib/auth", () => ({ captureAuthScope: () => ({ generation: 1 }), isAuthScopeCurrent: () => true, subscribeUser: () => () => {}, subscribeToken: () => () => {}, getToken: async () => "synthetic" }));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ text: "black", primary: "blue", border: "gray", mutedForeground: "gray" }) }));
vi.mock('@/hooks/use-brand',()=>({useBrand:()=>({name:'Synthetic company',primary:'blue',logoUrl:null,logoSquareUrl:null})}));
vi.mock('expo-location',()=>({Accuracy:{High:4},requestForegroundPermissionsAsync:vi.fn(async()=>({status:'granted'})),getCurrentPositionAsync:vi.fn(async()=>({coords:{latitude:35.5,longitude:-97.5},timestamp:Date.parse('2026-12-15T12:00:00Z')}))}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key, i18n: { language: "en" } }) }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("expo-crypto", () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++env.uuid).padStart(12, "0")}` }));
vi.mock("expo-image-picker", () => ({
  MediaTypeOptions: { Images: "Images" },
  requestMediaLibraryPermissionsAsync: vi.fn(async () => ({ status: "granted" })),
  launchImageLibraryAsync: vi.fn(async () => ({ canceled: true, assets: null })),
}));
vi.mock("react-native", async importOriginal => ({
  ...await importOriginal<typeof import("react-native")>(),
  Platform: { OS: "ios", select: (values: Record<string, unknown>) => values.ios ?? values.default },
  ActionSheetIOS: { showActionSheetWithOptions: vi.fn() },
}));
vi.mock("@/lib/photos", () => ({ captureAndUploadImage: vi.fn(), uploadAsset: vi.fn() }));
vi.mock("@/components/TogglePillButton", () => ({ default: ({ children, onPress, disabled, accessibilityLabel }: any) => <button aria-label={accessibilityLabel} disabled={disabled} onClick={onPress}>{children}</button> }));
vi.mock("@/components/FleetChoiceField", () => ({ default: ({ label, value, options, onChange, disabled }: any) => <select aria-label={label} disabled={disabled} value={value} onChange={e => onChange(e.target.value)}>{options.map((o: any) => <option key={o.id} value={o.id}>{o.label}</option>)}</select> }));
vi.mock("@/lib/equipment", async () => { const actual = await vi.importActual<any>("@/lib/equipment"); return { ...actual, useEquipmentData: () => ({ data: { equipment: [asset()] }, refetch: env.refetch, isLoading: false }) }; });
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { id: 7 } }) }));
function asset() { return { id: "10000000-0000-4000-8000-000000000001", name: "Test booth", category: "booth", legalOwner: "Synthetic company", status: "available", version: 4, holderUserId: env.held ? 7 : null, currentHolderDisplayName: null, aliases: [], profile: { equipmentType: "booth", trackOnMap: true, photoUrls: env.cataloguePhotos, assignedUserId: null, ticketId: null, taskId: null, parentAssetId: env.parent, activity: "in_yard", location: null, history: [] }, location: null, holds: [], policy: { photosRequiredOnCheckout: env.photoRequired, photosRequiredOnReturn: false, expectedReturnRequired: false, supervisorApprovalRequired: false }, capabilities: { canManage: env.manage, canCheckout: !env.held, canReturn: env.held, canOperate: true } }; }
import EquipmentWorkbench from "./EquipmentWorkbench";
import { captureAndUploadImage } from "@/lib/photos";
const queryClients:QueryClient[]=[];
function render(component:React.ReactNode){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});queryClients.push(client);return renderComponent(<QueryClientProvider client={client}>{component}</QueryClientProvider>);}
beforeEach(() => { env.uuid = 0; env.manage = false; env.held = false; env.parent = null; env.cataloguePhotos = []; env.photoRequired = false; env.refetch.mockResolvedValue({}); env.api.mockImplementation(async (path: string, init?: any) => init?.method ? asset() : { people: [{ id: 9, label: "Worker" }], tickets: [{ id: 11, label: "Job 11" }], tasks: [], sites: [] }); });
afterEach(() => { cleanup();queryClients.splice(0).forEach(client=>client.clear()); vi.clearAllMocks(); });
describe("native shared equipment", () => {
  it("opens the native add-photo sheet and routes each choice to its existing picker", async () => {
    const sheet = vi.mocked(ActionSheetIOS.showActionSheetWithOptions);
    render(<EquipmentWorkbench />);
    fireEvent.click(screen.getByRole("button", { name: "Add Equipment" }));
    const addPhoto = screen.getByRole("button", { name: "Add photo" });
    fireEvent.click(addPhoto);
    expect(sheet).toHaveBeenCalledWith({ options: ["Take photo", "Photo library", "Cancel"], cancelButtonIndex: 2 }, expect.any(Function));
    sheet.mock.calls[0][1](2);
    expect(captureAndUploadImage).not.toHaveBeenCalled();
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
    fireEvent.click(addPhoto);
    sheet.mock.calls[1][1](1);
    await waitFor(() => expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1));
    await waitFor(() => expect((addPhoto as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(addPhoto);
    sheet.mock.calls[2][1](0);
    await waitFor(() => expect(captureAndUploadImage).toHaveBeenCalledWith(expect.objectContaining({ maxBytes: 10 * 1024 * 1024 })));
    expect(env.api.mock.calls.some(([, init]) => init?.method)).toBe(false);
  });
  it("submits newly captured custody photos using the backend's canonical relative route", async () => {
    const objectPath = "/objects/uploads/10000000-0000-4000-8000-000000000099";
    vi.mocked(captureAndUploadImage).mockResolvedValueOnce({ objectPath, contentType: "image/jpeg", size: 100 });
    render(<EquipmentWorkbench />); fireEvent.click(screen.getByRole("button", { name: "Open equipment Test booth" }));
    fireEvent.click(screen.getByRole('button',{name:'Check Out'}));
    fireEvent.click(screen.getByRole('button',{name:'Add photo'}));
    vi.mocked(ActionSheetIOS.showActionSheetWithOptions).mock.calls.at(-1)![1](0);
    await screen.findByLabelText("Equipment photo");
    await waitFor(() => expect((screen.getByRole("button", { name: "Check Out Equipment" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Check Out Equipment" }));
    await waitFor(() => expect(env.api.mock.calls.some(call => call[1]?.method)).toBe(true));
    const body = JSON.parse(env.api.mock.calls.find(call => call[1]?.method)![1].body);
    expect(body.photos).toEqual([`/api/storage${objectPath}`]);
    expect(body.photos[0]).toMatch(/^\/api\/storage\/objects\/uploads\/[0-9a-f-]{36}$/i);
  });
  it("does not reuse catalogue photos as fresh required custody evidence", async () => {
    env.cataloguePhotos = ["/api/storage/objects/uploads/10000000-0000-4000-8000-000000000098"]; env.photoRequired = true;
    render(<EquipmentWorkbench />); fireEvent.click(screen.getByRole("button", { name: "Open equipment Test booth" }));
    fireEvent.click(screen.getByRole('button',{name:'Check Out'}));
    fireEvent.click(screen.getByRole("button", { name: "Check Out Equipment" }));
    await screen.findByText('A condition photo is required.');
    expect(env.api.mock.calls.some(call => call[1]?.method)).toBe(false);
  });
  it("lets a worker check equipment out for a job without assigning a Fleet trip or another person", async () => {
    render(<EquipmentWorkbench />); fireEvent.click(screen.getByRole("button", { name: "Open equipment Test booth" }));
    fireEvent.click(screen.getByRole('button',{name:'Check Out'}));
    expect(screen.queryByLabelText("Assign to person")).toBeNull();
    fireEvent.change(screen.getByLabelText('Work (optional)'),{target:{value:'ticket'}});
    await screen.findByRole('option',{name:'Job 11'});
    fireEvent.change(screen.getByLabelText("Ticket"), { target: { value: "11" } });
    fireEvent.click(screen.getByRole("button", { name: "Check Out Equipment" }));
    await waitFor(() => expect(env.api.mock.calls.some(call => call[1]?.method === "POST")).toBe(true));
    const [path, init] = env.api.mock.calls.find(call => call[1]?.method === "POST")!;
    expect(path).toBe(`/api/equipment/${asset().id}/operations`);
    expect(JSON.parse(init.body)).toMatchObject({ action: "checkout", ticketId: 11, expectedVersion: 4 });
    expect(JSON.parse(init.body)).not.toHaveProperty("assignedUserId");
    expect(env.api.mock.calls.some(call => call[0].includes("fleet"))).toBe(false);
  });
  it("retries an uncertain check-in with the same operation and version", async () => {
    env.held = true; let attempts = 0; env.api.mockImplementation(async (_path: string, init?: any) => { if (init?.method) { attempts++; if (attempts === 1) throw Error("Connection lost"); return asset(); } return { people: [], tickets: [], tasks: [], sites: [] }; });
    render(<EquipmentWorkbench />); fireEvent.click(screen.getByRole("button", { name: "Open equipment Test booth" }));fireEvent.click(screen.getByRole('button',{name:'Check In'}));fireEvent.click(screen.getByRole('button',{name:'Check In Equipment'}));
    await screen.findByText('Connection lost');
    await waitFor(() => expect((screen.getByRole("button", { name: "Retry" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(attempts).toBe(2)); const writes = env.api.mock.calls.filter(call => call[1]?.method); expect(writes[0][1].body).toBe(writes[1][1].body);
  });
  it("detaches a connected component without clearing its saved location", async () => {
    env.parent = "10000000-0000-4000-8000-000000000002"; render(<EquipmentWorkbench />); fireEvent.click(screen.getByRole("button", { name: "Open equipment Test booth" }));
    fireEvent.click(screen.getByRole('button',{name:'Disconnect / Drop'}));
    fireEvent.click(screen.getByRole("button", { name: "Disconnect Equipment" }));
    await waitFor(() => expect(env.api.mock.calls.some(call => call[1]?.method)).toBe(true)); const body = JSON.parse(env.api.mock.calls.find(call => call[1]?.method)![1].body); expect(body.action).toBe("disconnect"); expect(body).not.toHaveProperty("location");
  });
  it('prefills phone location and waits for the explicit save',async()=>{
    render(<EquipmentWorkbench/>);fireEvent.click(screen.getByRole('button',{name:'Open equipment Test booth'}));fireEvent.click(screen.getByRole('button',{name:'Location / Activity'}));
    fireEvent.click(screen.getByRole('button',{name:'Use My Phone Location'}));
    await waitFor(()=>expect((screen.getByLabelText('Latitude') as HTMLInputElement).value).toBe('35.5'));
    expect((screen.getByLabelText('Longitude') as HTMLInputElement).value).toBe('-97.5');
    expect(Location.getCurrentPositionAsync).toHaveBeenCalled();
    expect(env.api.mock.calls.some(([,init])=>init?.method)).toBe(false);
    fireEvent.click(screen.getByRole('button',{name:'Record Equipment Location'}));
    await waitFor(()=>expect(env.api.mock.calls.some(([,init])=>init?.method==='POST')).toBe(true));
    const body=JSON.parse(env.api.mock.calls.find(([,init])=>init?.method==='POST')![1].body);
    expect(body).toMatchObject({action:'location',expectedVersion:4,location:{latitude:35.5,longitude:-97.5,source:'device',label:'Phone position'}});
  });
  it('includes the existing identifier, manufacturer and model fields in equipment creation',async()=>{
    render(<EquipmentWorkbench/>);fireEvent.click(screen.getByRole('button',{name:'Add Equipment'}));
    fireEvent.change(screen.getByLabelText('Name'),{target:{value:'Field truck'}});
    fireEvent.change(screen.getByLabelText('Identifier type'),{target:{value:'plate'}});
    fireEvent.change(screen.getByLabelText('Identifier (optional)'),{target:{value:'ABC123'}});
    fireEvent.change(screen.getByLabelText('Plate state'),{target:{value:'ok'}});
    fireEvent.change(screen.getByLabelText('Manufacturer'),{target:{value:'Manufacturer'}});
    fireEvent.change(screen.getByLabelText('Model'),{target:{value:'Model'}});
    fireEvent.click(within(screen.getByTestId('modal-safe-body')).getByRole('button',{name:'Add Equipment'}));
    await waitFor(()=>expect(env.api.mock.calls.some(([,init])=>init?.method==='POST')).toBe(true));
    const body=JSON.parse(env.api.mock.calls.find(([,init])=>init?.method==='POST')![1].body);
    expect(body).toMatchObject({name:'Field truck',legalOwner:'Synthetic company',manufacturer:'Manufacturer',model:'Model',aliases:[{kind:'plate',value:'ABC123',jurisdiction:'OK'}]});
  });
});

it("lets Ask V open and prefill native equipment using real callbacks without saving",async()=>{
 render(<EquipmentWorkbench/>);
 await act(async()=>{expect(await executeAskVClientIntent({name:"focus_control",arguments:{controlId:"equipment-add",value:"activate"}},"/equipment")).toMatchObject({ok:true});});
 await act(async()=>{expect(await executeAskVClientIntent({name:"focus_control",arguments:{controlId:"equipment-draft-name",value:"Prepared booth"}},"/equipment")).toMatchObject({ok:true});});
 await waitFor(()=>expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Prepared booth"));
 expect(env.api.mock.calls.some(([,init])=>init?.method)).toBe(false);
});
