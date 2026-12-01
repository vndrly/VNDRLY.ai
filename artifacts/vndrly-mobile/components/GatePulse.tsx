import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform } from "react-native";

/** The website's unread Gate log tab pulse: fades to 35% and back each second; steady when Reduce Motion is on. */
export default function GatePulse({ active, children, period = 1000 }: { active: boolean; children: React.ReactNode; period?: number }) {
  const opacity = useRef(new Animated.Value(1)).current;
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled?.().then(value => { if (alive) setReduceMotion(value); }).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener?.("reduceMotionChanged", setReduceMotion);
    return () => { alive = false; subscription?.remove(); };
  }, []);
  useEffect(() => {
    if (!active || reduceMotion) { opacity.setValue(1); return; }
    const half = { duration: period / 2, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== "web" };
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { ...half, toValue: 0.35 }),
      Animated.timing(opacity, { ...half, toValue: 1 }),
    ]));
    loop.start();
    return () => { loop.stop(); opacity.setValue(1); };
  }, [active, reduceMotion, opacity, period]);
  return <Animated.View style={{ opacity, flexDirection: "row", alignItems: "center", gap: 6 }}>{children}</Animated.View>;
}
