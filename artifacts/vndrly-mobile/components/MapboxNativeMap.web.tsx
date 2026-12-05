import MapLocatorCaption from "./MapLocatorCaption";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Image, Text, View, PanResponder, type GestureResponderEvent } from "react-native";
import Svg, { Circle, Polyline } from "react-native-svg";
import { LOCATION_MARKER_SIZE, MapLocationGlyph, MapPersonGlyph, PERSON_MARKER_SIZE, type MapPersonColor } from "./MapMarkerGlyph";
import { readMapboxAccessToken, type MapboxMapStyle } from "@/lib/maps";
import { useColors } from "@/hooks/useColors";
import type {
  NativeMapPoint,
  NativeMapLine,
  NativeMapCircle,
} from "./MapboxNativeMap";
import {
  MapControls,
  clampMapZoom,
  mapWorld,
  mapCoordinate,
  panMapCamera,
  useMapLocation,
  type MapCamera,
} from "./MapCameraControls";
export default function MapboxWebPreview({
  points = [],
  lines = [],
  circles = [],
  height = 340,
  styleKind = "satellite",
  onPointPress,
  center,
  zoom,
  selectedPointId,
  controls = false,
  showControls = true,
  borderless = false,
  viewKey,
  fitPoints,
  initialCamera,
  deferInitialCamera=false,
  onCameraIdle,
  userLocation = false,
  onUserLocation,
  zoomCommand,
  onMapPress,
  onMapLongPress,
  userPersonColor,
}: {
  userPersonColor?: MapPersonColor;
  zoomCommand?: { sequence: number; delta: number };
  onMapPress?: (latitude: number, longitude: number) => void;
  onMapLongPress?: (latitude: number, longitude: number) => void;
  showControls?: boolean;
  borderless?: boolean;
  initialCamera?: MapCamera;
  deferInitialCamera?:boolean;
  onCameraIdle?: (camera: MapCamera) => void;
  userLocation?: boolean;
  onUserLocation?: (center: [number, number]) => void;
  fitPoints?: NativeMapPoint[];
  cameraAnimationDuration?: number;
  points?: NativeMapPoint[];
  lines?: NativeMapLine[];
  circles?: NativeMapCircle[];
  height?: any;
  center?: [number, number];
  zoom?: number;
  styleKind?: MapboxMapStyle | "dark";
  selectedPointId?: string | null;
  onPointPress?: (id: string) => void;
  controls?: boolean;
  viewKey?: string;
}) {
  const colors = useColors(),
    token = readMapboxAccessToken(),
    [width, setWidth] = useState(900),
    [override, setOverride] = useState<MapCamera | null>(null),
    [drag, setDrag] = useState({ x: 0, y: 0 });
  const valid = points.filter(
    (p) =>
      Number.isFinite(p.latitude) &&
      Number.isFinite(p.longitude) &&
      Math.abs(p.latitude) <= 85 &&
      Math.abs(p.longitude) <= 180,
  );
  const [measuredHeight, setMeasuredHeight] = useState(0);
  const surface = useRef<React.ElementRef<typeof Pressable>>(null);
  const h = typeof height === "number" ? height : measuredHeight || 500,
    w = Math.max(100, width - 4),
    mapHeight = h - 4,
    extent = [...(fitPoints ?? valid),...lines.flatMap(line=>line.coordinates.filter(([lat,lng])=>Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=85&&Math.abs(lng)<=180).map(([latitude,longitude])=>({latitude,longitude})))],
    xy = extent.map((p) => mapWorld(p.latitude, p.longitude)),
    xs = xy.map((p) => p[0]),
    ys = xy.map((p) => p[1]);
  const fallback = center ?? (!extent.length ? [-98.35, 39.5] : undefined),
    cx = fallback
      ? mapWorld(fallback[1], fallback[0])[0]
      : (Math.min(...xs) + Math.max(...xs)) / 2,
    cy = fallback
      ? mapWorld(fallback[1], fallback[0])[1]
      : (Math.min(...ys) + Math.max(...ys)) / 2;
  const fitted =
    extent.length > 1
      ? Math.min(
          Math.log2(
            Math.max(1, w - 100) /
              (512 * Math.max(0.000001, Math.max(...xs) - Math.min(...xs))),
          ),
          Math.log2(
            Math.max(1, mapHeight - 100) /
              (512 * Math.max(0.000001, Math.max(...ys) - Math.min(...ys))),
          ),
        )
      : 15;
  const base: MapCamera = {
    center: mapCoordinate(cx, cy),
    zoom: clampMapZoom(
      fallback ? (valid.length ? (zoom ?? 15) : (zoom ?? 3)) : fitted,
    ),
  };
  const resetKey = `${viewKey}:${center?.[0]}:${center?.[1]}`;
  const firstCamera = useRef(true);
  useEffect(() => {
    if(deferInitialCamera)return;
    const first = firstCamera.current;
    firstCamera.current = false;
    setOverride(controls ? (first && initialCamera ? initialCamera : base) : null);
    setDrag({ x: 0, y: 0 });
  }, [resetKey, controls,deferInitialCamera]);
  const effective = override ?? base,
    camera = useRef(effective);
  camera.current = effective;
  useEffect(() => {
    if (override) onCameraIdle?.(override);
  }, [override]);
  const handledZoom = useRef(zoomCommand?.sequence);
  useEffect(() => {
    if (!zoomCommand || handledZoom.current === zoomCommand.sequence) return;
    handledZoom.current = zoomCommand.sequence;
    setOverride({ ...camera.current, zoom: clampMapZoom(camera.current.zoom + zoomCommand.delta) });
  }, [zoomCommand?.sequence]);
  const [me, setMe] = useState<[number, number] | null>(null);
  useEffect(() => {
    if (!userLocation || typeof navigator === "undefined" || !navigator.geolocation) return;
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        const point: [number, number] = [position.coords.longitude, position.coords.latitude];
        setMe(point);
        onUserLocation?.(point);
      },
      () => {},
      { enableHighAccuracy: true },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [userLocation]);
  const location = useMapLocation(
    (point) =>
      setOverride({ center: point, zoom: Math.max(camera.current.zoom, 14) }),
    resetKey,
  );
  const ownPoint = me ?? location.location;
  const displayedPoints = ownPoint
    ? [
        ...valid,
        {
          id: "device-location",
          longitude: ownPoint[0],
          latitude: ownPoint[1],
          label: "Me",
          title: "Current device location",
          color: "#2563eb",
          ...(userPersonColor ? { personColor: userPersonColor } : {}),
        } as NativeMapPoint,
      ]
    : valid;
  const dragOrigin = useRef(effective);
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          controls && (Math.abs(g.dx) > 5 || Math.abs(g.dy) > 5),
        onPanResponderGrant: () => {
          dragOrigin.current = camera.current;
        },
        onPanResponderMove: (_, g) => setDrag({ x: g.dx, y: g.dy }),
        onPanResponderRelease: (_, g) => {
          setOverride(panMapCamera(dragOrigin.current, g.dx, g.dy));
          setDrag({ x: 0, y: 0 });
        },
        onPanResponderTerminate: () => setDrag({ x: 0, y: 0 }),
      }),
    [controls],
  );
  const [x, y] = mapWorld(effective.center[1], effective.center[0]),
    scale = 512 * 2 ** effective.zoom,
    ratio = Math.min(1, 1280 / w, 1280 / mapHeight),
    iw = Math.round(w * ratio),
    ih = Math.round(mapHeight * ratio),
    imageZoom = effective.zoom + Math.log2(ratio);
  const url =
    "https://api.mapbox.com/styles/v1/mapbox/" +
    (styleKind === "dark" ? "dark-v11" : styleKind === "street" ? "streets-v12" : "satellite-streets-v12") +
    "/static/" +
    effective.center[0] +
    "," +
    effective.center[1] +
    "," +
    imageZoom +
    "/" +
    iw +
    "x" +
    ih +
    "?attribution=false&logo=false&access_token=" +
    encodeURIComponent(token ?? "");
  const visitCoordinate = (event: GestureResponderEvent, handler?: (latitude: number, longitude: number) => void) => {
    if (!handler) return;
    const { locationX, locationY, changedTouches, touches } = event.nativeEvent;
    const pointer = changedTouches?.[0] ?? touches?.[0] ?? event.nativeEvent;
    const { pageX, pageY } = pointer;
    const target = surface.current as unknown as HTMLElement | null;
    const rect = target?.getBoundingClientRect?.();
    const localX = rect && Number.isFinite(pageX) ? pageX - window.scrollX - rect.left : locationX;
    const localY = rect && Number.isFinite(pageY) ? pageY - window.scrollY - rect.top : locationY;
    if (!Number.isFinite(localX) || !Number.isFinite(localY)) return;
    const [longitude, latitude] = mapCoordinate(x + (localX - w / 2) / scale, y + (localY - mapHeight / 2) / scale);
    handler(latitude, longitude);
  };
  return (
    <View
      onLayout={(event) => { setWidth(event.nativeEvent.layout.width); setMeasuredHeight(event.nativeEvent.layout.height); }}
      style={{
        height,
        borderWidth: borderless ? 0 : 2,
        borderColor: colors.primary,
        borderRadius: borderless ? 0 : 14,
        overflow: "hidden",
        backgroundColor: colors.card,
      }}
    >
      {!token ? (
        <Text style={{ padding: 16, color: colors.mutedForeground }}>
          Mapbox is not configured.
        </Text>
      ) : (
        <>
          <View
            {...responder.panHandlers}
            style={
              {
                height: mapHeight,
                width: "100%",
                overflow: "hidden",
                touchAction: controls ? "none" : "auto",
              } as any
            }
          >
            <View
              style={{
                height: mapHeight,
                width: "100%",
                transform: [{ translateX: drag.x }, { translateY: drag.y }],
              }}
            >
              <Pressable
                ref={surface}
                accessible={false}
                disabled={!onMapPress && !onMapLongPress}
                onPress={onMapPress ? event => visitCoordinate(event, onMapPress) : undefined}
                onLongPress={onMapLongPress ? event => visitCoordinate(event, onMapLongPress) : undefined}
              >
                <Image
                  accessibilityLabel="Coverage map"
                  source={{ uri: url }}
                  style={{ height: mapHeight, width: "100%" }}
                  resizeMode="stretch"
                />
              </Pressable>
              <Svg width={w} height={mapHeight} style={{position:"absolute",left:0,top:0}} pointerEvents="none">
                {circles.filter(circle=>Number.isFinite(circle.latitude)&&Number.isFinite(circle.longitude)&&circle.radiusMeters>0).map(circle=>{const p=mapWorld(circle.latitude,circle.longitude),metersPerPixel=156543.03392*Math.cos(circle.latitude*Math.PI/180)/2**(effective.zoom+1),color=circle.color??colors.primary;return <Circle key={circle.id} cx={w/2+(p[0]-x)*scale} cy={mapHeight/2+(p[1]-y)*scale} r={circle.radiusMeters/metersPerPixel} fill={color} fillOpacity={circle.opacity??0.12} stroke={color} strokeWidth={1.5} strokeOpacity={0.85} />;})}
                {lines.map(line=><Polyline key={line.id} points={line.coordinates.filter(([lat,lng])=>Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=85&&Math.abs(lng)<=180).map(([lat,lng])=>{const p=mapWorld(lat,lng);return `${w/2+(p[0]-x)*scale},${mapHeight/2+(p[1]-y)*scale}`;}).join(" ")} fill="none" stroke={line.color??colors.primary} strokeWidth={line.width??4} />)}
              </Svg>
              {displayedPoints.map((point) => {
                const projected = mapWorld(point.latitude, point.longitude),
                  left = w / 2 + (projected[0] - x) * scale,
                  top = mapHeight / 2 + (projected[1] - y) * scale;
                const glyph = "locationIcon" in point && point.locationIcon ? LOCATION_MARKER_SIZE : "personColor" in point && point.personColor ? PERSON_MARKER_SIZE : 0;
                if (glyph) return (
                  <Pressable
                    key={point.id}
                    accessibilityRole="button"
                    accessibilityLabel={point.title ?? point.id}
                    accessibilityState={{ selected: selectedPointId === point.id }}
                    onPress={() => onPointPress?.(point.id)}
                    style={{ position: "absolute", left: left - glyph / 2 + (point.markerOffset?.[0] ?? 0), top: top - glyph / 2 + (point.markerOffset?.[1] ?? 0), width: glyph, height: glyph, transform: [{ scale: selectedPointId === point.id ? 1.25 : 1 }] }}
                  >
                    {"locationIcon" in point && point.locationIcon
                      ? <MapLocationGlyph kind={point.locationIcon} color={point.color ?? colors.primary} />
                      : <MapPersonGlyph color={(point as NativeMapPoint).personColor!} />}
                    <MapLocatorCaption point={point} style={{ left: glyph + 2, top: glyph / 2 - 8,
                      ...(point.interactiveCaption ? { width: Math.min(300, Math.max(188, w * 0.62)), maxWidth: 300 } : {}) }} />
                  </Pressable>
                );
                return (
                  <Pressable
                    key={point.id}
                    accessibilityRole="button"
                    accessibilityLabel={point.title ?? point.id}
                    accessibilityState={{
                      selected: selectedPointId === point.id,
                    }}
                    onPress={() => onPointPress?.(point.id)}
                    style={{
                      position: "absolute",
                      left: left - 19,
                      top: top - 19,
                      width: 38,
                      height: 38,
                      borderRadius: 19,
                      backgroundColor: point.color ?? colors.primary,
                      borderWidth: selectedPointId === point.id ? 3 : 2,
                      borderColor: "#ffffff",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        color: "#ffffff",
                        fontWeight: "700",
                        fontSize: 12,
                      }}
                    >
                      {point.label ?? "G"}
                    </Text>
                    <MapLocatorCaption point={point as NativeMapPoint} style={{left:36,top:8}}/>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <Text
            style={{
              position: "absolute",
              bottom: 2,
              left: 3,
              fontSize: 10,
              color: "#111",
              backgroundColor: "#ffffffdd",
            }}
          >
            © Mapbox © OpenStreetMap
          </Text>
          {controls && showControls ? (
            <MapControls
              zoomIn={() =>
                setOverride({
                  ...camera.current,
                  zoom: clampMapZoom(camera.current.zoom + 1),
                })
              }
              zoomOut={() =>
                setOverride({
                  ...camera.current,
                  zoom: clampMapZoom(camera.current.zoom - 1),
                })
              }
              location={location}
            />
          ) : null}
        </>
      )}
    </View>
  );
}
