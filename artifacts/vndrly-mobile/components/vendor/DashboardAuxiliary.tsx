import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  Modal,
  useWindowDimensions,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import {
  useListDirectAssignments,
  getListDirectAssignmentsQueryKey,
  useCommitDirectAssignment,
  usePassDirectAssignment,
} from "@workspace/api-client-react";
import { useVendorTranslation as useTranslation } from "./VendorTranslation";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import { apiFetch } from "@/lib/api";
import TogglePillButton from "@/components/TogglePillButton";
import type { OnboardingProgressRow } from "../../../vndrly/src/lib/onboarding-api";
import { onboardingStepHref } from "../../../vndrly/src/lib/onboarding-progress-utils";
import { brandIconColor } from "../../../vndrly/src/lib/brand-color";
const text = {
  fontFamily: "Inter_400Regular",
  fontSize: 14,
  lineHeight: 20,
  color: "#ececec",
} as const;
const steps = [
  { key: "company-basics", label: "Company Basics" },
  { key: "platform-eula", label: "Platform Agreement" },
  { key: "legal-consent", label: "Privacy & Messaging" },
  { key: "branding", label: "Branding" },
  { key: "tax-ids", label: "Tax IDs" },
  { key: "work-types", label: "Service & Work Types" },
  { key: "first-employee", label: "Admin Profile" },
];
export function VendorDashboardSetup({
  vendorId,
  onNavigate,
}: {
  vendorId: number;
  onNavigate: (href: string) => void;
}) {
  const brand = useBrand(),
    { t } = useTranslation(),
    { width } = useWindowDimensions();
  const query = useQuery({
    queryKey: ["onboarding-progress"],
    queryFn: () =>
      apiFetch<{ progress: OnboardingProgressRow | null }>(
        "/api/onboarding/me",
      ),
    staleTime: 0,
  });
  const progress = query.data?.progress,
    orgProgress =
      progress?.orgType === "vendor" && progress.vendorId === vendorId
        ? progress
        : null;
  const entries = steps.map((step) => ({
    ...step,
    label:
      step.key === "legal-consent"
        ? t("onboardingProgress.legalConsent")
        : step.label,
  }));
  const completed = new Set(orgProgress?.completedSteps ?? []),
    skipped = new Set(orgProgress?.skippedSteps ?? []),
    current = entries.findIndex(
      (step) => step.key === orgProgress?.currentStep,
    );
  const [containerWidth, setContainerWidth] = useState(width - 44),
    [preview, setPreview] = useState<number | null>(null);
  if (orgProgress?.completedAt) return null;
  const captionIndex = preview ?? current,
    caption = entries[captionIndex];
  return (
    <View
      accessibilityLabel="Company setup"
      style={{ marginBottom: 16, minWidth: 0 }}
    >
      <View
        style={{
          borderWidth: 2,
          borderColor: brand.primary,
          borderRadius: 14,
          padding: 6,
          gap: 8,
          backgroundColor: "#242424",
        }}
      >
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
          Vendor Onboarding
        </Text>
        {orgProgress ? (
          <View
            onLayout={(event) =>
              setContainerWidth(event.nativeEvent.layout.width)
            }
          >
            <View testID="onboarding-stepper" style={{ flexDirection: "row" }}>
              {entries.map((step, index) => {
                const done = completed.has(step.key),
                  active = index === current,
                  isSkipped = skipped.has(step.key),
                  colored = done || active,
                  left = index <= current || done,
                  right =
                    index + 1 <= current ||
                    (index + 1 < entries.length &&
                      completed.has(entries[index + 1]?.key ?? ""));
                return (
                  <View
                    key={step.key}
                    style={{ flex: 1, alignItems: "center", minWidth: 0 }}
                  >
                    {index > 0 && (
                      <View
                        style={{
                          position: "absolute",
                          left: 0,
                          right: "50%",
                          marginRight: 12,
                          top: 12,
                          height: 2,
                          backgroundColor: left ? brand.primary : "#d1d5db",
                        }}
                      />
                    )}
                    {index < entries.length - 1 && (
                      <View
                        style={{
                          position: "absolute",
                          left: "50%",
                          right: 0,
                          marginLeft: 12,
                          top: 12,
                          height: 2,
                          backgroundColor: right ? brand.primary : "#d1d5db",
                        }}
                      />
                    )}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Go to ${step.label}`}
                      accessibilityState={{ selected: active }}
                      testID={`step-${step.key}-${done ? "done" : active ? "current" : isSkipped ? "skipped" : "future"}`}
                      onHoverIn={() => setPreview(index)}
                      onHoverOut={() => setPreview(null)}
                      onPress={() =>
                        onNavigate(onboardingStepHref("vendor", step.key))
                      }
                      style={{
                        width: 24,
                        height: 24,
                        borderWidth: 2,
                        borderRadius: 12,
                        overflow: "hidden",
                        borderColor: isSkipped
                          ? "#fbbf24"
                          : colored
                            ? brand.primary
                            : "#d1d5db",
                        backgroundColor: isSkipped
                          ? "#fef3c7"
                          : colored
                            ? brand.primary
                            : "white",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {colored && !isSkipped && (
                        <View
                          pointerEvents="none"
                          style={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            right: 0,
                            height: "50%",
                            backgroundColor: "rgba(255,255,255,.5)",
                          }}
                        />
                      )}
                      {done ? (
                        <Feather
                          name="check"
                          size={14}
                          color={
                            isSkipped
                              ? "#b45309"
                              : brandIconColor(brand.primary)
                          }
                        />
                      ) : active ? (
                        <View
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 4,
                            backgroundColor: isSkipped
                              ? "#b45309"
                              : brandIconColor(brand.primary),
                          }}
                        />
                      ) : isSkipped ? (
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: "700",
                            color: "#b45309",
                          }}
                        >
                          !
                        </Text>
                      ) : null}
                    </Pressable>
                    {containerWidth >= 460 && (
                      <Text
                        style={{
                          marginTop: 6,
                          paddingHorizontal: 4,
                          textAlign: "center",
                          fontFamily: active
                            ? "Inter_700Bold"
                            : "Inter_400Regular",
                          fontSize: 11,
                          lineHeight: 14,
                          color: active
                            ? brand.primary
                            : done
                              ? "#374151"
                              : "#9ca3af",
                        }}
                      >
                        {step.label}
                      </Text>
                    )}
                  </View>
                );
              })}
            </View>
            {containerWidth < 460 && caption && (
              <Text
                style={[
                  text,
                  {
                    marginTop: 8,
                    textAlign: "center",
                    fontSize: 12,
                    fontFamily: "Inter_700Bold",
                    fontWeight: "700",
                    color: captionIndex !== current ? "white" : brand.primary,
                  },
                ]}
              >
                {t("onboardingStepper.currentStep", {
                  current: captionIndex + 1,
                  total: entries.length,
                  label: caption.label,
                })}
              </Text>
            )}
          </View>
        ) : (
          <Text style={[text, { color: "#b8bec6" }]}>
            {query.isPending && query.isFetching
              ? "Loading setup progress…"
              : "Setup progress is unavailable."}
          </Text>
        )}
      </View>
    </View>
  );
}
export function VendorDirectAssignments({
  onNavigate: _onNavigate,
  rateLimited = false,
  onToast,
}: {
  onNavigate: (href: string) => void;
  rateLimited?: boolean;
  onToast?: (value: { title: string; variant?: "destructive" }) => void;
}) {
  const { user } = useAuth(),
    brand = useBrand(),
    { t } = useTranslation(),
    { width } = useWindowDimensions();
  const [passDialogId, setPassDialogId] = useState<number | null>(null),
    [passReason, setPassReason] = useState(""),
    [notice, setNotice] = useState<{
      title: string;
      variant?: "destructive";
    } | null>(null);
  const toast = (value: { title: string; variant?: "destructive" }) => {
    if (onToast) onToast(value);
    else {
      setNotice(value);
      setTimeout(() => setNotice(null), 5000);
    }
  };
  const { data: pending, refetch } = useListDirectAssignments(
    { status: "pending" },
    {
      query: {
        queryKey: getListDirectAssignmentsQueryKey({ status: "pending" }),
        enabled: !rateLimited && user?.role === "vendor",
        retry: (count, error) =>
          (error as { status?: number } | null)?.status === 429
            ? false
            : count < 3,
      },
    },
  );
  const commit = useCommitDirectAssignment(),
    pass = usePassDirectAssignment();
  if (user?.role !== "vendor") return null;
  return (
    <>
      {!!pending?.length && (
        <View
          testID="card-pending-direct-assignments"
          style={{
            borderWidth: 2,
            borderColor: brand.primary,
            borderRadius: 14,
            padding: 6,
            gap: 12,
            backgroundColor: "#242424",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Feather name="send" size={20} color={brand.primary} />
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
              {t("directAssignment.vendorInboxTitle", {
                count: pending.length,
              })}
            </Text>
          </View>
          {pending.map((item) => (
            <View
              key={item.id}
              testID={`row-pending-direct-${item.id}`}
              style={{
                flexDirection: width >= 640 ? "row" : "column",
                alignItems: width >= 640 ? "center" : undefined,
                justifyContent: width >= 640 ? "space-between" : undefined,
                gap: 8,
                padding: 12,
                borderWidth: 1,
                borderColor: "#fde68a",
                borderRadius: 6,
                backgroundColor: "rgba(255,251,235,.5)",
              }}
            >
              <View
                style={{
                  gap: 4,
                  minWidth: 0,
                  flex: width >= 640 ? 1 : undefined,
                }}
              >
                <Text style={[text, { fontWeight: "600" }]}>
                  {item.partnerName}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[text, { fontSize: 12, color: "#b8bec6" }]}
                >
                  {item.siteName}
                </Text>
                <View
                  style={{ flexDirection: "row", gap: 4, alignItems: "center" }}
                >
                  <Feather name="calendar" size={12} color="#b8bec6" />
                  <Text style={[text, { fontSize: 12, color: "#b8bec6" }]}>
                    {item.startDate} → {item.endDate}
                  </Text>
                </View>
                {!!item.scopeOfWork && (
                  <Text style={[text, { fontSize: 12 }]}>
                    {item.scopeOfWork}
                  </Text>
                )}
              </View>
              <View
                style={{ flexDirection: "row", gap: 8, alignItems: "center" }}
              >
                <TogglePillButton
                  color="green"
                  disabled={commit.isPending}
                  testID={`button-commit-direct-${item.id}`}
                  onPress={() =>
                    commit.mutate(
                      { id: item.id },
                      {
                        onSuccess: () => {
                          toast({
                            title: t("directAssignment.committedToast"),
                          });
                          void refetch();
                        },
                        onError: () =>
                          toast({
                            title: t("directAssignment.commitFailedToast"),
                            variant: "destructive",
                          }),
                      },
                    )
                  }
                >
                  {t("directAssignment.commit")}
                </TogglePillButton>
                <TogglePillButton
                  color="red"
                  testID={`button-pass-direct-${item.id}`}
                  onPress={() => {
                    setPassReason("");
                    setPassDialogId(item.id);
                  }}
                >
                  {t("directAssignment.pass")}
                </TogglePillButton>
              </View>
            </View>
          ))}
        </View>
      )}
      <Modal
        visible={passDialogId !== null}
        transparent
        onRequestClose={() => setPassDialogId(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "#0009",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <View
            style={{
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
              style={[
                text,
                {
                  fontSize: 17,
                  lineHeight: 22,
                  fontFamily: "Inter_700Bold",
                  fontWeight: "700",
                },
              ]}
            >
              {t("directAssignment.passDialogTitle")}
            </Text>
            <Text style={text}>{t("directAssignment.passReasonLabel")}</Text>
            <TextInput
              accessibilityLabel={t("directAssignment.passReasonLabel")}
              multiline
              value={passReason}
              onChangeText={setPassReason}
              placeholder={t("directAssignment.passReasonPlaceholder")}
              placeholderTextColor="#b8bec6"
              testID="textarea-pass-reason"
              style={[
                text,
                {
                  minHeight: 96,
                  borderWidth: 1,
                  borderColor: brand.primary,
                  borderRadius: 6,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  textAlignVertical: "top",
                },
              ]}
            />
            <View
              style={{
                flexDirection: "row",
                justifyContent: "flex-end",
                gap: 8,
              }}
            >
              <TogglePillButton
                color="red"
                disabled={pass.isPending}
                testID="button-pass-dialog-cancel"
                onPress={() => setPassDialogId(null)}
              >
                {t("common.back")}
              </TogglePillButton>
              <TogglePillButton
                color="red"
                disabled={pass.isPending}
                testID="button-pass-dialog-confirm"
                onPress={() => {
                  if (passDialogId === null) return;
                  const reason = passReason.trim();
                  pass.mutate(
                    {
                      id: passDialogId,
                      data: { reason: reason === "" ? null : reason },
                    },
                    {
                      onSuccess: () => {
                        toast({ title: t("directAssignment.passedToast") });
                        setPassDialogId(null);
                        setPassReason("");
                        void refetch();
                      },
                      onError: () =>
                        toast({
                          title: t("directAssignment.passFailedToast"),
                          variant: "destructive",
                        }),
                    },
                  );
                }}
              >
                {pass.isPending
                  ? t("directAssignment.passing")
                  : t("directAssignment.confirmPass")}
              </TogglePillButton>
            </View>
          </View>
        </View>
      </Modal>
      {notice && (
        <View
          accessibilityLiveRegion="polite"
          style={{
            position: "absolute",
            bottom: 16,
            left: 16,
            right: 16,
            padding: 12,
            borderWidth: 1,
            borderColor:
              notice.variant === "destructive" ? "#f87171" : brand.primary,
            borderRadius: 8,
            backgroundColor: "#242424",
          }}
        >
          <Text style={text}>{notice.title}</Text>
        </View>
      )}
    </>
  );
}
