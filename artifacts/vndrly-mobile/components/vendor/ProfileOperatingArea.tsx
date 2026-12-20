import React, { useRef, useState } from "react";
import { View, Text, TextInput, Pressable, Alert } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Location from "expo-location";
import { apiFetch } from "@/lib/api";
import { useBrand } from "@/hooks/use-brand";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
type Area = { operatingRadiusMiles: number | null; geocodeWarning?: string };
export default function ProfileOperatingArea({
  vendorId,
  canEdit,
}: {
  vendorId: number;
  canEdit: boolean;
}) {
  const cache = useQueryClient(),
    brand = useBrand(),
    key = ["hotlist", "operating-area", vendorId],
    path = `/api/hotlist/vendors/${vendorId}/operating-area`;
  const { data: area } = useQuery({
    queryKey: key,
    queryFn: () => apiFetch<Area>(path),
    enabled: !!vendorId,
  });
  const [open, setOpen] = useState(false),
    [radius, setRadius] = useState(""),
    [currentLocation, setCurrentLocation] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const generation = useRef(0);
  const changeOpen = (value: boolean) => {
    generation.current++;
    if (value) {
      setRadius(
        area?.operatingRadiusMiles == null
          ? ""
          : String(area.operatingRadiusMiles),
      );
      setCurrentLocation(false);
      setError("");
    }
    setSaving(false);
    setOpen(value);
  };
  async function save() {
    const miles = radius.trim() === "" ? null : Number(radius);
    if (
      miles !== null &&
      (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(radius.trim()) ||
        !Number.isFinite(miles) ||
        miles < 0 ||
        miles > 5000)
    ) {
      setError("Enter a radius between 0 and 5,000 miles.");
      return;
    }
    const attempt = generation.current;
    setSaving(true);
    setError("");
    try {
      let location: { latitude: number; longitude: number } | undefined;
      if (currentLocation) {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== "granted")
          throw Error(
            "Could not get your location. Allow location access or uncheck Use my current location.",
          );
        const position = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        location = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
      }
      if (generation.current !== attempt) return;
      const result = await apiFetch<Area>(path, {
        method: "PATCH",
        body: JSON.stringify({
          operatingRadiusMiles: miles,
          ...(location ? { currentLocation: location } : {}),
        }),
      });
      void cache.invalidateQueries({ queryKey: key });
      void cache.invalidateQueries({ queryKey: ["hotlist", "list"] });
      if (generation.current !== attempt) return;
      if (result.geocodeWarning)
        Alert.alert(
          "Saved, but address could not be geocoded",
          result.geocodeWarning,
        );
      else Alert.alert("Operating area saved");
      changeOpen(false);
    } catch (cause) {
      if (generation.current === attempt)
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not save operating area.",
        );
    } finally {
      if (generation.current === attempt) setSaving(false);
    }
  }
  const text = {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 16,
    color: "#ececec",
  } as const;
  const summary =
    area?.operatingRadiusMiles != null
      ? `${area.operatingRadiusMiles} miles`
      : "Not set";
  return (
    <View style={{ gap: 8 }}>
      <Text style={text}>Operating Radius</Text>
      {canEdit ? (
        <ProfileMiniCardButton
          inHeader
          borderColor={brand.primary}
          onPress={() => changeOpen(!open)}
        >
          {summary}
        </ProfileMiniCardButton>
      ) : (
        <Text style={text}>{summary}</Text>
      )}
      {open && (
        <View
          accessibilityLabel="Set operating radius"
          style={{
            gap: 8,
            padding: 12,
            borderWidth: 2,
            borderColor: brand.primary,
            borderRadius: 14,
            backgroundColor: "#242424",
          }}
        >
          <Text
            accessibilityRole="header"
            style={[text, { fontWeight: "700", fontSize: 17, lineHeight: 22 }]}
          >
            Operating Radius
          </Text>
          <Text style={text}>Radius (miles)</Text>
          <TextInput
            accessibilityLabel="Radius (miles)"
            keyboardType="decimal-pad"
            value={radius}
            onChangeText={setRadius}
            style={[
              text,
              {
                height: 36,
                borderWidth: 1,
                borderColor: brand.primary,
                paddingHorizontal: 8,
              },
            ]}
          />
          <Text style={text}>
            Sets the distance used to find nearby Hotlist jobs. Uses your saved
            operating center unless you select your current location.
          </Text>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: currentLocation }}
            onPress={() => setCurrentLocation(!currentLocation)}
          >
            <Text style={text}>
              {currentLocation ? "☑" : "☐"} Use my current location
            </Text>
          </Pressable>
          {!!error && (
            <Text accessibilityRole="alert" style={text}>
              {error}
            </Text>
          )}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <ProfileMiniCardButton
              inHeader
              borderColor={brand.primary}
              disabled={saving}
              onPress={() => void save()}
            >
              {saving ? "Saving…" : "Save"}
            </ProfileMiniCardButton>
            <ProfileMiniCardButton
              inHeader
              borderColor={brand.primary}
              onPress={() => changeOpen(false)}
            >
              Cancel
            </ProfileMiniCardButton>
          </View>
        </View>
      )}
    </View>
  );
}
