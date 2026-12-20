import React, { useCallback } from "react";
import { View, Text } from "react-native";
import { randomUUID } from "expo-crypto";
import {
  COMPANY_TRANSCRIPTION_COPY as copy,
  canAdministerCompanyPolicy,
  useCompanyTranscriptionPolicy,
  type CompanyPolicyState,
} from "@workspace/api-client-react/company-transcription-policy";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
export default function ProfileTranscription({
  vendorId,
}: {
  vendorId: number;
}) {
  const { user } = useAuth(),
    brand = useBrand(),
    allowed = canAdministerCompanyPolicy(user, vendorId);
  const request = useCallback(
    (body?: {
      enabled: boolean;
      expectedVersion: number;
      operationId: string;
    }) =>
      apiFetch<CompanyPolicyState>(
        "/api/work-hub/calls/transcription-policy",
        body ? { method: "PUT", body: JSON.stringify(body) } : undefined,
        captureAuthScope(),
      ),
    [],
  );
  const policy = useCompanyTranscriptionPolicy(
    `${user?.id}:${user?.activeMembershipId}:${vendorId}:false`,
    allowed,
    request,
    randomUUID,
  );
  const text = {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    color: "#ececec",
  } as const;
  const action = (label: string, onPress: () => void, disabled: boolean) => (
    <ProfileMiniCardButton
      inHeader
      borderColor={brand.primary}
      onPress={onPress}
      disabled={disabled}
    >
      {label}
    </ProfileMiniCardButton>
  );
  if (!allowed) return null;
  return (
    <View style={{ gap: 12 }}>
      <Text style={text}>{copy.scope}</Text>
      <Text style={text}>{copy.disclosure}</Text>
      <Text accessibilityLiveRegion="polite" style={text}>
        {policy.busy
          ? copy.saving
          : policy.state
            ? `Company transcription ${policy.state.policy?.enabled ? "enabled" : "disabled"}`
            : policy.notice || copy.loading}
      </Text>
      {policy.state?.policy && (
        <Text style={text}>
          Policy v{policy.state.policy.version} · Administrator #
          {policy.state.policy.verifiedByUserId} ·{" "}
          {policy.state.policy.effectiveAt}
        </Text>
      )}
      {policy.state && !policy.state.available && (
        <Text style={text}>{copy.unavailable}</Text>
      )}
      {policy.notice && policy.state && (
        <Text style={text}>{policy.notice}</Text>
      )}
      {policy.review === null ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {action(
            policy.state?.policy?.enabled ? copy.disable : copy.enable,
            () => policy.setReview(!policy.state?.policy?.enabled),
            !policy.state || policy.busy,
          )}
          {action(copy.refresh, () => void policy.refresh(), policy.busy)}
        </View>
      ) : (
        <View accessibilityLabel="Review company policy" style={{ gap: 12 }}>
          <Text style={text}>
            {policy.review ? copy.enable : copy.disable} — {copy.scope}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {action(copy.confirm, () => void policy.confirm(), policy.busy)}
            {action(copy.cancel, () => policy.setReview(null), policy.busy)}
            {action(copy.refresh, () => void policy.refresh(), policy.busy)}
          </View>
        </View>
      )}
    </View>
  );
}
