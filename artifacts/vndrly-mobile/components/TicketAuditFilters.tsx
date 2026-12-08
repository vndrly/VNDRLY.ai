import React, { useState } from "react";
import {
  Platform,
  Text,
  TextInput,
  View,
  TouchableOpacity,
  ScrollView,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Feather } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import DismissibleModal from "./DismissibleModal";
import { useColors } from "@/hooks/useColors";
export type TicketAuditFilter = {
  kinds: string[];
  actors: string[];
  from: string;
  to: string;
};
export const emptyTicketAuditFilter: TicketAuditFilter = {
  kinds: [],
  actors: [],
  from: "",
  to: "",
};
export function ticketAuditKind(entry: {
  fromStatus: string | null;
  toStatus: string;
}) {
  if (entry.fromStatus == null)
    return entry.toStatus === "awaiting_acceptance" ? "invite_sent" : "created";
  if (entry.toStatus === "awaiting_acceptance") return "reinvited";
  if (
    entry.fromStatus === "awaiting_acceptance" &&
    entry.toStatus === "initiated"
  )
    return "accepted";
  if (entry.fromStatus === "awaiting_acceptance" && entry.toStatus === "denied")
    return "denied";
  if (entry.toStatus === "cancelled") return "cancelled";
  if (entry.fromStatus === "cancelled") return "reactivated";
  if (["submitted", "approved", "funds_dispersed"].includes(entry.fromStatus))
    return "reopened";
  return "other";
}
export function filterTicketAudit<
  T extends {
    fromStatus: string | null;
    toStatus: string;
    actorRole?: string | null;
    createdAt: string;
  },
>(entries: T[], filter: TicketAuditFilter) {
  return entries.filter(
    (entry) =>
      (!filter.kinds.length || filter.kinds.includes(ticketAuditKind(entry))) &&
      (!filter.actors.length ||
        filter.actors.includes(entry.actorRole || "system")) &&
      (!filter.from || entry.createdAt.slice(0, 10) >= filter.from) &&
      (!filter.to || entry.createdAt.slice(0, 10) <= filter.to),
  );
}
export default function TicketAuditFilters({
  value,
  onChange,
}: {
  value: TicketAuditFilter;
  onChange: (value: TicketAuditFilter) => void;
}) {
  const c = useColors(),
    { t, i18n } = useTranslation(),
    es = i18n.language.startsWith("es");
  const [open, setOpen] = useState<"kinds" | "actors" | null>(null),
    [date, setDate] = useState<"from" | "to" | null>(null);
  const kinds = [
    "created",
    "invite_sent",
    "accepted",
    "denied",
    "reinvited",
    "cancelled",
    "reactivated",
    "reopened",
    "other",
  ];
  const actors = ["admin", "partner", "vendor", "field_employee", "system"];
  const kindLabels: Record<string, string> = {
    created: t("tickets.auditCreated"),
    invite_sent: t("tickets.auditInviteSent"),
    accepted: t("tickets.auditInviteAccepted"),
    denied: t("tickets.auditInviteDenied"),
    reinvited: t("tickets.auditReinvited"),
    cancelled: t("tickets.auditCancelled"),
    reactivated: t("tickets.auditReactivated"),
    reopened: es ? "Reabierto" : "Reopened",
    other: es ? "Otro" : "Other",
  };
  const label = (type: "kinds" | "actors", id: string) =>
    type === "kinds"
      ? kindLabels[id]
      : id === "system"
        ? t("tickets.auditBySystem")
        : t(`tickets.auditRole_${id}`, { defaultValue: id });
  const field = {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 8,
    height:32,
    minHeight: 32,
    paddingHorizontal: 10,
    justifyContent: "center" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  };
  return (
    <View
      testID="ticket-audit-filters"
      style={{
        alignItems:"flex-end",
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
        marginBottom: 8,
      }}
    >
      {(["kinds", "actors"] as const).map((type) => (
        <TouchableOpacity
          key={type}
          accessibilityRole="button"
          accessibilityLabel={
            type === "kinds" ? (es ? "Tipo" : "Kind") : es ? "Actor" : "Actor"
          }
          onPress={() => setOpen(type)}
          style={field}
        >
          <Text style={{ color: c.foreground }}>
            {type === "kinds" ? (es ? "Tipo" : "Kind") : "Actor"}
            {value[type].length ? ` (${value[type].length})` : ""}
          </Text>
          <Feather name="chevron-down" size={14} color="#fff" />
        </TouchableOpacity>
      ))}
      {(["from", "to"] as const).map((key) => (
        <View key={key} style={{ gap: 4 }}>
          <Text style={{ color: c.foreground, fontSize: 12 }}>
            {key === "from" ? (es ? "Desde" : "From") : es ? "Hasta" : "To"}
          </Text>
          {Platform.OS === "web" ? (
            React.createElement("input", {
              type: "date",
              value: value[key],
              "aria-label": key === "from" ? "From" : "To",
              onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
                onChange({ ...value, [key]: event.target.value }),
              style: {
                background: "#303034",
                color: value[key] ? "white" : "transparent",
                colorScheme: "dark",
                border: "1px solid #666",
                borderRadius: 8,
                boxSizing:"border-box",
                padding:"0 8px",
                height:32,
                minHeight:32,
                maxHeight:32,
              },
            })
          ) : (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={
                key === "from" ? (es ? "Desde" : "From") : es ? "Hasta" : "To"
              }
              onPress={() => setDate(key)}
              style={[field, { minWidth: 120 }]}
            >
              <Text style={{ color: c.foreground, flex: 1 }}>
                {value[key] || " "}
              </Text>
              <Feather name="calendar" color="#fff" size={16} />
            </TouchableOpacity>
          )}
        </View>
      ))}
      {value.kinds.length > 0 ||
      value.actors.length > 0 ||
      value.from ||
      value.to ? (
        <TouchableOpacity
          onPress={() => onChange(emptyTicketAuditFilter)}
          accessibilityRole="button"
          style={field}
        >
          <Text style={{ color: c.foreground }}>
            {es ? "Limpiar" : "Clear"}
          </Text>
        </TouchableOpacity>
      ) : null}
      {date && (
        <DateTimePicker
          value={value[date] ? new Date(`${value[date]}T12:00:00`) : new Date()}
          mode="date"
          themeVariant="dark"
          onChange={(_, selected) => {
            const key = date;
            setDate(null);
            if (selected)
              onChange({
                ...value,
                [key]: `${selected.getFullYear()}-${String(selected.getMonth() + 1).padStart(2, "0")}-${String(selected.getDate()).padStart(2, "0")}`,
              });
          }}
        />
      )}
      <DismissibleModal
        visible={!!open}
        transparent
        onRequestClose={() => setOpen(null)}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "center",
            padding: 20,
            backgroundColor: "#0009",
          }}
        >
          <View
            style={{
              padding: 16,
              borderRadius: 12,
              backgroundColor: c.card,
              borderWidth: 1,
              borderColor: c.primary,
            }}
          >
            <ScrollView style={{ maxHeight: 360 }}>
              {open &&
                (open === "kinds" ? kinds : actors).map((id) => (
                  <TouchableOpacity
                    key={id}
                    accessibilityRole="checkbox"
                    aria-checked={value[open].includes(id)}
                    accessibilityState={{ checked: value[open].includes(id) }}
                    onPress={() =>
                      onChange({
                        ...value,
                        [open]: value[open].includes(id)
                          ? value[open].filter((item) => item !== id)
                          : [...value[open], id],
                      })
                    }
                    style={{
                      flexDirection: "row",
                      gap: 10,
                      paddingVertical: 12,
                    }}
                  >
                    <Feather
                      name={
                        value[open].includes(id) ? "check-square" : "square"
                      }
                      color="#fff"
                      size={18}
                    />
                    <Text style={{ color: c.foreground }}>
                      {label(open, id)}
                    </Text>
                  </TouchableOpacity>
                ))}
            </ScrollView>
          </View>
        </View>
      </DismissibleModal>
    </View>
  );
}
