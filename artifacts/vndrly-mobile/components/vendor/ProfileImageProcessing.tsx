import React, { useRef, useState } from "react";
import { View, Text, Modal, Image, PanResponder } from "react-native";
import Svg, { Image as SvgImage, Line } from "react-native-svg";
import { File, Paths } from "expo-file-system";
import type { DocumentAsset } from "@/lib/native-document-picker";
import { useBrand } from "@/hooks/use-brand";
import { profileImageGeometry } from "./ProfileImageGeometry";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
type Job = {
  asset: DocumentAsset;
  w: number;
  h: number;
  square: boolean;
  crop: boolean;
  resolve: (asset: DocumentAsset | null) => void;
  reject: (cause: Error) => void;
};
export function useProfileImageProcessing() {
  const brand = useBrand(),
    [job, setJob] = useState<Job | null>(null),
    [zoom, setZoom] = useState(1),
    [offset, setOffset] = useState({ x: 0, y: 0 }),
    [render, setRender] = useState(false),
    [busy, setBusy] = useState(false);
  const svg = useRef<Svg>(null),
    start = useRef({ x: 0, y: 0 }),
    jobRef = useRef(job),
    zoomRef = useRef(zoom);
  jobRef.current = job;
  zoomRef.current = zoom;
  const geometry = profileImageGeometry(
    job?.w || 1,
    job?.h || 1,
    job?.square || false,
    zoom,
    offset,
  );
  const { side, x, y } = geometry;
  const drag = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      start.current = offset;
    },
    onPanResponderMove: (_, gesture) => {
      const j = jobRef.current;
      if (j) {
        const scale = Math.min(j.w, j.h) / zoomRef.current / 280;
        setOffset({
          x: start.current.x - gesture.dx * scale,
          y: start.current.y - gesture.dy * scale,
        });
      }
    },
  });
  const normalize = async (
    asset: DocumentAsset,
    square: boolean,
  ): Promise<DocumentAsset | null> => {
    if (["image/svg+xml", "image/gif"].includes(asset.mimeType || ""))
      return asset;
    const size = await new Promise<{ w: number; h: number }>(
      (resolve, reject) =>
        Image.getSize(asset.uri, (w, h) => resolve({ w, h }), reject),
    );
    if (!size.w || !size.h) throw Error("Image has no dimensions");
    return new Promise((resolve, reject) => {
      const crop = profileImageGeometry(size.w, size.h, square).needsCrop;
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setBusy(false);
      setJob({ asset, ...size, square, crop, resolve, reject });
      setRender(!crop);
    });
  };
  const cancel = () => {
    job?.resolve(null);
    setJob(null);
    setRender(false);
  };
  const exportImage = () => {
    if (!job || !svg.current) return;
    setBusy(true);
    svg.current.toDataURL(async (base64) => {
      try {
        const stem =
            job.asset.name
              .replace(/\.[^.]+$/, "")
              .replace(/[^a-zA-Z0-9_-]/g, "_") || "logo",
          name = job.square
            ? `${stem}-square-512.png`
            : `${stem}-main-1024.png`,
          file = new File(Paths.cache, `${Date.now()}-${name}`);
        file.create({ overwrite: true });
        file.write(base64, { encoding: "base64" });
        job.resolve({
          uri: file.uri,
          name,
          mimeType: "image/png",
          size: file.size,
        });
        setJob(null);
        setRender(false);
      } catch (cause) {
        job.reject(cause instanceof Error ? cause : Error(String(cause)));
        setJob(null);
        setRender(false);
      } finally {
        setBusy(false);
      }
    });
  };
  const outW = geometry.outWidth,
    outH = geometry.outHeight;
  const box = job?.square
    ? job.crop
      ? `${x} ${y} ${side} ${side}`
      : `0 0 ${Math.max(job.w, job.h)} ${Math.max(job.w, job.h)}`
    : `0 0 ${job?.w || 1} ${job?.h || 1}`;
  const text = {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    color: "#ececec",
  } as const;
  return {
    normalize,
    element: (
      <>
        {job && render && (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: -10000,
              top: -10000,
              width: outW,
              height: outH,
            }}
          >
            <Svg ref={svg} width={outW} height={outH} viewBox={box}>
              <SvgImage
                onLoad={() => setTimeout(exportImage, 0)}
                href={{ uri: job.asset.uri }}
                x={
                  job.square && !job.crop
                    ? (Math.max(job.w, job.h) - job.w) / 2
                    : 0
                }
                y={
                  job.square && !job.crop
                    ? (Math.max(job.w, job.h) - job.h) / 2
                    : 0
                }
                width={job.w}
                height={job.h}
                preserveAspectRatio="none"
              />
            </Svg>
          </View>
        )}
        <Modal
          visible={!!job?.crop}
          transparent
          onRequestClose={() => {
            if (!busy) cancel();
          }}
        >
          <View
            style={{
              flex: 1,
              backgroundColor: "#0009",
              justifyContent: "center",
              padding: 16,
            }}
          >
            <View
              style={{
                backgroundColor: "#242424",
                borderWidth: 2,
                borderColor: brand.primary,
                padding: 12,
                borderRadius: 14,
                gap: 12,
              }}
            >
              <Text
                accessibilityRole="header"
                style={[text, { fontSize: 17, fontWeight: "700" }]}
              >
                Crop your square logo
              </Text>
              <Text style={text}>
                Pick the region that should appear in the navigation badge. Drag
                to position and use the slider to zoom.
              </Text>
              {job && (
                <View
                  {...drag.panHandlers}
                  style={{
                    width: 280,
                    height: 280,
                    alignSelf: "center",
                    overflow: "hidden",
                  }}
                >
                  <Svg
                    width={280}
                    height={280}
                    viewBox={`${x} ${y} ${side} ${side}`}
                  >
                    <SvgImage
                      href={{ uri: job.asset.uri }}
                      width={job.w}
                      height={job.h}
                      preserveAspectRatio="none"
                    />
                  </Svg>
                  <Svg
                    pointerEvents="none"
                    width={280}
                    height={280}
                    style={{ position: "absolute" }}
                  >
                    {[1, 2].map((n) => (
                      <React.Fragment key={n}>
                        <Line
                          x1={(n * 280) / 3}
                          x2={(n * 280) / 3}
                          y1={0}
                          y2={280}
                          stroke="#ffffff70"
                        />
                        <Line
                          x1={0}
                          x2={280}
                          y1={(n * 280) / 3}
                          y2={(n * 280) / 3}
                          stroke="#ffffff70"
                        />
                      </React.Fragment>
                    ))}
                  </Svg>
                </View>
              )}
              <Text style={text}>Zoom</Text>
              <View
                accessibilityRole="adjustable"
                accessibilityLabel="Zoom"
                accessibilityValue={{ min: 1, max: 4, now: zoom }}
                accessibilityActions={[
                  { name: "increment" },
                  { name: "decrement" },
                ]}
                onAccessibilityAction={(event) =>
                  setZoom((value) =>
                    Math.min(
                      4,
                      Math.max(
                        1,
                        value +
                          (event.nativeEvent.actionName === "increment"
                            ? 0.01
                            : -0.01),
                      ),
                    ),
                  )
                }
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={(event) =>
                  setZoom(
                    Math.round(
                      (1 +
                        3 *
                          Math.min(
                            1,
                            Math.max(0, event.nativeEvent.locationX / 280),
                          )) *
                        100,
                    ) / 100,
                  )
                }
                onResponderMove={(event) =>
                  setZoom(
                    Math.round(
                      (1 +
                        3 *
                          Math.min(
                            1,
                            Math.max(0, event.nativeEvent.locationX / 280),
                          )) *
                        100,
                    ) / 100,
                  )
                }
                style={{
                  width: 280,
                  height: 32,
                  alignSelf: "center",
                  justifyContent: "center",
                }}
              >
                <View style={{ height: 4, backgroundColor: "#60656c" }} />
                <View
                  style={{
                    position: "absolute",
                    left: ((zoom - 1) / 3) * 268,
                    width: 12,
                    height: 12,
                    borderRadius: 6,
                    backgroundColor: brand.primary,
                  }}
                />
              </View>
              <View
                style={{
                  flexDirection: "row",
                  gap: 8,
                  justifyContent: "flex-end",
                }}
              >
                <ProfileMiniCardButton
                  inHeader
                  borderColor={brand.primary}
                  disabled={busy}
                  onPress={cancel}
                >
                  Cancel
                </ProfileMiniCardButton>
                <ProfileMiniCardButton
                  inHeader
                  borderColor={brand.primary}
                  disabled={busy}
                  onPress={() => {
                    setBusy(true);
                    setRender(true);
                  }}
                >
                  {busy ? "Uploading..." : "Use this crop"}
                </ProfileMiniCardButton>
              </View>
            </View>
          </View>
        </Modal>
      </>
    ),
  };
}
