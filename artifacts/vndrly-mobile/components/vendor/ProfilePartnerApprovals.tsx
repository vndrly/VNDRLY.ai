import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  Image,
  Linking,
  Modal,
} from "react-native";
import { useQuery, useQueries } from "@tanstack/react-query";
import { useVendorTranslation as useTranslation } from "./VendorTranslation";
import {
  useGetPartner,
  getGetPartnerQueryKey,
  getGetPartnerQueryOptions,
} from "@workspace/api-client-react";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import { apiFetchRaw } from "@/lib/api";
import { Icon } from "../../../vwin-admin-native/src/shared/ui";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import AuthedImage from "@/components/AuthedImage";
type Row = {
  partnerId: number;
  partnerName: string;
  partnerLogoUrl: string | null;
  partnerLogoSquareUrl: string | null;
  status: string;
  notes: string | null;
  ratedAt: string | null;
  approvedAt: string | null;
  approvedByUsername: string | null;
};
const phone = (value: string) => {
  const digits = value.replace(/\D/g, ""),
    n = digits.length === 11 && digits[0] === "1" ? digits.slice(1) : digits;
  return n.length === 10
    ? `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}`
    : value;
};
const date = (value: string | null) =>
  value ? new Date(value).toLocaleDateString() : "—";
const text = {
  fontFamily: "Inter_400Regular",
  fontSize: 12,
  color: "#ececec",
} as const;
function Logo({ row }: { row: Row }) {
  const brand = useBrand(),
    [failed, setFailed] = useState(false);
  const uri = row.partnerLogoSquareUrl?.trim() || row.partnerLogoUrl?.trim();
  return uri && !failed ? (
    <AuthedImage
      uri={uri}
      onError={() => setFailed(true)}
      accessibilityLabel={`${row.partnerName} logo`}
      style={{
        width: 32,
        height: 32,
        borderRadius: 6,
        borderWidth: 2,
        borderColor: brand.primary,
        backgroundColor: "white",
      }}
      resizeMode="contain"
    />
  ) : (
    <View
      style={{
        width: 32,
        height: 32,
        borderWidth: 1,
        borderRadius: 6,
        borderColor: brand.primary,
        backgroundColor: "white",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name="handshake" size={16} color={brand.primary} />
    </View>
  );
}
function Poster({
  partner,
}: {
  partner: {
    id: number;
    name: string;
    brandPrimaryColor?: string | null;
    brandAccentColor?: string | null;
    logoUrl?: string | null;
  };
}) {
  const { t } = useTranslation(),
    [open, setOpen] = useState(false),
    primary = partner.brandPrimaryColor?.trim() || "#1f2937",
    accent = partner.brandAccentColor?.trim() || primary;
  const pattern = [
    1, 1, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 1, 1, 1, 0, 1,
  ];
  const qr = (size: number) => (
    <View
      style={{
        width: size,
        height: size,
        flexDirection: "row",
        flexWrap: "wrap",
      }}
    >
      {pattern.map((on, i) => (
        <View
          key={i}
          style={{
            width: "20%",
            height: "20%",
            borderWidth: 0.5,
            borderColor: "white",
            backgroundColor: on ? primary : "transparent",
          }}
        />
      ))}
    </View>
  );
  return (
    <>
      <Pressable
        accessibilityLabel={t("partners.posterThumbnailTooltip", {
          defaultValue: "Preview {{name}}'s visitor sign-in poster",
          name: partner.name,
        })}
        onPress={() => setOpen(true)}
        style={{ width: 32, height: 40, padding: 2, backgroundColor: "white" }}
      >
        <View
          style={{
            borderWidth: 2,
            borderColor: primary,
            width: 28,
            height: 36,
            padding: 2,
            alignItems: "center",
            gap: 4,
          }}
        >
          <View style={{ height: 4, width: "100%", backgroundColor: accent }} />
          {qr(16)}
        </View>
      </Pressable>
      <Modal visible={open} transparent onRequestClose={() => setOpen(false)}>
        <View
          style={{
            flex: 1,
            justifyContent: "center",
            padding: 24,
            backgroundColor: "#0009",
          }}
        >
          <View
            style={{
              backgroundColor: "#242424",
              padding: 12,
              borderRadius: 14,
              gap: 12,
            }}
          >
            <Text style={[text, { fontSize: 17, fontWeight: "700" }]}>
              {partner.name}
            </Text>
            <View
              style={{
                backgroundColor: "white",
                borderWidth: 2,
                borderColor: primary,
                padding: 12,
                alignItems: "center",
                gap: 8,
              }}
            >
              {partner.logoUrl ? (
                <AuthedImage
                  uri={partner.logoUrl}
                  style={{ width: 160, height: 24 }}
                  resizeMode="contain"
                />
              ) : (
                <Text
                  style={{ fontSize: 10, fontWeight: "700", color: "#374151" }}
                >
                  {partner.name}
                </Text>
              )}
              <Text style={{ fontSize: 14, fontWeight: "800", color: primary }}>
                {t("partners.poster.visitorSignIn")}
              </Text>
              <Text style={{ fontSize: 10, color: "#1f2937" }}>
                {t("partners.poster.siteName")}
              </Text>
              {qr(48)}
              <Text
                style={{
                  fontSize: 10,
                  color: accent,
                  alignSelf: "flex-start",
                  fontWeight: "700",
                }}
              >
                {t("partners.poster.howToSignIn")}
              </Text>
              <Text
                style={{
                  fontSize: 9,
                  color: "#4b5563",
                  alignSelf: "flex-start",
                }}
              >
                {t("partners.poster.step1")}
                {"\n"}
                {t("partners.poster.step2")}
              </Text>
            </View>
            <Pressable
              accessibilityLabel={t("common.close")}
              onPress={() => setOpen(false)}
            >
              <Text style={text}>{t("common.close")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}
function Details({ id, action }: { id: number; action?: React.ReactNode }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const {
    data: p,
    isLoading,
    isError,
  } = useGetPartner(id, {
    query: { enabled: open, queryKey: getGetPartnerQueryKey(id) },
  });
  return (
    <View style={{ gap: 8, marginTop: 8 }}>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
        >
          <Text style={text}>
            {open ? "▾" : "▸"} {t("approvals.partnerDetails")}
          </Text>
        </Pressable>
        {action}
      </View>
      {open &&
        (isLoading ? (
          <Text style={text}>{t("common.loading")}</Text>
        ) : isError ? (
          <Text accessibilityRole="alert" style={text}>
            {t("approvals.partnerDetailsFailed")}
          </Text>
        ) : p ? (
          <View style={{ gap: 8 }}>
            {[
              [t("partners.contact"), p.contactName],
              [t("partners.contactEmail"), p.contactEmail],
              [t("partners.contactPhone"), p.contactPhone],
              [t("tickets.created"), date(p.createdAt)],
            ].map(([label, value], i) => (
              <Pressable
                key={label}
                disabled={(i !== 1 && i !== 2) || !value}
                onPress={() =>
                  void Linking.openURL(
                    `${i === 1 ? "mailto:" : "tel:"}${value}`,
                  )
                }
              >
                <Text style={text}>
                  {label}: {i === 2 && value ? phone(value) : value || "—"}
                </Text>
              </Pressable>
            ))}
            <Poster partner={p} />
          </View>
        ) : null)}
    </View>
  );
}
export function VendorPartnerApprovalsCard({
  vendorId,
  onNavigate,
}: {
  vendorId: number;
  onNavigate: (href: string) => void;
}) {
  const { t } = useTranslation(),
    { user } = useAuth(),
    brand = useBrand();
  const [search, setSearch] = useState("");
  const [former, setFormer] = useState(false),
    [current, setCurrent] = useState(true);
  const editable =
    user?.role === "admin" ||
    (user?.role === "vendor" && user.vendorId === vendorId);
  const { data, isLoading } = useQuery({
    queryKey: ["vendor-partner-relationships", vendorId],
    queryFn: async () => {
      const response = await apiFetchRaw(
        `/api/vendors/${vendorId}/partner-relationships`,
      );
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      return response.json() as Promise<{ items: Row[] }>;
    },
    enabled: !!vendorId,
  });
  const items = data?.items ?? [],
    query = search.trim().toLowerCase();
  const details = useQueries({
    queries: items.map((row) =>
      getGetPartnerQueryOptions(row.partnerId, {
        query: {
          enabled: !!query,
          queryKey: getGetPartnerQueryKey(row.partnerId),
        },
      }),
    ),
  });
  const matching = items.filter((row, index) => {
    const p = details[index]?.data;
    return (
      !query ||
      [row.partnerName, p?.contactName, p?.contactEmail, p?.contactPhone].some(
        (value) => value?.toLowerCase().includes(query),
      )
    );
  });
  return (
    <View
      testID="card-vendor-partner-relationships"
      style={{
        borderWidth: 2,
        borderColor: brand.primary,
        borderRadius: 14,
        padding: 6,
        gap: 8,
        backgroundColor: "#242424",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          minWidth: 0,
          width: "100%",
          flexWrap: "nowrap",
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            minWidth: 0,
            flexShrink: 1,
            flexGrow: 1,
          }}
        >
          <Icon name="handshake" size={20} color={brand.primary} />
          <Text
            accessibilityRole="header"
            style={[
              text,
              {
                fontFamily: "Inter_700Bold",
                fontWeight: "700",
                fontSize: 17,
                lineHeight: 22,
                minWidth: 0,
                flexShrink: 1,
              },
            ]}
          >
            {t("approvals.partnerApprovals", { count: items.length })}
          </Text>
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            width: 240,
            maxWidth: "48%",
            minWidth: 0,
            flexShrink: 1,
            marginLeft: "auto",
            height: 36,
            borderWidth: 2,
            borderColor: brand.primary,
            borderRadius: 999,
            backgroundColor: "#303236",
            paddingHorizontal: 12,
          }}
        >
          <Icon name="search" size={14} />
          <TextInput
            accessibilityLabel={t("approvals.searchPartners")}
            placeholder={t("approvals.searchPartners")}
            placeholderTextColor="#b8bec6"
            value={search}
            onChangeText={setSearch}
            style={[
              text,
              {
                height: 28,
                flex: 1,
                minWidth: 0,
                fontSize: 14,
                lineHeight: 20,
              },
            ]}
          />
        </View>
      </View>
      {isLoading ? (
        <Text style={text}>{t("common.loading")}</Text>
      ) : (
        [false, true].map((isFormer) => {
          const rows = matching.filter(
              (row) => (row.status === "revoked") === isFormer,
            ),
            open = !!query || (isFormer ? former : current);
          return (
            <View key={String(isFormer)} style={{ gap: 8 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                onPress={() =>
                  isFormer ? setFormer(!former) : setCurrent(!current)
                }
                style={{ height: 32, justifyContent: "center" }}
              >
                <Text style={text}>
                  {open ? "▾" : "▸"}{" "}
                  {t(
                    isFormer
                      ? "approvals.formerPartners"
                      : "approvals.currentPartners",
                  )}{" "}
                  {rows.length}
                </Text>
              </Pressable>
              {open &&
                (rows.length ? (
                  rows.map((row) => (
                    <View
                      key={row.partnerId}
                      testID={`row-partner-relationship-${row.partnerId}`}
                      style={{
                        padding: 12,
                        gap: 6,
                        borderWidth: 1,
                        borderColor: brand.primary,
                        borderRadius: 10,
                        backgroundColor: "#303034",
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <Logo row={row} />
                        <Pressable
                          accessibilityRole="link"
                          onPress={() =>
                            onNavigate(`/partners/${row.partnerId}`)
                          }
                          style={{ flex: 1 }}
                        >
                          <Text style={[text, { fontWeight: "700" }]}>
                            {row.partnerName}
                          </Text>
                        </Pressable>
                        <Text
                          style={[
                            text,
                            {
                              color:
                                row.status === "approved"
                                  ? "#4ADE80"
                                  : [
                                        "preferred",
                                        "pending_review",
                                        "auto_unapproved",
                                      ].includes(row.status)
                                    ? "#FBBF24"
                                    : "#CBD5E1",
                            },
                          ]}
                        >
                          {"● "}
                          {t(
                            `approvals.status.${["preferred", "approved", "unaffiliated", "pending_review", "auto_unapproved", "revoked"].includes(row.status) ? row.status : "unaffiliated"}`,
                          )}
                        </Text>
                      </View>
                      <View
                        style={{
                          flexDirection: "row",
                          justifyContent: "space-between",
                        }}
                      >
                        <Text style={text}>
                          {t("approvals.ratedAt")}: {date(row.ratedAt)}
                        </Text>
                        <Text style={text}>
                          {row.approvedByUsername ?? "—"} {date(row.approvedAt)}
                        </Text>
                      </View>
                      {!!row.notes && (
                        <Text style={[text, { fontStyle: "italic" }]}>
                          {'"'}
                          {row.notes}
                          {'"'}
                        </Text>
                      )}
                      <Details
                        id={row.partnerId}
                        action={
                          editable ? (
                            <ProfileMiniCardButton
                              inHeader
                              borderColor={brand.primary}
                              onPress={() =>
                                onNavigate(
                                  `/billing-settings/${vendorId}/${row.partnerId}`,
                                )
                              }
                            >
                              {t("invoices.billingSettings.editLink")}
                            </ProfileMiniCardButton>
                          ) : undefined
                        }
                      />
                    </View>
                  ))
                ) : (
                  <Text style={text}>
                    {t(
                      query
                        ? "approvals.noSearchMatches"
                        : isFormer
                          ? "approvals.noFormerPartners"
                          : "approvals.noCurrentPartners",
                    )}
                  </Text>
                ))}
            </View>
          );
        })
      )}
    </View>
  );
}
