import React, { useEffect, useState } from "react";
import {
  Linking,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { SvgXml } from "react-native-svg";
import halftone from "@/assets/images/shift-modal-halftone.json";
import { Icon } from "../../../vwin-admin-native/src/shared/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useBrand } from "@/hooks/use-brand";
import DismissibleModal from "@/components/DismissibleModal";
import SphereBackButton from "@/components/SphereBackButton";
import Button from "../work-hub/WorkHubMiniCardButton";
import ProviderLogo from "../work-hub/ProviderLogo";
import { request, useAccounts } from "../work-hub/connector-client";

/** Native conversion of the current web email-connection-wizard flow. */
export default function ProfileChatConnections() {
  const { height } = useWindowDimensions();
  const brand = useBrand(),
    accounts = useAccounts(),
    cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState<"teams" | "slack">();
  const [attempt, setAttempt] = useState<{ id: string; url: string }>();
  const [waiting, setWaiting] = useState(false),
    [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false),
    [error, setError] = useState("");
  function reset() {
    setProvider(undefined);
    setAttempt(undefined);
    setWaiting(false);
    setBusy(false);
    setConnected(false);
    setError("");
  }
  function close() {
    setOpen(false);
    reset();
  }
  useEffect(() => {
    if (!open || !waiting || !attempt) return;
    const controller = new AbortController();
    let checking = false;
    async function check() {
      if (checking) return;
      checking = true;
      try {
        const result = await request(
          `/attempts/${attempt!.id}`,
          undefined,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (result.status === "connected") {
          setConnected(true);
          setWaiting(false);
          void cache.invalidateQueries({ queryKey: ["comms-accounts"] });
          void cache.invalidateQueries({ queryKey: ["personal-calendar"] });
        } else if (result.status === "failed") {
          setError(
            result.error?.replaceAll("_", " ") ||
              "Connection failed. Please try again.",
          );
          setWaiting(false);
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          setError((e as Error).message);
          setWaiting(false);
        }
      } finally {
        checking = false;
      }
    }
    void check();
    const timer = setInterval(() => void check(), 2000);
    const timeout = setTimeout(() => {
      setWaiting(false);
      setError("Sign-in timed out. Please try again.");
    }, 600000);
    return () => {
      controller.abort();
      clearInterval(timer);
      clearTimeout(timeout);
    };
  }, [open, waiting, attempt, cache]);
  async function connect(selected: "teams" | "slack") {
    setProvider(selected);
    setBusy(true);
    setError("");
    try {
      const result = await request(`/${selected}/connect`, {});
      const url = new URL(result.authorizationUrl);
      if (
        url.protocol !== "https:" ||
        url.hostname !==
          (selected === "teams" ? "login.microsoftonline.com" : "slack.com")
      )
        throw new Error("Invalid authorization address.");
      setAttempt({ id: result.id, url: url.href });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const text = {
    color: "#ececec",
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
  };
  return (
    <>
      <SphereBackButton
        size={33}
        accessibilityLabel="Connect Teams and Slack"
        onPress={() => {
          reset();
          setOpen(true);
        }}
        overlay={<Icon name="message-square" size={16.5} color="#fff" />}
      />
      <DismissibleModal
        transparentSurface
        visible={open}
        transparent
        onRequestClose={close}
        dismissLabel="close"
        contentHasCloseControl
      >
        <View
          style={{
            flex: 1,
            justifyContent: "center",
            padding: 16,
            backgroundColor: "#000b",
          }}
        >
          <View
            style={{
              maxWidth: 600,
              width: "100%",
              alignSelf: "center",
              maxHeight: height - 24,
              padding: 0,
              gap: 0,
              borderWidth: 2,
              borderColor: brand.primary,
              borderRadius: 12,
              overflow: "hidden",
              backgroundColor: "#242426",
            }}
          >
            <SvgXml
              pointerEvents="none"
              xml={halftone.replace('fill="white"', `fill="${brand.primary}"`)}
              width="100%"
              height={350}
              style={{ position: "absolute", top: 0, left: 0, opacity: 0.13 }}
            />
            <View
              style={{
                padding: 16,
                borderBottomWidth: 1,
                borderBottomColor: "#ffffff20",
              }}
            >
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <Icon
                  name="message-square"
                  size={20}
                  color={brand.primary}
                />
                <Text
                  accessibilityRole="header"
                  style={{
                    color: "#ececec",
                    fontFamily: "Inter_700Bold",
                    fontSize: 17,
                    lineHeight: 22,
                  }}
                >
                  {connected ? "Account connected" : "Connect Teams and Slack"}
                </Text>
              </View>
              <Text
                style={[text, { fontSize: 12, lineHeight: 18, marginTop: 8 }]}
              >
                {connected
                  ? "Your Teams or Slack account is ready to use in Work Hub."
                  : "Choose Teams or Slack, then sign in securely."}
              </Text>
            </View>
            <ScrollView
              style={{ minHeight: 0 }}
              contentContainerStyle={{ padding: 16, gap: 12 }}
            >
              {!provider && (
                <>
                  <View
                    style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}
                  >
                    {(["teams", "slack"] as const).map((p) => (
                      <Button
                        key={p}
                        disabled={
                          accounts.isPending ||
                          accounts.isError ||
                          accounts.data?.configured[p] === false
                        }
                        accessibilityLabel={
                          p === "teams" ? "Microsoft Teams" : "Slack"
                        }
                        onPress={() => void connect(p)}
                      >
                        <ProviderLogo provider={p} />
                        <Text style={[text, { fontSize: 12 }]}>
                          {p === "teams" ? "Microsoft Teams" : "Slack"}
                        </Text>
                      </Button>
                    ))}
                  </View>
                  <Text style={text}>
                    Shows the accounts already signed in. Add another account
                    any time.
                  </Text>
                  {accounts.data &&
                    (["teams", "slack"] as const)
                      .filter((p) => accounts.data.configured[p] === false)
                      .map((p) => (
                        <Text key={p} style={text}>
                          {p === "teams" ? "Teams" : "Slack"} connection is not
                          configured yet.
                        </Text>
                      ))}
                  {accounts.data?.accounts
                    .filter((a) => ["teams", "slack"].includes(a.provider))
                    .map((a) => (
                      <View key={a.id} style={{ flexDirection: "row", gap: 8 }}>
                        <ProviderLogo provider={a.provider} />
                        <Text style={text}>
                          {a.label} ·{" "}
                          {a.status === "connected"
                            ? "Connected"
                            : "Reconnect required"}
                        </Text>
                      </View>
                    ))}
                </>
              )}
              {busy && (
                <Text
                  accessibilityRole="text"
                  accessibilityLiveRegion="polite"
                  style={text}
                >
                  Preparing secure sign-in…
                </Text>
              )}
              {attempt && !connected && (
                <>
                  <Button
                    onPress={() => {
                      setError("");
                      setWaiting(true);
                      void Linking.openURL(attempt.url).catch((e) => {
                        setWaiting(false);
                        setError(String(e));
                      });
                    }}
                  >
                    <ProviderLogo provider={provider!} />
                    Continue to {provider === "teams" ? "Microsoft" : "Slack"}
                  </Button>
                  <Text accessibilityLiveRegion="polite" style={text}>
                    {waiting
                      ? "Finish sign-in in the provider window. This updates automatically."
                      : "Your provider will ask you to approve access."}
                  </Text>
                </>
              )}
              {(error || accounts.error) && (
                <Text accessibilityRole="alert" style={text}>
                  {error || accounts.error?.message}
                </Text>
              )}
              {connected && (
                <Text accessibilityLiveRegion="polite" style={text}>
                  {provider === "teams" ? "Teams" : "Slack"} connected
                  successfully.
                </Text>
              )}
            </ScrollView>
            <View
              style={{
                paddingVertical: 12,
                paddingHorizontal: 16,
                borderTopWidth: 1,
                borderTopColor: "#ffffff26",
                flexDirection: "row",
                justifyContent: "flex-end",
                flexWrap: "wrap",
                gap: 8,
              }}
            >
              {provider && (
                <Button disabled={busy} onPress={reset}>
                  {connected
                    ? "Connect another account"
                    : "Choose another provider"}
                </Button>
              )}
              <Button onPress={close}>Close</Button>
            </View>
          </View>
        </View>
      </DismissibleModal>
    </>
  );
}
