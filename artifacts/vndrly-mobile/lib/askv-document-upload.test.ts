import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const env=vi.hoisted(()=>({current:true,api:vi.fn(),pick:vi.fn(),read:vi.fn()}));
vi.mock("./api",()=>({apiFetch:env.api,getApiBase:()=>"https://example.test"}));
vi.mock("./auth",()=>({captureAuthScope:()=>({generation:1}),isAuthScopeCurrent:()=>env.current}));
vi.mock("./native-work-capture",()=>({pickWorkDocumentDraft:env.pick,readWorkDocumentDraft:env.read}));
import { pickAndUploadAskVDocument } from "./askv-document-upload";
const path="/objects/uploads/11111111-1111-4111-8111-111111111111";
beforeEach(()=>{vi.clearAllMocks();env.current=true;env.pick.mockResolvedValue({byteSize:5,uri:"file:///private/document.pdf"});env.read.mockResolvedValue({byteSize:5,bodyBase64:btoa("%PDF-"),contentType:"application/pdf"});});
afterEach(()=>vi.unstubAllGlobals());
describe("Ask V native documents",()=>{
  it("uploads real picker bytes privately and verifies the returned path",async()=>{
    const body=new Blob(["%PDF-"]);
    const put=vi.fn().mockResolvedValueOnce({ok:true,blob:async()=>body}).mockResolvedValueOnce({ok:true});vi.stubGlobal("fetch",put);
    env.api.mockResolvedValueOnce({uploadURL:"/api/storage/upload/11111111-1111-4111-8111-111111111111?signature=test",objectPath:path}).mockResolvedValueOnce({objectPath:path});
    expect(await pickAndUploadAskVDocument()).toMatchObject({path:`/api/storage${path}`});
    expect(put.mock.calls[0][0]).toBe("file:///private/document.pdf");
    expect(put.mock.calls[1][1].body).toBe(body);
    expect(JSON.parse(env.api.mock.calls[1][1].body)).toMatchObject({visibility:"private"});
  });
  it("does not upload after an account change",async()=>{
    env.pick.mockImplementationOnce(async()=>{env.current=false;return{byteSize:5};});
    await expect(pickAndUploadAskVDocument()).rejects.toThrow("authorization");expect(env.api).not.toHaveBeenCalled();
  });
  it("rejects changed local bytes and mismatched private finalization",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce({ok:true,blob:async()=>new Blob(["changed"])}));
    await expect(pickAndUploadAskVDocument()).rejects.toThrow("changed");expect(env.api).not.toHaveBeenCalled();
    vi.stubGlobal("fetch",vi.fn().mockResolvedValueOnce({ok:true,blob:async()=>new Blob(["%PDF-"])}).mockResolvedValueOnce({ok:true}));
    env.api.mockResolvedValueOnce({uploadURL:"/api/storage/upload/11111111-1111-4111-8111-111111111111?signature=test",objectPath:path}).mockResolvedValueOnce({objectPath:"/objects/other"});
    await expect(pickAndUploadAskVDocument()).rejects.toThrow("verified");
  });
});
