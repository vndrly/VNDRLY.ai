import React from "react";
import Svg, { Path, Rect } from "react-native-svg";
import { useBrand } from "@/hooks/use-brand";
import { Icon as ExistingIcon } from "../../../vwin-admin-native/src/shared/ui";

/** Same Lucide paths as the web controls (lucide-react, ISC), for icons absent from the existing native asset set. */
export function Icon({ name, size = 20, color }: { name: string; size?: number; color?: string }) {
  const brand = useBrand();
  const paths = name === "maximize-2" ? ["M15 3h6v6", "m21 3-7 7", "m3 21 7-7", "M9 21H3v-6"]
    : name === "minimize-2" ? ["m14 10 7-7", "M20 10h-6V4", "m3 21 7-7", "M4 14h6v6"]
    : name === "check-square-2" ? ["m9 12 2 2 4-4"] : null;
  if (!paths) return <ExistingIcon name={name} size={size} color={color} />;
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? brand.primary} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" accessibilityElementsHidden importantForAccessibility="no">
    {name === "check-square-2" && <Rect width={18} height={18} x={3} y={3} rx={2} />}
    {paths.map(path => <Path key={path} d={path} />)}
  </Svg>;
}
