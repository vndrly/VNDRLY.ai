import { expect, it, vi } from "vitest";
import { fieldTicketFingerprint, readFieldTicketCreate, FieldTicketOperationConflict } from "./field-ticket-create-receipt";
const actor = {userId:1,vendorId:2,role:"field_employee"};
it("fingerprints exact inputs independently of object key ordering", () => {
  expect(fieldTicketFingerprint(actor,{site:3,service:4})).toBe(fieldTicketFingerprint(actor,{service:4,site:3}));
  expect(fieldTicketFingerprint(actor,{site:3,service:4})).not.toBe(fieldTicketFingerprint(actor,{site:3,service:5}));
});
it("returns the existing receipt and rejects another request or company", async () => {
  const tx = {execute:vi.fn().mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows:[{user_id:1,vendor_id:2,tool_input:{fingerprint:"same"},tool_output:{id:7}}]})};
  expect(await readFieldTicketCreate(tx as never,actor,"operation","same")).toEqual({id:7});
  for (const prior of [{user_id:1,vendor_id:9,tool_input:{fingerprint:"same"}},{user_id:1,vendor_id:2,tool_input:{fingerprint:"different"}}]) {
    const other = {execute:vi.fn().mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows:[prior]})};
    await expect(readFieldTicketCreate(other as never,actor,"operation","same")).rejects.toBeInstanceOf(FieldTicketOperationConflict);
  }
});
