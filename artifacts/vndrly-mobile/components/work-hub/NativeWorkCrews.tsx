import { BrandedCheckboxMark } from "@/components/BrandedCheckbox";
import React, { useRef, useState } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import {
  ModalPressable as Pressable,
  ModalTextInput as TextInput,
} from "@/components/ModalDraft";
import VendorEditFlyoutNative from "@/components/VendorEditFlyoutNative";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope, isAuthScopeCurrent } from "@/lib/auth";
import { mobileCommandEnvelope, mobileOwner } from "@/lib/work-hub-mobile";
import WorkHubIcon from "./WorkHubIcon";
import TaskDueField from "./TaskDueField";
import StaffingCrewAnnouncements from "./StaffingCrewAnnouncements";

export type NativeWorkCrew = {
  id: string;
  name: string;
  purpose: string;
  noExpiry: boolean;
  expiresAt: string | null;
  expired: boolean;
  members: { userId: number; name: string }[];
};
type Workspace = {
  canManage: boolean;
  workers: { userId: number; name: string; lastName?: string | null }[];
  crews: NativeWorkCrew[];
};
const copy = {
  color: "#ececec",
  fontFamily: "Inter_400Regular",
  fontSize: 14,
  lineHeight: 20,
} as const;
export default function NativeWorkCrews() {
  const { user } = useAuth(),
    owner = mobileOwner(user),
    { primary } = useColors(),
    { width } = useWindowDimensions(),
    cache = useQueryClient(),
    [scope] = useState(captureAuthScope);
  const query = useQuery({
    queryKey: [
      "work-hub",
      "work-crews",
      user?.id,
      user?.activeMembershipId,
      user?.vendorId,
      user?.partnerId,
    ],
    queryFn: () => apiFetch<Workspace>("/api/work-hub/work-crews", {}, scope),
    enabled: !!user,
    refetchInterval: 15000,
    retry: false,
  });
  const [creating, setCreating] = useState(false),
    [announcing, setAnnouncing] = useState(false),
    [search, setSearch] = useState(""),
    [selected, setSelected] = useState<NativeWorkCrew | null>(null),
    [saved, setSaved] = useState(""),
    [poolWidth, setPoolWidth] = useState(0);
  const empty = {
      name: "",
      purpose: "",
      userIds: [] as number[],
      noExpiry: false,
    },
    [draft, setDraft] = useState(empty),
    [job, setJob] = useState({ title: "", description: "", dueAt: "" });
  const operations = useRef(
    new Map<string, ReturnType<typeof mobileCommandEnvelope>>(),
  );
  const envelope = (kind: string, payload: unknown) => {
    if (!owner) throw Error("Company context required.");
    const key = JSON.stringify([owner, kind, payload]);
    if (!operations.current.has(key))
      operations.current.set(
        key,
        mobileCommandEnvelope(
          owner,
          payload,
          undefined,
          { kind: "organization", id: owner.id },
          randomUUID(),
        ),
      );
    return operations.current.get(key)!;
  };
  const create = useMutation({
    mutationFn: () =>
      apiFetch<{ resource: { name: string } }>(
        "/api/work-hub/work-crews",
        { method: "POST", body: JSON.stringify(envelope("create", draft)) },
        scope,
      ),
    onSuccess: (result) => {
      if (!isAuthScopeCurrent(scope)) return;
      setSaved(`Work crew “${result.resource.name}” created.`);
      setCreating(false);
      setDraft(empty);
      operations.current.clear();
      void cache.invalidateQueries({ queryKey: ["work-hub", "work-crews"] });
    },
  });
  const assign = useMutation({
    mutationFn: () =>
      apiFetch<{ resource: { memberCount: number } }>(
        `/api/work-hub/work-crews/${selected!.id}/assign`,
        {
          method: "POST",
          body: JSON.stringify(
            envelope(selected!.id, {
              title: job.title,
              description: job.description,
              dueAt: job.dueAt ? new Date(job.dueAt).toISOString() : null,
            }),
          ),
        },
        scope,
      ),
    onSuccess: (result) => {
      if (!isAuthScopeCurrent(scope)) return;
      setSaved(
        `Job assigned to all ${result.resource.memberCount} crew members.`,
      );
      setSelected(null);
      setJob({ title: "", description: "", dueAt: "" });
      operations.current.clear();
      void cache.invalidateQueries({ queryKey: ["work-hub"] });
    },
  });
  const collator = new Intl.Collator(undefined, { sensitivity: "base" }),
    workers = [...(query.data?.workers ?? [])].sort(
      (a, b) =>
        collator.compare(
          a.lastName?.trim() || a.name.trim().split(/\s+/).at(-1) || a.name,
          b.lastName?.trim() || b.name.trim().split(/\s+/).at(-1) || b.name,
        ) || collator.compare(a.name, b.name),
    ),
    filtered = workers.filter((worker) =>
      worker.name.toLowerCase().includes(search.trim().toLowerCase()),
    ),
    crews = (query.data?.crews ?? []).filter((crew) => !crew.expired);
  const columns = Math.min(
      filtered.length || 1,
      Math.max(1, Math.floor((poolWidth + 8) / 168)),
    ),
    workerWidth = poolWidth
      ? (poolWidth - 8 * (columns - 1)) / columns
      : undefined;
  const button = (label: string, action: () => void, disabled = false) => (
    <ProfileMiniCardButton
      style={{ marginTop: 0, paddingHorizontal: 12 }}
      borderColor={primary}
      disabled={disabled}
      onPress={action}
    >
      {label}
    </ProfileMiniCardButton>
  );
  const field = (
    label: string,
    value: string,
    change: (value: string) => void,
    multiline = false,
    maxLength?: number,
  ) => (
    <View style={{ gap: 4 }}>
      <Text style={[copy, { fontSize: 13, lineHeight: 18.2 }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={change}
        multiline={multiline}
        maxLength={maxLength}
        style={[
          copy,
          {
            fontSize: width <= 600 ? 16 : 14,
            height: multiline ? 88 : 44,
            minHeight: multiline ? 88 : 44,
            borderWidth: 1,
            borderColor: primary,
            borderRadius: 8,
            paddingHorizontal: 12,
            paddingVertical: multiline ? 10 : 8,
            backgroundColor: "#303034",
            textAlignVertical: multiline ? "top" : undefined,
          },
        ]}
      />
    </View>
  );
  const check = (
    label: string,
    checked: boolean,
    onPress: () => void,
    worker = false,
    workerWidth?: number,
  ) => (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        ...(worker
          ? {
              width: workerWidth,
              minHeight: 36,
              paddingVertical: 6,
              paddingHorizontal: 8,
              borderWidth: 1,
              borderColor: checked ? primary : "#ffffff26",
              borderRadius: 8,
              backgroundColor: "#303034",
              overflow: "hidden" as const,
            }
          : {}),
      }}
    >
      {worker && checked && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: primary,
            opacity: 0.12,
          }}
        />
      )}
      <BrandedCheckboxMark checked={checked} />
      <Text
        style={[
          copy,
          {
            fontSize: worker ? 13 : 12,
            lineHeight: worker ? 18.2 : 16.8,
            flexShrink: 1,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View accessibilityLabel="Work crews" style={{ gap: 16 }}>
      {!!saved && (
        <Text accessibilityRole="text" style={copy}>
          {saved}
        </Text>
      )}
      <View
        accessibilityLabel="Current work crews"
        style={{
          padding: 16,
          gap: 16,
          borderWidth: 2,
          borderColor: primary,
          borderRadius: 16,
          backgroundColor: "#242426",
        }}
      >
        <View
          style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <View
              style={{ flexDirection: "row", gap: 8, alignItems: "center" }}
            >
              <WorkHubIcon name="users" color={primary} />
              <Text
                accessibilityRole="header"
                style={[
                  copy,
                  {
                    fontFamily: "Inter_700Bold",
                    fontWeight: "700",
                    fontSize: 17,
                    lineHeight: 22,
                  },
                ]}
              >
                Current work crews
              </Text>
            </View>
            <Text
              style={[
                copy,
                {
                  fontSize: 12,
                  lineHeight: 18,
                  color: "#b3b3b3",
                  marginLeft: 28,
                },
              ]}
            >
              All work crews expire after 30 days of disuse.
            </Text>
          </View>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "flex-end",
              gap: 12,
              maxWidth: "60%",
            }}
          >
            {button(
              "Create work crew",
              () => {
                setCreating(true);
                setSaved("");
              },
              query.data?.canManage === false,
            )}
            {button(
              "Crew announcements",
              () => setAnnouncing(true),
              !owner || query.data?.canManage === false,
            )}
          </View>
        </View>
        <View style={{ paddingLeft: 28, gap: 12 }}>
          {query.isError && (
            <Text accessibilityRole="alert" style={copy}>
              Could not load work crews. Try again.
            </Text>
          )}
          {crews.map((crew) => (
            <View
              key={crew.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                padding: 12,
                borderWidth: 1,
                borderColor: "#ffffff26",
                borderRadius: 16,
              }}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={[
                    copy,
                    { fontFamily: "Inter_600SemiBold", fontWeight: "600" },
                  ]}
                  numberOfLines={1}
                >
                  {crew.name}
                </Text>
                <Text style={[copy, { color: "#b3b3b3" }]} numberOfLines={1}>
                  {crew.members.map((member) => member.name).join(", ")}
                </Text>
                <Text
                  style={[
                    copy,
                    { fontSize: 12, lineHeight: 18, color: "#b3b3b3" },
                  ]}
                >
                  {crew.noExpiry
                    ? "Does not expire"
                    : `Expires ${new Date(crew.expiresAt!).toLocaleDateString()}`}
                </Text>
              </View>
              {button(
                "Assign job",
                () => {
                  setSelected(crew);
                  setSaved("");
                },
                crew.expired,
              )}
            </View>
          ))}
          {!query.isPending && !query.isError && !crews.length && (
            <Text style={[copy, { color: "#b3b3b3" }]}>
              No current work crews.
            </Text>
          )}
        </View>
        {!!selected && (
          <View
            accessibilityLabel="Assign job to crew"
            style={{
              paddingTop: 16,
              borderTopWidth: 1,
              borderTopColor: "#ffffff26",
              gap: 12,
            }}
          >
            <Text style={[copy, { fontFamily: "Inter_600SemiBold" }]}>
              Assign job to {selected.name}
            </Text>
            <Text style={[copy, { color: "#b3b3b3" }]}>
              {selected.members.map((member) => member.name).join(", ")}
            </Text>
            {field(
              "Job title",
              job.title,
              (title) => setJob({ ...job, title }),
              false,
              200,
            )}
            {field(
              "Job details",
              job.description,
              (description) => setJob({ ...job, description }),
              true,
            )}
            <TaskDueField
              label="Due date"
              controlHeight={44}
              blankWhenEmpty={false}
              value={job.dueAt}
              onChange={(dueAt) => setJob({ ...job, dueAt })}
              disabled={assign.isPending}
            />
            {!!assign.error && (
              <Text accessibilityRole="alert" style={copy}>
                {assign.error.message}
              </Text>
            )}
            <View style={{ flexDirection: "row", gap: 8 }}>
              {button(
                "Assign to whole crew",
                () => assign.mutate(),
                !job.title.trim() || assign.isPending,
              )}
              {button("Cancel", () => setSelected(null), assign.isPending)}
            </View>
          </View>
        )}
      </View>
      <VendorEditFlyoutNative
        visible={creating}
        title="Create work crew"
        description="Crews expire after 30 days without a job assignment. Assigning a job restarts the clock."
        busy={create.isPending}
        draftValue={draft}
        onClose={() => setCreating(false)}
      >
        <View accessibilityLabel="Create work crew" style={{ gap: 12 }}>
          {query.isError && (
            <Text accessibilityRole="alert" style={copy}>
              Could not load the company worker pool. Try again.
            </Text>
          )}
          {field(
            "Crew name",
            draft.name,
            (name) => setDraft({ ...draft, name }),
            false,
            120,
          )}
          {field(
            "Purpose",
            draft.purpose,
            (purpose) => setDraft({ ...draft, purpose }),
            true,
            2000,
          )}
          <View>
            <Text
              style={[
                copy,
                {
                  fontFamily: "Inter_600SemiBold",
                  fontSize: 13,
                  lineHeight: 16,
                  marginBottom: 4,
                },
              ]}
            >
              Company workers
            </Text>
            <TextInput
              accessibilityLabel="Find company workers"
              placeholder="Search workers"
              placeholderTextColor="#b3b3b3"
              value={search}
              onChangeText={setSearch}
              style={[
                copy,
                {
                  fontSize: width <= 600 ? 16 : 14,
                  height: 44,
                  borderWidth: 1,
                  borderColor: primary,
                  borderRadius: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  backgroundColor: "#303034",
                },
              ]}
            />
            <View
              onLayout={(event) => setPoolWidth(event.nativeEvent.layout.width)}
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 8,
                marginVertical: 8,
              }}
            >
              {query.isPending && (
                <Text style={copy}>Loading company workers…</Text>
              )}
              {filtered.map((worker) => (
                <React.Fragment key={worker.userId}>
                  {check(
                    `${worker.name}${worker.userId === user?.id ? " (you)" : ""}`,
                    draft.userIds.includes(worker.userId),
                    () =>
                      setDraft({
                        ...draft,
                        userIds: draft.userIds.includes(worker.userId)
                          ? draft.userIds.filter((id) => id !== worker.userId)
                          : [...draft.userIds, worker.userId],
                      }),
                    true,
                    workerWidth,
                  )}
                </React.Fragment>
              ))}
            </View>
            <Text
              style={[
                copy,
                { fontSize: 12, lineHeight: 16.8, color: "#b3b3b3" },
              ]}
            >
              {draft.userIds.length} selected
            </Text>
          </View>
          {!!create.error && (
            <Text accessibilityRole="alert" style={copy}>
              {create.error.message}
            </Text>
          )}
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 8,
              alignItems: "center",
            }}
          >
            {check("Do not expire", draft.noExpiry, () =>
              setDraft({ ...draft, noExpiry: !draft.noExpiry }),
            )}
            <View style={{ marginLeft: "auto", flexDirection: "row", gap: 8 }}>
              {button(
                "Create work crew",
                () => create.mutate(),
                !owner ||
                  !draft.name.trim() ||
                  !draft.userIds.length ||
                  create.isPending ||
                  !query.data,
              )}
              {button("Cancel", () => setCreating(false), create.isPending)}
            </View>
          </View>
        </View>
      </VendorEditFlyoutNative>
      <VendorEditFlyoutNative
        visible={announcing}
        title="Crew announcements"
        onClose={() => setAnnouncing(false)}
      >
        {owner && (
          <StaffingCrewAnnouncements
            owner={owner}
            crews={crews}
            onCancel={() => setAnnouncing(false)}
          />
        )}
      </VendorEditFlyoutNative>
    </View>
  );
}
