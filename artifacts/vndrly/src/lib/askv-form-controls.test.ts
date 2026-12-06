import {afterEach, expect, it, vi} from "vitest";
import {registerAskVFormControl, readAskVFormControl, executeAskVFormControl} from "./askv-form-controls";
import {applyAskVClientIntentVerified} from "./askv-client-intents";
import {readAskVWebControls} from "./askv-page-context";

afterEach(() => { document.body.innerHTML = ""; vi.restoreAllMocks(); });
const button = () => { document.body.innerHTML = '<main><button id="registered-save">Save</button></main>'; return document.querySelector<HTMLButtonElement>("button")!; };
it("exposes exact dynamic review options and awaits the registered handler through the actual client intent", async () => {
  const element = button(); let reviewed = false; let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const run = vi.fn(async (value: string) => { if (value === "review") { reviewed = true; return {ok:true,message:"Review exact synthetic draft"}; } await pending; return {ok:true,message:"Saved and read back exact synthetic record"}; });
  registerAskVFormControl(element, {kind:"button",saves:true,options:() => ["review",...(reviewed ? ["confirm:exact-token"] : [])],run});
  expect(readAskVWebControls().find(c=>c.control.id===element.id)?.control.options).toEqual(["review"]);
  expect(await applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:element.id,value:"review"}})).toMatchObject({ok:true});
  let settled = false; const result = applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:element.id,value:"confirm:exact-token"}}).then(value=>{settled=true;return value;});
  await Promise.resolve(); expect(settled).toBe(false); release();
  expect(await result).toEqual({ok:true,message:"Saved and read back exact synthetic record"}); expect(run).toHaveBeenCalledTimes(2);
});
it("rejects unoffered choices, detached controls and stale cleanup without deleting a newer registration", async () => {
  const element=button(), old=vi.fn(()=>({ok:true,message:"old"})), current=vi.fn(()=>({ok:true,message:"new"}));
  const removeOld=registerAskVFormControl(element,{kind:"choice",options:()=>["A"],run:old});
  registerAskVFormControl(element,{kind:"choice",options:()=>["B"],run:current}); removeOld();
  expect(readAskVFormControl(element)).toBeDefined();
  expect((await executeAskVFormControl(element,"A")).ok).toBe(false);
  expect((await executeAskVFormControl(element,"B")).ok).toBe(true);
  element.remove(); expect((await executeAskVFormControl(element,"B")).ok).toBe(false);
  expect(old).not.toHaveBeenCalled(); expect(current).toHaveBeenCalledTimes(1);
});
it("does not run hidden or ambiguous controls and never reports rejected or stale asynchronous work saved", async () => {
  const element=button(), run=vi.fn(async()=>{throw new Error("Synthetic refusal");});
  registerAskVFormControl(element,{kind:"button",options:()=>["review"],run});
  element.hidden=true;
  expect((await applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:element.id,value:"review"}})).ok).toBe(false); expect(run).not.toHaveBeenCalled();
  element.hidden=false; expect((await executeAskVFormControl(element,"review")).ok).toBe(false);
  let release!:(value:{ok:boolean;message:string})=>void;
  registerAskVFormControl(element,{kind:"button",options:()=>["confirm:token"],run:()=>new Promise(resolve=>{release=resolve;})});
  const saving=executeAskVFormControl(element,"confirm:token");
  expect((await executeAskVFormControl(element,"confirm:token")).ok).toBe(false);
  element.remove(); release({ok:true,message:"saved"}); expect((await saving).ok).toBe(false);
});
it("refuses an old unverified asynchronous result when the same DOM element is rebound", async () => {
  const element=button();let release!:(value:{ok:boolean;message:string})=>void;
  registerAskVFormControl(element,{kind:"button",options:()=>["confirm:old"],run:()=>new Promise(resolve=>{release=resolve;})});
  const result=executeAskVFormControl(element,"confirm:old");
  registerAskVFormControl(element,{kind:"button",options:()=>["review"],run:()=>({ok:true,message:"New actor draft"})});
  release({ok:true,message:"Old unverified saved result"});
  expect((await result).ok).toBe(false);
});
