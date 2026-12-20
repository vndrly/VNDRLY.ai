import { NativeModules } from "react-native";
import { router } from "expo-router";
import { apiFetchRaw } from "@/lib/api";
import { isGateReleasePath } from "@/lib/gate-release";
import { vendorRecordDestination } from "./vendor-record-destination";
import { vendorLinkedPage } from "./vendor-linked-page";

const memory = new Map<string, string>();

export function openIosAdminRoute(route: string) {
  const linked = vendorLinkedPage(route);
  if (linked) {
    router.push({ pathname: "/vendor-linked-page", params: { href: linked } } as never);
    return;
  }
  if (route === "/vwin/back") {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/site-security" as never);
    return;
  }
  const destination = vendorRecordDestination(route);
  if (destination.startsWith("/") && isGateReleasePath(destination))
    router.push(destination as never);
}

function operationId() {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.randomUUID) return cryptoObj.randomUUID();
  return `ios-${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

function installIosAdminHost() {
  if (NativeModules.VWinAdminHost) return;
  const host = {
    async getBootstrap() {
      return "{}";
    },
    async request(
      method: string,
      path: string,
      bodyJson: string,
      _contextKey: string,
      headersJson: string,
    ) {
      let extra: Record<string, string> = {};
      try {
        extra = headersJson ? JSON.parse(headersJson) : {};
      } catch {
        extra = {};
      }
      const init: RequestInit = { method, headers: extra };
      if (bodyJson && method !== "GET" && method !== "HEAD") init.body = bodyJson;
      try {
        const res = await apiFetchRaw(path, init);
        const text = await res.text();
        let body: unknown = null;
        if (text) {
          try {
            body = JSON.parse(text);
          } catch {
            body = { message: text };
          }
        }
        return JSON.stringify({ status: res.status, body });
      } catch (error) {
        const failed = error as { status?: number; data?: unknown; message?: string };
        return JSON.stringify({
          status: typeof failed.status === "number" ? failed.status : 500,
          body: failed.data ?? { message: failed.message || "Request failed" },
        });
      }
    },
    async pickFile() {
      return "";
    },
    async releaseSelection() {},
    async upload() {
      return JSON.stringify({ status: 501, body: { message: "Upload is not available on this page." } });
    },
    async saveFile() {
      return false;
    },
    async download() {
      return false;
    },
    async downloadRequest() {
      return false;
    },
    async openExternal() {},
    async getCurrentLocation() {
      return "{}";
    },
    async cropImage() {
      return "{}";
    },
    async readFile() {
      return "";
    },
    async printDocument() {
      return false;
    },
    async resolveImage(url: string) {
      return url;
    },
    async playCamera() {
      return false;
    },
    async createOperationId() {
      return operationId();
    },
    async getSecureValue(key: string) {
      return memory.get(key) ?? null;
    },
    async setSecureValue(key: string, value: string) {
      memory.set(key, value);
    },
    async removeSecureValue(key: string) {
      memory.delete(key);
    },
    async close() {},
    async navigate(route: string) {
      openIosAdminRoute(route);
    },
    addListener() {},
    removeListeners() {},
  };
  try {
    NativeModules.VWinAdminHost = host;
  } catch {
    Object.defineProperty(NativeModules, "VWinAdminHost", {
      value: host,
      configurable: true,
    });
  }
}

installIosAdminHost();
