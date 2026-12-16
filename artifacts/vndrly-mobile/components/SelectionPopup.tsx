import React, { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ModalPressable as Pressable } from "./ModalDraft";
import DismissibleModal from "./DismissibleModal";
import { useColors } from "@/hooks/useColors";

/** Gate Site/shift presentation: a compact centered list with viewport exits. */
export type SelectionAnchor = {
  x: number;
  y: number;
  width: number;
  height: number;
};
export default function SelectionPopup({
  visible,
  onClose,
  children,
  label,
  anchor,
}: {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  label: string;
  anchor?: SelectionAnchor | null;
}) {
  const colors = useColors();
  const { width, height } = useWindowDimensions(),
    insets = useSafeAreaInsets();
  const [contentHeight, setContentHeight] = useState(0);
  if (!visible) return null;
  if (anchor) {
    const panelWidth = Math.min(anchor.width, width - 16);
    const below = anchor.y - insets.top + anchor.height + 4;
    const bottom = height - insets.top - insets.bottom;
    const maxHeight = Math.min(bottom * 0.6, 384);
    const panelHeight = Math.min(contentHeight, maxHeight);
    const top =
      below + panelHeight <= bottom
        ? below
        : Math.max(0, anchor.y - insets.top - panelHeight - 4);
    return (
      <DismissibleModal
        visible
        transparent
        transparentSurface
        contentHasCloseControl
        onRequestClose={onClose}
      >
        <View style={{ flex: 1 }}>
          <Pressable
            accessibilityLabel={`Dismiss ${label}`}
            onPress={onClose}
            style={{ position: "absolute", inset: 0 }}
          />
          <View
            role="dialog"
            accessibilityLabel={label}
            accessibilityViewIsModal
            onLayout={(event) =>
              setContentHeight(event.nativeEvent.layout.height)
            }
            style={{
              position: "absolute",
              left: Math.max(8, Math.min(anchor.x, width - panelWidth - 8)),
              top,
              width: panelWidth,
              maxHeight,
              borderWidth: 1,
              borderColor: colors.primary,
              borderRadius: 8,
              backgroundColor: "#303034",
              padding: 4,
              overflow: "hidden",
            }}
          >
            {children}
          </View>
        </View>
      </DismissibleModal>
    );
  }
  return (
    <DismissibleModal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: "#0008",
          padding: 24,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <View
          role="dialog"
          aria-label={label}
          accessibilityViewIsModal
          style={{
            width: 375,
            maxWidth: "100%",
            maxHeight: "70%",
            borderRadius: 12,
            backgroundColor: colors.card,
            padding: 12,
          }}
        >
          {children}
        </View>
      </View>
    </DismissibleModal>
  );
}
