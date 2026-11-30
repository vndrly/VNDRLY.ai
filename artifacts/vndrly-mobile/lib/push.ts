import * as SecureStore from "expo-secure-store";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AppState, Platform } from "react-native";

import { apiFetch } from "./api";
import { handleForegroundNotificationSound, PUSH_NOTIFICATION_SOUND, startIncomingCallRing } from "./notificationSounds";
import { applyPushBadgeFromPayload } from "./notificationBadge";
import { isExpoGo } from "./runtime";
import { isWorkHubMessagePush } from "./work-hub-message-sound";
import { handleWorkHubMessageSound } from "./work-hub-message-sound-native";
import { notificationCategoryDefinitions } from "./notification-actions";
import { getDeviceId } from "./deviceId";
import { captureAuthScope, isAuthScopeCurrent } from "./auth";

export async function registerNotificationActions(): Promise<void> {
  if (isExpoGo || Platform.OS === "web") return;
  for (const category of notificationCategoryDefinitions) {
    await Notifications.setNotificationCategoryAsync(category.identifier, category.actions);
  }
}
// expo-notifications in SDK 54 dropped remote push support inside
// Expo Go. setNotificationHandler still works for local notifications
// on iOS Expo Go but on Android Expo Go it throws at module load,
// killing the JS bridge before AuthGate can render. Wrap in try/catch
// and additionally skip remote-push surfaces under Expo Go entirely.
try {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      // iOS presents call sounds through the system in both app states so
      // foreground calls honor Silent mode too.
      const isForeground = AppState.currentState === "active";
      const data = notification.request.content.data as Record<string, unknown> | undefined;
      const useSystemCallSound = Platform.OS === "ios" && data?.type === "work_hub_call";
      if (typeof data?.nativeRequestId === "string" && Object.keys(data).every(key => key === "nativeRequestId")) return { shouldShowAlert:false,shouldPlaySound:false,shouldSetBadge:false,shouldShowBanner:false,shouldShowList:false };
      if (isForeground && useSystemCallSound) startIncomingCallRing();
      if (isForeground && !useSystemCallSound) {
        if (isWorkHubMessagePush(data)) void handleWorkHubMessageSound(data);
        else handleForegroundNotificationSound();
      }
      void applyPushBadgeFromPayload(data);
      return {
        shouldShowAlert: true,
        shouldPlaySound: !isForeground || useSystemCallSound,
        shouldSetBadge: true,
        shouldShowBanner: true,
        shouldShowList: true,
      };
    },
  });
} catch {
  // ignore — host (Expo Go on SDK 54+) doesn't support the handler
}

export { PUSH_NOTIFICATION_SOUND };

const LAST_PUSH_TOKEN_KEY = "vndrly_last_push_token";
/** Rebind only an already registered token. Never asks for notification permission. */
export async function rebindRegisteredPushToken(): Promise<void> {
  const scope = captureAuthScope();
  const token = await SecureStore.getItemAsync(LAST_PUSH_TOKEN_KEY);
  if (!token || !isAuthScopeCurrent(scope) || Platform.OS === "web" || isExpoGo) return;
  const deviceId = await getDeviceId();
  if (!isAuthScopeCurrent(scope)) return;
  await apiFetch("/api/field/push-token", { method:"POST",body:JSON.stringify({token,platform:Platform.OS,deviceId}) }, scope);
}

export async function unregisterStoredPushToken(): Promise<void> {
  try {
    const token = await SecureStore.getItemAsync(LAST_PUSH_TOKEN_KEY);
    if (!token) return;
    await unregisterPushToken(token);
    await SecureStore.deleteItemAsync(LAST_PUSH_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export async function registerForPushNotifications(): Promise<string | null> {
  const scope = captureAuthScope();
  // Expo Go on SDK 54 cannot deliver remote push tokens. Calling
  // getExpoPushTokenAsync there throws a non-recoverable native error
  // on iOS that surfaces as a red screen. Skip cleanly.
  if (isExpoGo) return null;
  if (!Device.isDevice) return null;
  await registerNotificationActions().catch(() => undefined);

  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;
  if (existing !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== "granted") return null;

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "default",
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: PUSH_NOTIFICATION_SOUND,
    });
  }

  const projectId = Constants.expoConfig?.extra?.eas?.projectId;

  try {
    const tokenResult = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
    const token = tokenResult.data;
    if (!isAuthScopeCurrent(scope)) return null;
    await apiFetch("/api/field/push-token", {
      method: "POST",
      body: JSON.stringify({ token, platform: Platform.OS }),
    }, scope);
    await SecureStore.setItemAsync(LAST_PUSH_TOKEN_KEY, token);
    await rebindRegisteredPushToken().catch(() => undefined);
    return token;
  } catch (err) {
    console.warn("Push token registration failed", err);
    return null;
  }
}

export async function unregisterPushToken(token: string) {
  try {
    await apiFetch("/api/field/push-token", {
      method: "DELETE",
      body: JSON.stringify({ token }),
    });
  } catch {
    // ignore
  }
}
