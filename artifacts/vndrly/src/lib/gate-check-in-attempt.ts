type Attempt = { state: "pending" } | { state: "saved"; visitId: number };
export async function gateCheckInAttemptKey(fingerprint: string): Promise<string> {
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(fingerprint));
  return "vndrly:gate-check-in-attempt:"+Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
}
export function readGateCheckInAttempt(key: string): Attempt | null {
  const raw=localStorage.getItem(key);
  if(raw===null)return null;
  const value=JSON.parse(raw) as Attempt;
  if(value.state==="pending")return {state:"pending"};
  if(value.state==="saved"&&Number.isSafeInteger(value.visitId)&&value.visitId>0)return value;
  throw new Error("The earlier check-in receipt is unreadable. Inspect the original Gate record before retrying.");
}
export function startGateCheckInAttempt(key: string): void {
  if(readGateCheckInAttempt(key))throw new Error("The earlier check-in result needs review. No duplicate request was sent.");
  localStorage.setItem(key,JSON.stringify({state:"pending"}));
}
export function saveGateCheckInAttempt(key: string,visitId: number): void {
  localStorage.setItem(key,JSON.stringify({state:"saved",visitId}));
}
export function clearGateCheckInAttempt(key: string): void { localStorage.removeItem(key); }
