import React, { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import ConnectedWorkspace from "./ConnectedWorkspace";
import { useAccounts, useConnectorScope, type Selection } from "./connector-client";

export default function CommunicationsEmailPanel({ accountId }: { accountId?: string }) {
  const scope = useConnectorScope();
  return <EmailPanel key={`${scope}:${accountId ?? ""}`} accountId={accountId} />;
}

function EmailPanel({ accountId }: { accountId?: string }) {
  const { height } = useWindowDimensions();
  const accounts = useAccounts();
  const [selection, setSelection] = useState<Selection | null>();
  const selectedAccount = accounts.data?.accounts?.find(account => account.id === accountId && (account.provider === "gmail" || account.provider === "outlook"));
  const initialSelection: Selection | null = selectedAccount ? { account: selectedAccount, kind: "email" } : null;
  const selected = selection === undefined ? initialSelection : selection;
  return <View testID="communications-email-panel" style={selected ? { height: Math.max(420, height - 235) } : undefined}>
    <ConnectedWorkspace selection={selected} onSelect={setSelection} onBack={() => setSelection(null)}
      emptyMailLabel="No connected email accounts." />
  </View>;
}
