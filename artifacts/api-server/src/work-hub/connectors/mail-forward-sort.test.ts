import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mailSchema, messages, writeMail } from "./mail";
const request = vi.fn();
const response = (value: unknown) => new Response(JSON.stringify(value), {status:200,headers:{"content-type":"application/json"}});
beforeEach(()=>{vi.stubGlobal("fetch",request);request.mockReset();});
afterEach(()=>vi.unstubAllGlobals());
it("preserves Gmail inline binary parts without filenames or attachment IDs when forwarding",async()=>{
 request.mockResolvedValueOnce(response({id:"source",payload:{headers:[],parts:[{partId:"1",mimeType:"image/png",headers:[{name:"Content-Disposition",value:"inline"}],body:{data:"aGk",size:2}}]}}))
 .mockResolvedValueOnce(response({id:"source",payload:{parts:[{partId:"1",mimeType:"image/png",body:{data:"aGk"}}]}}))
 .mockResolvedValueOnce(response({id:"sent"}));
 await writeMail("gmail","inline-fixture","sender@example.test",mailSchema.parse({to:["recipient@example.test"],subject:"Fwd: inline",text:"Quoted original",mode:"forward",replyId:"source"}),false);
 const sent=JSON.parse(request.mock.calls.at(-1)![1].body);expect(Buffer.from(sent.raw,"base64url").toString()).toContain("aGk=");
});
it("orders Outlook oldest globally and follows the provider pagination order",async()=>{
 request.mockResolvedValueOnce(response({value:[],"@odata.nextLink":"https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$orderby=receivedDateTime%20asc&$skip=25"})).mockResolvedValueOnce(response({value:[]}));
 const first=await messages("outlook","fixture","inbox",undefined,undefined,25,"oldest");
 expect(new URL(request.mock.calls[0][0]).searchParams.get("$orderby")).toBe("receivedDateTime asc");
 await messages("outlook","fixture","inbox",first.next,undefined,25,"oldest");
 expect(new URL(request.mock.calls[1][0]).searchParams.get("$orderby")).toBe("receivedDateTime asc");
});
it("indexes every Gmail ID page before oldest-first display pagination and binds its cursor",async()=>{
 request.mockResolvedValueOnce(response({messages:[{id:"newest"},{id:"middle"}],nextPageToken:"next-index"})).mockResolvedValueOnce(response({messages:[{id:"oldest"}]})).mockResolvedValueOnce(response({id:"oldest",internalDate:"1",payload:{headers:[]}})).mockResolvedValueOnce(response({id:"middle",internalDate:"2",payload:{headers:[]}}));
 const first=await messages("gmail","fixture-oldest","INBOX",undefined,"Alice",1,"oldest");
 expect(first.items.map((m:any)=>m.id)).toEqual(["oldest"]);expect(first.next).toMatch(/^gmail-oldest:/);
 expect(new URL(request.mock.calls[1][0]).searchParams.get("pageToken")).toBe("next-index");
 const second=await messages("gmail","fixture-oldest","INBOX",first.next,"Alice",1,"oldest");expect(second.items.map((m:any)=>m.id)).toEqual(["middle"]);
 await expect(messages("gmail","different-account","INBOX",second.next,"Alice",1,"oldest")).rejects.toMatchObject({code:"mail_snapshot_expired_or_invalid"});expect(request).toHaveBeenCalledTimes(4);
});
it("bounds Gmail indexing and never returns a truncated oldest page",async()=>{
 request.mockImplementation(async()=>response({messages:[],nextPageToken:"provider-loop"}));
 await expect(messages("gmail","fixture-loop","INBOX",undefined,undefined,25,"oldest")).rejects.toMatchObject({code:"gmail_oldest_mailbox_limit"});expect(request).toHaveBeenCalledTimes(2);
});it("rejects Outlook oldest search instead of pretending fixed-order search can ascend",async()=>{
 await expect(messages("outlook","fixture","inbox",undefined,"Alice",25,"oldest")).rejects.toMatchObject({code:"outlook_search_oldest_sort_unavailable"});expect(request).not.toHaveBeenCalled();
});
it("forwards Gmail original attachment bytes alongside new files",async()=>{
 request.mockResolvedValueOnce(response({id:"source",payload:{headers:[],parts:[{filename:"original.txt",mimeType:"text/plain",body:{attachmentId:"file",size:3}}]}})).mockResolvedValueOnce(response({data:Buffer.from("old").toString("base64url")})).mockResolvedValueOnce(response({id:"sent"}));
 await writeMail("gmail","fixture","sender@example.test",mailSchema.parse({to:["recipient@example.test"],subject:"Fwd: original",text:"Original text",mode:"forward",replyId:"source",attachments:[{name:"new.txt",type:"text/plain",data:Buffer.from("new").toString("base64")}]}),false);
 const body=JSON.parse(request.mock.calls[2][1].body);const raw=Buffer.from(body.raw,"base64url").toString();expect(raw).toContain(Buffer.from("old").toString("base64"));expect(raw).toContain(Buffer.from("new").toString("base64"));expect(raw).not.toContain("In-Reply-To:");
});
it("uses Outlook createForward and keeps its original attachments",async()=>{
 request.mockResolvedValueOnce(response({value:[{id:"original",size:3}]})).mockResolvedValueOnce(response({id:"forward-draft"})).mockResolvedValueOnce(response({})).mockResolvedValueOnce(response({}));
 await writeMail("outlook","fixture","sender@example.test",mailSchema.parse({to:["recipient@example.test"],subject:"Fwd: original",text:"Quoted original",mode:"forward",replyId:"source"}),false);
 expect(request.mock.calls[1][0]).toContain("/messages/source/createForward");expect(request.mock.calls.some(c=>c[1]?.method==="DELETE")).toBe(false);expect(request.mock.calls.at(-1)?.[0]).toContain("/forward-draft/send");
});
it("rejects oversized original attachments before downloads or provider writes",async()=>{
 request.mockResolvedValueOnce(response({id:"source",payload:{headers:[],parts:[{filename:"large.bin",mimeType:"application/octet-stream",body:{attachmentId:"file",size:2000001}}]}}));
 await expect(writeMail("gmail","fixture","sender@example.test",mailSchema.parse({to:["recipient@example.test"],subject:"Fwd",text:"",mode:"forward",replyId:"source"}),false)).rejects.toMatchObject({code:"forward_attachments_exceed_limit"});expect(request).toHaveBeenCalledTimes(1);
});
it("requires a forward source instead of silently creating new mail",async()=>{
 await expect(writeMail("outlook","fixture","sender@example.test",mailSchema.parse({to:["recipient@example.test"],subject:"Fwd",text:"",mode:"forward"}),false)).rejects.toMatchObject({code:"forward_source_required"});expect(request).not.toHaveBeenCalled();
});
it("preserves Outlook forward-draft original files and does not duplicate an unchanged added file",async()=>{
 request.mockResolvedValueOnce(response({isDraft:true})).mockResolvedValueOnce(response({value:[{id:"original",name:"new.txt",contentType:"text/plain",contentBytes:"bmV3",size:3}]})).mockResolvedValueOnce(response({}));
 await writeMail("outlook","fixture","sender@example.test",mailSchema.parse({to:[],subject:"Fwd",text:"",mode:"forward",replyId:"source",draftId:"draft",attachments:[{name:"new.txt",type:"text/plain",data:"bmV3"}]}),true);
 expect(request).toHaveBeenCalledTimes(3);expect(request.mock.calls.some(c=>c[1]?.method==="DELETE")).toBe(false);
});
it("keeps name/email/subject provider search and its pagination query intact",async()=>{
 request.mockResolvedValueOnce(response({value:[]}));await messages("outlook","fixture","inbox",undefined,"Alice alice@example.test contract",25,"newest");expect(new URL(request.mock.calls[0][0]).searchParams.get("$search")).toBe(JSON.stringify("Alice alice@example.test contract"));
});
it("preserves inline Gmail attachment bytes without provider filename",async()=>{
 request.mockResolvedValueOnce(response({id:"source",payload:{headers:[],parts:[{partId:"1",mimeType:"image/png",headers:[{name:"Content-Disposition",value:"attachment"}],body:{data:"aGk",size:2}}]}})).mockResolvedValueOnce(response({id:"source",payload:{parts:[{partId:"1",body:{data:"aGk"}}]}})).mockResolvedValueOnce(response({id:"sent"}));
 await writeMail("gmail","fixture","sender@example.test",mailSchema.parse({to:["recipient@example.test"],subject:"Fwd",text:"",mode:"forward",replyId:"source"}),false);
 expect(Buffer.from(JSON.parse(request.mock.calls[2][1].body).raw,"base64url").toString()).toContain("aGk=");
});
it("orders urgent-only Outlook mail globally with a supported filter and ascending date",async()=>{
 request.mockResolvedValueOnce(response({value:[]}));await messages("outlook","fixture","inbox",undefined,"importance:high",25,"oldest");const params=new URL(request.mock.calls[0][0]).searchParams;expect(params.get("$filter")).toBe("receivedDateTime ge 1900-01-01T00:00:00Z and importance eq 'high'");expect(params.get("$orderby")).toBe("receivedDateTime asc");expect(params.has("$search")).toBe(false);
});
it("expires Gmail oldest snapshots without fetching mailbox data on a stale cursor",async()=>{
 request.mockResolvedValueOnce(response({messages:[{id:"new"},{id:"old"}]})).mockResolvedValueOnce(response({id:"old",internalDate:"1",payload:{headers:[]}}));
 const first=await messages("gmail","fixture-expiration","INBOX",undefined,undefined,1,"oldest");const clock=vi.spyOn(Date,"now").mockReturnValue(Date.now()+300001);
 try {await expect(messages("gmail","fixture-expiration","INBOX",first.next,undefined,1,"oldest")).rejects.toMatchObject({code:"mail_snapshot_expired_or_invalid"});expect(request).toHaveBeenCalledTimes(2);}finally{clock.mockRestore();}
});
