import React from "react";
import {afterEach, expect, it, vi} from "vitest";
import {cleanup, render, waitFor} from "@testing-library/react";

const env=vi.hoisted(()=>({events:[] as string[],disconnect:vi.fn()}));
vi.mock("react-native",()=>({Platform:{OS:"ios"},Text:({children}:any)=><span>{children}</span>,View:({children}:any)=><div>{children}</div>,useWindowDimensions:()=>({height:844,width:390})}));
vi.mock("@/hooks/useColors",()=>({useColors:()=>({primary:"cyan"})}));
vi.mock("@/lib/auth",()=>({captureAuthScope:()=>({}),isAuthScopeCurrent:()=>true}));
vi.mock("@/lib/api",()=>({apiFetch:async()=>({url:"wss://example.invalid",token:"probe"})}));
vi.mock("./work-hub/WorkHubMiniCardButton",()=>({default:({children,onPress,disabled}:any)=><button onClick={onPress} disabled={disabled}>{children}</button>}));
vi.mock("@livekit/react-native",()=>{
  env.events.push("native-polyfills");
  vi.stubGlobal("DOMException",class extends Error {});
  return {registerGlobals:()=>env.events.push("native-globals")};
});
vi.mock("livekit-client",()=>{
  if(typeof globalThis.DOMException==="undefined")throw new ReferenceError("Property 'DOMException' doesn't exist");
  env.events.push("client-loaded");
  return {
    Room:class {
      localParticipant={identity:"user-7",getTrackPublication:()=>undefined};
      remoteParticipants=new Map();
      constructor(){env.events.push("room-created");}
      on(){return this;}
      async connect(){env.events.push("room-connected");}
      disconnect=env.disconnect;
    },
    RoomEvent:{},Track:{Source:{Camera:"camera"}},
  };
});

afterEach(()=>{cleanup();vi.unstubAllGlobals();});

it("loads the meeting screen without browser globals or a video connection",async()=>{
  vi.stubGlobal("DOMException",undefined);
  const {default:Video}=await import("./MeetingVideoNative");
  render(<Video occurrenceId="meeting-1" joined={false} data={{occurrence:{status:"scheduled"},participants:[],userId:7} as any}/>);
  expect(env.events).toEqual([]);
});

it("initializes native globals before loading the video client when joining",async()=>{
  vi.stubGlobal("DOMException",undefined);
  const {default:Video}=await import("./MeetingVideoNative");
  render(<Video occurrenceId="meeting-1" joined data={{occurrence:{status:"scheduled"},participants:[],userId:7} as any}/>);
  await waitFor(()=>expect(env.events).toContain("room-connected"));
  expect(env.events).toEqual(["native-polyfills","native-globals","client-loaded","room-created","room-connected"]);
});
