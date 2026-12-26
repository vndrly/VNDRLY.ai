import { useAuth } from "@/hooks/use-auth";
import { useTranslation } from "react-i18next";
import WorkdayStatusSwitch from "./workday-status-switch";
import "./workday-controls.css";
import { siteRadiusCircles, type RadiusSite } from "@/lib/site-radius-circles";
import { mapLocationIcon } from "@/lib/map-location-icon";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import type { FeatureCollection, Position } from "geojson";
import mapboxgl, { type GeoJSONSource, type LngLatBoundsLike, type Map as MapboxMapInstance } from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import "./mapbox-map.css";
import { Plus, Minus } from "lucide-react";
import { getMapboxStyleTileUrl, getMapboxStyleUrl, loadMapboxAccessToken, readMapboxAccessToken, type MapboxMapStyle } from "@/lib/maps";
import { applyDarkStreetContrast, darkStreetRasterPaint } from "@/lib/dark-street-contrast";

export type MapboxPoint = {
  id: string;
  latitude: number;
  longitude: number;
  color?: string;
  label?: string;
  fullLabel?: string;
  watchStanders?: { name: string; presence: "on" | "off" | "unconfirmed" | "unavailable" }[];
  watchLabel?: string;
  companyHeader?: { name: string; logoUrl?: string | null; fallbackLogoUrl?: string };
  fullLabelMinZoom?: number;
  imageUrl?: string | null;
  locationIcon?: "gate" | "site" | "desktop";
  markerOffset?: [number, number];
  lastKnown?: boolean;
  personMarker?: boolean;
  qualification?: {color:"green"|"amber"|"red"|"unknown";label:string};
  title?: string;
  popupHtml?: string;
  popupOnHover?: boolean;
  popupClassName?: string;
  onClick?: () => void;
  onHover?: () => void;
  onLeave?: () => void;
  flashing?: boolean;
};

export type MapboxLine = {
  id: string;
  coordinates: Array<[number, number]>;
  color?: string;
  width?: number;
  opacity?: number;
  dashArray?: number[];
};

export type MapboxCircle = {
  id: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  color?: string;
  opacity?: number;
};

type Props = {
  showSiteLocations?: boolean;
  points?: MapboxPoint[];
  lines?: MapboxLine[];
  circles?: MapboxCircle[];
  center?: [number, number];
  zoom?: number;
  styleKind?: MapboxMapStyle;
  enhancedStreetContrast?: boolean;
  recoverBasemap?: boolean;
  height?: number | string;
  className?: string;
  fitToData?: boolean;
  fallbackCenter?: [number, number];
  requireKnownCenter?: boolean;
  fitPoints?: MapboxPoint[];
  fitPadding?: { top: number; left: number; right: number; bottom: number };
  selectedPointId?: string | null;
  panToSelectedPoint?: boolean;
  /** Reframe once on load and whenever the caller explicitly requests it. */
  cameraRevision?: number;
  onCameraIdle?: (center:[number,number]) => void;
  askvControlPrefix?:string;
  scrollZoom?: boolean;
  onPointDrag?: (id: string, latitude: number, longitude: number) => void;
  onMapClick?: (latitude: number, longitude: number) => void;
  touchHoldForMapClick?: boolean;
  onMapContext?: (latitude:number,longitude:number,pointId?:string) => void;
  draggablePointId?: string;
  bottomControls?: ReactNode;
  topControls?: ReactNode;
  customZoomControls?: boolean;
  navigationPosition?: "top-right" | "bottom-right";
  anchoredPopup?: ({ pointId: string; coordinates?: never } | { pointId?: never; coordinates: { latitude: number; longitude: number } }) & {
    content: ReactNode; onClose: () => void; className?: string; maxWidth?: string; closeButton?: boolean;
  };
};

const EMPTY_COLLECTION: FeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

function isValidLatLng(latitude: unknown, longitude: unknown): latitude is number {
  return (
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => {
    switch (c) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

export function mapboxMarkerContent(point: Pick<MapboxPoint, "label" | "imageUrl" | "title" | "locationIcon">): string {
  if (point.locationIcon) return mapLocationIcon(point.locationIcon);
  if (point.imageUrl) {
    return `<img class="vndrly-mapbox-marker-logo" src="${escapeHtml(point.imageUrl)}" alt="" />`;
  }
  return `<span>${escapeHtml(point.label ?? "")}</span>`;
}

function circlePolygon(latitude: number, longitude: number, radiusMeters: number): Position[] {
  const points: Position[] = [];
  const earthRadius = 6371008.8;
  const latRad = (latitude * Math.PI) / 180;
  const lngRad = (longitude * Math.PI) / 180;
  const angularDistance = radiusMeters / earthRadius;
  for (let i = 0; i <= 64; i++) {
    const bearing = (i / 64) * 2 * Math.PI;
    const lat2 = Math.asin(
      Math.sin(latRad) * Math.cos(angularDistance) +
        Math.cos(latRad) * Math.sin(angularDistance) * Math.cos(bearing),
    );
    const lng2 =
      lngRad +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(latRad),
        Math.cos(angularDistance) - Math.sin(latRad) * Math.sin(lat2),
      );
    points.push([(lng2 * 180) / Math.PI, (lat2 * 180) / Math.PI]);
  }
  return points;
}

function setSourceData(map: MapboxMapInstance, id: string, data: FeatureCollection) {
  const source = map.getSource(id) as GeoJSONSource | undefined;
  source?.setData(data);
}

function loadBasemapImage(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const image = new Image();
    image.crossOrigin = "anonymous";
    const clean = () => {
      image.onload = image.onerror = null;
      signal.removeEventListener("abort", cancel);
    };
    const cancel = () => { clean(); image.removeAttribute("src"); reject(signal.reason); };
    signal.addEventListener("abort", cancel, { once: true });
    image.onload = () => { clean(); resolve(image); };
    image.onerror = () => { clean(); reject(new Error("Mapbox basemap image could not be loaded")); };
    image.src = url;
  });
}

export function MapboxMap({
  showSiteLocations,
  points = [],
  lines = [],
  circles = [],
  center,
  zoom = 14,
  styleKind = "satellite",
  enhancedStreetContrast = false,
  recoverBasemap = false,
  height = 320,
  className,
  fitToData = true,
  fallbackCenter,
  requireKnownCenter = false,
  fitPoints,
  fitPadding,
  selectedPointId,
  panToSelectedPoint = false,
  cameraRevision,
  onCameraIdle,
  askvControlPrefix,
  scrollZoom = true,
  onPointDrag,
  onMapClick,
  touchHoldForMapClick = false,
  onMapContext,
  draggablePointId,
  bottomControls,
  topControls,
  customZoomControls = true,
  navigationPosition = "top-right",
  anchoredPopup,
}: Props) {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const es = i18n.language?.startsWith("es");
  const [mapReady, setMapReady] = useState(false);
  const cameraIdle = useRef(onCameraIdle);cameraIdle.current=onCameraIdle;
  const basemapFallbackTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const basemapStyleRevision = useRef(0);
  const [localSiteLocations, setLocalSiteLocations] = useState(false);
  const sitesVisible = showSiteLocations ?? localSiteLocations;
  const siteRadii = useQuery({
    queryKey: ["map-site-radii", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId],
    enabled: sitesVisible && Boolean(user?.userId), staleTime: 30000, retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/site-locations", { credentials: "include", signal });
      if (!response.ok) throw new Error("Site locations could not be loaded");
      const data: RadiusSite[] = await response.json();
      if (!Array.isArray(data)) throw new Error("Site locations could not be loaded");
      return siteRadiusCircles(data);
    },
  });
  const neutralDarkMap = styleKind === "dark" && Boolean(className?.includes("gate-map-canvas"));
  const displayedCircles = useMemo(() => [...circles, ...(sitesVisible ? siteRadii.data ?? [] : [])].map(circle => neutralDarkMap ? { ...circle, opacity: 0 } : circle), [circles, sitesVisible, siteRadii.data, neutralDarkMap]);
  const configuration = useQuery({
    queryKey: ["public-map-configuration"],
    queryFn: loadMapboxAccessToken,
    staleTime: 60_000,
    retry: 1,
  });
  const token = configuration.data || readMapboxAccessToken();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapboxMapInstance | null>(null);
  const explicitCamera = cameraRevision !== undefined;
  const appliedRevision = useRef<number | undefined>(undefined);
  const appliedGateGeometry = useRef("");
  const currentStyle = useRef(styleKind);
  currentStyle.current = styleKind;
  const installedStyle = useRef(styleKind);
  const rebuildStyle = explicitCamera ? null : styleKind;
  const userNavigated = useRef(false);
  const lastPannedSelection = useRef<string | undefined>(undefined);
  const markerRefs = useRef<Map<string, mapboxgl.Marker>>(new Map());
  const clickHandlers = useRef<Map<string, () => void>>(new Map());
  const hoverPoints = useRef<Map<string, MapboxPoint>>(new Map());
  const hoverPopup = useRef<mapboxgl.Popup | null>(null);
  const labelPoints = useRef<MapboxPoint[]>([]);
  labelPoints.current = points;
  const updateMarkerLabels = useRef(() => {});
  updateMarkerLabels.current = () => {
    const map = mapRef.current;
    if (!map || !labelPoints.current.some(point=>point.fullLabel)) return;
    const container = map.getContainer();
    const occupied: Array<{x:number;y:number;width:number;height:number}> = [];
    for(const point of labelPoints.current) {
      const rect=markerRefs.current.get(point.id)?.getElement().getBoundingClientRect();
      if(rect?.width&&rect.height){const pixel=map.project([point.longitude,point.latitude]);occupied.push({x:pixel.x-rect.width/2,y:pixel.y-rect.height/2,width:rect.width,height:rect.height});}
    }
    for (const point of labelPoints.current) {
      const element = markerRefs.current.get(point.id)?.getElement();
      if (!element) continue;
      const visible = Boolean(point.fullLabel) && map.getZoom() >= (point.fullLabelMinZoom ?? 10);
      const marker = element.getBoundingClientRect();
      const pixel=map.project([point.longitude,point.latitude]);
      const origin={x:pixel.x-marker.width/2,y:pixel.y-marker.height/2};
      const inView=origin.x+marker.width>=0&&origin.x<=container.clientWidth&&origin.y+marker.height>=0&&origin.y<=container.clientHeight;
      element.classList.toggle("has-visible-label", visible&&inView);
      const caption = element.querySelector<HTMLElement>(".vndrly-mapbox-marker-caption");
      if (!visible || !inView || !caption) continue;
      caption.style.maxWidth = `${Math.max(100,Math.min(touchHoldForMapClick ? 320 : 280,container.clientWidth-16))}px`;
      const width=caption.offsetWidth, height=caption.offsetHeight;
      if (!width || !height) continue;
      const topLimit=bottomControls?50:8;
      const clampX=(x:number)=>Math.max(8,Math.min(container.clientWidth-width-8,x));
      const clampY=(y:number)=>Math.max(topLimit,Math.min(container.clientHeight-height-8,y));
      let best={x:clampX(origin.x+marker.width+7),y:clampY(origin.y)},bestScore=Infinity;
      for(let step=0;step<12;step++)for(const side of [1,-1]) {
        const x=clampX(side===1?origin.x+marker.width+7:origin.x-width-7);
        for(const direction of step===0?[0]:[-1,1]) {
          const y=clampY(origin.y+direction*step*(height+5));
          const overlap=occupied.reduce((total,other)=>total+Math.max(0,Math.min(x+width+4,other.x+other.width+4)-Math.max(x-4,other.x-4))*Math.max(0,Math.min(y+height+3,other.y+other.height+3)-Math.max(y-3,other.y-3)),0);
          const score=overlap*1000+Math.abs(y-origin.y)+Math.abs(x-(origin.x+marker.width+7))*.1;
          if(score<bestScore){best={x,y};bestScore=score;}
        }
      }
      caption.style.left=`${best.x-origin.x}px`;caption.style.top=`${best.y-origin.y}px`;
      const leader=element.querySelector<SVGLineElement>(".vndrly-mapbox-marker-label-leader line");
      if(leader){leader.setAttribute("x1",String(marker.width/2));leader.setAttribute("y1",String(marker.height/2));leader.setAttribute("x2",String(Math.max(best.x,Math.min(best.x+width,pixel.x))-origin.x));leader.setAttribute("y2",String(Math.max(best.y,Math.min(best.y+height,pixel.y))-origin.y));}
      occupied.push({...best,width,height});
    }
  };
  const [popupNode] = useState(() => document.createElement("div"));
  const popupClose = useRef(anchoredPopup?.onClose);
  popupClose.current = anchoredPopup?.onClose;
  const mapClick = useRef(onMapClick);
  mapClick.current = onMapClick;
  const holdForMapClick = useRef(touchHoldForMapClick);
  holdForMapClick.current = touchHoldForMapClick;
  const mapContext=useRef(onMapContext);
  mapContext.current=onMapContext;
  const pointDrag=useRef(onPointDrag);
  pointDrag.current=onPointDrag;
  const hasBottomControls = Boolean(bottomControls);
  const popupPoint = points.find(point => point.id === anchoredPopup?.pointId);
  const popupLongitude = anchoredPopup?.coordinates?.longitude ?? popupPoint?.longitude;
  const popupLatitude = anchoredPopup?.coordinates?.latitude ?? popupPoint?.latitude;
  const coordinatePopup = Boolean(anchoredPopup?.coordinates);

  const initialCenter = useMemo<[number, number] | null>(() => {
    if (center) return center;
    const first = points.find((p) => isValidLatLng(p.latitude, p.longitude));
    return first ? [first.longitude, first.latitude] : [-98.35, 39.5];
  }, [center, points]);
  const knownCenterReady = initialCenter !== null;
  const initialCenterRef = useRef(initialCenter);
  initialCenterRef.current = initialCenter;
  const initialZoomRef = useRef(zoom);
  initialZoomRef.current = zoom;

  useEffect(() => {
    if (!containerRef.current || mapRef.current || !token || !initialCenterRef.current) return;
    setMapReady(false);
    installedStyle.current = currentStyle.current;
    mapboxgl.accessToken = token;
    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: getMapboxStyleUrl(installedStyle.current),
      center: initialCenterRef.current,
      zoom: initialZoomRef.current,
      attributionControl: true,
    });
    if (!scrollZoom) map.scrollZoom.disable();
    // Do not let a touch gesture turn into a synthetic background click.
    const canvas = map.getCanvasContainer();
    let touch: { x: number; y: number; at: number; invalid: boolean } | null = null;
    let suppressClickUntil = 0;
    const startTouch = (event: TouchEvent) => {
      if (touch) touch.invalid = true;
      else touch = { x: event.touches[0]?.clientX ?? 0, y: event.touches[0]?.clientY ?? 0, at: Date.now(), invalid: event.touches.length !== 1 };
    };
    const moveTouch = (event: TouchEvent) => {
      if (touch && (event.touches.length !== 1 || Math.hypot(event.touches[0].clientX - touch.x, event.touches[0].clientY - touch.y) > 8)) touch.invalid = true;
    };
    const endTouch = (event: TouchEvent) => {
      if (touch && (holdForMapClick.current || touch.invalid || Date.now() - touch.at > 500 || event.type === "touchcancel")) suppressClickUntil = Date.now() + 800;
      if (!event.touches.length) touch = null;
    };
    canvas.addEventListener("touchstart", startTouch, { passive: true, capture: true });
    canvas.addEventListener("touchmove", moveTouch, { passive: true, capture: true });
    canvas.addEventListener("touchend", endTouch, { passive: true, capture: true });
    canvas.addEventListener("touchcancel", endTouch, { passive: true, capture: true });
    map.on("remove", () => {
      canvas.removeEventListener("touchstart", startTouch, true);
      canvas.removeEventListener("touchmove", moveTouch, true);
      canvas.removeEventListener("touchend", endTouch, true);
      canvas.removeEventListener("touchcancel", endTouch, true);
    });
    map.on("click", event => {
      if (Date.now() < suppressClickUntil || touch?.invalid) return;
      if ((event.originalEvent.target as Element | null)?.closest(".vndrly-mapbox-marker,.mapboxgl-popup")) return;
      mapClick.current?.(event.lngLat.lat, event.lngLat.lng);
    });
    map.on('contextmenu',event=>{
      if (holdForMapClick.current && (touch || Date.now() < suppressClickUntil)) {
        event.originalEvent.preventDefault();
        return;
      }
      if(!mapContext.current)return;
      event.originalEvent.preventDefault();
      const marker=(event.originalEvent.target as Element|null)?.closest<HTMLElement>('.vndrly-mapbox-marker');
      mapContext.current(event.lngLat.lat,event.lngLat.lng,marker?.dataset.markerId);
    });
    if (!customZoomControls) map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), navigationPosition);
    const fallbackId = "vndrly-raster-basemap";
    let basemapTileFailed = false;
    let satelliteImageryLoaded = false;
    let preferImageBasemap = false;
    let loadedBasemapStyle: MapboxMapStyle | undefined;
    let loadedBasemapRevision = -1;
    const recoverEmptyBasemap = () => {
      if (!loadedBasemapStyle || loadedBasemapRevision !== basemapStyleRevision.current) return;
      if (map.getSource(fallbackId) || !map.getLayer("vndrly-lines")) return;
      if (!preferImageBasemap && (loadedBasemapStyle === "satellite" ? satelliteImageryLoaded :
        map.queryRenderedFeatures().some(feature => feature.source && map.getSource(feature.source)?.type === "vector"))) return;

      // Keep the same style and camera, with Gate overlays above the raster tiles.
      const tileUrl = getMapboxStyleTileUrl(loadedBasemapStyle);
      map.addSource(fallbackId, {
        type: "custom", id: fallbackId, tileSize: 256,
        loadTile: ({ z, x, y }, { signal }) => loadBasemapImage(tileUrl.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y)), signal),
      });
      map.addLayer({
        id: fallbackId, type: "raster", source: fallbackId,
        paint: { "raster-fade-duration": 0, ...(loadedBasemapStyle === "dark" ? darkStreetRasterPaint : {}) },
      }, "vndrly-lines");
      preferImageBasemap = true;
    };
    if (recoverBasemap) {
      map.on("error", event => {
        const { sourceId, tile } = event as typeof event & { sourceId?: string; tile?: unknown };
        const sourceType = sourceId && map.getSource(sourceId)?.type;
        if (tile && (sourceType === "vector" || sourceType === "raster")) basemapTileFailed = true;
      });
      map.on("sourcedata", event => {
        const tile = (event as typeof event & { tile?: { state?: string } }).tile;
        if (loadedBasemapStyle === "satellite" && loadedBasemapRevision === basemapStyleRevision.current &&
          event.sourceId && map.getSource(event.sourceId)?.type === "raster" && tile?.state === "loaded") satelliteImageryLoaded = true;
      });
      map.on("idle", () => {
        if (basemapTileFailed) recoverEmptyBasemap();
      });
    }
    map.on(explicitCamera ? "style.load" : "load", () => {
      clearTimeout(basemapFallbackTimer.current);
      basemapTileFailed = false;
      satelliteImageryLoaded = false;
      const style = installedStyle.current;
      loadedBasemapStyle = style;
      loadedBasemapRevision = basemapStyleRevision.current;
      if (style === "dark" || (style === "street" && enhancedStreetContrast)) applyDarkStreetContrast(map, style === "dark");
      map.addSource("vndrly-lines", { type: "geojson", data: EMPTY_COLLECTION });
      map.addLayer({
        id: "vndrly-lines",
        type: "line",
        source: "vndrly-lines",
        paint: {
          "line-color": ["coalesce", ["get", "color"], "#2563eb"],
          "line-width": ["coalesce", ["get", "width"], 4],
          "line-opacity": ["coalesce", ["get", "opacity"], 0.85],
        },
      });
      map.addSource("vndrly-circles", { type: "geojson", data: EMPTY_COLLECTION });
      map.addLayer({
        id: "vndrly-circles-fill",
        type: "fill",
        source: "vndrly-circles",
        paint: {
          "fill-color": ["coalesce", ["get", "color"], "#2563eb"],
          "fill-opacity": ["coalesce", ["get", "opacity"], 0.08],
        },
      });
      map.addLayer({
        id: "vndrly-circles-outline",
        type: "line",
        source: "vndrly-circles",
        paint: {
          "line-color": ["coalesce", ["get", "color"], "#2563eb"],
          "line-width": 2,
          "line-opacity": 0.8,
        },
      });
      // A worker or request can stall without an error or idle event.
      if (recoverBasemap) {
        if (preferImageBasemap) recoverEmptyBasemap();
        else basemapFallbackTimer.current = setTimeout(recoverEmptyBasemap, 4000);
      }
      setMapReady(true);
      const location=map.getCenter();cameraIdle.current?.([location.lng,location.lat]);
    });
    mapRef.current = map;
    userNavigated.current = false;
    const preserveView = () => { userNavigated.current = true; };
    const container = map.getContainer();
    const viewportObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => map.resize()) : null;
    viewportObserver?.observe(container);
    map.on("dragstart", preserveView);
    container.addEventListener("wheel", preserveView, { passive: true });
    container.addEventListener("keydown", preserveView);
    let longPress:ReturnType<typeof setTimeout>|undefined;
    let touchStart:{x:number;y:number}|null=null;
    const cancelLongPress=()=>{clearTimeout(longPress);touchStart=null;};
    const startLongPress=(event:PointerEvent)=>{
      if(event.pointerType!=='touch')return;
      if (event.isPrimary === false) { cancelLongPress(); return; }
      const target = event.target as Element | null;
      const hold = holdForMapClick.current;
      if (hold && target?.closest(".vndrly-mapbox-marker,.mapboxgl-popup,button,input")) return;
      if (!(hold ? mapClick.current : mapContext.current)) return;
      touchStart={x:event.clientX,y:event.clientY};
      longPress=setTimeout(()=>{
        if (touch?.invalid) { cancelLongPress(); return; }
        const rect=container.getBoundingClientRect(), point=map.unproject([event.clientX-rect.left,event.clientY-rect.top]);
        if (hold) mapClick.current?.(point.lat,point.lng);
        else mapContext.current?.(point.lat,point.lng,target?.closest<HTMLElement>(".vndrly-mapbox-marker")?.dataset.markerId);
        cancelLongPress();
      },650);
    };
    const moveLongPress=(event:PointerEvent)=>{if(touchStart&&Math.hypot(event.clientX-touchStart.x,event.clientY-touchStart.y)>10)cancelLongPress();};
    container.addEventListener('pointerdown',startLongPress);container.addEventListener('pointermove',moveLongPress);container.addEventListener('pointerup',cancelLongPress);container.addEventListener('pointercancel',cancelLongPress);
    const updateLabels = () => updateMarkerLabels.current();
    map.on("zoom", updateLabels);
    map.on("moveend", () => {updateLabels();const location=map.getCenter();cameraIdle.current?.([location.lng,location.lat]);});
    return () => {
      clearTimeout(basemapFallbackTimer.current);
      viewportObserver?.disconnect();
      map.off("dragstart", preserveView);
      container.removeEventListener("wheel", preserveView);
      container.removeEventListener("keydown", preserveView);
      cancelLongPress();container.removeEventListener('pointerdown',startLongPress);container.removeEventListener('pointermove',moveLongPress);container.removeEventListener('pointerup',cancelLongPress);container.removeEventListener('pointercancel',cancelLongPress);
      markerRefs.current.forEach((marker) => marker.remove());
      markerRefs.current.clear();
      hoverPopup.current?.remove();
      hoverPopup.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [scrollZoom, rebuildStyle, token, navigationPosition, customZoomControls, enhancedStreetContrast, explicitCamera, recoverBasemap, knownCenterReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !explicitCamera || installedStyle.current === styleKind) return;
    clearTimeout(basemapFallbackTimer.current);
    basemapStyleRevision.current++;
    installedStyle.current = styleKind;
    setMapReady(false);
    // Keep the live transform, including padding from the last fit-to-coverage.
    map.setStyle(getMapboxStyleUrl(styleKind), {
      diff: false,
      localFontFamily: null,
      localIdeographFontFamily: "sans-serif",
    });
  }, [explicitCamera, styleKind, token]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    setSourceData(map, "vndrly-lines", {
      type: "FeatureCollection",
      features: lines
        .filter((line) => line.coordinates.length >= 2)
        .map((line) => ({
          type: "Feature",
          properties: {
            color: line.color ?? "#2563eb",
            width: line.width ?? 4,
            opacity: line.opacity ?? 0.85,
          },
          geometry: {
            type: "LineString",
            coordinates: line.coordinates.map(([lat, lng]) => [lng, lat]),
          },
        })),
    });
    setSourceData(map, "vndrly-circles", {
      type: "FeatureCollection",
      features: displayedCircles
        .filter((c) => c.radiusMeters > 0 && isValidLatLng(c.latitude, c.longitude))
        .map((circle) => ({
          type: "Feature",
          properties: { color: circle.color ?? "#2563eb", opacity: circle.opacity ?? 0.08 },
          geometry: {
            type: "Polygon",
            coordinates: [circlePolygon(circle.latitude, circle.longitude, circle.radiusMeters)],
          },
        })),
    });
  }, [displayedCircles, lines, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const liveIds = new Set(points.map((p) => p.id));
    for (const [id, marker] of markerRefs.current) {
      if (!liveIds.has(id)) {
        marker.remove();
        markerRefs.current.delete(id);
      }
    }
    clickHandlers.current.clear();
    hoverPopup.current?.remove();
    hoverPopup.current = null;
    hoverPoints.current = new Map(points.filter(point => point.onHover || point.onLeave || (point.popupOnHover && point.popupHtml)).map(point => [point.id, point]));
    for (const point of points) {
      if (!isValidLatLng(point.latitude, point.longitude)) continue;
      clickHandlers.current.set(point.id, point.onClick ?? (() => {}));
      let marker = markerRefs.current.get(point.id);
      if (!marker) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "vndrly-mapbox-marker";
        el.dataset.markerId = point.id;
        el.addEventListener("click", () => clickHandlers.current.get(point.id)?.());
        const showDetails = (event: Event) => {
          const current = hoverPoints.current.get(point.id);
          if (event.type === "focus" || map.getContainer().clientWidth >= 560) current?.onHover?.();
          if (!current?.popupHtml) return;
          hoverPopup.current?.remove();
          hoverPopup.current = new mapboxgl.Popup({ offset: 18, closeButton: false, className: current.popupClassName })
            .setLngLat([current.longitude, current.latitude]).setHTML(current.popupHtml).addTo(map);
          hoverPopup.current?.getElement()?.querySelectorAll<HTMLImageElement>("img[data-locator-fallback]").forEach(image => image.addEventListener("error", () => { const fallback = image.dataset.locatorFallback; if (fallback && image.src !== new URL(fallback, window.location.href).href) image.src = fallback; }, { once: true }));
        };
        const hideDetails = () => { hoverPoints.current.get(point.id)?.onLeave?.(); hoverPopup.current?.remove(); hoverPopup.current = null; };
        el.addEventListener("mouseenter", showDetails);
        el.addEventListener("mouseleave", hideDetails);
        el.addEventListener("focus", showDetails);
        el.addEventListener("blur", hideDetails);
        marker = new mapboxgl.Marker({ element: el, draggable: !!onPointDrag && (!draggablePointId || draggablePointId===point.id) })
          .setLngLat([point.longitude, point.latitude])
          .addTo(map);
          marker.on?.("dragend", () => {
            const lngLat = marker?.getLngLat();
            if (lngLat) pointDrag.current?.(point.id, lngLat.lat, lngLat.lng);
          });
        markerRefs.current.set(point.id, marker);
      } else {
        marker.setLngLat([point.longitude, point.latitude]);
        marker.setDraggable?.(!!onPointDrag && (!draggablePointId || draggablePointId===point.id));
      }
      const el = marker.getElement();
      if (point.markerOffset || el.dataset.offsetMarker === "1") {
        marker.setOffset?.(point.markerOffset ?? [0, 0]);
        el.dataset.offsetMarker = point.markerOffset ? "1" : "0";
      }
      el.classList.toggle("is-last-known", Boolean(point.lastKnown));
      el.classList.toggle("is-person", Boolean(point.personMarker));
      el.classList.toggle("is-location", Boolean(point.locationIcon));
      el.style.setProperty("--pin-color", point.color ?? "#2563eb");
      el.classList.toggle("is-selected", point.id === selectedPointId);
      el.dataset.flashing = point.flashing ? "1" : "0";
      const content = mapboxMarkerContent(point);
      // Keep the hovered marker's DOM intact during data refreshes. Replacing it
      // synthesizes leave/enter events and repeatedly tears down its detail card.
      const contentKey = JSON.stringify([content,point.title,point.label,point.fullLabel,point.popupHtml,point.popupClassName,point.companyHeader,point.watchStanders,point.watchLabel,point.flashing,point.qualification,touchHoldForMapClick]);
      if (el.dataset.markerContent === contentKey) continue;
      el.dataset.markerContent = contentKey;
      el.setAttribute("aria-label", point.title ?? point.label ?? "Map marker");
      el.innerHTML = content;
      if (point.qualification) {
        const dot=document.createElement("span");
        dot.className="vndrly-mapbox-marker-qualification";
        dot.dataset.state=point.qualification.color;
        dot.title=point.qualification.label;
        dot.setAttribute("aria-label",point.qualification.label);
        el.appendChild(dot);
        el.setAttribute("aria-label",(point.title ?? point.label ?? "Map marker")+". "+point.qualification.label);
      }
      if (point.fullLabel) {
        const leader=document.createElementNS("http://www.w3.org/2000/svg","svg");
        leader.classList.add("vndrly-mapbox-marker-label-leader");leader.setAttribute("aria-hidden","true");
        leader.appendChild(document.createElementNS("http://www.w3.org/2000/svg","line"));
        el.appendChild(leader);
        const caption = document.createElement("div");
        caption.className = touchHoldForMapClick
          ? "vndrly-mapbox-marker-caption vndrly-mapbox-marker-caption-interactive"
          : "vndrly-mapbox-marker-caption";
        if (point.companyHeader) {
          caption.style.textAlign = "left";
          const header = document.createElement("div");
          Object.assign(header.style, { display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px", textAlign: "left", whiteSpace: touchHoldForMapClick ? "nowrap" : "normal" });
          if (point.companyHeader.logoUrl) { const logo = document.createElement("img"); logo.src = point.companyHeader.logoUrl; logo.alt = ""; logo.onerror = () => { logo.onerror = null; if (point.companyHeader?.fallbackLogoUrl && logo.src !== new URL(point.companyHeader.fallbackLogoUrl, window.location.href).href) logo.src = point.companyHeader.fallbackLogoUrl; }; Object.assign(logo.style, { width: "18px", height: "18px", objectFit: "contain", flex: "none" }); header.appendChild(logo); }
          const companyName = document.createElement("strong"); companyName.textContent = point.companyHeader.name; header.appendChild(companyName); caption.appendChild(header);
          const lines = document.createElement("div"); lines.textContent = point.fullLabel; caption.appendChild(lines);
        } else caption.textContent = point.fullLabel;
        if (point.watchStanders?.length) {
          const text = caption.lastElementChild instanceof HTMLDivElement && point.companyHeader ? caption.lastElementChild : caption;
          text.textContent = point.fullLabel.slice(0, point.fullLabel.lastIndexOf("\n"));
          const watch = document.createElement("div"); watch.style.whiteSpace = touchHoldForMapClick ? "nowrap" : "normal"; watch.style.textAlign = "left";
          watch.appendChild(document.createTextNode((point.watchLabel ?? "On watch") + ": "));
          point.watchStanders.forEach((stander, index) => {
            if (index) watch.appendChild(document.createTextNode(", "));
            watch.appendChild(document.createTextNode(stander.name + " "));
            const check = document.createElement("span");
            Object.assign(check.style, { display: "inline-flex", transform: "none", verticalAlign: "middle", width: "13px", height: "13px", marginLeft: "2px", lineHeight: "1", pointerEvents: "auto", color: stander.presence === "on" ? "#22c55e" : stander.presence === "off" ? "#ef4444" : stander.presence === "unconfirmed" ? "#f59e0b" : "#9ca3af" });
            const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
            icon.setAttribute("viewBox", "0 0 16 16"); icon.setAttribute("width", "13"); icon.setAttribute("height", "13"); icon.setAttribute("fill", "none"); icon.setAttribute("stroke", "currentColor"); icon.setAttribute("stroke-width", "2.5"); icon.setAttribute("stroke-linecap", "round"); icon.setAttribute("stroke-linejoin", "round"); icon.setAttribute("aria-hidden", "true"); icon.style.display = "block"; icon.style.transform = "none";
            const path = document.createElementNS("http://www.w3.org/2000/svg", "path"); path.setAttribute("d", "M3 8l3 3 7-7"); icon.appendChild(path); check.appendChild(icon);
            const presence = stander.presence === "on" ? "On location" : stander.presence === "off" ? "Off location" : stander.presence === "unconfirmed" ? "On watch; location not confirmed" : "Location unavailable";
            check.title = presence; check.setAttribute("role", "img"); check.setAttribute("aria-label", presence); watch.appendChild(check);
          });
          caption.appendChild(watch);
          el.setAttribute("aria-label", (point.title ?? point.label ?? "Gate") + ". " + (point.watchLabel ?? "On watch") + ": " + point.watchStanders.map(stander => stander.name + " — " + (stander.presence === "on" ? "On location" : stander.presence === "off" ? "Off location" : stander.presence === "unconfirmed" ? "On watch; location not confirmed" : "Location unavailable")).join(", "));
        }
        if (point.fullLabel.includes("\n")) { caption.style.whiteSpace = touchHoldForMapClick ? "pre" : "pre-line"; caption.style.textAlign = "left"; }
        caption.setAttribute("aria-hidden", "true");
        el.appendChild(caption);
      }
      if (point.flashing) {
        const ring = document.createElement("span");
        ring.className = "vndrly-mapbox-marker-flash";
        el.appendChild(ring);
      }
      if (point.popupHtml) {
        const popup = new mapboxgl.Popup({ offset: 18, className: point.popupClassName }).setHTML(point.popupHtml);
        popup.on("open", () => popup.getElement()?.querySelectorAll<HTMLImageElement>("img[data-locator-fallback]").forEach(image => image.addEventListener("error", () => { const fallback = image.dataset.locatorFallback; if (fallback && !image.dataset.fallbackApplied) { image.dataset.fallbackApplied = "1"; if (image.src !== new URL(fallback, window.location.href).href) image.src = fallback; } }, { once: true })));
        marker.setPopup(popup);
      }
    }
    updateMarkerLabels.current();
  }, [onPointDrag, draggablePointId, points, selectedPointId, token, initialCenter, scrollZoom, styleKind, zoom]);

  useEffect(() => {
    if (explicitCamera) return;
    if (!panToSelectedPoint || !selectedPointId) return;
    if (userNavigated.current && lastPannedSelection.current === selectedPointId) return;
    const point = points.find(item => item.id === selectedPointId);
    if (point && isValidLatLng(point.latitude, point.longitude)) {
      lastPannedSelection.current = selectedPointId;
      const map = mapRef.current, frame = map?.getContainer();
      const offset = anchoredPopup?.pointId === selectedPointId && frame && frame.clientWidth < 560
          ? { offset: [0, frame.clientHeight / 2 - 22] as [number, number] } : {};
      map?.easeTo({ center: [point.longitude, point.latitude], zoom, ...offset });
    }
  }, [explicitCamera, panToSelectedPoint, selectedPointId, points, zoom, token, anchoredPopup?.pointId]);

  useEffect(() => {
    if (!explicitCamera && (!panToSelectedPoint || !selectedPointId)) mapRef.current?.easeTo({ zoom });
  }, [explicitCamera, zoom, panToSelectedPoint, selectedPointId, token]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    // On the first Gate Map camera request, load tiles for the resolved view directly.
    const initialCamera = cameraRevision !== undefined && appliedRevision.current === undefined;
    if (recoverBasemap && initialCamera && fitToData) {
      if (userNavigated.current) return;

    }
    const cameraPoints = fitPoints?.some(point => isValidLatLng(point.latitude, point.longitude)) ? fitPoints : points;
    const gateGeometry = cameraPoints.filter(point => isValidLatLng(point.latitude, point.longitude)).map(point => `${point.id}:${point.latitude}:${point.longitude}`).sort().join("|");
    const initialOptions = initialCamera ? { duration: 0 } : {};
    if (cameraRevision !== undefined) {
      if (appliedRevision.current === cameraRevision && !(recoverBasemap && fitToData && !userNavigated.current && gateGeometry && gateGeometry !== appliedGateGeometry.current)) return;
      if (!fitToData) {
        if (!center) return;
        const frame = map.getContainer();
        const offset = selectedPointId && anchoredPopup?.pointId === selectedPointId && frame.clientWidth < 560
          ? { offset: [0, frame.clientHeight / 2 - 22] as [number, number] } : {};
        map.easeTo({ center, zoom, ...offset, ...initialOptions });
        appliedRevision.current = cameraRevision;
        return;
      }
    } else if (!fitToData || userNavigated.current) return;
    const bounds = new mapboxgl.LngLatBounds();
    let count = 0;
    for (const point of cameraPoints) {
      if (!isValidLatLng(point.latitude, point.longitude)) continue;
      bounds.extend([point.longitude, point.latitude]);
      count += 1;
    }
    for (const line of lines) {
      for (const [lat, lng] of line.coordinates) {
        if (!isValidLatLng(lat, lng)) continue;
        bounds.extend([lng, lat]);
        count += 1;
      }
    }
    if (count === 0) {
      if (fallbackCenter && !userNavigated.current) map.easeTo({ center: fallbackCenter, zoom, duration: 0 });
      return;
    }
    if (count === 1) map.easeTo({ center: bounds.getCenter(), zoom, ...initialOptions });
    else map.fitBounds(bounds as LngLatBoundsLike, { padding: fitPadding ?? {top:36,left:36,right:36,bottom:hasBottomControls?86:36}, maxZoom: 17, ...initialOptions });
    appliedRevision.current = cameraRevision;
  }, [cameraRevision, center, selectedPointId, anchoredPopup?.pointId, fitToData, fitPoints, fitPadding, lines, points, zoom, token, initialCenter, scrollZoom, styleKind, hasBottomControls, recoverBasemap, fallbackCenter]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !anchoredPopup || !isValidLatLng(popupLatitude, popupLongitude)) return;
    const close = () => popupClose.current?.();
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && !popupNode.contains(target) && (coordinatePopup || !target.closest(".vndrly-mapbox-marker"))) close();
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    const frame = map.getContainer(), position = map.project([popupLongitude!, popupLatitude]);
    const narrow = frame.clientWidth < 560;
    const side = position.x < frame.clientWidth / 2 ? "left" : "right";
    const vertical = position.y < 150 ? "top" : position.y > frame.clientHeight - 150 ? "bottom" : "";
    const anchor = narrow ? "bottom" : (vertical ? `${vertical}-${side}` : side) as "top-left" | "top-right" | "bottom-left" | "bottom-right" | "left" | "right";
    if (narrow && !explicitCamera) map.easeTo({ center: [popupLongitude!, popupLatitude], offset: [0, frame.clientHeight / 2 - 22] });
    const fitInsideMap = anchoredPopup.className?.includes("gate-map-");
    // Let Mapbox choose an anchor from the actual card dimensions; a forced side
    // anchor can clip a wide card after the camera moves or its contents expand.
    const fitCard = () => {
      if (!fitInsideMap) return;
      popupNode.style.maxWidth = `${Math.max(1, frame.clientWidth - 48)}px`;
      popupNode.style.maxHeight = `${Math.max(1, frame.clientHeight - 80)}px`;
      popupNode.style.overflowY = "auto";
      popupNode.style.overscrollBehavior = "contain";
    };
    fitCard();
    const popup = new mapboxgl.Popup({ ...(fitInsideMap ? {} : {anchor}), offset: coordinatePopup ? 8 : 22, maxWidth: fitInsideMap ? `${Math.min(Number.parseFloat(anchoredPopup.maxWidth ?? "280") || 280, Math.max(1, frame.clientWidth - 48))}px` : anchoredPopup.maxWidth ?? "280px", className: anchoredPopup.className, closeButton: anchoredPopup.closeButton ?? true, closeOnClick: false, focusAfterOpen: false })
      .setLngLat([popupLongitude!, popupLatitude]).setDOMContent(popupNode).addTo(map);
    popup.on("close", close);
    const keepInside = () => {
      if (!fitInsideMap) return;
      const element=popup.getElement();
      if (!element) return;
      element.style.translate="0px 0px";
      const bounds=frame.getBoundingClientRect(),card=element.getBoundingClientRect();
      const x=Math.max(bounds.left+8-card.left,Math.min(0,bounds.right-8-card.right));
      const y=Math.max(bounds.top+8-card.top,Math.min(0,bounds.bottom-8-card.bottom));
      element.style.translate=`${x}px ${y}px`;
    };
    keepInside();
    map.on("move",keepInside);
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => { fitCard(); popup.setLngLat([popupLongitude!, popupLatitude]); keepInside(); });
    resize?.observe(popupNode);
    if (fitInsideMap) resize?.observe(frame);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { resize?.disconnect(); map.off("move",keepInside); popupNode.style.maxWidth="";popupNode.style.maxHeight="";popupNode.style.overflowY="";popupNode.style.overscrollBehavior=""; document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); popup.off("close", close); popup.remove(); };
  }, [anchoredPopup?.pointId, anchoredPopup?.className, anchoredPopup?.maxWidth, anchoredPopup?.closeButton, coordinatePopup, popupLatitude, popupLongitude, popupNode, token, rebuildStyle, scrollZoom, explicitCamera]);

  const containerStyle: React.CSSProperties = {
    height: typeof height === "number" ? `${height}px` : height,
  };

  return (
    <div data-map-ready={Boolean(token) && mapReady} data-map-error={!token && (configuration.isError || !configuration.isPending) || undefined} data-native-circles={className?.includes("gate-map-canvas") ? JSON.stringify(displayedCircles) : undefined} data-native-map-token={className?.includes("gate-map-canvas") && token?.startsWith("pk.") ? token : undefined} className={`vndrly-mapbox relative overflow-hidden ${className ?? ""}`.trim()} style={containerStyle}>
      <div ref={containerRef} className="h-full w-full" />
      {!token && !className?.includes("gate-map-canvas") && <div className="absolute inset-0 flex items-center justify-center bg-muted text-sm text-muted-foreground" role="status">{configuration.isPending ? "Loading map..." : configuration.isError ? "Map configuration unavailable." : "Mapbox is not configured."}</div>}
      {showSiteLocations === undefined && user?.userId && <div className="vndrly-site-locations-toggle"><WorkdayStatusSwitch active={sitesVisible} label={es ? "Ubicaciones de sitios" : "Site Locations"} onClick={() => setLocalSiteLocations(value => !value)} /></div>}
      {!className?.includes("gate-map-canvas") && sitesVisible && (siteRadii.isPending || siteRadii.isError) && <p className="vndrly-site-locations-status" role="status">{siteRadii.isError ? (es ? "No se pudieron cargar los sitios." : "Site locations could not be loaded.") : (es ? "Cargando sitios…" : "Loading site locations…")}</p>}
      {topControls && <div className="vndrly-map-top-controls">{topControls}</div>}
      {customZoomControls && <div className="vndrly-map-zoom" role="group" aria-label="Map zoom">
        <button type="button" id={askvControlPrefix?`${askvControlPrefix}-zoom-in`:undefined} data-askv-action="activate" data-askv-saves="false" disabled={!token || !mapReady} aria-label="Zoom in" title="Zoom in" onClick={()=>{userNavigated.current=true;mapRef.current?.zoomIn();}}><Plus aria-hidden="true" /></button>
        <button type="button" id={askvControlPrefix?`${askvControlPrefix}-zoom-out`:undefined} data-askv-action="activate" data-askv-saves="false" disabled={!token || !mapReady} aria-label="Zoom out" title="Zoom out" onClick={()=>{userNavigated.current=true;mapRef.current?.zoomOut();}}><Minus aria-hidden="true" /></button>
      </div>}
      {bottomControls && <div className="vndrly-map-bottom-controls">{bottomControls}</div>}
      {anchoredPopup && createPortal(anchoredPopup.content, popupNode)}
    </div>
  );
}
