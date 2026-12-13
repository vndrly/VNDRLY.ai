import React, {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  View,
  Text,
  StyleSheet,
  useWindowDimensions,
  Platform,
} from "react-native";
import {
  ModalTextInput as TextInput,
  ModalPressable as Pressable,
} from "./ModalDraft";
import { Feather } from "@expo/vector-icons";
import { createTicketRoutingController } from "@workspace/gate-booth/ticket-routing-controller";
import {
  TICKET_ROUTING_FIELDS,
  TICKET_ROUTING_STAGES,
  canTransitionTicketRouting,
  ticketRoutingLabel,
  type TicketRoutingField,
} from "@workspace/gate-booth/ticket-routing";
import { useColors } from "@/hooks/useColors";
import { apiFetch, apiFetchRaw } from "@/lib/api";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { nativeUuid } from "@/lib/native-uuid";
import TicketMiniCardButton from "./TicketMiniCardButton";
import GateSelectField from "./GateSelectField";
async function request<T>(
  path: string,
  init?: { method: string; body: string },
): Promise<T> {
  return apiFetch<T>(path, init);
}
export default function TicketRoutingCard({
  ticketId,
  actorKey,
  role,
}: {
  ticketId: number;
  actorKey: string;
  role: string;
}) {
  const colors = useColors(),
    { width } = useWindowDimensions();
  const controller = useMemo(
    () => createTicketRoutingController(ticketId, request, nativeUuid),
    [ticketId, actorKey],
  );
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  const [open, setOpen] = useState<Record<string, boolean>>({}),
    [reference, setReference] = useState(""),
    [note, setNote] = useState(""),
    [amount, setAmount] = useState("");
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState("");
  async function exportSummary() {
    if (exportBusy) return;
    setExportBusy(true); setExportError("");
    try {
      const response = await apiFetchRaw(`/api/tickets/${ticketId}/routing/summary`);
      const filename = `vndrly-ticket-${ticketId}-summary.pdf`;
      if (Platform.OS === "web") {
        const url = URL.createObjectURL(await response.blob());
        const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url);
        return;
      }
      if (!FileSystem.cacheDirectory || !(await Sharing.isAvailableAsync())) throw new Error("Sharing is unavailable");
      const uri = `${FileSystem.cacheDirectory}${filename}`;
      let binary = "";
      for (const byte of new Uint8Array(await response.arrayBuffer())) binary += String.fromCharCode(byte);
      await FileSystem.writeAsStringAsync(uri, globalThis.btoa(binary), { encoding: FileSystem.EncodingType.Base64 });
      await Sharing.shareAsync(uri, { dialogTitle: "Export ticket summary", mimeType: "application/pdf" });
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Unable to export this ticket summary");
    } finally { setExportBusy(false); }
  }
  useEffect(() => {
    void controller.load();
    return () => controller.dispose();
  }, [controller]);
  const d = state.draft,
    locked = state.busy || !!state.pending || !state.view,
    editable = [
      "preparation",
      "field_review",
      "coding_review",
      "disputed",
    ].includes(d.stage) && state.view?.codingEditable !== false;
  const field = (key: TicketRoutingField, value: string) =>
    controller.change((v) => ({ ...v, fields: { ...v.fields, [key]: value } }));
  const inputStyle = [s.input, { borderColor: colors.primary }];
  const textField = (
    label: string,
    value: string,
    onChangeText: (v: string) => void,
    disabled = locked || !editable,
  ) => (
    <View style={[s.field, { flexBasis: width >= 600 ? "48%" : "100%" }]}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={inputStyle}
        value={value}
        editable={!disabled}
        onChangeText={onChangeText}
      />
    </View>
  );
  const select = (
    label: string,
    value: string,
    options: { value: string; label: string }[],
    onChange: (v: string) => void,
    disabled = locked || !editable,
  ) => (
    <View style={[s.field, { flexBasis: width >= 600 ? "48%" : "100%" }]}>
      <Text style={s.label}>{label}</Text>
      <GateSelectField
        testID={`routing-${label}`}
        label={label}
        value={value}
        options={options}
        disabled={disabled}
        onChange={onChange}
      />
    </View>
  );
  const toggle = (key: string, label: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: !!open[key] }}
      onPress={() => setOpen((v) => ({ ...v, [key]: !v[key] }))}
      style={s.disclosure}
    >
      <Text style={s.label}>{label}</Text>
      <Feather
        name={open[key] ? "chevron-up" : "chevron-down"}
        size={16}
        color={colors.primary}
      />
    </Pressable>
  );
  return (
    <View
      testID="ticket-routing-card"
      style={[s.card, { borderColor: colors.primary }]}
    >
      <View style={s.header}>
        <Feather name="clipboard" size={20} color={colors.primary} />
        <Text accessibilityRole="header" style={s.title}>
          Partner ticket routing
        </Text>
        <Text style={s.label}>{ticketRoutingLabel(d.stage)}</Text>
      </View>
      <View style={s.body}>
        <View style={s.grid}>
          {select(
            "Partner",
            String(state.view?.partnerId ?? ""),
            [
              {
                value: String(state.view?.partnerId ?? ""),
                label: state.view?.partnerName ?? "Partner",
              },
            ],
            () => undefined,
            true,
          )}
          {textField(
            "Partner Tracking Number",
            d.fields.partnerTrackingNumber,
            (v) => field("partnerTrackingNumber", v),
            locked,
          )}
        </View>
        {toggle("coding", "Submission coding and requirements")}
        <View style={{ display: open.coding ? "flex" : "none", gap: 8 }}>
          <View style={s.grid}>
            {TICKET_ROUTING_FIELDS.filter(
              (f) => f.key !== "partnerTrackingNumber",
            ).map((f) => (
              <React.Fragment key={f.key}>
                {f.key === "serviceCode"
                  ? select(
                      f.label,
                      String(d.serviceBinding?.partnerWorkTypeId ?? ""),
                      [
                        { value: "", label: "Catalog match needs review" },
                        ...(state.view?.catalog ?? [])
                          .filter((c) => c.code)
                          .map((c) => ({
                            value: String(c.partnerWorkTypeId),
                            label: `${c.name} · ${c.code}`,
                          })),
                      ],
                      (value) => {
                        const item = state.view?.catalog.find(
                          (c) => c.partnerWorkTypeId === Number(value),
                        );
                        controller.change((v) => ({
                          ...v,
                          serviceBinding: item ?? null,
                          fields: {
                            ...v.fields,
                            serviceCode: item?.code ?? "",
                          },
                        }));
                      },
                    )
                  : textField(f.label, d.fields[f.key], (v) => field(f.key, v))}
              </React.Fragment>
            ))}
            {select(
              "Submission route",
              d.profile.route,
              [
                {
                  value: "invoice_with_backup",
                  label: "Invoice with signed backup",
                },
                { value: "ticket_first", label: "Field ticket approval first" },
                { value: "self_billing", label: "Partner self-billing" },
              ],
              (route) =>
                controller.change((v) => ({
                  ...v,
                  profile: {
                    ...v.profile,
                    route: route as typeof v.profile.route,
                  },
                })),
            )}
            {select(
              "Delivery channel",
              d.profile.channel,
              ["print", "email", "portal", "integration"].map((value) => ({
                value,
                label: value,
              })),
              (channel) =>
                controller.change((v) => ({
                  ...v,
                  profile: {
                    ...v.profile,
                    channel: channel as typeof v.profile.channel,
                  },
                })),
            )}
            {textField(
              "Submission destination",
              d.profile.destination,
              (destination) =>
                controller.change((v) => ({
                  ...v,
                  profile: { ...v.profile, destination },
                })),
            )}
            {textField(
              "Payment terms (days)",
              String(d.profile.paymentTermsDays ?? ""),
              (value) =>
                controller.change((v) => ({
                  ...v,
                  profile: {
                    ...v.profile,
                    paymentTermsDays: value === "" ? null : Number(value),
                  },
                })),
            )}
            {select(
              "Payment clock starts",
              d.profile.paymentClock,
              [
                { value: "received", label: "Partner receipt" },
                { value: "invoice_date", label: "Invoice date" },
                { value: "approved", label: "Partner approval" },
              ],
              (paymentClock) =>
                controller.change((v) => ({
                  ...v,
                  profile: {
                    ...v.profile,
                    paymentClock: paymentClock as typeof v.profile.paymentClock,
                  },
                })),
            )}
          </View>
          <Text style={s.label}>Required by this partner</Text>
          <View style={s.grid}>
            {TICKET_ROUTING_FIELDS.map((f) => (
              <Pressable
                key={f.key}
                accessibilityRole="checkbox"
                accessibilityLabel={`Require ${f.label}`}
                accessibilityState={{
                  checked: d.profile.requiredFields.includes(f.key),
                  disabled: locked || !editable,
                }}
                disabled={locked || !editable}
                onPress={() =>
                  controller.change((v) => ({
                    ...v,
                    profile: {
                      ...v.profile,
                      requiredFields: v.profile.requiredFields.includes(f.key)
                        ? v.profile.requiredFields.filter((k) => k !== f.key)
                        : [...v.profile.requiredFields, f.key],
                    },
                  }))
                }
                style={s.check}
              >
                <Feather
                  name={
                    d.profile.requiredFields.includes(f.key)
                      ? "check-square"
                      : "square"
                  }
                  size={16}
                  color={colors.primary}
                />
                <Text style={s.label}>{f.label}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel="Field verification required"
            accessibilityState={{ checked: d.profile.signatureRequired }}
            disabled={locked || !editable}
            onPress={() =>
              controller.change((v) => ({
                ...v,
                profile: {
                  ...v.profile,
                  signatureRequired: !v.profile.signatureRequired,
                },
              }))
            }
            style={s.check}
          >
            <Feather
              name={d.profile.signatureRequired ? "check-square" : "square"}
              size={16}
              color={colors.primary}
            />
            <Text style={s.label}>Field verification required</Text>
          </Pressable>
          <Pressable accessibilityRole="checkbox" accessibilityLabel="Tax jurisdiction required" accessibilityState={{checked:!!d.profile.taxJurisdictionRequired}} disabled={locked || !editable} onPress={()=>controller.change(v=>({...v,profile:{...v.profile,taxJurisdictionRequired:!v.profile.taxJurisdictionRequired}}))} style={s.check}><Feather name={d.profile.taxJurisdictionRequired?"check-square":"square"} size={16} color={colors.primary}/><Text style={s.label}>Tax jurisdiction required</Text></Pressable>
        </View>
        <Text style={s.label}>
          Tax jurisdiction: {state.view?.taxJurisdiction ?? "Not resolved"}
        </Text>
        {toggle("allocations", "Well / AFE allocations")}
        <View style={{ display: open.allocations ? "flex" : "none", gap: 8 }}>
          {d.allocations.map((a, index) => (
            <View key={index} style={s.grid}>
              {(["well", "afe", "costCenter", "glCode"] as const).map((key) => (
                <React.Fragment key={key}>
                  {textField(
                    `Allocation ${index + 1} ${key}`,
                    a[key],
                    (value) =>
                      controller.change((v) => ({
                        ...v,
                        allocations: v.allocations.map((item, i) =>
                          i === index ? { ...item, [key]: value } : item,
                        ),
                      })),
                  )}
                </React.Fragment>
              ))}
              {textField(
                `Allocation ${index + 1} amount`,
                (a.amountCents / 100).toFixed(2),
                (value) =>
                  controller.change((v) => ({
                    ...v,
                    allocations: v.allocations.map((item, i) =>
                      i === index
                        ? {
                            ...item,
                            amountCents: Math.round(Number(value) * 100),
                          }
                        : item,
                    ),
                  })),
              )}
              <TicketMiniCardButton
                disabled={locked || !editable}
                onPress={() =>
                  controller.change((v) => ({
                    ...v,
                    allocations: v.allocations.filter((_, i) => i !== index),
                  }))
                }
              >
                Remove
              </TicketMiniCardButton>
            </View>
          ))}
          <TicketMiniCardButton
            disabled={locked || !editable}
            onPress={() =>
              controller.change((v) => ({
                ...v,
                allocations: [
                  ...v.allocations,
                  {
                    lineItemId: null,
                    well: "",
                    afe: "",
                    costCenter: "",
                    glCode: "",
                    serviceCode: v.fields.serviceCode,
                    amountCents: 0,
                  },
                ],
              }))
            }
          >
            Add allocation
          </TicketMiniCardButton>
          <Text style={s.label}>
            Pre-tax charges: {((state.view?.totalCents ?? 0) / 100).toFixed(2)}
          </Text>
        </View>
        {(state.error || exportError) && (
          <Text accessibilityRole="alert" style={s.label}>
            {state.error || exportError}
          </Text>
        )}
        {state.message && <Text accessibilityLiveRegion="polite" style={s.label}>{state.message}</Text>}
        <View style={s.footer}>
          <TicketMiniCardButton
            disabled={locked}
            onPress={() => void controller.save()}
          >
            Save routing
          </TicketMiniCardButton>
          {d.profile.channel === "email" && <TicketMiniCardButton disabled={locked} onPress={()=>void controller.emailSummary()}>Email summary</TicketMiniCardButton>}
          {state.view?.canSavePartnerDefaults && <TicketMiniCardButton disabled={locked || !editable} onPress={()=>void controller.save(true)}>Save as partner defaults</TicketMiniCardButton>}
          {state.pending && (
            <TicketMiniCardButton
              disabled={state.busy}
              onPress={() => void controller.retry()}
            >
              Retry same request
            </TicketMiniCardButton>
          )}
          <TicketMiniCardButton
            disabled={state.busy || !!state.pending}
            onPress={() => void controller.load()}
          >
            Refresh
          </TicketMiniCardButton>
          <TicketMiniCardButton
            disabled={exportBusy}
            onPress={() => void exportSummary()}
          >
            Print / export summary
          </TicketMiniCardButton>
        </View>
        {toggle("history", "Submission and payment history")}
        <View style={{ display: open.history ? "flex" : "none", gap: 8 }}>
          {textField(
            "Receipt / document / remittance reference",
            reference,
            setReference,
            false,
          )}
          {textField("Review or correction note", note, setNote, false)}
          {textField("Payment amount", amount, setAmount, false)}
          <View style={s.footer}>
            {TICKET_ROUTING_STAGES.filter(
              (stage) =>
                canTransitionTicketRouting(d, stage) &&
                (["partner", "admin"].includes(role) ||
                  ![
                    "field_review",
                    "ticket_approved",
                    "invoice_approved",
                  ].includes(stage)),
            ).map((stage) => (
              <TicketMiniCardButton
                key={stage}
                disabled={locked}
                onPress={() =>
                  void controller.event(
                    stage,
                    reference,
                    note,
                    amount ? Math.round(Number(amount) * 100) : null,
                  )
                }
              >
                Record {ticketRoutingLabel(stage)}
              </TicketMiniCardButton>
            ))}
          </View>
          {d.events.map((e) => (
            <Text key={e.operationId} style={s.label}>
              {new Date(e.at).toLocaleString()} · {ticketRoutingLabel(e.stage)}{" "}
              · {e.reference} {e.note}
            </Text>
          ))}
        </View>
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  card: {
    borderWidth: 2,
    borderRadius: 14,
    backgroundColor: "#242426",
    overflow: "hidden",
  },
  header: {
    padding: 6,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  title: {
    color: "#ececec",
    fontSize: 17,
    fontFamily: "Inter_700Bold",
    flexGrow: 1,
  },
  body: { padding: 8, gap: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  field: { flexGrow: 1, minWidth: 0, gap: 4 },
  input: {
    height: 36,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 4,
    backgroundColor: "#303236",
    color: "#ececec",
    fontFamily: "Inter_400Regular",
    fontSize: 13,
  },
  label: { color: "#ececec", fontFamily: "Inter_400Regular", fontSize: 13 },
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
  },
  disclosure: {
    minHeight: 32,
    borderTopWidth: 1,
    borderTopColor: "#ffffff18",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  check: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 32 },
});
