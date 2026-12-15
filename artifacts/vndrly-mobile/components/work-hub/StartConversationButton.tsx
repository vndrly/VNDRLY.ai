import React, { lazy, Suspense, useState } from "react";
import { ScrollView } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import DismissibleModal from "@/components/DismissibleModal";
import SphereBackButton from "@/components/SphereBackButton";
import WorkHubIcon from "./WorkHubIcon";
const NewConversation = lazy(() => import("./NewConversation"));

export default function StartConversationButton({ kind, onCreated }: { kind: "channel" | "chat"; onCreated: (id: string) => void }) {
  const { user, activeMembership } = useAuth(), cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const canCreate = kind === "chat" || user?.role === "admin" || activeMembership?.role === "admin" || ["office", "both"].includes(user?.vendorRole ?? "");
  if (!canCreate) return null;
  return <><SphereBackButton size={33} accessibilityLabel={kind === "channel" ? "Start channel" : "Start chat"} overlay={<WorkHubIcon name="plus" color="#fff" />} onPress={() => setOpen(true)} />
    <DismissibleModal visible={open} animationType="fade" transparent onRequestClose={() => setOpen(false)} dismissLabel="close">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16 }}><Suspense fallback={null}><NewConversation kind={kind} onCancel={() => setOpen(false)} onCreated={id => { setOpen(false); void cache.invalidateQueries({ queryKey: ["work-hub"] }); onCreated(id); }} /></Suspense></ScrollView>
    </DismissibleModal>
  </>;
}
