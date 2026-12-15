import type { CreateFieldTicketBody } from "@workspace/api-client-react";

/** A pending request keeps its original GPS/input and operation identity until acknowledged. */
export async function createFieldTicketRecoverably(account: string, input: CreateFieldTicketBody): Promise<{id:number}> {
  const key = `vndrly.field-create.${account}.${input.siteLocationId}.${input.workTypeId}`;
  const raw = localStorage.getItem(key);
  const saved = raw ? JSON.parse(raw) as {operationId:string;body:string} : {operationId:crypto.randomUUID(),body:JSON.stringify(input)};
  if(raw) {
    const read=await fetch(`${import.meta.env.BASE_URL.replace(/\/$/,"")}/api/field/ticket-operations/${encodeURIComponent(saved.operationId)}`,{credentials:"include"});
    if(read.ok) {
      const receipt=await read.json();
      if(!Number.isInteger(receipt.ticketId)||receipt.ticketId<=0)throw new Error("Invalid job receipt");
      localStorage.removeItem(key);return {id:receipt.ticketId};
    }
    if(read.status!==404)throw new Error("Unable to verify the previous job request");
  }
  if (!raw) localStorage.setItem(key,JSON.stringify(saved));
  const response = await fetch(`${import.meta.env.BASE_URL.replace(/\/$/,"")}/api/field/tickets`,{
    method:"POST",credentials:"include",headers:{"Content-Type":"application/json","X-Field-Operation-Id":saved.operationId},body:saved.body,
  });
  const body = await response.json();
  if (!response.ok) throw Object.assign(new Error(body.message ?? "Unable to create job"),{data:body,status:response.status});
  if (!Number.isInteger(body.id) || body.id <= 0) throw new Error("Job receipt is invalid");
  localStorage.removeItem(key);
  return body;
}
