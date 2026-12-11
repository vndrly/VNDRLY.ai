import React from "react";
import { WorkHubMiniCardButton } from "../chrome";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CardHeading } from "@/components/ui/card-heading";
export function Heading({ children }: { children: React.ReactNode }) {
  return <CardHeading as="h2" className="library-card-title">{children}</CardHeading>;
}
export function usePalette() {
  return {
    primary: "var(--brand-primary)",
    text: "hsl(var(--foreground))",
    card: "#242426",
  };
}
export function Frame({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: Record<string, unknown>;
}) {
  return (
    <div
      data-library-card={style?.borderWidth ? "" : undefined}
      style={
        {
          display: "flex",
          flexDirection: "column",
          ...style,
        } as React.CSSProperties
      }
    >
      {children}
    </div>
  );
}
export function Paragraph({
  children,
  style,
  accessibilityLiveRegion,
}: {
  children: React.ReactNode;
  style?: Record<string, unknown>;
  accessibilityLiveRegion?: "polite" | "assertive" | "none";
}) {
  return (
    <p
      aria-live={
        accessibilityLiveRegion === "none" ? undefined : accessibilityLiveRegion
      }
      style={{ margin: 0, ...style } as React.CSSProperties}
    >
      {children}
    </p>
  );
}
export function Field({
  className,
  accessibilityLabel,
  placeholder,
  value,
  onChangeText,
  editable = true,
  multiline = false,
  style,
  keyboardType,
}: {
  className?: string;
  accessibilityLabel?: string;
  placeholder?: string;
  value: string;
  onChangeText: (value: string) => void;
  editable?: boolean;
  multiline?: boolean;
  style?: Record<string, unknown>;
  keyboardType?: string;
}) {
  const props = {
    className,
    "aria-label": accessibilityLabel,
    placeholder,
    value,
    disabled: !editable,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChangeText(e.target.value),
    style: style as React.CSSProperties,
  };
  return multiline ? (
    <Textarea {...props} />
  ) : (
    <Input
      {...props}
      inputMode={keyboardType === "numeric" ? "decimal" : undefined}
    />
  );
}
export function Pill({
  children,
  color = "brand",
  solid = false,
  disabled = false,
  onPress,
}: {
  children: React.ReactNode;
  color?: "brand" | "blue" | "green" | "red";
  solid?: boolean;
  disabled?: boolean;
  onPress?: () => void;
}) {
  return (
    <WorkHubMiniCardButton
      data-tone={color}
      disabled={disabled}
      aria-pressed={solid}
      className={`library-action${solid ? " library-action-selected ring-2 ring-[color:var(--brand-primary)]" : ""}`}
      onClick={onPress}
    >
      {children}
    </WorkHubMiniCardButton>
  );
}
