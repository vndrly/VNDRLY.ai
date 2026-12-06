import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const env = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "10000000-0000-4000-8000-000000000031" }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ i18n: { language: "en" }, t: (key: string, options?: {defaultValue?:string}) => options?.defaultValue ?? key }) }));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ primary: "#08b5d5", foreground: "#ececec", mutedForeground: "#b3b3b3" }) }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("expo-image-picker", () => ({ requestMediaLibraryPermissionsAsync: vi.fn(), launchImageLibraryAsync: vi.fn(), MediaTypeOptions: { Images: "images" } }));
vi.mock("@/lib/change-over-api", () => ({ changeOverRequest: (...args: unknown[]) => env.read(...args) }));
vi.mock("@/lib/askv-client-tools", () => ({ subscribeAskVDataChanged: () => () => {} }));
vi.mock("@/lib/auth", () => ({ captureAuthScope: () => ({ generation: 1 }) }));
vi.mock("@/lib/photos", () => ({ uploadAsset: vi.fn() }));
vi.mock("@/lib/credential-documents", () => ({ openCredentialDocument: vi.fn() }));
vi.mock("./GateTaskHopperNative", () => ({ default: () => null }));
vi.mock("./gate-dashboard-density", () => ({ gateDashboardCardTitle: {}, gateDashboardRowTitle: {}, gateDashboardTitleIcon: {}, useGateDashboardRow: () => ({ minHeight: 32 }) }));
import GateFormNotice from "./GateFormNotice";
import GateDashboardAssumeWatchNative, { type GateDashboardAssumeWatchData } from "./GateDashboardAssumeWatchNative";
import GateDashboardHandoffCard from "./GateDashboardHandoffCard";

afterEach(() => { cleanup(); env.read.mockReset(); });
it("shows real server reasons while translating transport and machine failures", () => {
 const view=render(<GateFormNotice message="HTTP 500"/>);
 expect(view.getByRole("alert").textContent).toBe("We hit a snag on our end. Please try again in a moment.");
 view.rerender(<GateFormNotice message="Failed to fetch"/>);expect(view.getByRole("alert").textContent).toBe("No connection. Try again.");
 view.rerender(<GateFormNotice message="unknown.transport_failure"/>);expect(view.getByRole("alert").textContent).toBe("Something went wrong. Please try again.");
 view.rerender(<GateFormNotice message="The gate selection changed. Review it before confirming."/>);expect(view.getByRole("alert").textContent).toBe("The gate selection changed. Review it before confirming.");
 view.rerender(<GateFormNotice message="Secure report links sent." status/>);expect(view.queryByRole("alert")).toBeNull();expect(view.getByText("Secure report links sent.")).toBeTruthy();
});
const assume:GateDashboardAssumeWatchData={title:"Assume watch",description:"Review this watch",closeLabel:"Close",loading:false,loadError:false,loadingLabel:"Loading",loadErrorLabel:"Watch could not be loaded.",retryLabel:"Retry",siteGate:"Fixture site | Gate",calendarLabel:"Current calendar",wrongCalendarGate:"This calendar belongs to another gate.",calendarNotCurrent:"",watchLabel:"Watch",handoverTitle:"Handover",handoverFacts:[],handoverNotes:"",handoverOpenItems:[],showCurrentActivity:false,currentActivityTitle:"Activity",staleMessage:"",currentFacts:[],areaTitle:"Areas",areas:[],areaError:"",ownMessage:"",changedMessage:"The watch changed. Review the latest handover.",discrepancyAvailable:false,discrepancyTitle:"Discrepancy",discrepancyLabel:"Details",discrepancy:"",discrepancyDisabled:false,saveDiscrepancyLabel:"Save discrepancy",saveDiscrepancyDisabled:true,error:"HTTP 500",reportSavedMessage:"",pendingMessage:"Original request retained",confirmLabel:"Confirm watch",confirmDisabled:true};
it("renders Assume Watch errors and changed-gate reasons without enabling pending confirmation",()=>{
 const action=vi.fn();const view=render(<GateDashboardAssumeWatchNative data={assume} onAction={action} onDiscrepancyChange={()=>{}}/>);
 expect(view.getByText(assume.wrongCalendarGate)).toBeTruthy();expect(view.getByText(assume.changedMessage)).toBeTruthy();
 expect(view.getByText("We hit a snag on our end. Please try again in a moment.")).toBeTruthy();
 fireEvent.click(view.getByRole("button",{name:"Confirm watch"}));expect(action).not.toHaveBeenCalled();
 view.rerender(<GateDashboardAssumeWatchNative data={{...assume,loadError:true,error:""}} onAction={action} onDiscrepancyChange={()=>{}}/>);
 expect(view.getByText("Watch could not be loaded.")).toBeTruthy();fireEvent.click(view.getByRole("button",{name:"Retry"}));expect(action).toHaveBeenCalledWith("retry");
});
it("shows a failed handoff note while keeping its pending values and operation ID immutable on retry",async()=>{
 env.read.mockResolvedValue({notes:[]});
 const addNote=vi.fn().mockRejectedValueOnce(new Error("HTTP 500")).mockResolvedValueOnce(undefined);
 const props={stationId:"fixture-station",current:{shift:{id:"fixture-watch",operator_id:7},items:[],supervisor:false,preparation:null,snapshot:null,stale:false},ownWatch:true,busy:false,online:true,readError:false,notes:"",onNotesChange:vi.fn(),itemText:"",onItemTextChange:vi.fn(),itemNotes:{},onItemNoteChange:vi.fn(),onItemAction:vi.fn(),onAddItem:vi.fn(),onSave:vi.fn(),onAssumeReviewed:vi.fn(),pendingWatch:false,onRecoverWatch:vi.fn(),onAddNote:addNote};
 const view=render(<GateDashboardHandoffCard {...props as unknown as React.ComponentProps<typeof GateDashboardHandoffCard>}/>);
 const field=view.getByLabelText("handoffDesk.newNote") as HTMLInputElement;
 fireEvent.change(field,{target:{value:"Keep these original shift details"}});
 fireEvent.click(view.getByRole("button",{name:"Add shift note"}));
 await waitFor(()=>expect(view.getByText("We hit a snag on our end. Please try again in a moment.")).toBeTruthy());
 expect(field.disabled || field.readOnly).toBe(true);expect(field.value).toBe("Keep these original shift details");
 const original=addNote.mock.calls[0][0];expect(original.operationId).toBe("10000000-0000-4000-8000-000000000031");
 const retry=view.getByRole("button",{name:"Add shift note"}) as HTMLButtonElement;
 await waitFor(()=>expect(retry.disabled).toBe(false));
 // RN Web updates its press responder after the saving/disabled transition commits.
 await act(async()=>{await new Promise(resolve=>setTimeout(resolve,0));});
 fireEvent.click(retry);
 await waitFor(()=>expect(addNote).toHaveBeenCalledTimes(2));expect(addNote.mock.calls[1][0]).toEqual(original);
 expect(addNote.mock.calls[1][0].expectedWatchId).toBe("fixture-watch");
 await waitFor(()=>expect(field.value).toBe(""));
});
