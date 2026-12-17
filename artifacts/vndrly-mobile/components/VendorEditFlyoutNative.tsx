import React from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Feather } from "@expo/vector-icons";
import { SvgXml } from "react-native-svg";
import halftone from "@/assets/images/shift-modal-halftone.json";
import { useBrand } from "@/hooks/use-brand";
import { useColors } from "@/hooks/useColors";
import AuthedImage from "./AuthedImage";
import ProfileMiniCardButton from "./ProfileMiniCardButton";
import DismissibleModal from "./DismissibleModal";
import { ModalPressable as Pressable } from "./ModalDraft";

/** Native conversion of the existing VendorEditFlyout used by crew forms. */
export default function VendorEditFlyoutNative({
  visible,
  title,
  description,
  busy = false,
  draftValue,
  onClose,
  children,
  showDefaultFooter = false,calendar=false,fullscreen=false,
}: {
  visible: boolean;
  title: string;
  description?: string;
  busy?: boolean;
  draftValue?: unknown;
  onClose: () => void;
  children: React.ReactNode;
  showDefaultFooter?: boolean;calendar?:boolean;fullscreen?:boolean;
}) {
  const brand = useBrand(),
    { primary } = useColors(),
    { height } = useWindowDimensions();
  return (
    <DismissibleModal
      visible={visible}
      transparent
      transparentSurface
      contentHasCloseControl
      dismissDisabled={busy}
      draftValue={draftValue}
      onRequestClose={onClose}
    >
      <View
        style={{
          flex: 1,
          padding: 12,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#000b",
        }}
      >
        <View
          testID="vendor-native-flyout"
          style={{
            width: "100%",
            maxWidth: fullscreen ? undefined : 640,
            maxHeight: height - 32,
            padding:calendar?12:16,
            gap:calendar?8:12,
            borderWidth: 2,
            borderColor: primary,
            borderRadius: 12,
            backgroundColor: "#242426",
            overflow: "hidden",
          }}
        >
          <SvgXml
            pointerEvents="none"
            xml={halftone.replace('fill="white"', `fill="${primary}"`)}
            width="100%"
            height={350}
            style={{ position: "absolute", top: 0, left: 0, opacity: 0.13 }}
          />
          <View
            style={{
              minHeight: 44,
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              flexShrink: 0,
            }}
          >
            {!!(brand.logoSquareUrl || brand.logoUrl) && (
              <AuthedImage
                uri={brand.logoSquareUrl || brand.logoUrl}
                accessibilityLabel={`${brand.name} logo`}
                style={{ width: 44, height: 44 }}
                resizeMode="contain"
              />
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                accessibilityRole="header"
                style={{
                  fontFamily: "Inter_700Bold",
                  fontWeight: "700",
                  fontSize: 17,
                  lineHeight: 22,
                  color: "#ececec",
                }}
              >
                {title}
              </Text>
              {!!description && (
                <Text
                  style={{
                    marginTop: 4,
                    fontFamily: "Inter_400Regular",
                    fontSize: 13,
                    lineHeight: 15.6,
                    color: "#b3b3b3",
                  }}
                >
                  {description}
                </Text>
              )}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Close ${title.toLowerCase()}`}
              disabled={busy}
              onPress={onClose}
              style={{
                position: "absolute",
                right: -10,
                top: -10,
                width: 44,
                height: 44,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Feather name="x" size={18} color="#ececec" />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{ minHeight: 0, flexShrink: 1, flexGrow: 0 }}
            contentContainerStyle={{ paddingVertical:calendar?0:2, paddingHorizontal:calendar?0:4 }}
          >
            {children}
          </ScrollView>
          {showDefaultFooter && (
            <View
              style={{
                paddingTop: 8,
                borderTopWidth: 1,
                borderTopColor: "#ffffff26",
                flexDirection: "row",
                justifyContent: "flex-end",
              }}
            >
              <ProfileMiniCardButton
                style={{ marginTop: 0, paddingHorizontal: 14, minWidth: 88 }}
                borderColor={primary}
                disabled={busy}
                onPress={onClose}
              >
                Cancel
              </ProfileMiniCardButton>
            </View>
          )}
        </View>
      </View>
    </DismissibleModal>
  );
}
