import React from "react";
import { Image, type ImageProps } from "react-native";
import Svg, { G, Path } from "react-native-svg";

export type MapLocationIcon = "gate" | "site";
export type MapPersonColor = "red" | "amber" | "green";

export const PERSON_MARKER_SIZE = 18;
export const LOCATION_MARKER_SIZE = 32;

const PERSON_IMAGES: Record<MapPersonColor, ImageProps["source"]> = {
  red: require("@/assets/images/map-people/red.png"),
  amber: require("@/assets/images/map-people/amber.png"),
  green: require("@/assets/images/map-people/green.png"),
};

/** The website's brandable gate and site silhouettes (map-location-icon.ts), drawn natively. */
export function MapLocationGlyph({ kind, color, size = LOCATION_MARKER_SIZE }: { kind: MapLocationIcon; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <G fill={color} stroke="#ffffff" strokeWidth={1.5} strokeLinejoin="round">
        {kind === "gate" ? (
          <>
            <Path d="M4 27V13h6v14M23 27V13h5v14M9 16h15v6H9z" />
            <Path d="m11 21 4-5m3 5 4-5" stroke="#24343b" strokeWidth={2} />
            <Path d="M3 12V7l4-3 5 3v5z" />
          </>
        ) : (
          <>
            <Path d="M3 27h26v3H3zM12 27l4-17 5 17h-4l-1-7-1 7zM5 10 25 3l3 3-2 9-4-2 1-5L6 14z" />
            <Path d="M6 14v12M26 15v12M12 21h8" fill="none" />
          </>
        )}
      </G>
    </Svg>
  );
}

/** The website's credential-compliance person icon (images/map-people). */
export function MapPersonGlyph({ color, size = PERSON_MARKER_SIZE, onLoad }: { color: MapPersonColor; size?: number; onLoad?: () => void }) {
  return <Image source={PERSON_IMAGES[color]} onLoad={onLoad} style={{ width: size, height: size }} resizeMode="contain" />;
}
