import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export type PendingGateCheckIn = { fingerprint: string; visitId?: number; flags: string[] };
// Same storage policy as staff-save-pending: device-only Keychain on native,
// browser storage for Expo preview; no credentials are persisted.
export async function readPendingGateCheckIn(key: string): Promise<PendingGateCheckIn | null> {
  const raw = Platform.OS === "web" ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
  if (!raw) return null;
  const value = JSON.parse(raw) as PendingGateCheckIn;
  if (typeof value.fingerprint !== "string" || !Array.isArray(value.flags) || value.flags.some(flag => typeof flag !== "string")
    || (value.visitId !== undefined && (!Number.isSafeInteger(value.visitId) || value.visitId <= 0)))
    throw new Error("The retained check-in receipt is invalid. Inspect the original Gate record.");
  return value;
}
export async function writePendingGateCheckIn(key: string, value: PendingGateCheckIn): Promise<void> {
  const raw = JSON.stringify(value);
  if (Platform.OS === "web") localStorage.setItem(key, raw);
  else await SecureStore.setItemAsync(key, raw, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}
export async function clearPendingGateCheckIn(key: string): Promise<void> {
  if (Platform.OS === "web") localStorage.removeItem(key);
  else await SecureStore.deleteItemAsync(key);
}
