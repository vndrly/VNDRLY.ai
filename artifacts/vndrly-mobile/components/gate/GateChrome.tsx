import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import { pageBack } from "@/lib/page-back";
import { gateStyle } from "./GateCard";
export { GateCard, gateStyle } from "./GateCard";
import React from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
  type TextInputProps,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import ScreenSafeArea from "@/components/ScreenSafeArea";
import BrandTitleRow from "@/components/BrandTitleRow";
import SphereBackButton from "@/components/SphereBackButton";
import { useColors } from "@/hooks/useColors";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { SCREEN_TOP_GAP } from "@/lib/screen-insets";
import { StandardDashboardCompactContext, gateDashboardRowTitle, useGateDashboardRow } from "./gate-dashboard-density";
export function useGateCopy() {
  const { i18n } = useTranslation();
  return (en: string, es: string) =>
    (i18n?.language ?? "en").startsWith("es") ? es : en;
}
export function GatePage({
  title,
  children,
  back = false,
  icon = "shield",
  standardTopSpacing = false,
  scrollRef,
  right,
}: {
  title: string;
  children: React.ReactNode;
  back?: boolean;
  icon?: React.ComponentProps<typeof Feather>["name"];
  standardTopSpacing?: boolean;
  scrollRef?:React.RefObject<ScrollView|null>;
  right?: React.ReactNode;
}) {
  const { primary } = useColors();
  const useStandardTopGap = standardTopSpacing && iosPageLayout;
  return (
    <ScreenSafeArea includeTopGap={!useStandardTopGap} style={useStandardTopGap ? { flex: 1 } : undefined}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[gateStyle.body, useStandardTopGap && { paddingTop: SCREEN_TOP_GAP }]}
        >
          {!useStandardTopGap && <BrandTitleRow subtitle="VNDRLY Gate" logoTestId="gate-page-brand" />}
          <View style={[gateStyle.heading, { gap: 10 }]}>
            {back && (
              <SphereBackButton
                size={40}
                onPress={() => pageBack()}
              />
            )}
            <Feather name={icon} size={20} color={primary} />
            <Text
              accessibilityRole="header"
              style={[gateStyle.title, { fontFamily: "Inter_700Bold", fontSize: 20 }]}
            >
              {title}
            </Text>
            {right}
          </View>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenSafeArea>
  );
}
export function GateRow({
  label,
  detail,
  icon = "chevron-right",
  onPress,
  disabled = false,
  expanded,
  trailing,
  showDivider = true,
  labelSuffix,
  compactHeight,
}: {
  label: string;
  detail?: string;
  expanded?: boolean;
  trailing?: React.ReactNode;
  showDivider?: boolean;
  labelSuffix?: React.ReactNode;
  compactHeight?: number;
  icon?: React.ComponentProps<typeof Feather>["name"];
  onPress: () => void;
  disabled?: boolean;
}) {
  const colors = useColors();
  const standardTreatment = React.useContext(StandardDashboardCompactContext) !== null;
  const density = useGateDashboardRow();
  const rowStyle = [gateStyle.row, standardTreatment && { minHeight: density.minHeight, paddingTop: 0, paddingBottom: showDivider ? 1 : 0, gap: 11 },
    compactHeight !== undefined && { minHeight: compactHeight, maxHeight: compactHeight }];
  const row = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={compactHeight !== undefined ? detail : undefined}
      accessibilityState={{ disabled, expanded }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        trailing ? { flex: 1, flexDirection: "row", alignItems: "center", gap: standardTreatment ? 11 : 10, alignSelf: "stretch" } : rowStyle,
        !showDivider && { borderTopWidth: 0 },
        { opacity: disabled ? 0.45 : pressed ? 0.7 : 1 },
      ]}
    >
      <Feather name={icon} size={19} color={colors.primary} />
      <View style={compactHeight === undefined ? { flex: 1, gap: 3 } : { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={[{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:12}, compactHeight !== undefined && { flexShrink: 1, minWidth: 0 }]}>
          <Text numberOfLines={compactHeight === undefined ? undefined : 1} style={standardTreatment ? gateDashboardRowTitle : gateStyle.text}>{label}</Text>
          {labelSuffix}
        </View>
        {detail && <Text numberOfLines={compactHeight === undefined ? undefined : 1}
          style={[gateStyle.muted, compactHeight !== undefined && { flexShrink: 1, marginLeft: "auto" }]}>{detail}</Text>}
      </View>
      {!trailing && <Feather name="chevron-right" color="#a3a3a3" size={18} />}
    </Pressable>
  );
  return trailing ? <View style={[...rowStyle, !showDivider && { borderTopWidth: 0 }]}>{row}{trailing}</View> : row;
}
export function GateField({
  label,
  ...props
}: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={gateStyle.muted}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#999"
        {...props}
        style={[gateStyle.input, props.style]}
      />
    </View>
  );
}
export function GateError({
  message,
  retry,
}: {
  message?: string;
  retry?: () => void;
}) {
  const c = useGateCopy();
  return message ? (
    <View accessibilityRole="alert" style={{ gap: 8 }}>
      <Text style={{ color: "#fca5a5" }}>{message}</Text>
      {retry && (
        <GateRow
          label={c("Try again", "Reintentar")}
          icon="refresh-cw"
          onPress={retry}
        />
      )}
    </View>
  ) : null;
}
export function GateLoading() {
  const colors = useColors();
  return (
    <></>
  );
}
