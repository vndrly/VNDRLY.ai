import type { TextStyle } from "react-native";

/** The browser's focus ring defaults to the operating system accent colour; draw it in the brand colour instead. */
export function brandFocusRing(color: string): TextStyle | null {
  return process.env.EXPO_OS === "web" ? ({ outlineColor: color } as TextStyle) : null;
}
