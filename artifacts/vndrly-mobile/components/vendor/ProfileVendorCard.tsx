import React, { useState } from "react";
import { View, Text, Image, Modal, ScrollView, Linking } from "react-native";
import { useVendorTranslation as useTranslation } from "./VendorTranslation";
import {
  useGetVendor,
  getGetVendorQueryKey,
} from "@workspace/api-client-react";
import { canAdministerCompanyPolicy } from "@workspace/api-client-react/company-transcription-policy";
import {
  PLATFORM_EULA_LAST_UPDATED,
  PLATFORM_EULA_PRIVACY_URL,
  PLATFORM_EULA_TEXT,
  PLATFORM_EULA_VERSION,
} from "../../../../lib/platform-eula/src/index";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import SphereBackButton from "@/components/SphereBackButton";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { Icon } from "../../../vwin-admin-native/src/shared/ui";
import ProfileDirectDeposit from "./ProfileDirectDeposit";
import ProfileTranscription from "./ProfileTranscription";
import ProfileRatings from "./ProfileRatings";
import ProfileOperatingArea from "./ProfileOperatingArea";
import ProfileChatConnections from "./ProfileChatConnections";
import ProfileEditVendor from "./ProfileEditVendor";
import AuthedImage from "@/components/AuthedImage";
const text = {
  fontFamily: "Inter_400Regular",
  fontSize: 14,
  lineHeight: 20,
  color: "#ececec",
} as const;
function phone(value: string | null | undefined) {
  if (!value) return "-";
  const digits = value.replace(/\D/g, "");
  const n =
    digits.length === 11 && digits[0] === "1" ? digits.slice(1) : digits;
  return n.length === 10
    ? `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}`
    : value;
}
export function VendorDashboardProfileCard({
  vendorId,
  onNavigate,
}: {
  vendorId: number;
  onNavigate: (href: string) => void;
}) {
  const brand = useBrand(),
    { user } = useAuth(),
    { t } = useTranslation();
  const own = user?.role === "vendor" && user.vendorId === vendorId,
    canEdit = user?.role === "admin" || own;
  const membership = user?.availableMemberships?.find(
    (item) => item.id === user.activeMembershipId,
  );
  const deposit =
    user?.role === "admin" ||
    (own &&
      (membership?.role === "admin" ||
        user?.vendorRole === "office" ||
        user?.vendorRole === "both"));
  const transcription = canAdministerCompanyPolicy(user, vendorId);
  const { data: vendor, isLoading } = useGetVendor(vendorId, {
    query: { enabled: !!vendorId, queryKey: getGetVendorQueryKey(vendorId) },
  });
  const [face, setFace] = useState<"info" | "deposit" | "transcription">(
      "info",
    ),
    [agreement, setAgreement] = useState(false),
    [edit, setEdit] = useState(false);
  const toggle = (value: "deposit" | "transcription") =>
    setFace(face === value ? "info" : value);
  const mini = (icon: string, label: string, press: () => void, active?: boolean) => (
    <SphereBackButton
      size={33}
      color={active === false ? "#70747c" : brand.primary}
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onPress={press}
      overlay={<Icon name={icon} size={16.5} color="#ffffff" />}
    />
  );
  return (
    <View
      testID="vendor-profile"
      style={{
        minHeight: vendor ? undefined : 640,
        borderWidth: 2,
        borderColor: brand.primary,
        borderRadius: 14,
        padding: 6,
        backgroundColor: "#242424",
        gap: 8,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Icon
            name={
              face === "deposit"
                ? "landmark"
                : face === "transcription"
                  ? "mic"
                  : "users"
            }
            size={20}
            color={brand.primary}
          />
          <Text
            accessibilityRole="header"
            style={[
              text,
              {
                fontFamily: "Inter_700Bold",
                fontWeight: "700",
                fontSize: 17,
                lineHeight: 22,
              },
            ]}
          >
            {face === "deposit"
              ? "Direct deposit"
              : face === "transcription"
                ? "Transcription policy"
                : "Vendor Profile"}
          </Text>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {canEdit && <ProfileChatConnections />}
          {transcription &&
            mini(
              "mic",
              face === "transcription"
                ? "Show vendor information"
                : "Transcription policy",
              () => toggle("transcription"),
              face === "transcription",
            )}
          {deposit &&
            mini(
              "landmark",
              face === "deposit" ? "Show vendor information" : "Direct deposit",
              () => toggle("deposit"),
              face === "deposit",
            )}
          {face !== "info" &&
            mini("x", "Close and show vendor information", () =>
              setFace("info"),
            )}
        </View>
      </View>
      {!vendor ? (
        isLoading ? (
          <View style={{ gap: 12 }}>
            {[
              "Company",
              "Vendor since",
              "Physical Address",
              "Billing Address",
              "Business Phone",
              "Hours of Operation",
              "About Us",
            ].map((label) => (
              <View key={label}>
                <Text style={text}>{label}</Text>
                <View
                  style={{
                    height: 20,
                    backgroundColor: "#414247",
                    borderRadius: 4,
                  }}
                />
              </View>
            ))}
          </View>
        ) : (
          <Text accessibilityRole="alert" style={text}>
            Unable to load Vendor Profile.
          </Text>
        )
      ) : face === "deposit" ? (
        <ProfileDirectDeposit vendorId={vendorId} />
      ) : face === "transcription" ? (
        <ProfileTranscription vendorId={vendorId} />
      ) : (
        <>
          {(vendor.logoUrl || vendor.logoSquareUrl) && (
            <AuthedImage
              uri={vendor.logoUrl || vendor.logoSquareUrl || ""}
              accessibilityLabel={`${vendor.name} logo`}
              resizeMode="contain"
              style={{ height: 56, width: 176 }}
            />
          )}
          {[
            ["Company", vendor.name],
            ["Vendor since", new Date(vendor.createdAt).toLocaleDateString()],
            ["Physical Address", vendor.physicalAddress || "-"],
            ["Billing Address", vendor.billingAddress || "-"],
            ["Business Phone", phone(vendor.businessPhone)],
            ["Hours of Operation", vendor.hoursOfOperation || "-"],
          ].map(([label, value]) => (
            <Text key={label} style={text}>
              <Text style={{ color: "#b8bec6" }}>{label}: </Text>
              {value}
            </Text>
          ))}
          <View style={{ flexDirection: "row", gap: 16 }}>
            {[
              ["State Tax ID", vendor.stateTaxId],
              ["Federal Tax ID", vendor.federalTaxId],
            ].map(([label, value]) => (
              <Text key={label} style={[text, { flex: 1 }]}>
                <Text style={{ color: "#b8bec6" }}>{label}: </Text>
                {value || "-"}
              </Text>
            ))}
          </View>
          <View
            style={{
              paddingTop: 8,
              marginTop: 8,
              borderTopWidth: 1,
              borderTopColor: "#ffffff20",
              gap: 4,
            }}
          >
            <Text style={[text, { color: "#b8bec6" }]}>About Us</Text>
            <Text style={text}>{vendor.blurb || "-"}</Text>
          </View>
          <ProfileRatings vendorId={vendorId} />
          <View
            style={{
              paddingTop: 8,
              borderTopWidth: 1,
              borderTopColor: "#ffffff20",
              gap: 8,
            }}
          >
            <ProfileOperatingArea vendorId={vendorId} canEdit={canEdit} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {canEdit && (
                <>
                  <ProfileMiniCardButton
                    inHeader
                    borderColor={brand.primary}
                    onPress={() => onNavigate("/#service-catalog-finder")}
                  >
                    Services &amp; Pricing
                  </ProfileMiniCardButton>
                  <ProfileMiniCardButton
                    inHeader
                    borderColor={brand.primary}
                    onPress={() => setAgreement(true)}
                  >
                    {t("platformEula.viewButton")}
                  </ProfileMiniCardButton>
                  <ProfileMiniCardButton
                    inHeader
                    borderColor={brand.primary}
                    onPress={() => setEdit(true)}
                  >
                    {t("common.edit")}
                  </ProfileMiniCardButton>
                </>
              )}
            </View>
          </View>
          <ProfileEditVendor
            vendor={vendor}
            visible={edit}
            onClose={() => setEdit(false)}
            onNavigate={onNavigate}
          />
        </>
      )}
      <Modal
        visible={agreement}
        transparent
        onRequestClose={() => setAgreement(false)}
      >
        <View
          style={{
            flex: 1,
            padding: 16,
            justifyContent: "center",
            backgroundColor: "#0009",
          }}
        >
          <View
            style={{
              maxHeight: "90%",
              backgroundColor: "#242424",
              borderWidth: 2,
              borderColor: brand.primary,
              borderRadius: 14,
              padding: 12,
              gap: 12,
            }}
          >
            <Text
              accessibilityRole="header"
              style={[text, { fontSize: 17, fontWeight: "700" }]}
            >
              End User License Agreement
            </Text>
            <Text style={text}>
              Version {PLATFORM_EULA_VERSION} · Last updated{" "}
              {PLATFORM_EULA_LAST_UPDATED}
            </Text>
            <ScrollView>
              <Text selectable style={text}>
                {PLATFORM_EULA_TEXT}
              </Text>
            </ScrollView>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <ProfileMiniCardButton
                inHeader
                borderColor={brand.primary}
                onPress={() => void Linking.openURL(PLATFORM_EULA_PRIVACY_URL)}
              >
                Privacy policy
              </ProfileMiniCardButton>
              <ProfileMiniCardButton
                inHeader
                borderColor={brand.primary}
                onPress={() => setAgreement(false)}
              >
                Close
              </ProfileMiniCardButton>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
