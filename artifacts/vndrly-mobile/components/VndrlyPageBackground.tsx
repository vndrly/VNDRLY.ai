import { installTransparentScenesStyle } from "@/lib/transparent-scenes";
import React, { useEffect, type ReactNode } from "react";
import {
  Image,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";

export const VNDRLY_PAGE_BACKGROUND = "#3a3d42";

type Props = {
  children: ReactNode;
};

export default function VndrlyPageBackground({ children }: Props) {
  const { width } = useWindowDimensions();
  useEffect(() => {
    if (Platform.OS !== "web") return;
    installTransparentScenesStyle(document);
  }, []);

  return (
    <View style={styles.root} testID="vndrly-page-background">
      {width < 768 ? (
        <Image
          resizeMode="cover"
          source={require("@/assets/images/vndrly-page-background.png")}
          style={styles.backgroundImage}
          testID="vndrly-page-halftone"
        />
      ) : null}
      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: VNDRLY_PAGE_BACKGROUND,
  },
  backgroundImage: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    width: "100%",
    height: "100%",
    pointerEvents: "none",
    zIndex: 0,
  },
  content: {
    flex: 1,
    backgroundColor: "transparent",
    position: "relative",
    zIndex: 1,
  },
});
