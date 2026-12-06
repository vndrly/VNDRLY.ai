import { afterEach, expect, it, vi } from "vitest";
import { createFolder, inboxSummary } from "./mail";
afterEach(()=>vi.unstubAllGlobals());
it("creates a Gmail user label with the exact requested name",async()=>{
 const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({id:"Label_12",name:"Contracts"}),{status:200}));vi.stubGlobal("fetch",fetch);
 await expect(createFolder("gmail","fixture","Contracts")).resolves.toMatchObject({id:"Label_12",name:"Contracts"});
 expect(fetch.mock.calls[0][0]).toContain("/labels");expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({name:"Contracts"});
});
it("creates an Outlook child folder under an encoded parent",async()=>{
 const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({id:"new",displayName:"Contracts"}),{status:201}));vi.stubGlobal("fetch",fetch);
 await expect(createFolder("outlook","fixture","Contracts","parent/id")).resolves.toMatchObject({id:"new",name:"Contracts"});
 expect(fetch.mock.calls[0][0]).toContain("/parent%2Fid/childFolders");
});
it("rejects blank folder names before provider writes",async()=>{
 const fetch=vi.fn();vi.stubGlobal("fetch",fetch);await expect(createFolder("gmail","fixture","  ")).rejects.toThrow();expect(fetch).not.toHaveBeenCalled();
});

it("reads counts for the selected custom folder, not Inbox",async()=>{
 const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({messagesTotal:12,messagesUnread:3}),{status:200}));vi.stubGlobal("fetch",fetch);
 await expect(inboxSummary("gmail","fixture","Label/12")).resolves.toEqual({total:12,unread:3});expect(fetch.mock.calls[0][0]).toContain("/labels/Label%2F12");
});
