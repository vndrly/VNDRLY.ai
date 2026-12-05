import React, { useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type DimensionValue } from "react-native";
import MapLocatorCaption from "./MapLocatorCaption";
import Mapbox, { type Camera as CameraHandle } from "@rnmapbox/maps";

import { useColors } from "@/hooks/useColors";
import { readMapboxAccessToken, type MapboxMapStyle } from "@/lib/maps";
import {
  MapControls,
  clampMapZoom,
  useMapLocation,
  type MapCamera,
} from "./MapCameraControls";
import { LOCATION_MARKER_SIZE, MapLocationGlyph, MapPersonGlyph, PERSON_MARKER_SIZE, type MapLocationIcon, type MapPersonColor } from "./MapMarkerGlyph";

export type NativeMapPoint = {
  markerOffset?: [number,number];
  id: string;
  latitude: number;
  longitude: number;
  color?: string;
  label?: string;
  title?: string | null;
  fullLabel?: string;
  multilineLabel?:boolean;
  interactiveCaption?: boolean;
  companyHeader?:{name:string;logoUrl?:string|null};
  watchStanders?:{name:string;presence:"on"|"off"|"unconfirmed"|"unavailable"}[];
  locationIcon?: MapLocationIcon;
  personColor?: MapPersonColor;
};

export type NativeMapLine = {
  id: string;
  coordinates: Array<[number, number]>;
  color?: string;
  width?: number;
};

export type NativeMapCircle = {
  id: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  color?: string;
  opacity?: number;
};

type Props = {
  points?: NativeMapPoint[];
  lines?: NativeMapLine[];
  circles?: NativeMapCircle[];
  fitPoints?: NativeMapPoint[];
  height?: DimensionValue;
  center?: [number, number];
  zoom?: number;
  styleKind?: MapboxMapStyle | "dark";
  selectedPointId?: string | null;
  onPointPress?: (id: string) => void;
  onPointDragEnd?: (id: string, latitude: number, longitude: number) => void;
  draggablePointId?: string | null;
  onMapPress?: (latitude: number, longitude: number) => void;
  onMapLongPress?: (latitude: number, longitude: number) => void;
  controls?: boolean;
  showControls?: boolean;
  borderless?: boolean;
  zoomCommand?: { sequence: number; delta: number };
  accessToken?: string;
  viewKey?: string;
  anchorCoordinate?: [number, number];
  onAnchorPosition?: (x: number, y: number) => void;
  /** Starts the map where the person last left it instead of fitting the points. */
  initialCamera?: MapCamera;
  deferInitialCamera?:boolean;
  /** Reports where the map came to rest after any pan, zoom, or camera command. */
  onCameraIdle?: (camera: MapCamera) => void;
  /** Shows the device's own continuously updated position. */
  userLocation?: boolean;
  onUserLocation?: (center: [number, number]) => void;
  /** Draws the device's own position with the website's compliance person icon instead of the blue dot. */
  userPersonColor?: MapPersonColor;
  /** Milliseconds a viewKey/center camera command takes; the first frame never animates. */
  cameraAnimationDuration?: number;
};

const token = readMapboxAccessToken();
if (token) {
  Mapbox.setAccessToken(token);
}

function isValidPoint(point: { latitude: number; longitude: number }): boolean {
  return (
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    point.latitude >= -90 &&
    point.latitude <= 90 &&
    point.longitude >= -180 &&
    point.longitude <= 180
  );
}

function circlePolygon(
  circle: NativeMapCircle,
): GeoJSON.Feature<GeoJSON.Polygon> {
  const steps = 64;
  const coords: Array<[number, number]> = [];
  const latRad = (circle.latitude * Math.PI) / 180;
  const metersPerDegreeLat = 111_320;
  const metersPerDegreeLng = Math.max(1, metersPerDegreeLat * Math.cos(latRad));
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    coords.push([
      circle.longitude +
        (Math.cos(angle) * circle.radiusMeters) / metersPerDegreeLng,
      circle.latitude +
        (Math.sin(angle) * circle.radiusMeters) / metersPerDegreeLat,
    ]);
  }
  return {
    type: "Feature",
    properties: {
      color: circle.color ?? "#2563eb",
      opacity: circle.opacity ?? 0.14,
    },
    geometry: {
      type: "Polygon",
      coordinates: [coords],
    },
  };
}

function boundsFromPoints(
  points: NativeMapPoint[],
  lines: NativeMapLine[],
  circles: NativeMapCircle[],
) {
  const coords: Array<[number, number]> = [];
  for (const point of points) coords.push([point.longitude, point.latitude]);
  for (const line of lines) {
    for (const [lat, lng] of line.coordinates) coords.push([lng, lat]);
  }
  for (const circle of circles) {
    const delta = circle.radiusMeters / 111_320;
    coords.push([circle.longitude - delta, circle.latitude - delta]);
    coords.push([circle.longitude + delta, circle.latitude + delta]);
  }
  if (coords.length < 2) return null;
  const lngs = coords.map(([lng]) => lng);
  const lats = coords.map(([, lat]) => lat);
  return {
    ne: [Math.max(...lngs), Math.max(...lats)] as [number, number],
    sw: [Math.min(...lngs), Math.min(...lats)] as [number, number],
  };
}

export default function MapboxNativeMap({
  points = [],
  lines = [],
  circles = [],
  fitPoints,
  height = 320,
  center,
  zoom = 12,
  styleKind = "satellite",
  selectedPointId,
  onPointPress,
  onPointDragEnd,
  draggablePointId,
  onMapPress,
  onMapLongPress,
  controls = false,
  showControls = true,
  borderless = false,
  zoomCommand,
  accessToken,
  viewKey,
  anchorCoordinate,
  onAnchorPosition,
  initialCamera,
  deferInitialCamera=false,
  onCameraIdle,
  userLocation = false,
  onUserLocation,
  userPersonColor,
  cameraAnimationDuration = 0,
}: Props) {
  const [ownPosition, setOwnPosition] = useState<[number, number] | null>(null);
  const mapboxToken = accessToken?.startsWith("pk.") ? accessToken : token;
  if (mapboxToken) Mapbox.setAccessToken(mapboxToken);
  const colors = useColors();
  const validPoints = useMemo(() => points.filter(isValidPoint), [points]);
  const validFitPoints = useMemo(() => fitPoints?.filter(isValidPoint), [fitPoints]);
  const validLines = useMemo(
    () =>
      lines
        .map((line) => ({
          ...line,
          coordinates: line.coordinates.filter(([lat, lng]) =>
            isValidPoint({ latitude: lat, longitude: lng }),
          ),
        }))
        .filter((line) => line.coordinates.length >= 2),
    [lines],
  );
  const validCircles = useMemo(() => circles.filter(isValidPoint), [circles]);
  const lineShape = useMemo<GeoJSON.FeatureCollection<GeoJSON.LineString>>(
    () => ({
      type: "FeatureCollection",
      features: validLines.map((line) => ({
        type: "Feature",
        properties: {
          color: line.color ?? colors.primary,
          width: line.width ?? 3,
        },
        geometry: {
          type: "LineString",
          coordinates: line.coordinates.map(([lat, lng]) => [lng, lat]),
        },
      })),
    }),
    [colors.primary, validLines],
  );
  const circleShape = useMemo<GeoJSON.FeatureCollection<GeoJSON.Polygon>>(
    () => ({
      type: "FeatureCollection",
      features: validCircles.map(circlePolygon),
    }),
    [validCircles],
  );
  const cameraBounds = useMemo(
    () =>
      center ? null : boundsFromPoints(validFitPoints ?? validPoints, validLines, validCircles),
    [center, validCircles, validFitPoints, validLines, validPoints],
  );
  const cameraCenter =
    center ??
    (validPoints[0]
      ? ([validPoints[0].longitude, validPoints[0].latitude] as [
          number,
          number,
        ])
      : ([-98.35, 39.5] as [number, number]));
  const styleURL = styleKind === "dark" ? Mapbox.StyleURL.Dark : styleKind === "street" ? Mapbox.StyleURL.Street : Mapbox.StyleURL.SatelliteStreet;
  const camera = useRef<CameraHandle>(null);
  const mapView = useRef<React.ElementRef<typeof Mapbox.MapView>>(null);
  const projectionRequest = useRef(0);
  const updateAnchor = () => {
    if (!anchorCoordinate || !onAnchorPosition || !mapView.current) return;
    const request = ++projectionRequest.current;
    void mapView.current.getPointInView(anchorCoordinate).then(([x, y]) => {
      if (request === projectionRequest.current && Number.isFinite(x) && Number.isFinite(y)) onAnchorPosition(x, y);
    }).catch(() => {});
  };
  useEffect(() => {
    const timer = setTimeout(updateAnchor, 300);
    return () => { clearTimeout(timer); projectionRequest.current += 1; };
  }, [anchorCoordinate?.[0], anchorCoordinate?.[1], viewKey]);
  const currentCamera = useRef<MapCamera>(initialCamera ?? { center: cameraCenter, zoom });
  const firstCamera = useRef(true);
  const resetKey = `${viewKey}:${center?.[0]}:${center?.[1]}`;
  const location = useMapLocation((point) => {
    currentCamera.current = {
      center: point,
      zoom: Math.max(14, currentCamera.current.zoom),
    };
    camera.current?.setCamera({
      centerCoordinate: point,
      zoomLevel: currentCamera.current.zoom,
      animationDuration: 300,
    });
  }, resetKey);
  useEffect(() => {
    if (!controls || deferInitialCamera) return;
    const first = firstCamera.current;
    firstCamera.current = false;
    if (first && initialCamera) return;
    currentCamera.current = { center: cameraCenter, zoom };
    camera.current?.setCamera(
      cameraBounds
        ? {
            bounds: {
              ne: cameraBounds.ne,
              sw: cameraBounds.sw,
              paddingTop: 48,
              paddingBottom: 48,
              paddingLeft: 48,
              paddingRight: 48,
            },
            animationDuration: first ? 0 : cameraAnimationDuration,
          }
        : {
            centerCoordinate: cameraCenter,
            zoomLevel: zoom,
            animationDuration: first ? 0 : cameraAnimationDuration,
          },
    );
  }, [resetKey, controls, deferInitialCamera]);
  function changeZoom(delta: number) {
    const next = {
      ...currentCamera.current,
      zoom: clampMapZoom(currentCamera.current.zoom + delta),
    };
    currentCamera.current = next;
    camera.current?.setCamera({
      centerCoordinate: next.center,
      zoomLevel: next.zoom,
      animationDuration: 150,
    });
  }
  const handledZoomSequence = useRef<number | null>(null);
  useEffect(() => {
    if (!zoomCommand || handledZoomSequence.current === zoomCommand.sequence) return;
    handledZoomSequence.current = zoomCommand.sequence;
    changeZoom(zoomCommand.delta);
  }, [zoomCommand?.sequence]);

  if (!mapboxToken) {
    return (
      <View style={[styles.empty, { height, backgroundColor: colors.muted }]}>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>
          Mapbox is not configured.
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.root,
        {
          height,
          borderWidth: borderless ? 0 : 2,
          borderColor: colors.primary,
          borderRadius: borderless ? 0 : 14,
        },
      ]}
    >
      <Mapbox.MapView
        ref={mapView}
        style={styles.map}
        styleURL={styleURL}
        logoEnabled={false}
        onMapIdle={() => { updateAnchor(); if(!deferInitialCamera)onCameraIdle?.(currentCamera.current); }}
        onPress={event => { const [longitude, latitude] = event.geometry.coordinates; if (Number.isFinite(latitude) && Number.isFinite(longitude)) onMapPress?.(latitude, longitude); }}
        onLongPress={event => { const [longitude, latitude] = event.geometry.coordinates; if (Number.isFinite(latitude) && Number.isFinite(longitude)) onMapLongPress?.(latitude, longitude); }}
        onCameraChanged={(event) => {
          const c = event.properties.center;
          if (c.length >= 2)
            currentCamera.current = {
              center: [c[0], c[1]],
              zoom: event.properties.zoom,
            };
        }}
      >
        <Mapbox.Camera
          ref={camera}
          defaultSettings={
            controls && !deferInitialCamera
              ? initialCamera
                ? { centerCoordinate: initialCamera.center, zoomLevel: initialCamera.zoom }
                : { centerCoordinate: cameraCenter, zoomLevel: zoom }
              : undefined
          }
          zoomLevel={controls ? undefined : zoom}
          centerCoordinate={controls ? undefined : cameraCenter}
          bounds={
            !controls && cameraBounds
              ? {
                  ne: cameraBounds.ne,
                  sw: cameraBounds.sw,
                  paddingTop: 48,
                  paddingBottom: 48,
                  paddingLeft: 48,
                  paddingRight: 48,
                }
              : undefined
          }
        />
        {userLocation ? (
          <Mapbox.UserLocation
            visible={!userPersonColor}
            minDisplacement={3}
            onUpdate={(update) => {
              const { longitude, latitude } = update.coords;
              if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
              if (userPersonColor) setOwnPosition([longitude, latitude]);
              onUserLocation?.([longitude, latitude]);
            }}
          />
        ) : null}
        {userLocation && userPersonColor && ownPosition ? (
          <PointMarker key={`own-location:${userPersonColor}`} id="own-location" coordinate={ownPosition} draggable={false} onSelected={() => {}} onDragEnd={() => {}}>
            {refresh => <View><MapPersonGlyph color={userPersonColor} onLoad={refresh} /></View>}
          </PointMarker>
        ) : null}
        {controls && location.location ? (
          <Mapbox.PointAnnotation
            id="current-device-location"
            coordinate={location.location}
          >
            <View
              style={[
                styles.pin,
                { backgroundColor: "#2563eb", borderColor: "#fff" },
              ]}
            >
              <Text style={styles.pinText}>Me</Text>
            </View>
          </Mapbox.PointAnnotation>
        ) : null}
        {validCircles.length > 0 ? (
          <Mapbox.ShapeSource id="mapbox-native-circles" shape={circleShape}>
            <Mapbox.FillLayer
              id="mapbox-native-circle-fill"
              style={{
                fillColor: ["get", "color"],
                fillOpacity: ["get", "opacity"],
              }}
            />
            <Mapbox.LineLayer
              id="mapbox-native-circle-line"
              style={{
                lineColor: ["get", "color"],
                lineWidth: 1.5,
                lineOpacity: 0.85,
              }}
            />
          </Mapbox.ShapeSource>
        ) : null}
        {validLines.length > 0 ? (
          <Mapbox.ShapeSource id="mapbox-native-lines" shape={lineShape}>
            <Mapbox.LineLayer
              id="mapbox-native-line-layer"
              style={{
                lineColor: ["get", "color"],
                lineWidth: ["get", "width"],
                lineOpacity: 0.85,
              }}
            />
          </Mapbox.ShapeSource>
        ) : null}
        {validPoints.map((point) => {
          const selected = point.id === selectedPointId;
          const color = point.color ?? colors.primary;
          if (Platform.OS === "ios" && point.interactiveCaption && point.fullLabel &&
              (point.locationIcon || point.personColor) && point.id !== draggablePointId) {
            return <LocatorMarker key={point.id} point={point} color={color} selected={selected} onPress={() => onPointPress?.(point.id)} />;
          }
          const fullLabel=(refresh:()=>void)=><MapLocatorCaption point={point} onLoad={refresh} style={{left:point.locationIcon?34:point.personColor?22:26,top:point.locationIcon?7:point.personColor?-1:1}}/>;
          return (
            <PointMarker
              // Remount when the marker's look changes so iOS redraws its image; a data refresh alone keeps it.
              key={`${point.id}:${color}:${point.label}:${point.fullLabel}:${point.locationIcon}:${point.personColor}:${JSON.stringify(point.companyHeader)}:${JSON.stringify(point.watchStanders)}:${selected}`}
              id={point.id}
              coordinate={[point.longitude, point.latitude]}
              draggable={point.id === draggablePointId}
              onSelected={() => onPointPress?.(point.id)}
              onDragEnd={(latitude, longitude) => onPointDragEnd?.(point.id, latitude, longitude)}
            >
              {refresh => point.locationIcon ? (
                <View style={{ transform: [{ scale: selected ? 1.18 : 1 }] }}><MapLocationGlyph kind={point.locationIcon} color={color} />{fullLabel(refresh)}</View>
              ) : point.personColor ? (
                <View style={{ transform: [{ scale: selected ? 1.3 : 1 }] }}><MapPersonGlyph color={point.personColor} onLoad={refresh} />{fullLabel(refresh)}</View>
              ) : <View
                style={[
                  styles.pin,
                  {
                    backgroundColor: color,
                    borderColor: selected
                      ? "#ffffff"
                      : "rgba(255,255,255,0.92)",
                    transform: [{ scale: selected ? 1.18 : 1 }],
                  },
                ]}
              >
                <Text style={styles.pinText} numberOfLines={1}>
                  {point.label ?? "•"}
                </Text>
                {fullLabel(refresh)}
              </View>}
            </PointMarker>
          );
        })}
      </Mapbox.MapView>
      {controls && showControls ? (
        <MapControls
          zoomIn={() => changeZoom(1)}
          zoomOut={() => changeZoom(-1)}
          location={location}
        />
      ) : null}
    </View>
  );
}

/** Keep the caption in the measured view so iOS can display and hit-test the whole card. */
function LocatorMarker({ point, color, selected, onPress }: { point: NativeMapPoint; color: string; selected: boolean; onPress: () => void }) {
  const glyphWidth = point.locationIcon ? LOCATION_MARKER_SIZE : PERSON_MARKER_SIZE;
  const { width: windowWidth } = useWindowDimensions();
  const labelWidth = Math.min(300, Math.max(188, windowWidth * 0.62));
  const [width, setWidth] = useState(glyphWidth);
  const label = [point.companyHeader?.name, point.fullLabel, ...point.watchStanders?.map(stander => stander.name) ?? []].filter(Boolean).join(", ");
  return <Mapbox.MarkerView coordinate={[point.longitude, point.latitude]} anchor={{ x: glyphWidth / (2 * Math.max(width, glyphWidth)), y: 0.5 }}
    allowOverlap allowOverlapWithPuck isSelected={selected}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }} onPress={onPress}
      onLayout={event => setWidth(event.nativeEvent.layout.width)} style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingTop: Math.max(0,(point.markerOffset?.[1] ?? 0)*2), paddingBottom: Math.max(0,-(point.markerOffset?.[1] ?? 0)*2) }}>
      {point.locationIcon
        ? <MapLocationGlyph kind={point.locationIcon} color={color} />
        : point.personColor && <MapPersonGlyph color={point.personColor} />}
      <MapLocatorCaption point={point} style={{ position: "relative", maxWidth: labelWidth, borderWidth: 1, borderColor: color }} />
    </Pressable>
  </Mapbox.MarkerView>;
}

/** iOS snapshots an annotation once; an image that finishes loading afterwards must ask for a redraw. */
function PointMarker({ id, coordinate, draggable, onSelected, onDragEnd, children }: {
  id: string; coordinate: [number, number]; draggable: boolean; onSelected: () => void;
  onDragEnd: (latitude: number, longitude: number) => void; children: (refresh: () => void) => React.ReactElement;
}) {
  const annotation = useRef<Mapbox.PointAnnotation>(null);
  return (
    <Mapbox.PointAnnotation ref={annotation} id={id} coordinate={coordinate} draggable={draggable} onSelected={onSelected}
      onDragEnd={event => { const [longitude, latitude] = event.geometry.coordinates; if (Number.isFinite(latitude) && Number.isFinite(longitude)) onDragEnd(latitude, longitude); }}>
      {children(() => annotation.current?.refresh())}
    </Mapbox.PointAnnotation>
  );
}

const styles = StyleSheet.create({
  fullLabel: { position: "absolute", maxWidth: 170, overflow: "hidden", borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2, backgroundColor: "#202428", color: "#f4f4f4", fontSize: 10, fontFamily: "Inter_700Bold" },
  root: {
    minHeight: 180,
    overflow: "hidden",
  },
  map: {
    flex: 1,
  },
  empty: {
    alignItems: "center",
    justifyContent: "center",
  },
  pin: {
    minWidth: 28,
    height: 28,
    paddingHorizontal: 6,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000000",
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  pinText: {
    color: "#ffffff",
    fontSize: 10,
    fontFamily: "Inter_700Bold",
  },
});
