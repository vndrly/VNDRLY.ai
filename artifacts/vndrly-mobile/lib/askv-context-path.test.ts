import {expect,it} from "vitest";
import {nativeAskVContextPath} from "./askv-context-path";
import {isGateVoicePage} from "@workspace/gate-booth";
it("keeps Site Security entry routes bound to the canonical Gate voice form",()=>{for(const path of ["/site-security","/(tabs)/site-security","/work-hub/site-security","/gate"]){expect(nativeAskVContextPath(path)).toBe("/mobile/gate");expect(isGateVoicePage(nativeAskVContextPath(path))).toBe(true);}});
it("keeps the dedicated Ask V toolbox and other page contexts",()=>{expect(nativeAskVContextPath("/askv")).toBe("/mobile/work-hub/askv");expect(nativeAskVContextPath("/work-hub/calendar")).toBe("/mobile/work-hub/calendar");});
