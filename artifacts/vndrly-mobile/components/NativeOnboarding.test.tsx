import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import NativeOnboarding from "./NativeOnboarding";
import { LEGAL_POLICY_VERSION } from "@workspace/api-zod";
import { PLATFORM_EULA_VERSION } from "../../../lib/platform-eula/src/index";
const env = vi.hoisted(() => ({
  api: vi.fn(),
  generation: 1,
  listeners: new Set<() => void>(),
}));
vi.mock("@/lib/api", () => ({ apiFetch: env.api }));
vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({ user: { id: 1, vendorId: 7, activeMembershipId: 10 }, activeMembershipId: 10 }),
}));
vi.mock("@/lib/auth", () => ({
  captureAuthScope: () => ({ generation: env.generation }),
  isAuthScopeCurrent: (scope: any) => scope.generation === env.generation,
  subscribeUser: (fn: any) => {
    env.listeners.add(fn);
    return () => env.listeners.delete(fn);
  },
  subscribeToken: () => () => {},
}));
vi.mock("@/lib/onboarding-field-photo", () => ({
  pickOnboardingCompanyLogo: vi.fn(),
}));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ text: "black" }) }));
vi.mock("@/components/TogglePillButton", () => ({
  default: ({ children, onPress, disabled, accessibilityLabel }: any) => (
    <button
      disabled={disabled}
      aria-label={accessibilityLabel}
      onClick={onPress}
    >
      {children}
    </button>
  ),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
const progress = {
  id: 1,
  orgType: "vendor",
  vendorId: 7,
  currentStep: "first-employee",
  payload: {},
  completedSteps: [],
  skippedSteps: [],
  completedAt: null,
};
beforeEach(() => {
  env.generation = 1;
  env.api.mockReset().mockImplementation(async () => progress);
});
afterEach(cleanup);
it("defers the last section without requesting final completion", async () => {
  render(<NativeOnboarding organization={{ type: "vendor", id: 7 }} />);
  await screen.findAllByText("onboardingNative.sections.first-employee");
  fireEvent.click(
    screen.getByRole("button", { name: "onboardingNative.defer" }),
  );
  await waitFor(() =>
    expect(env.api.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(
      true,
    ),
  );
  const saved = env.api.mock.calls.find(([, init]) => init?.method === "PUT")!;
  expect(JSON.parse(saved[1].body)).toMatchObject({
    currentStep: "first-employee",
    skippedSteps: ["first-employee"],
  });
  expect(env.api.mock.calls.some(([path]) => path.endsWith("/complete"))).toBe(
    false,
  );
});
it("retains canonical missing-field errors and never displays completion from a failed finalizer", async () => {
  const loaded = {
    ...progress,
    currentStep: "done",
    payload: {
      platformEula: { accepted: true, version: PLATFORM_EULA_VERSION },
      legalConsent: { accepted: true, version: LEGAL_POLICY_VERSION },
      taxIds: {
        federalTaxId: "fictional",
        stateTaxId: "fictional",
        physicalAddress: "fictional",
        billingAddress: "fictional",
      },
      serviceArea: { operatingRadiusMiles: 50 },
      workTypeIds: [1],
      firstEmployee: {
        firstName: "Sam",
        lastName: "Demo",
        email: "synthetic@example.invalid",
      },
    },
  };
  env.api.mockImplementation(async (path) => {
    if (path.endsWith("/complete"))
      throw Object.assign(new Error("Required fields missing"), {
        data: { missing: ["taxIds.federalTaxId"] },
        status: 400,
      });
    return loaded;
  });
  render(<NativeOnboarding organization={{ type: "vendor", id: 7 }} />);
  await screen.findByRole("button", { name: "onboardingNative.finish" });
  fireEvent.click(
    screen.getByRole("button", { name: "onboardingNative.finish" }),
  );
  expect(await screen.findByText(/taxIds.federalTaxId/)).toBeTruthy();
  expect(screen.queryByText("onboardingNative.completed")).toBeNull();
  expect(env.api.mock.calls.some(([path]) => path.endsWith("/complete"))).toBe(
    true,
  );
});
it("discards a delayed progress response after the authenticated account changes", async () => {
  let resolve!: (value: any) => void;
  env.api.mockImplementation(
    () =>
      new Promise((yes) => {
        resolve = yes;
      }),
  );
  render(<NativeOnboarding organization={{ type: "partner", id: 609 }} />);
  env.generation++;
  env.listeners.forEach((listener) => listener());
  resolve({
    ...progress,
    orgType: "partner",
    partnerId: 609,
    payload: { taxBilling: { federalTaxId: "private-old-account" } },
  });
  await waitFor(() =>
    expect(screen.getByText("onboardingNative.accountChanged")).toBeTruthy(),
  );
  expect(
    screen.queryByRole("button", { name: "onboardingNative.finish" }),
  ).toBeNull();
  expect(screen.queryByDisplayValue("private-old-account")).toBeNull();
});
it("does not mark a stale legal acceptance complete without current human acceptance", async () => {
  env.api.mockResolvedValue({
    ...progress,
    currentStep: "legal-consent",
    payload: {
      legalConsent: { accepted: true, version: "2026-08-20", smsOptIn: false },
    },
  });
  render(<NativeOnboarding organization={{ type: "vendor", id: 7 }} />);
  await screen.findByRole("button", { name: "onboardingNative.saveContinue" });
  fireEvent.click(
    screen.getByRole("button", { name: "onboardingNative.saveContinue" }),
  );
  await screen.findByText(/onboardingNative.missing/);
  expect(
    env.api.mock.calls.some(
      ([, init]) => init?.method === "PUT" || init?.method === "POST",
    ),
  ).toBe(false);
});
it("does not treat historical completion with stale policy acceptance as current completion", async () => {
  env.api.mockResolvedValue({
    ...progress,
    completedAt: "2026-08-21T12:00:00Z",
    payload: { legalConsent: { accepted: true, version: "2026-08-20" } },
  });
  render(<NativeOnboarding organization={{ type: "vendor", id: 7 }} />);
  await screen.findByRole("button", { name: "onboardingNative.finish" });
  expect(screen.queryByText("onboardingNative.completed")).toBeNull();
});
it("opens only the requested existing first-employee section", async () => {
 env.api.mockResolvedValue({...progress,currentStep:"company-basics"});
 render(<NativeOnboarding organization={{type:"vendor",id:7}} initialSection="first-employee" />);
 await screen.findByLabelText("onboardingNative.fields.firstName");
 expect(env.api.mock.calls.every(([,init])=>!init?.method)).toBe(true);
});
it("lets Ask V edit existing fields, requires confirmation, and verifies saved progress readback", async () => {
 let stored = {...progress};
 env.api.mockImplementation(async (_path,init) => { if(init?.method === "PUT") stored={...stored,...JSON.parse(init.body)}; return stored; });
 const { executeAskVClientIntent } = await import("@/lib/askv-client-tools");
 const { act } = await import("@testing-library/react");
 render(<NativeOnboarding organization={{type:"vendor",id:7}} initialSection="first-employee" />);
 await screen.findByLabelText("onboardingNative.fields.firstName");
 const control = (controlId: string, value?: string) => executeAskVClientIntent({name:"focus_control",arguments:{controlId,value}},"/onboarding");
 for(const [field,value] of [["firstName","Synthetic"],["lastName","Worker"],["email","synthetic@example.invalid"]]) {
  await act(async()=>{ expect(await control(`firstEmployee.${field}`,value)).toMatchObject({ok:true,saved:false}); });
 }
 expect((screen.getByLabelText("onboardingNative.fields.firstName") as HTMLInputElement).value).toBe("Synthetic");
 expect(await control("save-employee-draft")).toMatchObject({ok:false});
 expect(env.api.mock.calls.every(([,init])=>!init?.method)).toBe(true);
 await act(async()=>{ expect(await control("save-employee-draft","confirmed")).toMatchObject({ok:true}); });
 const saved = env.api.mock.calls.find(([,init])=>init?.method==="PUT");
 expect(saved?.[0]).toBe("/api/onboarding/vendor/7/progress");
 expect(JSON.parse(saved![1].body).payload.firstEmployee).toMatchObject({firstName:"Synthetic",lastName:"Worker",email:"synthetic@example.invalid"});
 expect(env.api.mock.calls.some(([path])=>path.endsWith("/complete"))).toBe(false);
});
it("does not expose first-employee edits for completed onboarding", async () => {
 env.api.mockResolvedValue({...progress,currentStep:"done",completedAt:"2026-12-05T00:00:00Z"});
 const { executeAskVClientIntent } = await import("@/lib/askv-client-tools");
 render(<NativeOnboarding organization={{type:"vendor",id:7}} initialSection="first-employee" />);
 await screen.findByText("onboardingNative.completed");
 expect(screen.queryByText("onboardingNative.companyCreated")).toBeNull();
 expect(await executeAskVClientIntent({name:"focus_control",arguments:{controlId:"firstEmployee.firstName",value:"Synthetic"}},"/onboarding")).toMatchObject({ok:false});
 expect(env.api.mock.calls.every(([,init])=>!init?.method)).toBe(true);
});
it("binds save confirmation to the exact reviewed draft", async () => {
 const {executeAskVClientIntent}=await import("@/lib/askv-client-tools");
 const {act}=await import("@testing-library/react");
 render(<NativeOnboarding organization={{type:"vendor",id:7}} initialSection="first-employee"/>);
 await screen.findByLabelText("onboardingNative.fields.firstName");
 const control=(controlId:string,value?:string)=>executeAskVClientIntent({name:"focus_control",arguments:{controlId,value}},"/onboarding");
 expect(await control("save-employee-draft","confirmed")).toMatchObject({ok:false,message:expect.stringContaining("no exact review")});
 expect(await control("save-employee-draft")).toMatchObject({ok:false,message:expect.stringContaining("firstEmployee.firstName")});
 await act(async()=>{await control("firstEmployee.firstName","Changed");});
 expect(await control("save-employee-draft","confirmed")).toMatchObject({ok:false,message:expect.stringContaining("form changed")});
 expect(env.api.mock.calls.every(([,init])=>!init?.method)).toBe(true);
});
it("waits for the actual save and reports canonical refusal without a success receipt", async () => {
 const {executeAskVClientIntent}=await import("@/lib/askv-client-tools");
 const {act}=await import("@testing-library/react");
 let rejectSave!: (error:Error)=>void;
 const loaded={...progress,payload:{firstEmployee:{firstName:"Synthetic",lastName:"Worker",email:"synthetic@example.invalid"}}};
 env.api.mockImplementation(async (_path,init)=>init?.method==="PUT" ? new Promise((_resolve,reject)=>{rejectSave=reject;}) : loaded);
 render(<NativeOnboarding organization={{type:"vendor",id:7}} initialSection="first-employee"/>);
 await screen.findByLabelText("onboardingNative.fields.firstName");
 const control=(value?:string)=>executeAskVClientIntent({name:"focus_control",arguments:{controlId:"save-employee-draft",value}},"/onboarding");
 await control();
 let settled=false;
 let result: ReturnType<typeof control>;
 act(()=>{result=control("confirmed").then(value=>{settled=true;return value;});});
 await waitFor(()=>expect(rejectSave).toBeTypeOf("function"));
 expect(settled).toBe(false);
 await act(async()=>{rejectSave(new Error("Canonical save refused"));expect(await result!).toMatchObject({ok:false,message:"Canonical save refused"});});
 expect(screen.queryByText("onboardingNative.completed")).toBeNull();
});
it("rejects stale or mismatched saved draft readback", async () => {
 const {executeAskVClientIntent}=await import("@/lib/askv-client-tools");
 const {act}=await import("@testing-library/react");
 const loaded={...progress,payload:{firstEmployee:{firstName:"Synthetic",lastName:"Worker",email:"synthetic@example.invalid"}}};
 let writes=0;
 env.api.mockImplementation(async (_path,init)=> { if(init?.method==="PUT"){writes++;return {...loaded,...JSON.parse(init.body)};}return writes ? {...loaded,vendorId:99} : loaded;});
 render(<NativeOnboarding organization={{type:"vendor",id:7}} initialSection="first-employee"/>);
 await screen.findByLabelText("onboardingNative.fields.firstName");
 const control=(value?:string)=>executeAskVClientIntent({name:"focus_control",arguments:{controlId:"save-employee-draft",value}},"/onboarding");
 await control();
 await act(async()=>{expect(await control("confirmed")).toMatchObject({ok:false,message:expect.stringContaining("could not be verified")});});
 expect(writes).toBe(1);
});
