import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
} from "react-native";
import { useTranslation } from "react-i18next";
import { Feather } from "@expo/vector-icons";
import DismissibleModal from "./DismissibleModal";
import TicketMiniCardButton from "./TicketMiniCardButton";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import {
  captureAuthScope,
  isAuthScopeCurrent,
  type StoredUser,
} from "@/lib/auth";
import { translateApiError } from "@/lib/apiErrors";
type Ticket = {
  id: number;
  status: string;
  description: string | null;
  notes?: string | null;
  vendorId?: number | null;
  vendorName?: string | null;
  partnerName?: string | null;
  siteName?: string | null;
  afe?: string | null;
  workTypeName?: string | null;
  fieldEmployeeId?: number | null;
  gateEmployeeUserId?: number | null;
  fieldEmployeeName?: string | null;
  createdByName?: string | null;
  closedByName?: string | null;
};
type Person = {
  id: number;
  managedUserId?: number;
  firstName: string;
  lastName: string;
  isActive?: boolean;
  vendorId: number;
};
export default function TicketTrackingDetails({
  ticket,
  user,
  onRefresh,
}: {
  ticket: Ticket;
  user: StoredUser | null;
  onRefresh: () => Promise<unknown>;
}) {
  const c = useColors(),
    { t, i18n } = useTranslation(),
    es = i18n?.language?.startsWith("es");
  const [edit, setEdit] = useState(false),
    [picker, setPicker] = useState(false),
    [people, setPeople] = useState<Person[]>([]),
    [description, setDescription] = useState(""),
    [notes, setNotes] = useState(""),
    [selected, setSelected] = useState("none"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const active = useRef(true),
    lock = useRef(false),
    scope = useRef(captureAuthScope());
  useEffect(() => { active.current = true; return () => {active.current = false;}; }, []);
  const current = () => active.current && isAuthScopeCurrent(scope.current);
  const canEdit =
    !!user &&
    ["vendor", "admin"].includes(user.role) &&
    !["approved", "cancelled"].includes(ticket.status);
  const canEditDetails = canEdit && user?.role !== "admin";
  useEffect(() => {
    if (!edit || !ticket.vendorId) return;
    let cancelled = false;
    void apiFetch<Person[]>(
      `/api/field-employees?vendorId=${ticket.vendorId}&ticketId=${ticket.id}`,
      {},
      scope.current,
    )
      .then((rows) => {
        if (!cancelled && current())
          setPeople(
            rows.filter(
              (person) =>
                person.isActive !== false &&
                person.vendorId === ticket.vendorId,
            ),
          );
      })
      .catch((error) => {
        if (!cancelled && current())
          setError(translateApiError(error, t, t("tickets.failed")));
      });
    return () => {
      cancelled = true;
    };
  }, [edit, ticket.vendorId, ticket.id]);
  const key = (person: Person) =>
    person.managedUserId
      ? `managed:${person.managedUserId}`
      : String(person.id);
  function begin() {
    if (!current() || !canEdit) return;
    setDescription(ticket.description || "");
    setNotes(ticket.notes || "");
    setSelected(
      ticket.gateEmployeeUserId
        ? `managed:${ticket.gateEmployeeUserId}`
        : ticket.fieldEmployeeId
          ? String(ticket.fieldEmployeeId)
          : "none",
    );
    setError("");
    setEdit(true);
  }
  async function save() {
    if (lock.current || !current() || !canEdit) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (
        selected !== "none" &&
        !people.some((person) => key(person) === selected)
      )
        throw Error(
          es
            ? "Seleccione una persona elegible del sitio."
            : "Choose an eligible person for this site.",
        );
      await apiFetch(
        `/api/tickets/${ticket.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            ...(canEditDetails ? {description: description || null, notes: notes || null} : {}),
            fieldEmployeeId:
              selected !== "none" && !selected.startsWith("managed:")
                ? Number(selected)
                : null,
            gateEmployeeUserId: selected.startsWith("managed:")
              ? Number(selected.slice(8))
              : null,
          }),
        },
        scope.current,
      );
      if (current()) {
        setEdit(false);
        await onRefresh();
      }
    } catch (error) {
      if (current()) setError(translateApiError(error, t, t("tickets.failed")));
    } finally {
      lock.current = false;
      if (current()) setBusy(false);
    }
  }
  return (
    <View
      testID="ticket-tracking-details"
      style={{
        borderWidth: 1,
        borderColor: c.primary,
        borderRadius: 12,
        padding: 12,
        marginBottom: 12,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Feather name="clipboard" size={18} color={c.primary} />
        <Text style={{ color: c.foreground, fontWeight: "700", flex: 1 }}>
          {es ? "Detalles de seguimiento" : "Tracking Details"}
        </Text>
        {canEdit ? (
          <TicketMiniCardButton
            height={32}
            testID="button-edit-tracking-details"
            onPress={begin}
          >
            {t("common.edit")}
          </TicketMiniCardButton>
        ) : null}
      </View>
      {[
        [es ? "Socio" : "Partner", ticket.partnerName],
        [es ? "Proveedor" : "Vendor", ticket.vendorName],
        [es ? "Sitio" : "Site", ticket.siteName],
        ["AFE", ticket.afe],
        [es ? "Servicio" : "Service", ticket.workTypeName],
        [es ? "Empleado" : "Employee", ticket.fieldEmployeeName],
        [es ? "Iniciado por" : "Initiated by", ticket.createdByName],
        [es ? "Cerrado por" : "Closed by", ticket.closedByName],
      ].map(([label, value]) => (
        <View key={label} style={{ flexDirection: "row", gap: 12 }}>
          <Text style={{ color: c.mutedForeground, width: 100 }}>{label}</Text>
          <Text style={{ color: c.foreground, flex: 1 }}>{value || "—"}</Text>
        </View>
      ))}
      <Text style={{ color: c.foreground }}>{ticket.description}</Text>
      {error && !edit ? (
        <Text accessibilityRole="alert" style={{ color: c.destructive }}>
          {error}
        </Text>
      ) : null}
      <DismissibleModal
        visible={edit}
        transparent
        dismissDisabled={busy}
        onRequestClose={() => !busy && setEdit(false)}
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
              backgroundColor: c.card,
              borderWidth: 1,
              borderColor: c.primary,
              borderRadius: 12,
              padding: 16,
              maxHeight: "85%",
              gap: 12,
            }}
          >
            <Text style={{ color: c.foreground, fontWeight: "700" }}>
              {es ? "Detalles de seguimiento" : "Tracking Details"}
            </Text>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={{ color: c.foreground }}>
                {es ? "Empleado" : "Employee"}
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={
                  es ? "Seleccionar empleado" : "Select employee"
                }
                onPress={() => setPicker(!picker)}
                disabled={busy}
                style={{
                  padding: 12,
                  borderWidth: 1,
                  borderColor: c.border,
                  borderRadius: 8,
                  flexDirection: "row",
                  gap: 8,
                }}
              >
                <Text style={{ color: c.foreground, flex: 1 }}>
                  {people.find((person) => key(person) === selected)
                    ? `${people.find((person) => key(person) === selected)?.firstName} ${people.find((person) => key(person) === selected)?.lastName}`
                    : selected === "none"
                      ? es
                        ? "Sin asignar"
                        : "Unassigned"
                      : ticket.fieldEmployeeName}
                </Text>
                <Feather name="chevron-down" size={16} color="#fff" />
              </TouchableOpacity>
              {picker ? (
                <View>
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => {
                      setSelected("none");
                      setPicker(false);
                    }}
                  >
                    <Text style={{ color: c.foreground, padding: 10 }}>
                      {es ? "Sin asignar" : "Unassigned"}
                    </Text>
                  </TouchableOpacity>
                  {people.map((person) => (
                    <TouchableOpacity
                      key={key(person)}
                      testID={`tracking-employee-${key(person)}`}
                      onPress={() => {
                        setSelected(key(person));
                        setPicker(false);
                      }}
                    >
                      <Text style={{ color: c.foreground, padding: 10 }}>
                        {person.firstName} {person.lastName}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
              {[
                {
                  label: es ? "Descripción" : "Description",
                  value: description,
                  onChange: setDescription,
                },
                {
                  label: es ? "Notas" : "Notes",
                  value: notes,
                  onChange: setNotes,
                },
              ].map((field) => (
                <View key={field.label} style={{ gap: 6, marginTop: 12 }}>
                  <Text style={{ color: c.foreground }}>{field.label}</Text>
                  <TextInput
                    accessibilityLabel={field.label}
                    value={field.value}
                    onChangeText={field.onChange}
                    multiline
                    editable={!busy && canEditDetails}
                    style={{
                      color: c.foreground,
                      borderWidth: 1,
                      borderColor: c.border,
                      borderRadius: 8,
                      padding: 10,
                      minHeight: 70,
                      textAlignVertical: "top",
                    }}
                  />
                </View>
              ))}
              {error ? (
                <Text
                  accessibilityRole="alert"
                  style={{ color: c.destructive }}
                >
                  {error}
                </Text>
              ) : null}
            </ScrollView>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "flex-end",
                gap: 12,
              }}
            >
              <TicketMiniCardButton
                height={32}
                disabled={busy}
                onPress={() => setEdit(false)}
              >
                {t("common.cancel")}
              </TicketMiniCardButton>
              <TicketMiniCardButton
                height={32}
                disabled={busy}
                onPress={() => void save()}
                testID="button-save-tracking-details"
              >
                {t("common.save")}
              </TicketMiniCardButton>
            </View>
          </View>
        </View>
      </DismissibleModal>
    </View>
  );
}
