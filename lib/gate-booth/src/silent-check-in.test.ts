import { describe, expect, it } from "vitest";
import { askVAudioInput, gateVoiceAudioInput, createSilentGateCheckIn, gateCheckOutQuery, gateVoiceTrigger, isGateVoiceConfirm, isGateVoicePage } from "./silent-check-in";
import { registerGateVoiceForm, type GateVoiceDraft } from "./voice-draft";

it("accepts a spoken confirm, including a question mark, and ignores a longer request", () => {
  for (const text of ["Confirm", "Confirm.", "Confirm?", "yes please", "okay confirm", "confirm check in"]) {
    expect(isGateVoiceConfirm(text)).toBe(true);
  }
  expect(isGateVoiceConfirm("Submit and tell me who is on site")).toBe(false);
  expect(isGateVoiceConfirm("Check in")).toBe(false);
});

it("recognizes check-in and check-out the way the transcriber writes a request to V", () => {
  for (const text of ["Okay V, check in Mary Lamb", "Vee, check in Mary Lamb", "V: check in Mary Lamb", "V, can you check in Mary Lamb", "V, let's check in Mary Lamb", "Hey V, could you please check in Mary Lamb", "V, go ahead and check in Mary Lamb"]) {
    expect(gateVoiceTrigger(text)).toBe("in");
  }
  expect(gateCheckOutQuery("Okay V, check out Mary Lamb.")).toBe("Mary Lamb");
  // Approving a read-back, asking about a visitor or refusing is not a new command.
  for (const text of ["Yes, check in", "Yes check her in", "Did Mary check in?", "Don't check in Mary Lamb", "Mary Lamb is checking in"]) {
    expect(gateVoiceTrigger(text)).toBeUndefined();
  }
});

it("starts the check-in when the command follows a filler or V's name", () => {
  const draft: GateVoiceDraft = { siteLocationId: 77, gateStationId: "g-east", entryRevision: 0 };
  const unregister = registerGateVoiceForm({ read: () => draft, saved: () => {}, open: () => { draft.silentCheckIn = true; }, fillCheckIn: values => Object.assign(draft, values) });
  const capture = createSilentGateCheckIn({ normalizePlateState: value => /^(?:oklahoma|ok)$/i.test(value?.trim() ?? "") ? "OK" : null, parseSpokenPlateState: value => /\boklahoma\b/i.test(value) ? "OK" : null });
  const context = { path: "/gate", gateDraft: draft };
  try {
    capture.engage(context);
    expect(capture.hear(context, "Okay V, check in Mary Lamb, Lambs painting, Oklahoma LY0011.")).toBe("start");
    expect(draft).toMatchObject({ silentCheckIn: true, firstName: "Mary", lastName: "Lamb", company: "Lambs painting", vehiclePlate: "LY0011", plateState: "OK" });
  } finally { unregister(); }
});

it("submits the ready form after the gate id arrives", () => {
  const draft: GateVoiceDraft = { siteLocationId: 9, gateStationId: "pending", entryRevision: 0, silentCheckIn: true, firstName: "John", lastName: "Smith", company: "MidCon", vehiclePlate: "ABC123", plateState: "OK" };
  const unregister = registerGateVoiceForm({ read: () => draft, saved: () => {}, open: () => {}, fillCheckIn: values => Object.assign(draft, values) });
  const capture = createSilentGateCheckIn({ normalizePlateState: () => null, parseSpokenPlateState: () => null });
  const context = () => ({ path: "/gate", gateDraft: readDraft() });
  function readDraft() { return draft; }
  try {
    capture.engage(context());
    capture.hear(context(), "John Smith");
    draft.gateStationId = "selected-gate";
    expect(capture.review(context())).toMatchObject({ ready: true, firstName: "John", lastName: "Smith" });
  } finally { unregister(); }
});

it("does not interpret waiting commentary as a name or open a check-in on microphone activation", () => {
  const draft: GateVoiceDraft = { siteLocationId: 9, gateStationId: "test", entryRevision: 0 };
  let opened = false;
  const unregister = registerGateVoiceForm({ read: () => draft, saved: () => {}, open: () => { opened = true; }, fillCheckIn: values => Object.assign(draft, values), dismissCheckIn: () => { draft.silentCheckIn = false; } });
  const capture = createSilentGateCheckIn({ normalizePlateState: () => null, parseSpokenPlateState: () => null });
  const context = { path: "/gate", gateDraft: draft };
  try {
    capture.engage(context);
    for (const text of ["I'm waiting on it to populate", "waiting on population", "I'm waiting", "Just waiting here"]) capture.hear(context, text);
    expect(opened).toBe(false);
    expect(draft.firstName).toBeUndefined();
    expect(draft.lastName).toBeUndefined();
    capture.hear(context, "First name John, last name Smith");
    expect(draft).toMatchObject({ firstName: "John", lastName: "Smith" });
    draft.silentCheckIn = true;
    capture.hear(context, "Check out");
    expect(draft.silentCheckIn).toBe(false);
    capture.hear(context, "waiting on population");
    expect(draft).toMatchObject({ firstName: "John", lastName: "Smith" });
  } finally { unregister(); }
});

it.each(["At C11259, Oklahoma.", "C 1 1 2 5 9 Oklahoma", "Oklahoma C 1 1 2 5 9"])("collects the unlabeled plate/state speech turn: %s", text => {
  const draft: GateVoiceDraft = { siteLocationId: 9, gateStationId: "test", entryRevision: 0, firstName: "Matt", lastName: "Argyle" };
  const unregister = registerGateVoiceForm({ read: () => draft, saved: () => {}, open: () => {}, fillCheckIn: values => Object.assign(draft, values) });
  const capture = createSilentGateCheckIn({ normalizePlateState: value => value?.toLowerCase() === "oklahoma" ? "OK" : null, parseSpokenPlateState: () => null });
  try {
    capture.engage({ path: "/gate", gateDraft: draft });
    capture.hear({ path: "/gate", gateDraft: draft }, text);
    expect(draft).toMatchObject({ firstName: "Matt", lastName: "Argyle", vehiclePlate: "C11259", plateState: "OK" });
  } finally { unregister(); }
});

it("does not turn Starting again into a visitor and accepts Start check in", () => {
  const draft: GateVoiceDraft = { siteLocationId: 9, gateStationId: "test", entryRevision: 0 };
  const unregister = registerGateVoiceForm({ read: () => draft, saved: () => {}, open: () => {}, fillCheckIn: values => Object.assign(draft, values) });
  const capture = createSilentGateCheckIn({ normalizePlateState: () => null, parseSpokenPlateState: () => null });
  try {
    capture.engage({ path: "/gate", gateDraft: draft });
    capture.hear({ path: "/gate", gateDraft: draft }, "Starting again");
    expect(draft.firstName).toBeUndefined();
    expect(draft.lastName).toBeUndefined();
    capture.hear({ path: "/gate", gateDraft: draft }, "Start check in Bob Smith, Bob's Trucking");
    expect(draft).toMatchObject({ firstName: "Bob", lastName: "Smith", company: "Bob's Trucking" });
  } finally { unregister(); }
});

function permutations(values: string[]): string[][] {
  return values.length ? values.flatMap((value, index) => permutations(values.filter((_, i) => i !== index)).map(rest => [value, ...rest])) : [[]];
}

it.each([
  ["Check-in John Smith, John's Trucking A B C 1 2 3, Texas plate", "John", "John's Trucking"],
  ["Start check in Bob Smith, Bob's Trucking A B C 1 2 3, Texas plate", "Bob", "Bob's Trucking"],
])("collects the actual live sentence %s", (text, firstName, company) => {
  const draft: GateVoiceDraft = { siteLocationId: 9, gateStationId: "test", entryRevision: 0 };
  const unregister = registerGateVoiceForm({ read: () => draft, saved: () => {}, open: () => {}, fillCheckIn: values => Object.assign(draft, values) });
  const capture = createSilentGateCheckIn({ normalizePlateState: () => null, parseSpokenPlateState: value => /texas/i.test(value) ? "TX" : null });
  try {
    capture.hear({ path: "/gate", gateDraft: draft }, text);
    expect(draft).toMatchObject({ firstName, lastName: "Smith", company, vehiclePlate: "ABC123", plateState: "TX" });
  } finally { unregister(); }
});

it.each(permutations(["First name John", "Last name Smith", "John's Trucking", "state Oklahoma", "plate B C 7 O 7 9"]))("collects fields in order %j", (...turns) => {
  const draft: GateVoiceDraft = { siteLocationId: 9, gateStationId: "test", entryRevision: 0 };
  const unregister = registerGateVoiceForm({ read: () => draft, saved: () => {}, open: () => {}, fillCheckIn: values => Object.assign(draft, values) });
  const capture = createSilentGateCheckIn({ normalizePlateState: value => value?.toLowerCase() === "oklahoma" ? "OK" : null, parseSpokenPlateState: value => /oklahoma/i.test(value) ? "OK" : null });
  try {
    capture.hear({ path: "/gate", gateDraft: draft }, "Check in");
    for (const text of turns) capture.hear({ path: "/gate", gateDraft: draft }, text);
    expect(draft).toMatchObject({ firstName: "John", lastName: "Smith", company: "John's Trucking", plateState: "OK", vehiclePlate: "BC7O79" });
  } finally { unregister(); }
});

describe("speech addressed to V on the Gate form", () => {
  const LABELED = "First name John, last name Smith, company Halliburton, Texas plate ABC123";
  const JOHN = { firstName: "John", lastName: "Smith", company: "Halliburton", vehiclePlate: "ABC123", plateState: "TX" };
  function engaged() {
    const draft: GateVoiceDraft = { siteLocationId: 42, gateStationId: "g-north", entryRevision: 0 };
    const unregister = registerGateVoiceForm({ read: () => draft, saved: () => {}, open: () => { draft.silentCheckIn = true; }, fillCheckIn: values => Object.assign(draft, values), dismissCheckIn: () => { draft.silentCheckIn = false; } });
    const capture = createSilentGateCheckIn({ normalizePlateState: () => null, parseSpokenPlateState: value => /texas/i.test(value) ? "TX" : null });
    const context = { path: "/mobile/gate", gateDraft: draft };
    capture.engage(context);
    return { draft, capture, context, unregister };
  }
  it("keeps the selected gate's form listening after Hey V and after an assistant question", () => {
    const { draft, capture, context, unregister } = engaged();
    try {
      expect(capture.hear(context, "Hey V.")).toBeNull();
      expect(capture.hear(context, "What gate am I on?")).toBeNull();
      expect(capture.active(context)).toBe(true);
      expect(capture.hear(context, LABELED)).toBe("collect");
      expect(draft).toMatchObject(JOHN);
    } finally { unregister(); }
  });
  it.each([
    `Hey V, ${LABELED}`,
    `V, ${LABELED}`,
    "V, can you check in John Smith, Halliburton, Texas plate ABC123",
    "Hey V, could you please check in John Smith, Halliburton, Texas plate ABC123",
  ])("fills the form from %s", text => {
    const { draft, capture, context, unregister } = engaged();
    try {
      expect(capture.hear(context, text)).not.toBeNull();
      expect(draft).toMatchObject(JOHN);
    } finally { unregister(); }
  });
  it("still sends a question addressed to V to the assistant", () => {
    const { draft, capture, context, unregister } = engaged();
    try {
      expect(capture.hear(context, "Hey V, who is on site?")).toBeNull();
      expect(draft.firstName).toBeUndefined();
    } finally { unregister(); }
  });
  it("keeps listening for the next visitor after a check-out", () => {
    const { draft, capture, context, unregister } = engaged();
    try {
      expect(capture.hear(context, "Check out")).toBeNull();
      expect(capture.hear(context, LABELED)).toBe("collect");
      expect(draft).toMatchObject(JOHN);
    } finally { unregister(); }
  });
});

it("collects the operator's five fields across separate speech turns", () => {
  const draft: GateVoiceDraft = { siteLocationId: 9, gateStationId: "test", entryRevision: 0 };
  const unregister = registerGateVoiceForm({ read: () => draft, saved: () => {}, open: () => {}, fillCheckIn: values => Object.assign(draft, values) });
  const capture = createSilentGateCheckIn({
    normalizePlateState: value => value?.toLowerCase() === "oklahoma" ? "OK" : null,
    parseSpokenPlateState: value => /oklahoma/i.test(value) ? "OK" : null,
  });
  try {
    capture.engage({ path: "/gate", gateDraft: draft });
    for (const text of ["Check in", "First name John", "Last name Smith", "John's Trucking", "Oklahoma plate B C 7 O 7 9"]) {
      capture.hear({ path: "/gate", gateDraft: draft }, text);
    }
    expect(draft).toMatchObject({ firstName: "John", lastName: "Smith", company: "John's Trucking", plateState: "OK", vehiclePlate: "BC7O79" });
  } finally { unregister(); }
});


it("requires an explicit audio commit on Gate and every other AskV page", () => {
  expect(askVAudioInput.turnDetection).toBeNull();
  expect(gateVoiceAudioInput("/gate").turnDetection).toBeNull();
  expect(gateVoiceAudioInput("/work-hub").turnDetection).toBeNull();
});

it("ends continuous collection and partial plate context when a task resets", () => {
  const draft: GateVoiceDraft = { siteLocationId: 77, gateStationId: "g-east", entryRevision: 0 };
  const unregister = registerGateVoiceForm({ read: () => draft, saved: () => {}, open: () => {}, fillCheckIn: values => Object.assign(draft, values) });
  const capture = createSilentGateCheckIn({ normalizePlateState: () => null, parseSpokenPlateState: () => null });
  const context = {path: "/gate", gateDraft: draft};
  try {
    capture.engage(context);
    expect(capture.active(context)).toBe(true);
    capture.reset();
    expect(capture.active(context)).toBe(false);
    expect(capture.review(context)).toBeNull();
    expect(capture.hear(context, "cancel check in")).toBeNull();
    expect(capture.active(context)).toBe(false);
    capture.engage(context);
    expect(capture.active(context)).toBe(true);
  } finally { unregister(); }
});

it("recognizes Site Security as the canonical entry page while retaining old and native aliases", () => { for (const path of ["/site-security", "/site-security?handoff=1", "/gate", "/mobile/gate"]) expect(isGateVoicePage(path)).toBe(true); expect(isGateVoicePage("/gate/map")).toBe(false); });

it("passes shift-note and handoff requests to the assistant without changing the visitor draft", () => {
 const draft: GateVoiceDraft = {siteLocationId:9,gateStationId:"gate",entryRevision:0};
 const unregister=registerGateVoiceForm({read:()=>draft,saved:()=>{},open:()=>{},fillCheckIn:values=>Object.assign(draft,values)});
 const capture=createSilentGateCheckIn({normalizePlateState:()=>null,parseSpokenPlateState:()=>null});
 const context={path:"/gate",gateDraft:draft};
 try {
  capture.engage(context);
  for(const text of ["Hey V, new shift note, driver John Smith from Acme left the gate open", "Add a shift note: plate ABC123 has damage", "Help prepare my handoff"]){
   expect(capture.hear(context,text)).toBeNull();
   expect(draft).toEqual({siteLocationId:9,gateStationId:"gate",entryRevision:0});
  }
 } finally {unregister();}
});

it("keeps vehicle description, purpose and stay as notes instead of identity fields",()=>{
 const draft:GateVoiceDraft={siteLocationId:9,gateStationId:"gate",entryRevision:0,silentCheckIn:true,firstName:"John",lastName:"Smith",company:"Acme",vehiclePlate:"ABC123",plateState:"OK"};
 const unregister=registerGateVoiceForm({read:()=>draft,saved:()=>{},fillCheckIn:values=>Object.assign(draft,values)});
 const capture=createSilentGateCheckIn({normalizePlateState:()=>null,parseSpokenPlateState:()=>null});const context={path:"/gate",gateDraft:draft};
 try{capture.engage(context);capture.hear(context,"Red Peterbilt, here for delivery, expected stay two hours");
 expect(draft.note).toBe("• Red Peterbilt\n• here for delivery\n• expected stay two hours");
 expect(draft.company).toBe("Acme");expect(draft.vehiclePlate).toBe("ABC123");
 }finally{unregister();}
});
