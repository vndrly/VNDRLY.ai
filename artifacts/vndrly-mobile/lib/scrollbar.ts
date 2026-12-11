import {Platform} from "react-native";
/** Existing Gate card scrollbar treatment, shared with other scrollable cards. */
export const thinDarkScrollbar = (Platform.OS === "web" ? { scrollbarWidth: "thin", scrollbarColor: "#4b4f54 transparent" } : {}) as object;
