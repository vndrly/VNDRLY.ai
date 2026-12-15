import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { apiFetch } from "./api";
import { captureAuthScope, isAuthScopeCurrent, type StoredUser } from "./auth";
import { ticketPhotoAccount } from "./ticket-photo-association";

/** Persist exact create input before sending, so uncertain retries cannot create another job. */
export async function createFieldTicketRecoverably(user: StoredUser, input: Record<string,unknown>): Promise<{id:number}> {
  const scope = captureAuthScope();
  const key = `vndrly.field-create.${ticketPhotoAccount(user)}.${input.siteLocationId}.${input.workTypeId}.${input.fieldEmployeeId ?? "self"}`;
  const raw = Platform.OS === "web" ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
  const saved = raw ? JSON.parse(raw) as {operationId:string;body:string} : {operationId:Crypto.randomUUID(),body:JSON.stringify(input)};
  const clear=async()=>{if(Platform.OS==="web")localStorage.removeItem(key);else await SecureStore.deleteItemAsync(key);};
  if (!isAuthScopeCurrent(scope)) throw new Error("Request authorization changed");
  if(raw) {
    try {
      const receipt=await apiFetch<{ticketId:number}>(`/api/field/ticket-operations/${encodeURIComponent(saved.operationId)}`,{},scope);
      if(!Number.isInteger(receipt.ticketId)||receipt.ticketId<=0)throw new Error("Invalid job receipt");
      await clear();return {id:receipt.ticketId};
    } catch(error) {if((error as {status?:number}).status!==404)throw error;}
  }
  if (!raw) {
    if (Platform.OS === "web") localStorage.setItem(key,JSON.stringify(saved));
    else await SecureStore.setItemAsync(key,JSON.stringify(saved));
  }
  if (!isAuthScopeCurrent(scope)) throw new Error("Request authorization changed");
  const ticket = await apiFetch<{id:number}>("/api/field/tickets",{method:"POST",body:saved.body,headers:{"X-Field-Operation-Id":saved.operationId}},scope);
  if (!isAuthScopeCurrent(scope)) throw new Error("Request authorization changed");
  await clear();
  return ticket;
}
