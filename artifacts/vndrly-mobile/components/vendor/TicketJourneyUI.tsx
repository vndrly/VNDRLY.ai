import { ticketJourneyFieldError } from "./TicketJourneyValidation";
import React, {
  Children,
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";
import {
  View,
  Image,
  Text,
  TextInput,
  Pressable,
  Alert,
  useWindowDimensions,
  type ViewStyle,
  type TextStyle,
  type StyleProp,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Feather } from "@expo/vector-icons";
import { useBrand } from "@/hooks/use-brand";
import { openIosAdminRoute } from "@/lib/ios-admin-host";
import TogglePillButton from "@/components/TogglePillButton";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { BrandedSelect, NativeOption } from "./analytics-native-ui";
type Props = { children?: ReactNode; className?: string; [key: string]: any };
const text = {
  fontFamily: "Inter_400Regular",
  fontSize: 14,
  lineHeight: 20,
  color: "#ececec",
} as const;
const DetailContext = createContext<{
    open: boolean;
    toggle: () => void;
  } | null>(null),
  FormContext = createContext<(() => void) | null>(null),
  StepContext = createContext(false),
  TitleContext = createContext(false);
const wrap = (children: ReactNode, title = false, extra?: TextStyle) => {
  const parts = Children.toArray(children);
  const style: StyleProp<TextStyle> = [
    text,
    title && {
      fontFamily: "Inter_700Bold",
      fontWeight: "700",
      fontSize:17,lineHeight:22,flexShrink:1,minWidth:0,
    },
    extra,
  ];
  if (
    parts.every(
      (child) => typeof child === "string" || typeof child === "number",
    )
  )
    return <Text style={style}>{parts.join("")}</Text>;
  return Children.map(children, (child) =>
    typeof child === "string" || typeof child === "number" ? (
      <Text style={style}>{child}</Text>
    ) : (
      child
    ),
  );
};
function layout(name: string, primary: string, width: number): ViewStyle {
  const s: ViewStyle = { minWidth: 0 };
  if (name.includes("ticket-status-swap") || name === "journey-open-action")
    Object.assign(s, {
      marginLeft: "auto",
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      maxWidth: "100%",
      minWidth: 0,
      flexShrink: 1,
    });
  if (name.includes("journey-category"))
    Object.assign(s, { borderTopWidth: 1, borderTopColor: "#555" });
  if (name.includes("journey-history"))
    Object.assign(s, { borderTopWidth: 2, borderTopColor: primary });
  if (name === "journey-ticket")
    Object.assign(s, {
      borderWidth: 2,
      borderColor: primary,
      borderRadius: 10,
      marginBottom: 8,
    });
  if (name === "journey-field") Object.assign(s, { gap: 4 });
  if (name === "journey-section-heading")
    Object.assign(s, {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 8,
    });
  if (name === "journey-ticket-header")
    Object.assign(s, {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
      paddingRight: 12,
    });
  if (name === "journey-partner")
    Object.assign(s, {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 8,
      marginTop: 6,
    });
  if (name === "journey-expanded")
    Object.assign(s, { paddingHorizontal: 12, paddingBottom: 12 });
  if (name === "journey-steps")
    Object.assign(s, { marginTop: 4, marginBottom: 8 });
  if (name === "journey-step" || name === "journey-step journey-last")
    Object.assign(s, { flexDirection: "row", gap: 10, paddingBottom: 10 });
  if (name === "journey-payment")
    Object.assign(s, {
      borderTopWidth: 1,
      borderTopColor: "#555",
      paddingTop: 12,
      marginTop: 12,
      gap: 8,
    });
  if (name === "journey-exception")
    Object.assign(s, {
      borderLeftWidth: 3,
      borderLeftColor: "#ef4444",
      padding: 8,
    });
  return s;
}
export function Box(p: Props) {
  const brand = useBrand(),
    { width } = useWindowDimensions(),
    title = useContext(TitleContext);
  const content = (
    <StepContext.Provider
      value={Boolean(
        p.className?.includes("journey-step") &&
        (p["data-complete"] || p["data-current"]),
      )}
    >
      {p.className === "journey-step" && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 10,
            top: 23,
            bottom: 2,
            width: 2,
            backgroundColor: "#777",
          }}
        />
      )}
      {wrap(
        p.children,
        title,
        p.className === "journey-status-label"
          ? { color: brand.primary, fontWeight: "600" }
          : p.className === "journey-partner"
            ? { fontSize: 12, color: "#c5c5c5" }
            : undefined,
      )}
    </StepContext.Provider>
  );
  return p.onClick ? (
    <Pressable
      onPress={(event) => {
        if (event.target === event.currentTarget) p.onClick();
      }}
      style={[layout(p.className || "", brand.primary, width), p.style]}
    >
      {content}
    </Pressable>
  ) : (
    <View
      testID={p["data-testid"]}
      style={[layout(p.className || "", brand.primary, width), p.style]}
    >
      {content}
    </View>
  );
}
export function Copy(p: Props) {
  const brand = useBrand(),
    muted = /muted|step-small|read-status/.test(p.className || "");
  const parts = Children.toArray(p.children);
  if (
    parts.every(
      (child) => typeof child === "string" || typeof child === "number",
    )
  )
    return (
      <Text
        accessibilityRole={p.role === "alert" ? "alert" : undefined}
        accessibilityLiveRegion={p.role === "status" ? "polite" : undefined}
        style={[
          text,
          muted && { fontSize: 12, lineHeight: 18, color: "#c5c5c5" },
          p.className === "journey-muted" && { marginVertical: 8 },
          p.className === "journey-step-small" && { marginTop: 2 },
          p.className === "journey-assignee" && { marginTop: 8 },
          p.className === "journey-exception" && {
            color: "#fca5a5",
            borderLeftWidth: 3,
            borderLeftColor: "#ef4444",
            padding: 8,
          },
        ]}
      >
        {parts.join("")}
      </Text>
    );
  return (
    <View
      accessibilityRole={p.role === "alert" ? "alert" : undefined}
      accessibilityLiveRegion={p.role === "status" ? "polite" : undefined}
      style={[
        { flexDirection: "row", flexWrap: "wrap" },
        p.className === "journey-exception" && {
          borderLeftWidth: 3,
          borderLeftColor: "#ef4444",
          padding: 8,
        },
        p.className === "journey-assignee" && { marginTop: 8 },
        p.className === "journey-muted" && { marginVertical: 8 },
        p.className === "journey-step-small" && { marginTop: 2 },
      ]}
    >
      {Children.map(p.children, (child) =>
        typeof child === "string" || typeof child === "number" ? (
          <Text
            style={[
              text,
              muted && { fontSize: 12, lineHeight: 18, color: "#c5c5c5" },
              p.className === "journey-status-label" && {
                color: brand.primary,
                fontWeight: "600",
              },
              p.className === "journey-exception" && { color: "#fca5a5" },
            ]}
          >
            {child}
          </Text>
        ) : (
          child
        ),
      )}
    </View>
  );
}
export function Strong(p: Props) {
  return (
    <Text style={[text, { fontFamily: "Inter_700Bold", fontWeight: "700" }]}>
      {p.children}
    </Text>
  );
}
export function Details(p: Props) {
  const [open, setOpen] = useState(false);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    const event = { currentTarget: { open: next }, target: null as any };
    event.target = event.currentTarget;
    p.onToggle?.(event);
  };
  return (
    <DetailContext.Provider value={{ open, toggle }}>
      <Box {...p}>
        {Children.map(p.children, (child) =>
          React.isValidElement(child) && child.type === Summary
            ? child
            : open
              ? child
              : null,
        )}
      </Box>
    </DetailContext.Provider>
  );
}
export function Summary(p: Props) {
  const details = useContext(DetailContext),
    brand = useBrand(),
    { width } = useWindowDimensions();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: details?.open }}
      onPress={details?.toggle}
      style={{
        minHeight: width >= 768 ? 36 : 44,
        paddingVertical: width >= 768 ? 6 : 10,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
      }}
    >
      {Children.map(p.children, (child) =>
        React.isValidElement<Props>(child) && child.type === ChevronRight ? (
          <View
            style={{
              transform: [{ rotate: details?.open ? "90deg" : "0deg" }],
            }}
          >
            {child}
          </View>
        ) : React.isValidElement<Props>(child) && child.type === Box ? (
          React.cloneElement(child, { style: { flex: 1 } })
        ) : typeof child === "string" ? (
          <Text style={[text, { fontWeight: "600" }]}>{child}</Text>
        ) : (
          child
        ),
      )}
    </Pressable>
  );
}
export function Button(p: Props) {
  const submit = useContext(FormContext),
    brand = useBrand();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{
        expanded: p["aria-expanded"],
        disabled: !!p.disabled,
      }}
      disabled={p.disabled}
      onPress={(event) => {
        event.stopPropagation();
        if (p.type === "submit") submit?.();
        else p.onClick?.({ preventDefault() {}, stopPropagation() {} });
      }}
      style={
        p.className === "journey-ticket-toggle"
          ? {
              flex: 1,
              minWidth: 0,
              flexDirection: "row",
              alignItems: "flex-start",
              gap: 8,
              padding: 12,
              minHeight: 44,
            }
          : p.className === "journey-history-more"
            ? { marginLeft: "auto" }
            : { paddingVertical: 8 }
      }
    >
      {Children.map(p.children, (child) =>
        typeof child === "string" ? (
          <Text
            style={[
              text,
              {
                color: brand.primary,
                fontSize: p.className === "journey-history-more" ? 12 : 14,
              },
            ]}
          >
            {child}
          </Text>
        ) : (
          child
        ),
      )}
    </Pressable>
  );
}
export function Link(p: Props) {
  const brand = useBrand();
  if (p.className?.includes("journey-open-ticket"))
    return (
      <ProfileMiniCardButton
        inHeader
        style={{ marginTop: 12 }}
        borderColor={brand.primary}
        onPress={() => openIosAdminRoute(p.href)}
      >
        {String(p.children)}
      </ProfileMiniCardButton>
    );
  return (
    <Pressable
      accessibilityRole="link"
      onPress={(event) => {
        event.stopPropagation();
        openIosAdminRoute(p.href);
      }}
      style={{ paddingVertical: 8 }}
    >
      <Text
        style={[
          text,
          { color: brand.primary, textDecorationLine: "underline" },
        ]}
      >
        {p.children}
      </Text>
    </Pressable>
  );
}
export function Input(p: Props) {
  const [open, setOpen] = useState(false);
  if (p.type === "date")
    return (
      <>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={p.accessibilityLabel || "Date"}
          onPress={() => setOpen(!open)}
          style={field}
        >
          <Text style={text}>{p.value || "YYYY-MM-DD"}</Text>
        </Pressable>
        {open && (
          <DateTimePicker
            value={p.value ? new Date(`${p.value}T12:00:00`) : new Date()}
            mode="date"
            onChange={(_event, date) => {
              setOpen(false);
              if (date) {
                const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
                p.onChange?.({ target: { value } });
              }
            }}
          />
        )}
      </>
    );
  return (
    <TextInput
      accessibilityLabel={p.accessibilityLabel}
      value={p.value}
      onChangeText={(value) => p.onChange?.({ target: { value } })}
      multiline={p.multiline}
      maxLength={p.maxLength}
      keyboardType={p.inputMode === "decimal" ? "decimal-pad" : "default"}
      style={[
        text,
        field,
        p.multiline && { minHeight: 88, textAlignVertical: "top" },
      ]}
    />
  );
}
export function Select(p: Props) {
  return (
    <BrandedSelect
      accessibilityLabel={p.accessibilityLabel || "Method"}
      value={p.value}
      onChange={p.onChange}
    >
      {p.children}
    </BrandedSelect>
  );
}
export const Option = NativeOption;
function validate(children: ReactNode): string | undefined {
  for (const child of Children.toArray(children)) {
    if (!React.isValidElement<Props>(child)) continue;
    const p = child.props;
    if (child.type === Input) {
      const error = ticketJourneyFieldError({
        required: p.required,
        value: p.value,
        type: p.type,
        min: p.min,
        max: p.max,
        step: p.step,
      });
      if (error) return error;
    }
    const nested = validate(p.children);
    if (nested) return nested;
  }
  return undefined;
}
export function Form(p: Props) {
  return (
    <FormContext.Provider
      value={() => {
        const error = validate(p.children);
        if (error) {
          Alert.alert(error);
          return;
        }
        p.onSubmit?.({ preventDefault() {} });
      }}
    >
      <View style={{ gap: 10, minWidth: 0 }}>{wrap(p.children)}</View>
    </FormContext.Provider>
  );
}
export function PngPillButton(p: Props) {
  const submit = useContext(FormContext);
  return (
    <TogglePillButton
      color="green"
      disabled={p.disabled}
      onPress={() => submit?.()}
    >
      {p.children}
    </TogglePillButton>
  );
}
export function Card(p: Props) {
  const brand = useBrand();
  return (
    <View
      testID={p["data-testid"]}
      style={{
        borderWidth: 2,
        borderColor: brand.primary,
        borderRadius: 14,
        padding: 6,
        gap: 8,
        backgroundColor: "#242424",
      }}
    >
      {p.children}
    </View>
  );
}
export function CardHeader(p: Props) {
  return <View style={{ paddingBottom: 8 }}>{p.children}</View>;
}
export function CardTitle(p: Props) {
  return (
    <TitleContext.Provider value>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
          width: "100%",
          minWidth: 0,
        }}
      >
        {wrap(p.children, true)}
      </View>
    </TitleContext.Provider>
  );
}
export function CardContent(p: Props) {
  return <View style={{ gap: 0 }}>{p.children}</View>;
}
function icon(
  name: React.ComponentProps<typeof Feather>["name"],
  size: number,
) {
  return function Mark() {
    const brand = useBrand(),
      active = useContext(StepContext);
    return (
      <Feather
        name={name}
        size={size}
        color={
          active || size === 20
            ? brand.primary
            : name === "chevron-right"
              ? brand.primary
              : "#b9b9b9"
        }
      />
    );
  };
}
export const Check = icon("check", 22),
  CheckSquare2 = icon("check-square", 20),
  ChevronRight = icon("chevron-right", 16),
  Circle = icon("circle", 22),
  Clock = icon("clock", 22),
  Route = function RouteIcon() {
    const brand = useBrand();
    return (
      <Image
        source={require("../../../vwin-admin-native/src/assets/icons/route.png")}
        style={{ width: 20, height: 20, tintColor: brand.primary }}
      />
    );
  };
const field = {
  minWidth: 0,
  minHeight: 44,
  backgroundColor: "#303237",
  borderWidth: 1,
  borderColor: "#888",
  borderRadius: 6,
  padding: 8,
} as const;
