import { BrandedCheckboxMark } from "@/components/BrandedCheckbox";
import React, { useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import {
  ModalPressable as Pressable,
  ModalTextInput as TextInput,
} from "@/components/ModalDraft";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import FleetChoiceField from "@/components/FleetChoiceField";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import { mobileCommandEnvelope } from "@/lib/work-hub-mobile";
import type { NativeWorkCrew } from "./NativeWorkCrews";

const copy = {
  color: "#ececec",
  fontFamily: "Inter_400Regular",
  fontSize: 13,
  lineHeight: 18.2,
} as const;
type Announcement = {
  id: string;
  title: string;
  body: string;
  workCrewId?: string | null;
  acknowledgementRequired: boolean;
};
export default function StaffingCrewAnnouncements({
  owner,
  crews,
  onCancel,
}: {
  owner: { type: "vendor" | "partner"; id: number };
  crews: NativeWorkCrew[];
  onCancel: () => void;
}) {
  const { primary } = useColors(),
    { width } = useWindowDimensions(),
    cache = useQueryClient(),
    [scope] = useState(captureAuthScope);
  const query = useQuery({
    queryKey: ["work-hub", "admin", owner.type, owner.id],
    queryFn: () =>
      apiFetch<{ announcements?: Announcement[] }>(
        "/api/work-hub/admin",
        {},
        scope,
      ),
    retry: false,
  });
  const [draft, setDraft] = useState({
    title: "",
    body: "",
    crewId: "",
    acknowledgementRequired: true,
    urgency: "normal",
  });
  const publish = useMutation({
    mutationFn: () =>
      apiFetch(
        `/api/work-hub/work-crews/${draft.crewId}/announcements`,
        {
          method: "POST",
          body: JSON.stringify(
            mobileCommandEnvelope(
              owner,
              {
                title: draft.title,
                body: draft.body,
                urgency: draft.urgency,
                acknowledgementRequired: draft.acknowledgementRequired,
              },
              undefined,
              { kind: "organization", id: owner.id },
              randomUUID(),
            ),
          ),
        },
        scope,
      ),
    onSuccess: () =>
      cache.invalidateQueries({ queryKey: ["work-hub", "admin"] }),
  });
  const acknowledge = useMutation({
    mutationFn: (id: string) =>
      apiFetch(
        `/api/work-hub/announcements/${id}/acknowledge`,
        { method: "POST", body: "{}" },
        scope,
      ),
    onSuccess: () =>
      cache.invalidateQueries({ queryKey: ["work-hub", "admin"] }),
  });
  const button = (label: string, onPress: () => void, disabled = false) => (
    <ProfileMiniCardButton
      style={{ marginTop: 0, paddingHorizontal: 12 }}
      borderColor={primary}
      onPress={onPress}
      disabled={disabled}
    >
      {label}
    </ProfileMiniCardButton>
  );
  const field = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    multiline = false,
  ) => (
    <View style={{ gap: 4 }}>
      <Text style={copy}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholder={
          multiline ? "Operational announcement" : "Announcement title"
        }
        placeholderTextColor="#b3b3b3"
        value={value}
        onChangeText={onChange}
        multiline={multiline}
        style={[
          copy,
          {
            fontSize: width <= 600 ? 16 : 14,
            lineHeight: 20,
            height: multiline ? 88 : 44,
            borderWidth: 1,
            borderColor: primary,
            borderRadius: 8,
            backgroundColor: "#303034",
            paddingVertical: multiline ? 10 : 8,
            paddingHorizontal: 12,
            textAlignVertical: multiline ? "top" : undefined,
          },
        ]}
      />
    </View>
  );
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 12 }}>
        {field("Announcement title", draft.title, (title) =>
          setDraft({ ...draft, title }),
        )}
        {field(
          "Announcement body",
          draft.body,
          (body) => setDraft({ ...draft, body }),
          true,
        )}
        <FleetChoiceField
          compact
          compactHeight={44}
          compactFontSize={width <= 600 ? 16 : 14}
          labelLineHeight={18.2}
          compactRadius={999}
          labelGap={4}
          accessibilityLabel="Announcement crew"
          compactBackgroundColor="#303034"
          label="Crew"
          value={draft.crewId}
          options={[
            { id: "", label: "Choose a work crew" },
            ...crews
              .filter((crew) => !crew.expired)
              .map((crew) => ({ id: crew.id, label: crew.name })),
          ]}
          onChange={(crewId) => setDraft({ ...draft, crewId })}
        />
        <FleetChoiceField
          compact
          compactHeight={44}
          compactFontSize={width <= 600 ? 16 : 14}
          labelLineHeight={18.2}
          compactRadius={999}
          labelGap={4}
          compactBackgroundColor="#303034"
          label="Announcement priority"
          value={draft.urgency}
          options={[
            { id: "normal", label: "Normal" },
            { id: "urgent", label: "Urgent — notify recipients" },
          ]}
          onChange={(urgency) => setDraft({ ...draft, urgency })}
        />
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel="Require acknowledgement"
            accessibilityState={{ checked: draft.acknowledgementRequired }}
            onPress={() =>
              setDraft({
                ...draft,
                acknowledgementRequired: !draft.acknowledgementRequired,
              })
            }
            style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
          >
            <BrandedCheckboxMark checked={draft.acknowledgementRequired} />
            <Text style={[copy, { fontSize: 12, lineHeight: 16.8 }]}>
              Require acknowledgement
            </Text>
          </Pressable>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "flex-end",
              gap: 8,
              marginLeft: "auto",
            }}
          >
            {button(
              "Send announcement",
              () => publish.mutate(),
              !draft.crewId ||
                !draft.title.trim() ||
                !draft.body.trim() ||
                publish.isPending,
            )}
            {button("Cancel", onCancel, publish.isPending)}
          </View>
        </View>
      </View>
      {!!(publish.error ?? acknowledge.error) && (
        <Text accessibilityRole="alert" style={copy}>
          {(publish.error ?? acknowledge.error)?.message}
        </Text>
      )}
      {query.data?.announcements
        ?.filter((row) => row.workCrewId)
        .map((row) => (
          <View
            key={row.id}
            style={{
              padding: 12,
              borderWidth: 1,
              borderColor: "#3a3a3a",
              borderRadius: 8,
            }}
          >
            <Text
              style={[copy, { fontFamily: "Inter_700Bold", fontWeight: "700" }]}
            >
              {row.title}
            </Text>
            <Text
              style={[copy, { fontSize: 14, lineHeight: 20, color: "#b3b3b3" }]}
            >
              {row.body}
            </Text>
            {row.acknowledgementRequired && (
              <View style={{ marginTop: 8 }}>
                {button("Acknowledge", () => acknowledge.mutate(row.id))}
              </View>
            )}
          </View>
        ))}
    </View>
  );
}
