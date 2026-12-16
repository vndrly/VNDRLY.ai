import { Platform } from "react-native";

/** Include the local iOS web preview, without changing Android or hosted web. */
export const iosPageLayout = Platform.OS === "ios" ||
  (Platform.OS === "web" && typeof window !== "undefined" && ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname));
