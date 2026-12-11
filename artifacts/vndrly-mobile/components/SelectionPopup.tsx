import React from "react";
import { View } from "react-native";
import DismissibleModal from "./DismissibleModal";
import { useColors } from "@/hooks/useColors";

/** Gate Site/shift presentation: a compact centered list with viewport exits. */
export default function SelectionPopup({ visible, onClose, children, label }: {
  visible: boolean; onClose: () => void; children: React.ReactNode; label: string;
}) {
  const colors = useColors();
  if (!visible) return null;
  return <DismissibleModal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <View style={{ flex: 1, backgroundColor: "#0008", padding: 24, justifyContent: "center", alignItems: "center" }}>
      <View role="dialog" aria-label={label} accessibilityViewIsModal style={{ width: 375, maxWidth: "100%", maxHeight: "70%", borderRadius: 12, backgroundColor: colors.card, padding: 12 }}>
        {children}
      </View>
    </View>
  </DismissibleModal>;
}
