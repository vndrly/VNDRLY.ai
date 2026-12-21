import React, { useState } from "react";
import { act, render, cleanup } from "@testing-library/react";
import { readAskVPageContext } from "./askv-page-context";
import { describe, expect, it, vi } from "vitest";
import { ASKV_WEB_CLIENT_INTENT_NAMES, applyAskVClientIntent, applyAskVClientIntentVerified, clearAskVClientDrafts, parseAskVClientIntent, readAskVSafetyDraft } from "./askv-client-intents";
import { runClientTool } from "../../../api-server/src/assistant/client-tools";
import { registerGateVoiceForm, gateCheckInReview } from "@workspace/gate-booth";

describe("AskV client intents", () => {
  it("binds check-in confirmation to a presented review and awaits its actual save", async () => {
    window.history.replaceState(null,"","/gate");
    const draft={silentCheckIn:true,siteLocationId:9,gateStationId:"synthetic-gate",entryRevision:1,firstName:"Ana",lastName:"Reed",company:"Fixture",vehiclePlate:"ABC123",plateState:"OK"};
    let finish!:()=>void;
    const save=vi.fn(()=>new Promise<void>(resolve=>{finish=resolve;}));
    const unregister=registerGateVoiceForm({read:()=>draft,saved:vi.fn(),confirmCheckIn:save});
    try {
      const reviewKey=gateCheckInReview(draft)!.key;
      expect((await applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:"save-check-in",value:`confirm:${reviewKey}`}})).ok).toBe(false);
      expect(save).not.toHaveBeenCalled();
      const presented=await applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:"save-check-in",value:"review"}});
      expect(presented.ok).toBe(true);expect(presented).not.toHaveProperty("completedAction");
      const confirmation=presented.message.match(/confirm:[a-f0-9-]+/)![0];
      localStorage.setItem("vndrly:v-win:session-change","different-session");
      const stale=applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:"save-check-in",value:confirmation}});
      await Promise.resolve();if(save.mock.calls.length)finish();
      expect((await stale).ok).toBe(false);
      localStorage.removeItem("vndrly:v-win:session-change");
      let settled=false;
      const result=applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:"save-check-in",value:confirmation}}).then(value=>{settled=true;return value;});
      await Promise.resolve();expect(settled).toBe(false);expect(save).toHaveBeenCalledOnce();
      finish();expect(await result).toMatchObject({ok:true,completedAction:"visitor_checked_in",verification:"canonical_readback"});
      expect((await applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:"save-check-in",value:`confirm:${reviewKey}`}})).ok).toBe(false);
    }finally{unregister();localStorage.removeItem("vndrly:v-win:session-change");}
  });
  it("does not emit a completed action when canonical check-in fails",async()=>{
    const draft={silentCheckIn:true,siteLocationId:9,gateStationId:"synthetic-gate",entryRevision:1,firstName:"Ana",lastName:"Reed",company:"Fixture",vehiclePlate:"ABC123",plateState:"OK"};
    const unregister=registerGateVoiceForm({read:()=>draft,saved:vi.fn(),confirmCheckIn:vi.fn(async()=>{throw new Error("Canonical readback failed");})});
    try{
      const presented=await applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:"save-check-in",value:"review"}});
      const confirmation=presented.message.match(/confirm:[a-f0-9-]+/)![0];
      const result=await applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:"save-check-in",value:confirmation}});
      expect(result).toMatchObject({ok:false,message:"Canonical readback failed"});
      expect(result).not.toHaveProperty("completedAction");expect(result).not.toHaveProperty("verification");
    }finally{unregister();}
  });
  it("awaits the mounted gate-create form receipt through the desktop bridge", async () => {
    const receive = (event: Event) => {
      const draft = (event as CustomEvent).detail;
      queueMicrotask(() => window.dispatchEvent(new CustomEvent("askv:gate-create-draft-result", {detail:{requestId:draft.requestId,ok:true,state:{missing:[],readyToReview:true}}})));
    };
    window.addEventListener("askv:gate-create-draft",receive);
    try {
      expect(typeof window.__vndrlyAskVClientIntent).toBe("function");
      expect(await window.__vndrlyAskVClientIntent!({name:"prefill_draft",arguments:{form:"gate-create",values:{name:"Synthetic gate",latitude:35,longitude:-97}}})).toMatchObject({ok:true,message:expect.stringContaining("review")});
    } finally { window.removeEventListener("askv:gate-create-draft",receive); }
  });
  it("does not claim an unmounted gate form was filled", async () => {
    vi.useFakeTimers();
    try {
      const result=applyAskVClientIntentVerified({name:"prefill_draft",arguments:{form:"gate-create",values:{name:"Synthetic gate"}}});
      await vi.advanceTimersByTimeAsync(5000);
      expect(await result).toMatchObject({ok:false,message:expect.stringMatching(/not|unavailable|did not/i)});
    } finally {vi.useRealTimers();}
  });
  it("waits for the requested staff location rather than treating an open map as a revealed person", async () => {
    const page = document.createElement("div"); page.className = "gate-map-page";
    page.innerHTML = '<h1>Gate Map</h1><section data-askv-map data-map-target="staff:23" data-focus-state="displayed"><div data-map-ready="false"></div></section>';
    document.body.appendChild(page);
    const result = applyAskVClientIntentVerified({ name: "open_screen", arguments: { screen: "gate-map", path: "/gate/map?staffUserId=23", staffUserId: 23 } });
    let completed = false; void result.then(() => { completed = true; });
    await new Promise(resolve => setTimeout(resolve, 0)); expect(completed).toBe(false);
    page.querySelector("[data-map-ready]")!.setAttribute("data-map-ready", "true");
    expect(await result).toMatchObject({ ok: true }); page.remove();
  });
  it("returns unavailable GPS instead of claiming the person was displayed", async () => {
    const page = document.createElement("section"); page.setAttribute("data-askv-map", ""); page.dataset.mapTarget = "staff:23"; page.dataset.focusState = "unavailable"; document.body.appendChild(page);
    expect(await applyAskVClientIntentVerified({ name: "open_screen", arguments: { screen: "gate-map", path: "/gate/map?staffUserId=23", staffUserId: 23 } })).toMatchObject({ ok: false, message: expect.stringContaining("no usable") }); page.remove();
  });
  it("waits for Gate Map to render before confirming navigation", async () => {
    const result = applyAskVClientIntentVerified({ name: "open_screen", arguments: { screen: "gate-map", path: "/gate/map" } });
    const page = document.createElement('div');
    page.className = 'gate-map-page';
    page.innerHTML = '<h1>Gate Map</h1>';
    document.body.appendChild(page);
    expect(await result).toMatchObject({ ok: true, message: "Requested screen opened." });
    page.remove();
  });
  it("does not call a URL change a rendered page", async () => {
    vi.useFakeTimers();
    try {
      const result = applyAskVClientIntentVerified({ name: "open_screen", arguments: { screen: "gate-map", path: "/gate/map" } });
      await vi.advanceTimersByTimeAsync(5000);
      expect(await result).toMatchObject({ ok: false, message: expect.stringContaining('cannot confirm') });
    } finally { vi.useRealTimers(); }
  });
  it("opens Gate pages and Calendar from the server's actual client intents", () => {
    for (const [screen, path] of [["gate-map", "/gate/map"], ["gate", "/site-security"], ["gate-dashboard", "/site-security"], ["work-hub-calendar", "/work-hub/calendar"]]) {
      const response = runClientTool("open_screen", { screen }, { userId: 10, role: "vendor" });
      const intent = parseAskVClientIntent(response);
      expect(intent).not.toBeNull();
      expect(applyAskVClientIntent(intent!)).toMatchObject({ ok: true });
      expect(window.location.pathname).toBe(path);
    }
  });
  it("wires every structured client intent the server may emit", () => {
    expect(new Set(ASKV_WEB_CLIENT_INTENT_NAMES)).toEqual(new Set([
      "create_sitecom_gate", "open_screen", "focus_control", "prefill_draft", "prefill_gate_visit",
      "launch_camera", "launch_maps", "launch_scanner", "start_ticket_entry",
    ]));
  });
  it("parses client tool output and does not treat it as a server mutation", () => {
    expect(parseAskVClientIntent(JSON.stringify({
      ok: true,
      execution: "client",
      intent: { name: "open_screen", arguments: { screen: "tickets" } },
    }))).toEqual({
      name: "open_screen",
      arguments: { screen: "tickets" },
    });
    expect(parseAskVClientIntent(JSON.stringify({ ok: true, visitId: 1 }))).toBeNull();
  });

  it("navigates for open_screen without claiming the server did it", () => {
    const push = vi.spyOn(window.history, "pushState");
    applyAskVClientIntent({ name: "open_screen", arguments: { screen: "gatekeeper", path: "/gatekeeper" } });
    expect(push).toHaveBeenCalledWith({}, "", "/gatekeeper");
    push.mockRestore();
  });

  it("dispatches Gate prefill facts to the visible Gate form", () => {
    const listener = vi.fn();
    window.addEventListener("askv:gate-prefill", listener);
    const result = applyAskVClientIntent({ name: "prefill_gate_visit", arguments: { mode: "check-in", values: {
      firstName: "Bob",
      vehiclePlate: "8TRK22",
      hostType: "vendor",
      hostVendorId: 22,
      gateStationId: "11111111-1111-4111-8111-111111111111",
      entryCategory: "routine_vendor_work",
    }, missing: ["plateState"] } });
    expect(result).toMatchObject({ ok: true });
    expect(listener).toHaveBeenCalledOnce();
    expect((listener.mock.calls[0][0] as CustomEvent).detail.values).toMatchObject({
      hostType: "vendor",
      hostVendorId: 22,
      gateStationId: "11111111-1111-4111-8111-111111111111",
      entryCategory: "routine_vendor_work",
    });
    window.removeEventListener("askv:gate-prefill", listener);
  });

  it("executes every remaining web client handoff without claiming a saved record", () => {
    const focus = document.createElement("button");
    focus.id = "message";
    document.body.appendChild(focus);
    const focusSpy = vi.spyOn(focus, "focus");
    expect(applyAskVClientIntent({ name: "focus_control", arguments: { controlId: "message" } })).toMatchObject({ ok: true });
    expect(focusSpy).toHaveBeenCalledOnce();

    const imageInput = document.createElement("input");
    imageInput.type = "file";
    imageInput.accept = "image/*";
    imageInput.dataset.askvCamera = "plate";
    document.body.appendChild(imageInput);
    const click = vi.spyOn(imageInput, "click");
    expect(applyAskVClientIntent({ name: "launch_camera", arguments: {} })).toMatchObject({ ok: true });
    expect(click).toHaveBeenCalledOnce();

    const vehicleInput = document.createElement("input");
    vehicleInput.type = "file";
    vehicleInput.accept = "image/*";
    vehicleInput.dataset.askvCamera = "vehicle";
    document.body.appendChild(vehicleInput);
    const vehicleClick = vi.spyOn(vehicleInput, "click");
    expect(applyAskVClientIntent({ name: "launch_camera", arguments: { target: "vehicle" } })).toMatchObject({ ok: true });
    expect(vehicleClick).toHaveBeenCalledOnce();

    const open = vi.spyOn(window, "open").mockReturnValue(window);
    expect(applyAskVClientIntent({ name: "launch_maps", arguments: { latitude: 35.5, longitude: -97.5 } })).toMatchObject({ ok: true });
    expect(open).toHaveBeenCalledWith(expect.stringContaining("35.5%2C-97.5"), "_blank", "noopener,noreferrer");

    expect(applyAskVClientIntent({ name: "launch_scanner", arguments: {} })).toMatchObject({ ok: true });
    expect(window.location.pathname).toBe("/work-hub/my-work");
    expect(applyAskVClientIntent({ name: "start_ticket_entry", arguments: { path: "/tickets/42?askvEntry=labor" } })).toMatchObject({ ok: true });
    expect(window.location.pathname).toBe("/tickets/42");

    expect(applyAskVClientIntent({ name: "prefill_draft", arguments: { form: "safety-report", values: { title: "Loose cable", submitted: true } } })).toMatchObject({ ok: true });
    expect(readAskVSafetyDraft()).toEqual({ title: "Loose cable" });

    clearAskVClientDrafts();
    open.mockRestore();
    focus.remove();
    imageInput.remove();
    vehicleInput.remove();
  });
});


describe("web exposed control execution", () => {
  it("changes an exact exposed field and emits input/change without claiming a save", () => {
    document.body.innerHTML = '<main><input id="worker-name" data-askv-draft="true" aria-label="First name"></main>';
    const input = document.getElementById("worker-name") as HTMLInputElement;
    const changed = vi.fn(); input.addEventListener("input", changed);
    expect(applyAskVClientIntent({ name: "focus_control", arguments: { controlId: "worker-name", value: "Synthetic" } })).toMatchObject({ ok: true });
    expect(input.value).toBe("Synthetic"); expect(changed).toHaveBeenCalledOnce(); document.body.innerHTML = "";
  });
  it("rejects hidden, private, disabled and background controls", () => {
    document.body.innerHTML = '<main><input id="background" aria-label="Background"><input id="private" aria-label="Password" type="password"><input id="hidden" aria-label="Hidden" hidden><input id="disabled" aria-label="Disabled" disabled></main><section role="dialog"><input id="active" aria-label="Active"></section>';
    for (const id of ["background", "private", "hidden", "disabled"]) expect(applyAskVClientIntent({ name: "focus_control", arguments: { controlId: id, value: "unsafe" } }).ok).toBe(false);
    document.body.innerHTML = "";
  });
  it("requires explicit confirmation for action buttons and never reports persistence from click", () => {
    document.body.innerHTML = '<main><button id="save">Save employee</button></main>';
    const click = vi.spyOn(document.getElementById("save")!, "click");
    expect(applyAskVClientIntent({ name: "focus_control", arguments: { controlId: "save", value: "activate" } }).ok).toBe(false); expect(click).not.toHaveBeenCalled();
    expect(applyAskVClientIntent({ name: "focus_control", arguments: { controlId: "save", value: "confirmed" } }).ok).toBe(false); expect(click).not.toHaveBeenCalled(); document.body.innerHTML = "";
  });
  it("does not claim ordinary URL navigation rendered a screen", () => {
    expect(applyAskVClientIntent({ name: "open_screen", arguments: { path: "/employees" } }).message).toContain("requested");
  });
});

it("opens only explicitly declared non-saving actions", () => {
 document.body.innerHTML = '<main><button data-testid="add-employee" data-askv-action="activate" data-askv-saves="false">Add Employee</button><button id="unknown" data-askv-saves="false">Unknown</button></main>';
 const click = vi.spyOn(document.querySelector("[data-testid=add-employee]")!, "click");
 expect(applyAskVClientIntent({name:"focus_control",arguments:{controlId:"unknown",value:"activate"}}).ok).toBe(false);
 expect(applyAskVClientIntent({name:"focus_control",arguments:{controlId:"add-employee",value:"activate"}}).ok).toBe(true);
 expect(click).toHaveBeenCalledOnce(); document.body.innerHTML="";
});

it("fails closed for unannotated autosaving fields and impossible radio-off", () => {
 document.body.innerHTML='<main><input id="cadence" type="radio" aria-label="Cadence" checked><input id="draft-radio" type="radio" data-askv-draft="true" aria-label="Draft radio" checked><input id="autosave" aria-label="Autosave"></main>';
 for (const id of ["cadence","autosave"]) expect(applyAskVClientIntent({name:"focus_control", arguments:{controlId:id,value:"on"}}).ok).toBe(false);
 expect(applyAskVClientIntent({name:"focus_control", arguments:{controlId:"draft-radio",value:"off"}}).ok).toBe(false);
 expect((document.getElementById("draft-radio") as HTMLInputElement).checked).toBe(true); document.body.innerHTML="";
});
it("drives emitted control metadata through server intent into a React controlled modal without saving", () => {
 const save=vi.fn();
 function Editor() {
  const [open,setOpen]=useState(false), [name,setName]=useState("");
  return React.createElement("main",null, React.createElement("button",{id:"add-person","data-askv-action":"activate","data-askv-saves":"false",onClick:()=>setOpen(true)},"Add employee"),open && React.createElement("section",{role:"dialog"},React.createElement("h2",null,"Add employee"),React.createElement("form",{onSubmit:(e:React.FormEvent)=>{e.preventDefault();save(name);}},React.createElement("input",{id:"person-name","aria-label":"Name","data-askv-draft":"true",value:name,onChange:(e:React.ChangeEvent<HTMLInputElement>)=>setName(e.target.value)}),React.createElement("output",{"data-testid":"state-name"},name),React.createElement("button",{id:"persist",type:"submit"},"Save"))));
 }
 const view=render(React.createElement(Editor));
 const opener=readAskVPageContext(window.location.pathname).pageControls!.find(control=>control.id==="add-person")!;
 expect(opener.options).toEqual(["activate"]);
 const apply=(controlId:string,value:string)=>applyAskVClientIntent(parseAskVClientIntent(runClientTool("focus_control",{controlId,value},{userId:10,role:"vendor"}))!);
 act(()=>{expect(apply(opener.id,opener.options![0]).ok).toBe(true);});
 expect(view.getByRole("dialog")).toBeTruthy();
 const field=readAskVPageContext(window.location.pathname).pageControls!.find(control=>control.id==="person-name")!;
 expect(field.saves).toBeUndefined();
 act(()=>{expect(apply(field.id,"Synthetic Worker").ok).toBe(true);});
 expect(view.getByTestId("state-name").textContent).toBe("Synthetic Worker");
 act(()=>{expect(apply("persist","confirmed").ok).toBe(false);});expect(save).not.toHaveBeenCalled();cleanup();
});
