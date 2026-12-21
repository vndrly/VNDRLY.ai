import {expect,it} from "vitest";
import {siteComCheckInVoiceContext} from "./check-in-voice-context";
import {nativeAskVContextPath} from "./askv-context-path";
it("keeps visitor check-in/out on SiteCom without sending it to creation",()=>{
 for(const path of ["/(tabs)/site-security","/(tabs)/gate","/(tabs)/gate-map","/change-over","/gate-history"])
  expect(siteComCheckInVoiceContext(nativeAskVContextPath(path))).toBe(true);
});
it("leaves employee and CrewTime requests in their current work context even when a watch exists",()=>{
 for(const path of ["/work-hub","/work-hub/askv","/ticket/77","/ticket/77/crew-tracker","/crew-changes","/work-hub/check-ins","/fast-pass"])
  expect(siteComCheckInVoiceContext(nativeAskVContextPath(path))).toBe(false);
});
