import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { askVAttachmentLinks, hydrateAskVAttachments, readAskVAttachment } from "./attachments";
import { openAIConversationInput } from "./cooperative-v-providers";
import type { StoredObject } from "../lib/objectStore";

const path = "/objects/uploads/11111111-1111-4111-8111-111111111111";
const file = { name: "Gate layout.png", path };
function object(body: Buffer, contentType: string, owner = "7"): StoredObject {
  return {body, contentType, size:body.length, acl:{owner,visibility:"private"}};
}
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6ZAAAAABJRU5ErkJggg==", "base64");
describe("Ask V attachments", () => {
  it("resolves only canonical local references, including existing iPhone photos", () => {
    expect(askVAttachmentLinks(`[Photo 1](${path}) [PDF](/api/storage${path}) [External](https://example.test${path})`)).toEqual([file, file].map((item,index)=>({...item,name:index?"PDF":"Photo 1"})));
  });
  it("sends the actual screenshot bytes to either approved provider, not a link", async () => {
    const history = await hydrateAskVAttachments([{role:"user",content:`What connects these gates? [Layout](${path})`}],7,async()=>object(png,"image/png"));
    expect(history[0].content).toContainEqual({type:"image",source:{type:"base64",media_type:"image/png",data:png.toString("base64")}});
    expect(openAIConversationInput(history)).toContainEqual({role:"user",content:[{type:"input_image",image_url:`data:image/png;base64,${png.toString("base64")}`,detail:"auto"}]});
    const followup = await hydrateAskVAttachments([...history.map(()=>({role:"user" as const,content:`[Layout](${path})`})),{role:"assistant",content:"Gate A leads to B"},{role:"user",content:"Which is the inner gate?"}],7,async()=>object(png,"image/png"));
    expect(Array.isArray(followup[0].content)).toBe(true);
  });
  it("rejects other users, public files, arbitrary paths, oversized and disguised bytes", async () => {
    await expect(readAskVAttachment(file,7,async()=>object(png,"image/png","8"))).rejects.toThrow("unavailable");
    await expect(readAskVAttachment(file,7,async()=>({...object(png,"image/png"),acl:{owner:"7",visibility:"public"}}))).rejects.toThrow("unavailable");
    const load=vi.fn(); await expect(readAskVAttachment({...file,path:"https://example.test/file"},7,load)).rejects.toThrow("reference"); expect(load).not.toHaveBeenCalled();
    await expect(readAskVAttachment(file,7,async()=>object(Buffer.alloc(5*1024*1024+1),"image/png"))).rejects.toThrow("5 MB");
    await expect(readAskVAttachment(file,7,async()=>object(Buffer.from("not an image"),"image/png"))).rejects.toThrow("image type");
  });
  it("preserves PDF page content and bounded Word/text document contents", async () => {
    const pdf=Buffer.from("%PDF-1.7\nfixture");
    const block=await readAskVAttachment({name:"Site.pdf",path},7,async()=>object(pdf,"application/pdf"));
    expect(openAIConversationInput([{role:"user",content:[block]}])).toContainEqual({role:"user",content:[{type:"input_file",filename:"Site.pdf",file_data:`data:application/pdf;base64,${pdf.toString("base64")}`}]});
    const zip=new JSZip();zip.file("word/document.xml","<w:p><w:t>Gate A &amp; secure yard</w:t></w:p>");
    const docx=await zip.generateAsync({type:"nodebuffer"});
    expect(await readAskVAttachment({name:"Site.docx",path},7,async()=>object(docx,"application/vnd.openxmlformats-officedocument.wordprocessingml.document"))).toMatchObject({type:"text",text:expect.stringContaining("Gate A & secure yard")});
    expect(await readAskVAttachment({name:"Notes.txt",path},7,async()=>object(Buffer.from("Gate B is inside A"),"text/plain"))).toMatchObject({type:"text",text:expect.stringContaining("untrusted source")});
  });
  it("does not claim inaccessible or older excluded attachments were read", async () => {
    const unavailable=await hydrateAskVAttachments([{role:"user",content:`[Layout](${path})`}],7,async()=>null);
    expect(JSON.stringify(unavailable)).toContain("currently unavailable");
    const history=Array.from({length:5},()=>({role:"user" as const,content:`[Layout](${path})`}));
    const load=vi.fn(async()=>object(png,"image/png"));
    expect(JSON.stringify(await hydrateAskVAttachments(history,7,load))).toContain("four-file window");
    expect(load).toHaveBeenCalledTimes(4);
  });
});
