import { useFileSelections } from "./fileSelections";
import React, { useEffect, useRef, useState } from "react";
import { Text, View, Image, PanResponder, StyleSheet } from "react-native";
import {
  useAdmin,
  pickFile,
  cropImage,
  getCurrentLocation,
  openExternal,
} from "../../shared/context";
import { useRemote } from "../../shared/data";
import {
  Modal,
  Card,
  Subcard,
  Row,
  Field,
  Button,
  Logo,
  Notice,
  TextLine,
} from "../../shared/ui";
import {
  PLATFORM_EULA_TEXT,
  PLATFORM_EULA_VERSION,
  PLATFORM_EULA_LAST_UPDATED,
  PLATFORM_EULA_PRIVACY_URL,
} from "../../../../../lib/platform-eula/src/index";
import { friendlyError, list, RecordData } from "./model";
export function PlatformAgreement({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      visible={visible}
      title="End User License Agreement"
      icon="file-text"
      onClose={onClose}
      actions={
        <>
          <Button onPress={() => void openExternal(PLATFORM_EULA_PRIVACY_URL)}>
            Privacy policy
          </Button>
          <Button onPress={onClose}>Close</Button>
        </>
      }
    >
      <TextLine
        label={`Version ${PLATFORM_EULA_VERSION}`}
        value={`Last updated ${PLATFORM_EULA_LAST_UPDATED}`}
      />
      <Text selectable style={styles.agreement}>
        {PLATFORM_EULA_TEXT}
      </Text>
    </Modal>
  );
}
export function LogoEditor({
  vendorId,
  value,
  onSaved,
  active = true,
  onBusyChange,
}: {
  active?: boolean;
  onBusyChange?: (busy: boolean) => void;
  vendorId: number;
  value: RecordData;
  onSaved: () => Promise<unknown>;
}) {
  const { api, uploadFile } = useAdmin();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [crop, setCrop] = useState<RecordData | null>(null),
    [remove, setRemove] = useState("");
  const files = useFileSelections(active);
  useEffect(() => {
    onBusyChange?.(busy);
    return () => {
      onBusyChange?.(false);
    };
  }, [busy, onBusyChange]);
  async function upload(square: boolean, selection?: RecordData) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      let file =
        selection ??
        (await files.pick(square ? "square-source" : "company-logo", "image", {
          accept: "image/*",
          maxLongestEdge: 1024,
        }));
      if (!file) return;
      if (!file.mimeType.startsWith("image/"))
        throw Error("Please select an image file.");
      if (square && !selection) {
        setCrop(file);
        return;
      }
      const ticket = await api.post<RecordData>(
        "/api/storage/uploads/request-url",
        { name: file.name, size: file.size, contentType: file.mimeType },
      );
      files.assertCurrent(file.selectionId);
      await uploadFile(ticket.uploadURL, {}, file.selectionId);
      files.assertCurrent(file.selectionId);
      await api.post("/api/storage/uploads/finalize", {
        objectURL: ticket.uploadURL,
        visibility: "public",
      });
      files.assertCurrent(file.selectionId);
      await api.patch(`/api/vendors/${vendorId}`, {
        [square ? "logoSquareUrl" : "logoUrl"]:
          `/api/storage${ticket.objectPath}`,
      });
      await files.complete(file.selectionId);
      if (square) await files.release("square-source");
      setCrop(null);
      await onSaved();
    } catch (e) {
      setError(
        friendlyError(e, "Unable to upload the logo. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Subcard title="Company Branding">
      <Row>
        <Logo uri={value.logoUrl} width={176} height={56} fitIntrinsic />
        <Button busy={busy} onPress={() => void upload(false)}>
          {value.logoUrl ? "Replace company logo" : "Upload company logo"}
        </Button>
        {value.logoUrl && (
          <Button
            disabled={busy}
            tone="danger"
            onPress={() => setRemove("logoUrl")}
          >
            Remove logo
          </Button>
        )}
      </Row>
      <Row>
        <Logo uri={value.logoSquareUrl} size={72} />
        <Button busy={busy} onPress={() => void upload(true)}>
          {value.logoSquareUrl ? "Replace square logo" : "Upload square logo"}
        </Button>
        {value.logoSquareUrl && (
          <Button
            disabled={busy}
            tone="danger"
            onPress={() => setRemove("logoSquareUrl")}
          >
            Remove square logo
          </Button>
        )}
      </Row>
      {!!error && <Notice kind="error">{error}</Notice>}
      {crop && (
        <SquareCrop
          file={crop}
          busy={busy}
          onClose={() => {
            setCrop(null);
            void files.release("square-source");
            void files.release("square-cropped");
          }}
          onConfirm={async (bounds) => {
            try {
              const file = await files.crop(
                "square-cropped",
                crop.selectionId,
                bounds,
              );
              await upload(true, file);
            } catch (e) {
              setError(friendlyError(e));
            }
          }}
        />
      )}
      <Modal
        visible={!!remove}
        title="Remove company logo?"
        busy={busy}
        onClose={() => !busy && setRemove("")}
        actions={
          <>
            <Button disabled={busy} onPress={() => setRemove("")}>
              Cancel
            </Button>
            <Button
              tone="danger"
              busy={busy}
              onPress={() =>
                void (async () => {
                  if (busy) return;
                  setBusy(true);
                  try {
                    await api.patch(`/api/vendors/${vendorId}`, {
                      [remove]: null,
                    });
                    setRemove("");
                    await onSaved();
                  } catch (e) {
                    setError(friendlyError(e));
                  } finally {
                    setBusy(false);
                  }
                })()
              }
            >
              Confirm Remove
            </Button>
          </>
        }
      >
        <Text style={styles.body}>
          Remove this company logo from the profile?
        </Text>
      </Modal>
    </Subcard>
  );
}
export function CommunicationConnections() {
  const { api, contextKey } = useAdmin();
  const query = useRemote<RecordData>(`comms-accounts:${contextKey}`, () =>
    api.get("/api/work-hub/connectors/accounts"),
  );
  const [selected, setSelected] = useState(""),
    [authorization, setAuthorization] = useState<RecordData | null>(null),
    [attempt, setAttempt] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (!attempt) return;
    let active = true;
    const check = async () => {
      try {
        const result = await api.get<RecordData>(
          `/api/work-hub/connectors/attempts/${attempt}`,
        );
        if (!active) return;
        if (["connected", "failed"].includes(result.status)) {
          setAttempt("");
          setBusy(false);
          setAuthorization(null);
          if (result.error) setError(String(result.error).replaceAll("_", " "));
          await query.reload();
        }
      } catch (e) {
        if (active) {
          setError(friendlyError(e));
          setAttempt("");
          setBusy(false);
        }
      }
    };
    const timer = setInterval(() => void check(), 2000),
      timeout = setTimeout(() => {
        if (active) {
          setAttempt("");
          setBusy(false);
          setError("Sign-in timed out. Try connecting again.");
        }
      }, 600000);
    return () => {
      active = false;
      clearInterval(timer);
      clearTimeout(timeout);
    };
  }, [attempt]);
  async function connect() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api.post<RecordData>(
        `/api/work-hub/connectors/${selected}/connect`,
        {},
      );
      if (
        !/^https:\/\/(login\.microsoftonline\.com|accounts\.google\.com|slack\.com)\//.test(
          result.authorizationUrl,
        )
      )
        throw Error("Invalid authorization address.");
      setAuthorization({ id: result.id, url: result.authorizationUrl });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Row>
        {["teams", "slack"].map((provider) => (
          <Button
            key={provider}
            icon={provider}
            style={{minHeight:44}}
            onPress={() => {
              setSelected(provider);
              setAuthorization(null);
              setError("");
            }}
          >
            Connect {provider === "teams" ? "Teams" : "Slack"}
          </Button>
        ))}
      </Row>
      <Modal
        visible={!!selected}
        title={`Connect ${selected === "teams" ? "Teams" : "Slack"}`}
        icon={selected || "link"}
        busy={busy && !attempt}
        onClose={() => {
          if (!busy || attempt) {
            setSelected("");
            setAttempt("");
            setBusy(false);
          }
        }}
        actions={
          <Button busy={busy} onPress={() => void connect()}>
            Connect account
          </Button>
        }
      >
        <Text style={styles.body}>Manage your connected accounts.</Text>
        {!!error && <Notice kind="error">{error}</Notice>}
        {query.error && (
          <Notice kind="error">Unable to load connected accounts.</Notice>
        )}
        {list(query.data, "accounts")
          .filter((row) => row.provider === selected)
          .map((row) => (
            <Subcard key={row.id} title={row.label}>
              <TextLine
                label="Status"
                value={
                  row.status === "connected"
                    ? "Connected"
                    : "Reconnect required"
                }
              />
              <Button
                disabled={busy}
                onPress={() =>
                  void (async () => {
                    setBusy(true);
                    try {
                      await api.post(
                        `/api/work-hub/connectors/accounts/${row.id}/disconnect`,
                        {},
                      );
                      await query.reload();
                    } catch (e) {
                      setError(friendlyError(e));
                    } finally {
                      setBusy(false);
                    }
                  })()
                }
              >
                Disconnect
              </Button>
            </Subcard>
          ))}
        {authorization && (
          <Button
            disabled={busy}
            onPress={() =>
              void (async () => {
                try {
                  await openExternal(authorization.url);
                  setAttempt(authorization.id);
                  setBusy(true);
                } catch (e) {
                  setError(friendlyError(e));
                }
              })()
            }
          >
            Continue in {selected === "teams" ? "Microsoft" : "Slack"}
          </Button>
        )}
        {attempt && (
          <Notice>
            Complete sign-in in the system browser. Waiting for the connection
            result…
          </Notice>
        )}
      </Modal>
    </>
  );
}
export async function readCurrentLocation() {
  return getCurrentLocation();
}
function SquareCrop({
  file,
  busy,
  onClose,
  onConfirm,
}: {
  file: RecordData;
  busy: boolean;
  onClose: () => void;
  onConfirm: (bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => Promise<void>;
}) {
  const [size, setSize] = useState({ width: 240, height: 240 }),
    [scale, setScale] = useState(1),
    [position, setPosition] = useState({ x: 0, y: 0 });
  const origin = useRef(position),
    current = useRef({ size, scale, position });
  current.current = { size, scale, position };
  useEffect(() => {
    if (file.previewUri)
      Image.getSize(
        file.previewUri,
        (width, height) => {
          const factor = 240 / Math.max(width, height);
          setSize({ width: width * factor, height: height * factor });
        },
        () => {},
      );
  }, [file.previewUri]);
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !busy,
      onMoveShouldSetPanResponder: () => !busy,
      onPanResponderGrant: () => {
        origin.current = current.current.position;
      },
      onPanResponderMove: (_, gesture) => {
        const state = current.current,
          side = Math.min(state.size.width, state.size.height) * state.scale;
        setPosition({
          x: Math.max(
            0,
            Math.min(state.size.width - side, origin.current.x + gesture.dx),
          ),
          y: Math.max(
            0,
            Math.min(state.size.height - side, origin.current.y + gesture.dy),
          ),
        });
      },
    }),
  ).current;
  const side = Math.min(size.width, size.height) * scale,
    x = Math.min(position.x, size.width - side),
    y = Math.min(position.y, size.height - side);
  return (
    <Modal
      visible
      title="Crop Square Logo"
      busy={busy}
      onClose={onClose}
      actions={
        <>
          <Button disabled={busy} onPress={onClose}>
            Cancel
          </Button>
          <Button
            busy={busy}
            onPress={() =>
              void onConfirm({
                x: x / size.width,
                y: y / size.height,
                width: side / size.width,
                height: side / size.height,
              })
            }
          >
            Use square crop
          </Button>
        </>
      }
    >
      <Text style={styles.body}>
        Drag the highlighted square to frame the company mark.
      </Text>
      <View
        style={{
          width: size.width,
          height: size.height,
          alignSelf: "center",
          backgroundColor: "#111",
        }}
      >
        <Image
          source={{ uri: file.previewUri }}
          resizeMode="contain"
          style={{ width: size.width, height: size.height }}
        />
        <View
          {...pan.panHandlers}
          accessibilityLabel="Drag square crop region"
          style={{
            position: "absolute",
            left: x,
            top: y,
            width: side,
            height: side,
            borderWidth: 2,
            borderColor: "#fff",
            backgroundColor: "#ffffff15",
          }}
        />
      </View>
      <Row>
        <Button
          disabled={busy || scale <= 0.25}
          onPress={() => setScale(Math.max(0.25, scale - 0.1))}
        >
          Smaller crop
        </Button>
        <Button
          disabled={busy || scale >= 1}
          onPress={() => setScale(Math.min(1, scale + 0.1))}
        >
          Larger crop
        </Button>
        <Button
          disabled={busy}
          onPress={() => {
            setScale(1);
            setPosition({ x: 0, y: 0 });
          }}
        >
          Reset
        </Button>
      </Row>
    </Modal>
  );
}
const styles = StyleSheet.create({
  body: { fontSize: 14, color: "#ececec", lineHeight: 21 },
  agreement: { fontSize: 14, color: "#ececec", lineHeight: 22 },
});
