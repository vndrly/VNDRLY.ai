import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { iosPageLayout } from "./ios-page-layout";

/** Breathing room below the iOS status bar / notch (matches home landing page). */
export const SCREEN_TOP_GAP = 12;

/** Side inset for iOS pages. Matches the Work Hub dashboard, which sits on the screen edge. */
export const IOS_PAGE_SIDE = 2;

export function pageSideInset(fallback: number) {
  return iosPageLayout ? IOS_PAGE_SIDE : fallback;
}

/** Top content padding: safe-area inset plus gap on iOS; plain inset elsewhere. */
export function screenTopPadding(insetTop: number): number {
  return Platform.OS === "ios" || iosPageLayout ? insetTop + SCREEN_TOP_GAP : insetTop;
}

export function useScreenTopPadding(): number {
  const insets = useSafeAreaInsets();
  return screenTopPadding(insets.top);
}
