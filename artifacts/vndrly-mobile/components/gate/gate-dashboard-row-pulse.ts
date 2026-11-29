import { useEffect, useRef } from "react";
import { Animated } from "react-native";

// Keep the last displayed values across Dashboard navigation in this session.
const displayed = new Map<string, string>();

export function useRowPulse(key: string | undefined, value: string | number | undefined, color: string) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!key || value === undefined) return;
    const next = String(value), previous = displayed.get(key);
    displayed.set(key, next);
    if (previous === undefined || previous === next) return;
    pulse.setValue(1);
    const animation = Animated.timing(pulse, { toValue: 0, duration: 550, useNativeDriver: false });
    animation.start();
    return () => animation.stop();
  }, [key, value]);
  return pulse.interpolate({ inputRange: [0, 1], outputRange: ["transparent", `${color}59`] });
}
