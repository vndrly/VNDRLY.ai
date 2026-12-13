import { expect, it } from "vitest";
import { isSiteComWorkflowCommand } from "./sitecom-voice-command";
import { createSilentGateCheckIn } from "./silent-check-in";
import { registerGateVoiceForm, type GateVoiceDraft } from "./voice-draft";

it("keeps explicit map and workflow commands out of blank and ready visitor drafts", () => {
  for (const ready of [false, true]) {
    const draft: GateVoiceDraft = { voiceMode: "check-in", siteLocationId: 77, gateStationId: "east", entryRevision: 0,
      ...(ready ? {firstName: "John", lastName: "Smith", company: "MidCon", vehiclePlate: "ABC123", plateState: "OK"} : {}) };
    const off = registerGateVoiceForm({read: () => draft, saved: () => {}, open: () => {}, fillCheckIn: values => Object.assign(draft, values)});
    try {
      const capture = createSilentGateCheckIn({normalizePlateState: () => null, parseSpokenPlateState: () => null});
      const context = {path: "/gate", gateDraft: draft};
      capture.engage(context);
      const before = {...draft};
      for (let cycle = 0; cycle < 10; cycle++) {
        for (const text of ["Zoom in", "Where is Bob now?", "Where's Bob at now?", "Hey V, zoom out", "Please find Bob", "Show staff", "Open administration", "Report an incident", "Assume watch"]) {
          expect(isSiteComWorkflowCommand(text)).toBe(true);
          expect(capture.hear(context, text)).toBeNull();
          expect(draft).toEqual(before);
        }
      }
    } finally { off(); }
  }
});
it("does not divert field answers, notes, or affirmative confirmation", () => {
  for (const text of ["John Smith", "Oklahoma", "ABC123", "Red Peterbilt", "Here to move the map equipment", "yes", "confirm", "Company Zoom In Services"]) {
    expect(isSiteComWorkflowCommand(text)).toBe(false);
  }
});

it("does not apply a yes for another workflow to the preserved visitor draft",()=>{
 const draft:GateVoiceDraft={silentCheckIn:true,voiceMode:"check-in",siteLocationId:77,gateStationId:"east",entryRevision:0,firstName:"John",lastName:"Smith",company:"MidCon",vehiclePlate:"ABC123",plateState:"OK"};
 const off=registerGateVoiceForm({read:()=>draft,saved:()=>{},open:()=>{},fillCheckIn:values=>Object.assign(draft,values)});
 try {const capture=createSilentGateCheckIn({normalizePlateState:()=>null,parseSpokenPlateState:()=>null});const context={path:"/gate",gateDraft:draft};capture.engage(context);expect(capture.review(context)?.ready).toBe(true);capture.hear(context,"Zoom in");expect(capture.review(context)).toBeNull();expect(capture.hear(context,"yes")).toBeNull();capture.engage(context);expect(capture.review(context)).toBeNull();capture.hear(context,"check in");expect(capture.review(context)?.ready).toBe(true);expect(draft.vehiclePlate).toBe("ABC123");}finally{off();}
});
