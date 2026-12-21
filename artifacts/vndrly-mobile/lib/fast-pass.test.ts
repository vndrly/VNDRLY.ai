import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({api:vi.fn(),consent:vi.fn(),current:vi.fn(),permission:vi.fn(),start:vi.fn(),store:vi.fn()}));
vi.mock("react-native",()=>({Platform:{OS:"web"}}));
vi.mock("expo-location",()=>({Accuracy:{High:6},getBackgroundPermissionsAsync:m.permission,startLocationUpdatesAsync:m.start}));
vi.mock("expo-secure-store",()=>({setItemAsync:m.store}));
vi.mock("expo-task-manager",()=>({isAvailableAsync:vi.fn()}));
vi.mock("./runtime",()=>({isExpoGo:false}));
vi.mock("./api",()=>({apiFetch:m.api}));
vi.mock("./locationConsent",()=>({hasActiveConsentForThisDevice:m.consent}));
vi.mock("./deviceId",()=>({getDeviceId:async()=>"device"}));
vi.mock("./auth",()=>({captureAuthScope:()=>({}),isAuthScopeCurrent:m.current,getToken:vi.fn(),getUser:async()=>({id:1}),subscribeUser:vi.fn(),subscribeToken:vi.fn()}));
import {reportFastPassPoint,startFastPassBackground,type FastPassTrip} from "./fast-pass";
const sample=()=>({timestamp:Date.now(),coords:{latitude:30,longitude:-100,accuracy:5,speed:10}} as any);
const trip={id:"trip",driverUserId:1,version:2,trackingState:"active",presenceState:"en_route",lastReliablePoint:null,fastPass:{}} as FastPassTrip;
beforeEach(()=>{vi.clearAllMocks();m.current.mockReturnValue(true);m.consent.mockResolvedValue(true);});
it("web preview never starts native background tracking or asks permission",async()=>{
 expect(await startFastPassBackground(trip)).toBe(false);expect(m.permission).not.toHaveBeenCalled();expect(m.start).not.toHaveBeenCalled();expect(m.store).not.toHaveBeenCalled();
});
it("withheld consent and switched accounts send no API requests",async()=>{
 m.consent.mockResolvedValue(false);await reportFastPassPoint("trip",sample());expect(m.api).not.toHaveBeenCalled();
 m.consent.mockResolvedValue(true);m.current.mockReturnValue(false);await reportFastPassPoint("trip",sample());expect(m.api).not.toHaveBeenCalled();
});
it("rejects stale or unreliable samples before reading trips",async()=>{
 const old=sample();old.timestamp-=121000;await reportFastPassPoint("trip",old);const poor=sample();poor.coords.accuracy=101;await reportFastPassPoint("trip",poor);expect(m.api).not.toHaveBeenCalled();
});
it("does not send positions for another trip or legacy non FastPass trips",async()=>{
 for(const active of [{...trip,id:"other"},{...trip,fastPass:null},{...trip,trackingState:"completed"}]){m.api.mockResolvedValueOnce(active);expect(await reportFastPassPoint("trip",sample())).toBeNull();}expect(m.api).toHaveBeenCalledTimes(3);
});
it("reports only location with current version and device binding, never physical check-in",async()=>{
 m.api.mockResolvedValueOnce(trip).mockResolvedValueOnce({}).mockResolvedValueOnce(trip);
 await reportFastPassPoint("trip",sample());expect(m.api).toHaveBeenNthCalledWith(2,"/api/implementation-a/trips/trip/location",expect.objectContaining({method:"POST",headers:{"x-vndrly-device-id":"device"},body:expect.stringContaining('"expectedVersion":2')}),expect.anything());expect(m.api.mock.calls.every(call=>!String(call[0]).includes("checkin"))).toBe(true);
});
