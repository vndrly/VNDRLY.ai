import React, { useState } from "react";
import { View, Text, Pressable } from "react-native";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/hooks/use-auth";
import { useFormCampaigns } from "@/lib/use-form-campaigns";
import ChecklistManagerNative from "@/components/work-hub/ChecklistManagerNative";
import NativeWorkCrews from "@/components/work-hub/NativeWorkCrews";
import CreateTaskButton from "@/components/work-hub/CreateTaskButton";
import HomeDashboardTasks from "@/components/work-hub/HomeDashboardTasks";
import MyTasksCard from "@/components/work-hub/MyTasksCard";
import WorkHubIcon from "@/components/work-hub/WorkHubIcon";
type Row = Record<string, any>;
export function ManagedCrews() {
  const { primary } = useColors(),
    { user } = useAuth();
  const member = user?.availableMemberships?.find(
    (m) => m.id === user.activeMembershipId,
  );
  const canManage =
    !user?.managedSubcontractor &&
    (user?.role === "admin" ||
      member?.role === "admin" ||
      user?.vendorRole === "office" ||
      user?.vendorRole === "both");
  const tasks = useFormCampaigns("/api/work-hub/tasks", (v) => v as Row[]),
    required = useFormCampaigns(
      "/api/work-hub/required-actions",
      (v) => v as { checklists: { instance: Row; template: Row }[] },
    );
  const [modifyOpen, setModifyOpen] = useState(false),
    [notice, setNotice] = useState("");
  const text = {
    color: "#ececec",
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
  } as const;
  const button = (label: string, action: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={action}
      style={{
        height: 32,
        minHeight: 32,
        paddingHorizontal: 12,
        borderWidth: 1,
        borderColor: primary,
        borderRadius: 8,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text style={[text, { fontSize: 12, lineHeight: 16, fontWeight: "400" }]}>
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View testID="native-managed-crews-cards" style={{ gap: 12 }}>
      <NativeWorkCrews />
      <HomeDashboardTasks
        webCard
        ticketAttribution
        action={
          canManage ? (
            <CreateTaskButton onSaved={() => tasks.reload()} />
          ) : undefined
        }
      />
      <MyTasksCard />
      <View
        style={{
          padding: 16,
          borderWidth: 2,
          borderColor: primary,
          borderRadius: 16,
          backgroundColor: "#242426",
          gap: 12,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <WorkHubIcon name="list-checks" color={primary} />
          <Text
            accessibilityRole="header"
            style={[
              text,
              {
                flex: 1,
                fontFamily: "Inter_700Bold",
                fontWeight: "700",
                fontSize: 17,
                lineHeight: 22,
              },
            ]}
          >
            My Checklists
          </Text>
          {canManage && button("Modify", () => setModifyOpen(true))}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          {required.data?.checklists?.map(({ instance, template }) => (
            <View
              key={instance.id}
              style={{
                borderWidth: 1,
                borderColor: "#3a3a3a",
                borderRadius: 8,
                padding: 16,
                gap: 4,
                flexGrow: 1,
                minWidth: 220,
              }}
            >
              <Text
                style={[
                  text,
                  {
                    color: "#b3b3b3",
                    fontSize: 12,
                    lineHeight: 18,
                    textTransform: "uppercase",
                  },
                ]}
              >
                Checklist · {instance.status}
              </Text>
              <NativeCardHeading title={template.name} />
              <Text style={[text, { fontSize: 12, lineHeight: 18 }]}>
                {instance.snapshot?.length ?? 0} items · Due{" "}
                {instance.dueAt
                  ? new Date(instance.dueAt).toLocaleString()
                  : "No date"}
              </Text>
              {instance.status !== "completed" &&
                button(
                  "Complete checklist",
                  () => {
                    setNotice("");
                    void required
                      .send(
                        `/api/work-hub/checklists/${encodeURIComponent(instance.id)}/respond`,
                        {
                          responses: Object.fromEntries(
                            (instance.snapshot ?? []).map((field: Row) => [
                              field.id,
                              true,
                            ]),
                          ),
                          complete: true,
                        },
                      )
                      .then(() => required.reload())
                      .catch((error) => setNotice(error.message));
                  },
                  required.busy,
                )}
            </View>
          ))}
        </View>
        {!required.loading &&
          required.data &&
          !required.data.checklists?.length && (
            <Text style={[text, { color: "#b3b3b3" }]}>
              No checklists assigned.
            </Text>
          )}
        {!!notice && (
          <Text accessibilityRole="alert" style={text}>
            {notice}
          </Text>
        )}
      </View>
      {canManage && (
        <ChecklistManagerNative
          visible={modifyOpen}
          onClose={() => setModifyOpen(false)}
        />
      )}
    </View>
  );
}
import NativeCardHeading from "@/components/work-hub/NativeCardHeading";
