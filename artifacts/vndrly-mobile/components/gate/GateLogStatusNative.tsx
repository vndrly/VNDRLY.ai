import React from "react";
import { Text, View } from "react-native";

export type GateLogStatus = { loading: boolean; messages: { text: string; tone: "error" | "muted" }[] };

export default function GateLogStatusNative({ status }: { status: GateLogStatus }) {
  if (!status.messages.length) return null;
  return <View style={{ gap: 8 }}>
    {status.messages.map((message, index) => <Text key={`${message.text}:${index}`} accessibilityRole={message.tone === "error" ? "alert" : undefined} style={{ color: message.tone === "error" ? "#f87171" : "#aaa", fontSize: message.text.startsWith("Sample") ? 12 : 14 }}>{message.text}</Text>)}
  </View>;
}
