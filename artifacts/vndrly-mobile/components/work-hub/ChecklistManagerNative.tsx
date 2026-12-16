import React, { useRef, useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import {
  ModalPressable as Pressable,
  ModalTextInput as TextInput,
} from "@/components/ModalDraft";
import VendorEditFlyoutNative from "@/components/VendorEditFlyoutNative";
import FleetChoiceField from "@/components/FleetChoiceField";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { captureAuthScope, isAuthScopeCurrent } from "@/lib/auth";
import { mobileCommandEnvelope, mobileOwner } from "@/lib/work-hub-mobile";
import WorkHubIcon from "./WorkHubIcon";
import TaskActionPopover, { type TaskActionAnchor } from "./TaskActionPopover";

type WorkType = { id: number; name: string };
type Checklist = {
  id: string;
  name: string;
  currentVersion: number;
  workTypeId: number | null;
  workTypeName?: string | null;
  definition: { id: string; label: string; type: string; required: boolean }[];
};
const copy = {
  color: "#ececec",
  fontFamily: "Inter_400Regular",
  fontSize: 14,
  lineHeight: 20,
} as const;
export default function ChecklistManagerNative({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { user } = useAuth(),
    owner = mobileOwner(user),
    { primary } = useColors(),
    { width } = useWindowDimensions(),
    cache = useQueryClient(),
    [scope] = useState(captureAuthScope);
  const query = useQuery({
    queryKey: [
      "work-hub",
      "admin",
      user?.id,
      user?.activeMembershipId,
      user?.vendorId,
      user?.partnerId,
    ],
    queryFn: () =>
      apiFetch<{ checklists: Checklist[]; workTypes: WorkType[] }>(
        "/api/work-hub/admin/checklists",
        {},
        scope,
      ),
    enabled: visible,
    retry: false,
  });
  const [selected, setSelected] = useState(""),
    [editing, setEditing] = useState<Checklist | null>(null),
    [creator, setCreator] = useState(false),
    [anchor, setAnchor] = useState<TaskActionAnchor | null>(null),
    [form, setForm] = useState({ name: "", fields: "", workTypeId: "" }),
    [gridWidth, setGridWidth] = useState(0);
  const actionsTrigger = useRef<View>(null);
  const workTypeMap = new Map<string, WorkType>();
  for (const row of [...(query.data?.workTypes ?? [])].sort(
    (a, b) => a.id - b.id,
  )) {
    const name = row.name.trim().toLocaleLowerCase();
    if (!workTypeMap.has(name)) workTypeMap.set(name, row);
  }
  const workTypes = [...workTypeMap.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const publish = useMutation({
    mutationFn: () => {
      if (!owner) throw Error("Company context required.");
      return apiFetch(
        editing
          ? `/api/work-hub/admin/checklists/${editing.id}`
          : "/api/work-hub/admin/checklists",
        {
          method: editing ? "PATCH" : "POST",
          body: JSON.stringify(
            mobileCommandEnvelope(
              owner,
              {
                name: form.name,
                workTypeId:
                  form.workTypeId === "other" ? null : Number(form.workTypeId),
                definition: form.fields
                  .split("\n")
                  .filter(Boolean)
                  .map((label, index) => ({
                    id: `field-${index + 1}`,
                    label,
                    type: "checkbox",
                    required: true,
                  })),
              },
              editing?.currentVersion,
              { kind: "organization", id: owner.id },
              randomUUID(),
            ),
          ),
        },
        scope,
      );
    },
    onSuccess: () => {
      if (!isAuthScopeCurrent(scope)) return;
      setCreator(false);
      setEditing(null);
      setForm({ name: "", fields: "", workTypeId: "" });
      void cache.invalidateQueries({ queryKey: ["work-hub", "admin"] });
    },
  });
  const remove = useMutation({
    mutationFn: () => {
      if (!owner) throw Error("Company context required.");
      return apiFetch(
        `/api/work-hub/admin/checklists/${selected}`,
        {
          method: "DELETE",
          body: JSON.stringify(
            mobileCommandEnvelope(
              owner,
              {},
              undefined,
              { kind: "organization", id: owner.id },
              randomUUID(),
            ),
          ),
        },
        scope,
      );
    },
    onSuccess: () => {
      if (!isAuthScopeCurrent(scope)) return;
      setSelected("");
      void cache.invalidateQueries({ queryKey: ["work-hub", "admin"] });
    },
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
      <Text style={[copy, { fontSize: 13, lineHeight: 18.2 }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        multiline={multiline}
        style={[
          copy,
          {
            fontSize: width <= 600 ? 16 : 14,
            height: multiline ? 122 : 44,
            minHeight: multiline ? 122 : 44,
            paddingHorizontal: 12,
            paddingVertical: multiline ? 10 : 8,
            borderWidth: 1,
            borderColor: primary,
            borderRadius: 8,
            backgroundColor: "#303034",
            textAlignVertical: multiline ? "top" : undefined,
          },
        ]}
      />
    </View>
  );
  return (
    <VendorEditFlyoutNative
      visible={visible}
      title="Modify checklists"
      showDefaultFooter
      onClose={onClose}
    >
      <View
        role="region"
        accessibilityLabel="Created checklists"
        style={{
          borderWidth: 2,
          borderColor: primary,
          borderRadius: 16,
          backgroundColor: "#242426",
        }}
      >
        <View
          style={{
            padding: 16,
            paddingBottom: 8,
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 8,
          }}
        >
          <View
            style={{
              flex: 1,
              minWidth: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
            }}
          >
            <WorkHubIcon name="list-checks" color={primary} />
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
              Created checklists
            </Text>
          </View>
          <View
            style={{
              maxWidth: "60%",
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "flex-end",
              gap: 8,
            }}
          >
            {button("Create checklist", () => {
              publish.reset();
              setEditing(null);
              setForm({ name: "", fields: "", workTypeId: "" });
              setCreator(true);
            })}
            <View ref={actionsTrigger} collapsable={false}>
              {button(
                "Edit/Delete",
                () =>
                  actionsTrigger.current?.measureInWindow(
                    (x, y, width, height) => setAnchor({ x, y, width, height }),
                  ),
                !selected || remove.isPending,
              )}
            </View>
          </View>
        </View>
        <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
          {!!query.error && (
            <Text accessibilityRole="alert" style={copy}>
              {query.error.message}
            </Text>
          )}
          {!!remove.error && (
            <Text accessibilityRole="alert" style={copy}>
              {remove.error.message}
            </Text>
          )}
          {query.isPending && (
            <Text style={[copy, { color: "#b3b3b3" }]}>
              Loading checklists…
            </Text>
          )}
          {!query.isPending &&
            !query.isError &&
            !query.data?.checklists?.length && (
              <Text style={[copy, { color: "#b3b3b3" }]}>
                No created checklists yet.
              </Text>
            )}
          <View
            onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}
            style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}
          >
            {query.data?.checklists?.map((row) => (
              <Pressable
                key={row.id}
                accessibilityRole="radio"
                accessibilityLabel={`Select ${row.name}`}
                accessibilityState={{ selected: selected === row.id }}
                onPress={() => {
                  setSelected(row.id);
                  remove.reset();
                }}
                style={{
                  width:
                    width >= 640 && gridWidth ? (gridWidth - 12) / 2 : "100%",
                  padding: 16,
                  borderWidth: 1,
                  borderColor: "#3a3a3a",
                  borderRadius: 8,
                  gap: 4,
                }}
              >
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
                >
                  <View
                    style={{
                      width: 18,
                      height: 18,
                      borderWidth: 1,
                      borderColor: primary,
                      borderRadius: 9,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {selected === row.id && (
                      <View
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 5,
                          backgroundColor: primary,
                        }}
                      />
                    )}
                  </View>
                  <Text
                    style={[
                      copy,
                      {
                        fontSize: 12,
                        lineHeight: 18,
                        color: "#b3b3b3",
                        textTransform: "uppercase",
                      },
                    ]}
                  >
                    Checklist · v{row.currentVersion}
                  </Text>
                </View>
                <NativeCardHeading title={row.name} />
                <Text
                  style={[
                    copy,
                    { fontSize: 12, lineHeight: 18, color: "#b3b3b3" },
                  ]}
                >
                  {row.definition?.length ?? 0} items
                </Text>
                <Text style={[copy, { marginTop: 8, color: "#b3b3b3" }]}>
                  Work type:{" "}
                  {workTypes.find((item) => item.id === row.workTypeId)?.name ??
                    row.workTypeName ??
                    "Other"}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
      <TaskActionPopover
        anchor={anchor}
        label="Checklist actions"
        assignmentWidth={160}
        busy={remove.isPending}
        onClose={() => setAnchor(null)}
      >
        <View style={{ gap: 8 }}>
          {button("Edit", () => {
            const row = query.data?.checklists.find(
              (item) => item.id === selected,
            );
            if (!row) return;
            const workType = workTypes.find(
              (item) =>
                item.id === row.workTypeId || item.name === row.workTypeName,
            );
            publish.reset();
            setEditing(row);
            setForm({
              name: row.name,
              fields: (row.definition ?? [])
                .map((item) => item.label)
                .join("\n"),
              workTypeId:
                row.workTypeId == null
                  ? "other"
                  : String(workType?.id ?? row.workTypeId),
            });
            setAnchor(null);
            setCreator(true);
          })}
          {button("Delete", () => {
            setAnchor(null);
            remove.mutate();
          })}
        </View>
      </TaskActionPopover>
      <VendorEditFlyoutNative
        visible={creator}
        title={editing ? "Edit checklist" : "Create checklist"}
        busy={publish.isPending}
        draftValue={form}
        onClose={() => setCreator(false)}
      >
        <View style={{ gap: 12 }}>
          {field("Name", form.name, (name) => setForm({ ...form, name }))}
          {field(
            "Fields (one per line)",
            form.fields,
            (fields) => setForm({ ...form, fields }),
            true,
          )}
          {!!publish.error && (
            <Text accessibilityRole="alert" style={copy}>
              {publish.error.message}
            </Text>
          )}
          <FleetChoiceField
            compact
            compactHeight={44}
            compactFontSize={width <= 600 ? 16 : 14}
            compactRadius={999}
            compactBackgroundColor="#303034"
            labelGap={4}
            labelLineHeight={18.2}
            label="Work type"
            value={form.workTypeId}
            disabled={query.isPending || query.isError}
            options={[
              { id: "", label: "Select work type" },
              { id: "other", label: "Other" },
              ...workTypes.map((row) => ({
                id: String(row.id),
                label: row.name,
              })),
            ]}
            onChange={(workTypeId) => setForm({ ...form, workTypeId })}
          />
          {form.workTypeId === "other" && (
            <Text style={[copy, { color: "#b3b3b3" }]}>
              No work type attached.
            </Text>
          )}
          {!query.isPending && !query.isError && !workTypes.length && (
            <Text style={[copy, { color: "#b3b3b3" }]}>
              No work types are available in your company catalog.
            </Text>
          )}
          <View
            style={{
              flexDirection: "row",
              justifyContent: "flex-end",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            {button(
              editing ? "Save changes" : "Create checklist",
              () => publish.mutate(),
              !owner ||
                publish.isPending ||
                !form.workTypeId ||
                !form.name.trim(),
            )}
            {button("Cancel", () => setCreator(false), publish.isPending)}
          </View>
        </View>
      </VendorEditFlyoutNative>
    </VendorEditFlyoutNative>
  );
}
import NativeCardHeading from "./NativeCardHeading";
