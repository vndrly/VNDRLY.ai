import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export type PendingStaffSave = { body: string; draft: string; actor: string };
// Match the existing auth storage convention: device Keychain, browser storage
// for the Expo web preview. Persist before dispatch; never store a credential.
export async function readPendingStaffSave(key: string): Promise<PendingStaffSave | null> {
  const raw = Platform.OS === "web" ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
  return raw ? JSON.parse(raw) as PendingStaffSave : null;
}
export async function writePendingStaffSave(key: string, value: PendingStaffSave): Promise<void> {
  const raw = JSON.stringify(value);
  if (Platform.OS === "web") localStorage.setItem(key, raw);
  else await SecureStore.setItemAsync(key, raw, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}
export async function clearPendingStaffSave(key: string): Promise<void> {
  if (Platform.OS === "web") localStorage.removeItem(key);
  else await SecureStore.deleteItemAsync(key);
}
