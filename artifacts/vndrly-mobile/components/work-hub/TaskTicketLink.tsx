import React, { useRef, useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope, isAuthScopeCurrent } from "@/lib/auth";
import { mobileCommandEnvelope, mobileOwner } from "@/lib/work-hub-mobile";
import TaskTicketPicker, { type TaskTicketSelection } from "./TaskTicketPicker";
import TaskActionPopover, { type TaskActionAnchor } from "./TaskActionPopover";
import WorkHubMiniCardButton from "./WorkHubMiniCardButton";

type Props = { taskId: string; title: string; linked?: boolean };
export default function TaskTicketLink(props: Props) {
  const { user, activeMembershipId } = useAuth();
  return (
    <TicketLink
      key={JSON.stringify([
        user?.id,
        activeMembershipId,
        user?.vendorId,
        user?.partnerId,
        props.taskId,
      ])}
      {...props}
    />
  );
}
function TicketLink({ taskId, title, linked }: Props) {
  const { width } = useWindowDimensions(),
    [contentWidth, setContentWidth] = useState(0);
  const { user } = useAuth(),
    owner = mobileOwner(user),
    colors = useColors(),
    cache = useQueryClient();
  const [scope] = useState(captureAuthScope),
    [anchor, setAnchor] = useState<TaskActionAnchor | null>(null),
    [saved, setSaved] = useState(false),
    [selection, setSelection] = useState<TaskTicketSelection | null>(null);
  const trigger = useRef<View>(null),
    attempt = useRef<{ fingerprint: string; operationId: string } | null>(null);
  const path = `/api/work-hub/tasks/${encodeURIComponent(taskId)}/ticket-link`;
  const link = useMutation({
    mutationFn: async () => {
      if (!selection?.serviceIds.length)
        throw Error("Select the ticket services for this task.");
      const ticket = await apiFetch<{
        owner: { type: "vendor" | "partner"; id: number };
        taskVersion: number;
      }>(`${path}?number=${selection.ticketId}`, {}, scope);
      const payload = { ...selection, minutesWorked: 0 },
        fingerprint = JSON.stringify([payload, ticket.taskVersion]);
      if (attempt.current?.fingerprint !== fingerprint)
        attempt.current = { fingerprint, operationId: randomUUID() };
      return apiFetch(
        path,
        {
          method: "POST",
          body: JSON.stringify(
            mobileCommandEnvelope(
              ticket.owner,
              payload,
              ticket.taskVersion,
              { kind: "organization", id: ticket.owner.id },
              attempt.current.operationId,
            ),
          ),
        },
        scope,
      );
    },
    onSuccess: () => {
      if (!isAuthScopeCurrent(scope)) return;
      setSaved(true);
      setAnchor(null);
      void cache.invalidateQueries({
        queryKey: ["work-hub", "dashboard-tasks"],
      });
      void cache.invalidateQueries({
        queryKey: ["ticket-linked-tasks", selection?.ticketId],
      });
    },
  });
  const label =
    linked || saved ? "Task already linked to a ticket" : "Link task to ticket";
  return (
    <>
      <View ref={trigger} collapsable={false}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${title}`}
          disabled={linked || saved || !owner}
          onPress={(event) => {
            event.stopPropagation();
            trigger.current?.measureInWindow((x, y, width, height) =>
              setAnchor({ x, y, width, height }),
            );
          }}
          style={{
            width: 24,
            height: 24,
            alignItems: "center",
            justifyContent: "center",
            opacity: linked || saved || !owner ? 0.5 : 1,
          }}
        >
          <Feather name="plus" size={16} color={colors.primary} />
        </Pressable>
      </View>
      <TaskActionPopover
        anchor={anchor}
        label={label}
        padding={10}
        assignmentWidth={Math.min(
          width - 24,
          contentWidth ? contentWidth + 24 : 332,
        )}
        alignStart
        busy={link.isPending}
        onClose={() => {
          if (!link.isPending) setAnchor(null);
        }}
      >
        {owner && (
          <TaskTicketPicker
            owner={owner}
            value={selection}
            onChange={setSelection}
            disabled={link.isPending}
            onContentWidth={setContentWidth}
          />
        )}
        {!!link.error && (
          <Text
            accessibilityRole="alert"
            style={{
              color: "#fca5a5",
              fontFamily: "Inter_400Regular",
              fontSize: 13,
              lineHeight: 20,
            }}
          >
            {link.error.message}
          </Text>
        )}
        <View style={{ marginTop: 12, alignItems: "flex-end" }}>
          <WorkHubMiniCardButton
            disabled={!selection?.serviceIds.length || link.isPending}
            onPress={() => link.mutate()}
          >
            Attach to ticket
          </WorkHubMiniCardButton>
        </View>
      </TaskActionPopover>
    </>
  );
}
