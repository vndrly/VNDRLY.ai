import type { GetVendorQueryResult } from "@workspace/api-client-react";
import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Modal,
  ScrollView,
  Alert,
  Pressable,
} from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetVendor,
  useUpdateVendor,
  getGetVendorQueryKey,
  getListVendorsQueryKey,
  matchVendor,
} from "@workspace/api-client-react";
import { useVendorTranslation as useTranslation } from "./VendorTranslation";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import { apiFetch } from "@/lib/api";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import ProfileColorPicker from "./ProfileColorPicker";
import ProfileLogoTools from "./ProfileLogoTools";
type Vendor = GetVendorQueryResult;
const keys = [
  "name",
  "contactName",
  "contactEmail",
  "contactPhone",
  "physicalAddress",
  "billingAddress",
  "stateTaxId",
  "federalTaxId",
  "businessPhone",
  "hoursOfOperation",
  "blurb",
  "brandPrimaryColor",
  "brandAccentColor",
] as const;
type Form = Record<(typeof keys)[number], string>;
const text = {
  fontFamily: "Inter_400Regular",
  fontSize: 14,
  lineHeight: 20,
  color: "#ececec",
} as const;
function Operations({ vendorId }: { vendorId: number }) {
  const cache = useQueryClient(),
    [categories, setCategories] = useState<string[]>([]),
    [canManage, setCanManage] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    void apiFetch<{ categories: string[]; canManage: boolean }>(
      `/api/company-operations?vendorId=${vendorId}`,
      { cache: "no-store" },
    )
      .then((value) => {
        if (alive) {
          setCategories(value.categories);
          setCanManage(value.canManage);
        }
      })
      .catch((cause) => {
        if (alive) setError(cause.message);
      });
    return () => {
      alive = false;
    };
  }, [vendorId]);
  return (
    <View accessibilityLabel="Company operations" style={{ gap: 12 }}>
      <Text
        accessibilityRole="header"
        style={[text, { fontSize: 17, fontWeight: "700" }]}
      >
        Company operations
      </Text>
      <Text style={text}>
        Choose the categories for your company’s daily workspace. Selections
        save automatically.
      </Text>
      {canManage && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {[
            ["field", "Field Ops"],
            ["fleet", "Fleet Ops"],
            ["gate", "SiteCom"],
          ].map(([value, label]) => (
            <Pressable
              key={value}
              disabled={busy}
              accessibilityRole="checkbox"
              accessibilityState={{
                checked: categories.includes(value),
                disabled: busy,
              }}
              onPress={async () => {
                setBusy(true);
                setError("");
                try {
                  const result = await apiFetch<{ categories: string[] }>(
                    "/api/company-operations",
                    {
                      method: "PATCH",
                      body: JSON.stringify({
                        categories: categories.includes(value)
                          ? categories.filter((item) => item !== value)
                          : [...categories, value],
                        vendorId,
                      }),
                    },
                  );
                  setCategories(result.categories);
                  void cache.invalidateQueries({
                    queryKey: ["company-operations"],
                  });
                } catch (cause) {
                  setError(
                    cause instanceof Error ? cause.message : "Unable to save.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Text style={text}>
                {categories.includes(value) ? "☑" : "☐"} {label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={text}>
          {error}
        </Text>
      )}
    </View>
  );
}
export default function ProfileEditVendor({
  vendor,
  visible,
  onClose,
  onNavigate,
}: {
  vendor: Vendor;
  visible: boolean;
  onClose: () => void;
  onNavigate: (href: string) => void;
}) {
  const { t } = useTranslation(),
    { user } = useAuth(),
    brand = useBrand(),
    cache = useQueryClient(),
    update = useUpdateVendor();
  const [form, setForm] = useState<Form>(
      () =>
        Object.fromEntries(keys.map((key) => [key, vendor[key] ?? ""])) as Form,
    ),
    initial = useRef(form);
  const [matches, setMatches] = useState<{ id: number; name: string }[]>([]),
    [checking, setChecking] = useState(false),
    [checked, setChecked] = useState<string | null>(null),
    [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    if (visible) {
      const next = Object.fromEntries(
        keys.map((key) => [key, vendor[key] ?? ""]),
      ) as Form;
      initial.current = next;
      setForm(next);
      setMatches([]);
      setChecked(null);
      setConfirmed(false);
    }
  }, [visible, vendor.id]);
  useEffect(() => {
    if (!visible || user?.role !== "admin") return;
    const name = form.name.trim();
    setConfirmed(false);
    if (name.length < 3) {
      setMatches([]);
      setChecking(false);
      setChecked(name);
      return;
    }
    setChecked(null);
    setChecking(true);
    const controller = new AbortController(),
      timer = setTimeout(() => {
        void matchVendor({ name }, { signal: controller.signal })
          .then((result) => {
            if (!controller.signal.aborted) {
              setMatches(result.matches.filter((row) => row.id !== vendor.id));
              setChecked(name);
            }
          })
          .catch(() => {
            if (!controller.signal.aborted) {
              setMatches([]);
              setChecked(null);
            }
          })
          .finally(() => {
            if (!controller.signal.aborted) setChecking(false);
          });
      }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [form.name, visible, user?.role, vendor.id]);
  const close = () => {
    if (JSON.stringify(initial.current) !== JSON.stringify(form))
      Alert.alert("You have unsaved changes. Discard them?", "", [
        { text: "Cancel", style: "cancel" },
        { text: "Discard", style: "destructive", onPress: onClose },
      ]);
    else onClose();
  };
  function save() {
    if (
      user?.role === "admin" &&
      form.name.trim().length >= 3 &&
      (checking || checked !== form.name.trim())
    ) {
      Alert.alert(
        t("vendors.duplicateChecking", {
          defaultValue: "Checking for similar vendors…",
        }),
      );
      return;
    }
    if (user?.role === "admin" && matches.length && !confirmed) {
      Alert.alert(
        t("vendors.duplicateRenameConfirmRequired", {
          defaultValue:
            "Please confirm this is a different vendor before saving.",
        }),
      );
      return;
    }
    const nullable = [
      "contactPhone",
      "physicalAddress",
      "billingAddress",
      "stateTaxId",
      "federalTaxId",
      "businessPhone",
      "hoursOfOperation",
      "blurb",
      "brandPrimaryColor",
      "brandAccentColor",
    ];
    const data = {
      ...form,
      ...Object.fromEntries(
        nullable.map((key) => [key, form[key as keyof Form] || null]),
      ),
    };
    update.mutate(
      { id: vendor.id, data },
      {
        onSuccess: () => {
          void cache.invalidateQueries({
            queryKey: getGetVendorQueryKey(vendor.id),
          });
          void cache.invalidateQueries({ queryKey: getListVendorsQueryKey() });
          void cache.invalidateQueries({ queryKey: ["account-next-steps"] });
          initial.current = form;
          onClose();
          Alert.alert(t("vendors.updateSuccess"));
        },
        onError: (error) =>
          Alert.alert(
            t("vendors.updateFailed"),
            error instanceof Error ? error.message : undefined,
          ),
      },
    );
  }
  const fields = [
    ["name", "vendors.companyName"],
    ["physicalAddress", "vendors.physicalAddress"],
    ["billingAddress", "vendors.billingAddress"],
    ["businessPhone", "vendors.businessPhone"],
    ["stateTaxId", "vendors.stateTaxId"],
    ["federalTaxId", "vendors.federalTaxIdEin"],
    ["hoursOfOperation", "vendors.hoursOfOperation"],
    ["blurb", "vendors.aboutUs"],
  ] as const;
  return (
    <Modal visible={visible} transparent onRequestClose={close}>
      <View
        style={{
          flex: 1,
          backgroundColor: "#0009",
          padding: 16,
          justifyContent: "center",
        }}
      >
        <View
          style={{
            maxHeight: "92%",
            borderWidth: 2,
            borderColor: brand.primary,
            borderRadius: 14,
            padding: 12,
            gap: 12,
            backgroundColor: "#242424",
          }}
        >
          <Text
            accessibilityRole="header"
            style={[text, { fontSize: 17, fontWeight: "700" }]}
          >
            {t("vendors.editVendor")}
          </Text>
          <ProfileMiniCardButton
            inHeader
            borderColor={brand.primary}
            onPress={close}
          >
            {t("common.close")}
          </ProfileMiniCardButton>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 16 }}
          >
            <Operations vendorId={vendor.id} />
            {fields.map(([key, label]) => (
              <View key={key} style={{ gap: 6 }}>
                <Text style={text}>{t(label)}</Text>
                <TextInput
                  accessibilityLabel={t(label)}
                  value={form[key]}
                  placeholder={
                    key === "name"
                      ? undefined
                      : t(
                          (
                            {
                              physicalAddress: "vendors.addressPlaceholder",
                              billingAddress: "vendors.addressPlaceholder",
                              businessPhone: "vendors.businessPhonePlaceholder",
                              stateTaxId: "vendors.stateTaxIdPlaceholder",
                              federalTaxId: "vendors.federalTaxIdPlaceholder",
                              hoursOfOperation:
                                "vendors.hoursOfOperationPlaceholder",
                              blurb: "vendors.aboutUsPlaceholder",
                            } as Record<string, string>
                          )[key],
                        )
                  }
                  placeholderTextColor="#b3b3b3"
                  onChangeText={(value) => {
                    if (key === "businessPhone") {
                      const digits = value.replace(/\D/g, "").slice(0, 10);
                      value =
                        digits.length === 0
                          ? ""
                          : digits.length <= 3
                            ? `(${digits}`
                            : digits.length <= 6
                              ? `(${digits.slice(0, 3)}) ${digits.slice(3)}`
                              : `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
                    }
                    setForm({ ...form, [key]: value });
                  }}
                  multiline={key === "blurb"}
                  style={[
                    text,
                    {
                      borderWidth: 2,
                      borderColor: brand.primary,
                      borderRadius: key === "blurb" ? 8 : 999,
                      backgroundColor: "#303236",
                      paddingHorizontal: 12,
                      paddingVertical: key === "blurb" ? 8 : 4,
                      minHeight: key === "blurb" ? 88 : 36,
                    },
                  ]}
                />
                {key === "name" && user?.role === "admin" && (
                  <>
                    {checking && (
                      <Text style={text}>
                        {t("vendors.duplicateChecking", {
                          defaultValue: "Checking for similar vendors…",
                        })}
                      </Text>
                    )}
                    {!!matches.length && (
                      <View style={{ gap: 6 }}>
                        <Text style={text}>
                          {t("vendors.duplicateWarningTitle", {
                            defaultValue:
                              "This name looks similar to existing vendors.",
                          })}
                        </Text>
                        {matches.map((row) => (
                          <Pressable
                            key={row.id}
                            onPress={() => onNavigate(`/vendors/${row.id}`)}
                          >
                            <Text style={text}>
                              {t("vendors.duplicateWarningSuggestion", {
                                defaultValue: "Did you mean ",
                              })}
                              {row.name}?
                            </Text>
                          </Pressable>
                        ))}
                        <Pressable
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: confirmed }}
                          onPress={() => setConfirmed(!confirmed)}
                        >
                          <Text style={text}>
                            {confirmed ? "☑" : "☐"}{" "}
                            {t("vendors.duplicateRenameConfirmLabel", {
                              defaultValue:
                                "I'm sure this is a different vendor — rename it anyway.",
                            })}
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </>
                )}
              </View>
            ))}
            <ProfileLogoTools vendor={vendor} />
            <Text style={text}>{t("vendors.brandColors")}</Text>
            <Text style={text}>{t("vendors.brandColorsHelp")}</Text>
            {(["brandPrimaryColor", "brandAccentColor"] as const).map((key) => (
              <View key={key} style={{ gap: 6 }}>
                <Text style={text}>
                  {t(
                    key === "brandPrimaryColor"
                      ? "vendors.primary"
                      : "vendors.accentOptional",
                  )}
                </Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <ProfileColorPicker
                    label={t(
                      key === "brandPrimaryColor"
                        ? "vendors.primary"
                        : "vendors.accentOptional",
                    )}
                    value={form[key]}
                    onChange={(value) => setForm({ ...form, [key]: value })}
                  />
                  <TextInput
                    accessibilityLabel={t(
                      key === "brandPrimaryColor"
                        ? "vendors.primary"
                        : "vendors.accentOptional",
                    )}
                    value={form[key]}
                    onChangeText={(value) => setForm({ ...form, [key]: value })}
                    placeholder={
                      key === "brandPrimaryColor" ? "#1f7ae0" : "#f59e0b"
                    }
                    placeholderTextColor="#b8bec6"
                    style={[
                      text,
                      {
                        height: 36,
                        borderWidth: 1,
                        borderColor: brand.primary,
                        paddingHorizontal: 8,
                        flex: 1,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}
            <View style={{ flexDirection: "row", gap: 8 }}>
              <ProfileMiniCardButton
                inHeader
                borderColor={brand.primary}
                disabled={
                  update.isPending ||
                  (user?.role === "admin" &&
                    form.name.trim().length >= 3 &&
                    (checking || checked !== form.name.trim())) ||
                  (user?.role === "admin" && matches.length > 0 && !confirmed)
                }
                onPress={save}
              >
                {update.isPending
                  ? t("common.saving")
                  : t("common.saveChanges")}
              </ProfileMiniCardButton>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
