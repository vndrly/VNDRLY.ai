import {expect,it,vi} from "vitest";
import {waitForGateMapView} from "./map-view";
import type {VoicePageContext} from "./voice-page-context";
it("waits for the selected camera report on SiteCom ten consecutive times",async()=>{
 for(let n=0;n<10;n++){
  let page:VoicePageContext={path:"/gate",mapView:{target:"staff:42:device:phone",state:"loading"}};
  let changed=()=>{};const off=vi.fn();
  const pending=waitForGateMapView("/gate/map?staffUserId=42&staffDeviceId=phone",()=>page,listener=>{changed=listener;return off;});
  let done=false;void pending.then(()=>{done=true;});await Promise.resolve();expect(done).toBe(false);
  page={...page,mapView:{target:"staff:42:device:phone",state:"displayed"}};changed();
  expect((await pending).ok).toBe(true);expect(off).toHaveBeenCalledTimes(1);
 }
});
it("does not accept another device or invent an unavailable location",async()=>{
 let page:VoicePageContext={path:"/gate",mapView:{target:"staff:42:device:tablet",state:"displayed"}};
 let changed=()=>{};
 const pending=waitForGateMapView("/gate/map?staffUserId=42&staffDeviceId=phone",()=>page,listener=>{changed=listener;return ()=>{};});
 let done=false;void pending.then(()=>{done=true;});await Promise.resolve();expect(done).toBe(false);
 page={path:"/gate",mapView:{target:"staff:42:device:phone",state:"unavailable"}};changed();expect((await pending).ok).toBe(false);
});
