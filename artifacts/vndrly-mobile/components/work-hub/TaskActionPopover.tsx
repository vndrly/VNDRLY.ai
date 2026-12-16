import React, { useState } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { SvgXml } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import halftone from "@/assets/images/shift-modal-halftone.json";
import DismissibleModal from "@/components/DismissibleModal";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useColors } from "@/hooks/useColors";

export type TaskActionAnchor = {
  x: number;
  y: number;
  width: number;
  height: number;
};
/** Native placement of the task assignment/resolution end-aligned web popover. */
export default function TaskActionPopover({
  anchor,
  label,
  busy,
  onClose,
  children,
  resolution = false,
  assignmentWidth = 288,
  alignStart = false,
  padding = 16,
  plain = false,edgeInset=0,maxHeightRatio=1,preferAbove=false,
}: {
  anchor: TaskActionAnchor | null;
  label: string;
  busy: boolean;
  onClose: () => void;
  children: React.ReactNode;
  resolution?: boolean;
  assignmentWidth?: number;
  alignStart?: boolean;
  padding?: number;
  plain?: boolean;edgeInset?:number;maxHeightRatio?:number;preferAbove?:boolean;
}) {
  const { width, height } = useWindowDimensions(),
    insets = useSafeAreaInsets(),
    { primary } = useColors(),
    [contentHeight, setContentHeight] = useState(0);
  const availableHeight = height - insets.top - insets.bottom;
  const panelWidth = Math.min(
      resolution ? (width <= 600 ? 252 : 236.203125) : assignmentWidth,
      width-edgeInset*2,
    ),
    left = anchor
      ? Math.max(
          edgeInset,
          Math.min(
            width - panelWidth-edgeInset,
            alignStart ? anchor.x : anchor.x + anchor.width - panelWidth,
          ),
        )
      : 0;
  const below = anchor ? anchor.y - insets.top + anchor.height + 4 : 0;
  const top =
    !preferAbove&&below + contentHeight <= availableHeight
      ? below
      : Math.max(0, (anchor?.y ?? insets.top) - insets.top - contentHeight - 4);
  return (
    <DismissibleModal
      visible={!!anchor}
      transparent
      transparentSurface
      contentHasCloseControl
      dismissDisabled={busy}
      onRequestClose={onClose}
    >
      <View style={{ flex: 1 }}>
        <Pressable
          accessibilityLabel="Dismiss task popover"
          disabled={busy}
          onPress={onClose}
          style={{ position: "absolute", inset: 0 }}
        />
        <View
          role="dialog"
          accessibilityLabel={label}
          onLayout={(event) =>
            setContentHeight(event.nativeEvent.layout.height)
          }
          style={{
            position: "absolute",
            left,
            top,
            width: panelWidth,
            maxHeight: availableHeight*maxHeightRatio,
            borderWidth: 2,
            borderColor: primary,
            borderRadius: plain?14:12,
            backgroundColor: "#242426",
            padding,
            overflow: "hidden",
          }}
        >
          {!plain&&<SvgXml
            pointerEvents="none"
            xml={halftone.replace('fill="white"', `fill="${primary}"`)}
            width="100%"
            height={350}
            style={{ position: "absolute", top: 0, left: 0, opacity: 0.13 }}
          />}
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: resolution ? 10 : 0 }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </DismissibleModal>
  );
}
