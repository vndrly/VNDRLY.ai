import React, { useState } from "react";
import { View, Text, Pressable, Modal } from "react-native";
import { useBrand } from "@/hooks/use-brand";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
export default function ProfileColorPicker({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const brand = useBrand(),
    [open, setOpen] = useState(false);
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000",
    channels = [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16),
    ];
  const change = (index: number, next: number) => {
    const copy = [...channels];
    copy[index] = Math.min(255, Math.max(0, Math.round(next)));
    onChange("#" + copy.map((n) => n.toString(16).padStart(2, "0")).join(""));
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setOpen(true)}
        style={{
          height: 36,
          width: 48,
          padding: 4,
          borderWidth: 1,
          borderColor: "#60656c",
          borderRadius: 6,
        }}
      >
        <View style={{ flex: 1, backgroundColor: hex }} />
      </Pressable>
      <Modal visible={open} transparent onRequestClose={() => setOpen(false)}>
        <View
          style={{
            flex: 1,
            backgroundColor: "#0009",
            padding: 24,
            justifyContent: "center",
          }}
        >
          <View
            style={{
              backgroundColor: "#242424",
              padding: 12,
              gap: 12,
              borderRadius: 14,
              borderWidth: 2,
              borderColor: brand.primary,
            }}
          >
            <Text
              accessibilityRole="header"
              style={{
                fontFamily: "Inter_700Bold",
                fontSize: 17,
                color: "#ececec",
              }}
            >
              {label}
            </Text>
            <View
              style={{ height: 48, backgroundColor: hex, borderRadius: 8 }}
            />
            {["Red", "Green", "Blue"].map((channel, index) => (
              <View key={channel} style={{ gap: 6 }}>
                <Text
                  style={{
                    fontFamily: "Inter_400Regular",
                    fontSize: 12,
                    color: "#ececec",
                  }}
                >
                  {channel} {channels[index]}
                </Text>
                <View
                  accessibilityRole="adjustable"
                  accessibilityLabel={channel}
                  accessibilityValue={{
                    min: 0,
                    max: 255,
                    now: channels[index],
                  }}
                  accessibilityActions={[
                    { name: "increment" },
                    { name: "decrement" },
                  ]}
                  onAccessibilityAction={(event) =>
                    change(
                      index,
                      channels[index] +
                        (event.nativeEvent.actionName === "increment" ? 1 : -1),
                    )
                  }
                  onStartShouldSetResponder={() => true}
                  onMoveShouldSetResponder={() => true}
                  onResponderGrant={(event) =>
                    change(index, (event.nativeEvent.locationX / 256) * 255)
                  }
                  onResponderMove={(event) =>
                    change(index, (event.nativeEvent.locationX / 256) * 255)
                  }
                  style={{
                    width: 256,
                    height: 32,
                    justifyContent: "center",
                    alignSelf: "center",
                  }}
                >
                  <View
                    style={{
                      height: 4,
                      backgroundColor: ["#ef4444", "#22c55e", "#3b82f6"][index],
                    }}
                  />
                  <View
                    style={{
                      position: "absolute",
                      left: (channels[index] / 255) * 244,
                      width: 12,
                      height: 12,
                      borderRadius: 6,
                      backgroundColor: "#ececec",
                    }}
                  />
                </View>
              </View>
            ))}
            <ProfileMiniCardButton
              inHeader
              borderColor={brand.primary}
              onPress={() => setOpen(false)}
            >
              Close
            </ProfileMiniCardButton>
          </View>
        </View>
      </Modal>
    </>
  );
}
