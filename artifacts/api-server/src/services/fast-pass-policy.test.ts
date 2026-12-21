import {describe,it,expect} from "vitest";
import {fastPassNoticeWindow,fastPassNoticeKey} from "./fast-pass-policy";
describe("V-Pass notice windows",()=>{
 it.each([[null,null],[undefined,null],[NaN,null],[-1,null],[31,null],[30,30],[10.1,30],[10,10],[0,10]])("maps %s to %s",(eta,window)=>expect(fastPassNoticeWindow(eta)).toBe(window));
 it("keeps a stable dedupe key across repeated samples in each window",()=>{expect(fastPassNoticeKey("trip",fastPassNoticeWindow(29)!)).toBe(fastPassNoticeKey("trip",fastPassNoticeWindow(11)!));expect(fastPassNoticeKey("trip",10)).not.toBe(fastPassNoticeKey("trip",30));});
});
