import { Feather } from "@expo/vector-icons";
import React from "react";
import { formatMetersAsMiles, haversineMeters, METERS_PER_MILE } from "@workspace/map-utils";
import { Linking, Pressable, Text, View } from "react-native";

type Point = { latitude: number; longitude: number };

export default function GateMapDirectionsNative({ point, origin, primary, es, onSave, onRemove, removing }: {
  point: Point;
  origin: [number, number] | null;
  primary: string;
  es: boolean;
  onSave?: () => void;
  onRemove?: () => void;
  removing?: boolean;
}) {
  const { latitude, longitude } = point;
  const destination = encodeURIComponent(`${latitude},${longitude}`);
  const meters = origin ? haversineMeters(origin[1], origin[0], latitude, longitude) : null;
  const distance = meters == null || !Number.isFinite(meters) ? null : meters < METERS_PER_MILE / 10
    ? `${Math.round(meters / 0.3048)} ft` : `${formatMetersAsMiles(meters)} mi`;
  const label = onRemove ? (es ? "Eliminar pin" : "Remove pin") : (es ? "Guardar ubicación" : "Save location");
  const link = (name: string, url: string) => <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(url)}>
    {({ pressed }) => <Text style={{ color: pressed ? primary : "#fff", fontSize: 13 }}>{name}</Text>}
  </Pressable>;

  return <View style={{ gap: 4 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Feather name="navigation" size={22} color={primary} />
      <Text accessibilityRole="header" style={{ color: "#fff", fontSize: 14, fontWeight: "700", flex: 1 }}>{es ? "Cómo llegar" : "Get Directions"}</Text>
      {(onRemove || onSave) && <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={10} disabled={removing} onPress={onRemove ?? onSave}>
        {({ pressed }) => <Feather name={onRemove ? "x" : "plus"} size={22} color={pressed ? primary : "#fff"} />}
      </Pressable>}
    </View>
    <Text style={{ color: "#fff", fontSize: 12 }}>Lat {latitude.toFixed(6)} · {es ? "Lon" : "Long"} {longitude.toFixed(6)}</Text>
    {distance && <Text style={{ color: "#fff", fontSize: 12 }}>{es ? "Distancia en línea recta" : "Straight-line distance"}: {distance}</Text>}
    <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
      {link("Apple Maps", `https://maps.apple.com/?daddr=${destination}&dirflg=d`)}
      <Text style={{ color: "#fff" }}>|</Text>
      {link("Google Maps", `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`)}
    </View>
  </View>;
}
