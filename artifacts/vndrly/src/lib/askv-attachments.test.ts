import { describe, expect, it, vi } from "vitest";
import { askVAttachmentMessage, uploadAskVAttachment } from "./askv-attachments";
const path="/objects/uploads/11111111-1111-4111-8111-111111111111";
describe("Ask V private uploads",()=>{
  it("uploads actual bytes and verifies a PRIVATE finalized reference",async()=>{
    const fetcher=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({uploadURL:"/api/storage/upload/11111111-1111-4111-8111-111111111111?signature=fixture",objectPath:path})))
      .mockResolvedValueOnce(new Response(""))
      .mockResolvedValueOnce(new Response(JSON.stringify({objectPath:path})));
    const file=new File(["fixture"],"Site.pdf",{type:"application/pdf"});
    await expect(uploadAskVAttachment(file,new AbortController().signal,fetcher)).resolves.toEqual({name:"Site.pdf",path});
    expect(fetcher.mock.calls[1][1]).toMatchObject({method:"PUT",body:file});
    expect(JSON.parse(fetcher.mock.calls[2][1].body)).toMatchObject({visibility:"private"});
  });
  it("refuses unknown file types and mismatched finalization without a fake attachment",async()=>{
    const fetcher=vi.fn();
    await expect(uploadAskVAttachment(new File(["x"],"program.exe"),new AbortController().signal,fetcher)).rejects.toThrow("Choose");
    expect(fetcher).not.toHaveBeenCalled();
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({uploadURL:"https://other.test/upload",objectPath:path})));
    await expect(uploadAskVAttachment(new File(["x"],"site.pdf"),new AbortController().signal,fetcher)).rejects.toThrow("destination");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("keeps attachment-only messages and removes markdown delimiters from filenames",()=>{
    expect(askVAttachmentMessage("",[{name:"Site] map.pdf",path}])).toContain(`[Site_ map.pdf](${path})`);
    expect(askVAttachmentMessage("",[])).toBe("");
  });
});
