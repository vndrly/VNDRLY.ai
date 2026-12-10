import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import { pageBack } from "@/lib/page-back";
import { captureGateObservation } from "@/lib/gate-location-capture";
import { suggestGateFromGps } from "@workspace/gate-booth";
import { useGateOperatingContext } from "@/hooks/use-gate-operating-context";
import { useGateSelection } from "@/lib/gate-selection";
import WatchPassControl from "@/components/WatchPassControl";
import GateAssumeWatchFlyout from "@/components/GateAssumeWatchFlyout";
import React, { useEffect, useRef, useState } from "react";
import {
  AppState,
  Platform,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as Crypto from "expo-crypto";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  type ChangeOverState,
  type ChangeOverSnapshot,
  type ShiftNotesResponse,
} from "@workspace/gate-booth";
import ScreenSafeArea from "@/components/ScreenSafeArea";
import TogglePillButton from "@/components/TogglePillButton";
import GateDutyCard from "@/components/GateDutyCard";
import AskVVoiceIndicator from "@/components/AskVVoiceIndicator";
import BrandTitleRow from "@/components/BrandTitleRow";
import WorkdayControls from "@/components/WorkdayControls";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { SCREEN_TOP_GAP, pageSideInset } from "@/lib/screen-insets";
import GateSiteGateSelect from "@/components/GateSiteGateSelect";
import SphereBackButton from "@/components/SphereBackButton";
import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/hooks/use-auth";
import { rememberGateHandoff } from "@/lib/gate-handoff-return";
import { useGateCopy } from "@/components/gate/GateChrome";
import { apiFetch, apiFetchRaw, logout } from "@/lib/api";
import { isOfficeMobileViewer } from "@/lib/mobile-viewer";
import { captureAuthScope } from "@/lib/auth";

import { changeOverRequest as request } from "@/lib/change-over-api";
import {
  isVisibleGateReportRecipient,
  type GateReportRecipient,
} from "@/lib/gate-report-recipients";

function Snapshot({ snapshot }: { snapshot: ChangeOverSnapshot }) {
  const colors = useColors();
  const { t } = useTranslation();
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: colors.mutedForeground }}>
        {t("changeOver.asOf")} {new Date(snapshot.generatedAt).toLocaleString()}
      </Text>
      {Object.entries(snapshot.metrics).map(([key, value]) => (
        <Text key={key} style={{ color: colors.foreground, fontSize: 17 }}>
          {t(`changeOver.${key}`)}: {value}
        </Text>
      ))}
      <Text style={{ color: colors.mutedForeground }}>
        {t("changeOver.coverage")}
      </Text>
      <Text style={{ color: colors.foreground, fontWeight: "700" }}>
        {t("changeOver.outstanding")}
      </Text>
      {snapshot.outstanding.length === 0 && (
        <Text style={{ color: colors.foreground }}>{t("changeOver.none")}</Text>
      )}
      {snapshot.outstanding.map((r) => (
        <View
          key={r.id}
          style={{
            borderWidth: 1,
            borderColor: colors.border,
            padding: 10,
            borderRadius: 8,
          }}
        >
          <Text style={{ color: colors.foreground }}>
            {r.name || r.id} · {r.company} · {r.plate}
          </Text>
          <Text style={{ color: colors.mutedForeground }}>
            {r.id} · {new Date(r.checkIn).toLocaleString()}
          </Text>
          {r.notes && (
            <Text style={{ color: colors.foreground }}>{r.notes}</Text>
          )}
        </View>
      ))}
      <Text style={{ color: colors.foreground, fontWeight: "700" }}>
        {t("changeOver.exceptions")}
      </Text>
      {snapshot.exceptions.map((e) => (
        <Text
          key={`${e.sourceId}:${e.code}`}
          style={{ color: colors.foreground }}
        >
          {e.text}
        </Text>
      ))}
    </View>
  );
}
export default function GateChangeOver({
  history = false,
  dashboard = false,
}: {
  history?: boolean;
  dashboard?: boolean;
}) {
  const { t } = useTranslation();
  const colors = useColors();
  const { width, height } = useWindowDimensions();
  const wideLandscape = width >= 768 && width > height;
  const { user, activeMembershipId } = useAuth();
  const rememberedGate = useGateSelection(user, activeMembershipId);
  const cache = useQueryClient();
  const params = useLocalSearchParams<{
    siteId?: string;
    stationId?: string;
    workHubShiftId?: string;
    gateMode?: string;
    purpose?: string;
  }>();
  const c = useGateCopy();
  const assumeReview = !history && params.purpose === "assume";
  const operatingContext = useGateOperatingContext(!assumeReview);
  const [selectedSite, setSite] = useState<number | null>(
    params.siteId ? Number(params.siteId) : null,
  );
  const [selectedGate, setGate] = useState(params.stationId ?? "");
  useEffect(() => {
    if (!params.siteId && !params.stationId && rememberedGate.selection) {
      setSite(rememberedGate.selection.siteId);
      setGate(rememberedGate.selection.stationId);
    }
  }, [rememberedGate.selection, params.siteId, params.stationId]);
  const [siteMenuOpen, setSiteMenuOpen] = useState(false);
  const [gateMenuOpen, setGateMenuOpen] = useState(false);
  useEffect(() => {
    if (params.siteId && params.stationId) {
      setSite(Number(params.siteId));
      setGate(params.stationId);
    }
  }, [params.siteId, params.stationId]);
  const [notes, setNotes] = useState("");
  const [newItem, setNewItem] = useState("");
  const [itemView, setItemView] = useState<"open" | "resolved">("open");
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [recoveryReason, setRecoveryReason] = useState("");
  const [recoveryTarget, setRecoveryTarget] = useState("self");
  const [recoveryMenuOpen, setRecoveryMenuOpen] = useState(false);
  const [pendingRecovery, setPendingRecovery] = useState<{
    stationId: string;
    body: {
      expectedShiftId: string;
      reason: string;
      acknowledged: true;
      targetMembershipId?: number;
    };
  } | null>(null);
  const [assumeOpen, setAssumeOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [recipientsOpen, setRecipientsOpen] = useState(false);
  const [days, setDays] = useState(7);
  const [timeframeOpen, setTimeframeOpen] = useState(false);
  const [reportFormat, setReportFormat] = useState<
    "pdf" | "excel" | "word" | null
  >(null);
  const [visibleNoteCount, setVisibleNoteCount] = useState(10);
  const [expandedNoteId, setExpandedNoteId] = useState<string | null>(null);
  const lastNotesEndHeight = useRef<number | null>(null);
  const notesPageRequest = useRef<object | null>(null);
  const [newGate, setNewGate] = useState("");
  const [reportRecipientIds, setReportRecipientIds] = useState<number[]>([]);
  const sites = useQuery({
    queryKey: ["change-over-sites", user?.id, activeMembershipId, history],
    queryFn: () =>
      request<{ sites: { id: number; name: string; supervisor: boolean }[] }>(
        history ? "/sites?mode=history" : "/sites",
      ),
    retry: false,
    enabled: !assumeReview,
    networkMode: "always",
  });
  useEffect(() => {
    if (
      history ||
      assumeReview ||
      params.siteId ||
      rememberedGate.selection ||
      !operatingContext.isSuccess ||
      operatingContext.operating
    )
      return;
    const controller = new AbortController();
    void Promise.all([
      captureGateObservation(controller.signal),
      request<{
        gates: import("@workspace/gate-booth").GateLocationCandidate[];
      }>("/map"),
    ])
      .then(([gps, data]) => {
        if (controller.signal.aborted) return;
        const suggested = suggestGateFromGps(data.gates, gps);
        if (suggested) rememberedGate.save(suggested.siteId, suggested.id);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [
    history,
    assumeReview,
    params.siteId,
    rememberedGate.selection,
    operatingContext.isSuccess,
    operatingContext.operating?.stationId,
  ]);
  const siteId =
    history || assumeReview
      ? (selectedSite ?? sites.data?.sites[0]?.id)
      : sites.data?.sites.some((site) => site.id === selectedSite)
        ? selectedSite!
        : undefined;
  const stations = useQuery({
    queryKey: [
      "change-over-stations",
      user?.id,
      activeMembershipId,
      siteId,
      history,
    ],
    queryFn: () =>
      request<{ stations: { id: string; name: string }[] }>(
        `/stations?siteId=${siteId}${history ? "&mode=history" : ""}`,
      ),
    enabled: Boolean(siteId) && !assumeReview,
    retry: false,
    networkMode: "always",
  });
  const stationId =
    history || assumeReview
      ? selectedGate || stations.data?.stations[0]?.id || ""
      : stations.data?.stations.some((gate) => gate.id === selectedGate)
        ? selectedGate
        : "";
  const reportRange =
    days === 7 ? "7d" : days === 30 ? "30d" : days === 90 ? "90d" : "1y";
  const reportFilters = siteId
    ? {
        siteId,
        ...(stationId ? { stationId } : {}),
        range: reportRange,
        recordType: "all",
        ...(search.trim() ? { search: search.trim() } : {}),
      }
    : null;
  const reportRecipients = useQuery({
    queryKey: ["shift-notes-report-recipients", reportFilters],
    queryFn: () =>
      apiFetch<{ recipients: GateReportRecipient[] }>(
        `/api/gate-report/recipients?${new URLSearchParams({ reportKind: "shift_notes", siteId: String(siteId), stationId, range: reportRange, recordType: "all", search })}`,
      ),
    enabled: history && Boolean(siteId),
    retry: false,
  });
  useEffect(() => {
    const visibleRecipients =
      reportRecipients.data?.recipients.filter(isVisibleGateReportRecipient) ??
      [];
    const visibleIds = new Set(visibleRecipients.map((entry) => entry.userId));
    setReportRecipientIds((current) => {
      const retained = current.filter((id) => visibleIds.has(id));
      if (retained.length) return retained;
      return user?.id && visibleIds.has(user.id) ? [user.id] : [];
    });
  }, [reportRecipients.data, user?.id]);
  const state = useQuery({
    queryKey: assumeReview
      ? [
          "change-over-assume-review",
          user?.id,
          user?.activeMembershipId,
          user?.vendorId,
          user?.partnerId,
          captureAuthScope().generation,
          siteId,
          stationId,
        ]
      : ["change-over-state", user?.id, activeMembershipId, stationId],
    queryFn: async () => {
      const value = await request<ChangeOverState>(
        `/${stationId}/state${assumeReview ? "?purpose=assume" : ""}`,
      );
      if (
        assumeReview &&
        (value.station.id !== stationId ||
          String(value.site.id) !== params.siteId)
      )
        throw new Error(
          "This watch review is no longer available for this site and gate.",
        );
      return value;
    },
    enabled:
      Boolean(stationId) &&
      !history &&
      (!assumeReview || Boolean(params.siteId && params.stationId)),
    retry: false,
    networkMode: "always",
    refetchInterval: 15000,
  });
  const log = useInfiniteQuery({
    queryKey: ["shift-notes", user?.id, activeMembershipId, stationId, days],
    initialPageParam: { before: "", beforeId: "" },
    queryFn: ({ pageParam }) =>
      request<ShiftNotesResponse>(
        `/${stationId}/notes?${new URLSearchParams({ days: String(days), ...(pageParam.before ? { before: pageParam.before, ...(pageParam.beforeId ? { beforeId: pageParam.beforeId } : {}) } : {}) })}`,
      ),
    getNextPageParam: (page) =>
      page.nextBefore
        ? { before: page.nextBefore, beforeId: page.nextBeforeId ?? "" }
        : undefined,
    enabled: Boolean(stationId) && history,
    retry: false,
    networkMode: "always",
  });
  const noteRows = Array.from(
    new Map(
      (log.data?.pages.flatMap((page) => page.rows) ?? []).map((row) => [
        row.id,
        row,
      ]),
    ).values(),
  );
  const revealOlderNotes = async (contentHeight: number) => {
    // Native/web scroll-end callbacks can repeat for the same visible content.
    if (
      lastNotesEndHeight.current === contentHeight ||
      notesPageRequest.current
    )
      return;
    lastNotesEndHeight.current = contentHeight;
    if (visibleNoteCount < noteRows.length) {
      setVisibleNoteCount((count) => Math.min(count + 10, noteRows.length));
    } else if (log.hasNextPage) {
      const requestId = {};
      notesPageRequest.current = requestId;
      const next = await log.fetchNextPage({ cancelRefetch: false });
      if (notesPageRequest.current !== requestId) return;
      notesPageRequest.current = null;
      if (next.isError) lastNotesEndHeight.current = null;
      else setVisibleNoteCount((count) => count + 10);
    }
  };
  const current = state.data;
  const replacements = useQuery({
    queryKey: [
      "gate-recovery-operators",
      user?.id,
      user?.activeMembershipId,
      stationId,
    ],
    queryFn: () =>
      request<{
        operators: {
          userId: number;
          membershipId: number;
          name: string;
          companyName: string;
        }[];
      }>(`/${stationId}/recovery-operators`),
    enabled: Boolean(
      !history &&
      !assumeReview &&
      current?.supervisor &&
      current.shift &&
      current.shift.operator_id !== user?.id,
    ),
    retry: false,
  });
  const prep = current?.preparation;
  const revision = current?.snapshot?.revision ?? "";
  const ownShift = current?.shift?.operator_id === user?.id;
  const loadError =
    (!assumeReview && (sites.error || stations.error)) ||
    (history ? log.error : state.error);
  const online = !loadError;
  useEffect(() => {
    setPendingWatch(null);
    setPendingRecovery(null);
    setRecoveryReason("");
    setRecoveryTarget("self");
    setRecoveryMenuOpen(false);
    setNotes("");
    setError("");
    setVisibleNoteCount(10);
    setExpandedNoteId(null);
    lastNotesEndHeight.current = null;
    notesPageRequest.current = null;
  }, [stationId, user?.id, activeMembershipId, days]);
  useEffect(() => {
    setNotes(prep?.notes ?? "");
  }, [current?.shift?.id, prep?.id]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (value) => {
      if (value === "active") {
        void state.refetch();
        if (history) void log.refetch();
      }
    });
    return () => sub.remove();
  }, [stationId, history]);
  const act = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(
        e instanceof Error
          ? "code" in e && typeof e.code === "string"
            ? t(`errors.${e.code}`, { defaultValue: e.message })
            : e.message
          : t("changeOver.failed"),
      );
    } finally {
      setBusy(false);
    }
  };
  const mutate = async (path: string, body: unknown) => {
    await request(`/${stationId}/${path}`, body);

    await state.refetch();
  };
  const fieldStyle = {
    color: colors.foreground,
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderWidth: 1,
    padding: 12,
    borderRadius: 8,
  };
  const cardStyle = {
    backgroundColor: colors.card,
    borderColor: colors.primary,
    borderWidth: 2,
    borderRadius: 12,
    padding: 16,
    gap: 12,
  };
  const label = (text: string) => (
    <Text style={{ color: colors.foreground }}>{text}</Text>
  );
  const sectionHeading = (text: string) => (
    <Text style={{ color: colors.foreground, fontSize: 17, fontWeight: "700" }}>
      {text}
    </Text>
  );
  const button = (
    text: string,
    action: () => Promise<void>,
    disabled = false,
    inactive = false,
  ) => (
    <TogglePillButton
      compactOnTablet
      disabled={busy || disabled}
      inactive={inactive}
      askVInactiveStyle={inactive}
      onPress={() => void act(action)}
    >
      {text}
    </TogglePillButton>
  );
  const exportShiftNotes = async () => {
    if (!reportFilters || !reportFormat)
      throw new Error(t("gateHistory.noFormat"));
    const format = reportFormat;
    const response = await apiFetchRaw("/api/gate-report/export", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        reportKind: "shift_notes",
        format,
        filters: reportFilters,
      }),
    });
    const extension =
      format === "excel" ? "csv" : format === "word" ? "doc" : "pdf";
    const filename = `vndrly-shift-notes.${extension}`;
    if (Platform.OS === "web") {
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      return;
    }
    if (!FileSystem.cacheDirectory || !(await Sharing.isAvailableAsync()))
      throw new Error(t("gateHistory.shareUnavailable"));
    const uri = `${FileSystem.cacheDirectory}${filename}`;
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    await FileSystem.writeAsStringAsync(uri, globalThis.btoa(binary), {
      encoding: FileSystem.EncodingType.Base64,
    });
    await Sharing.shareAsync(uri, { dialogTitle: t("gateHistory.share") });
  };
  const emailShiftNotes = async () => {
    if (!reportFilters || !reportFormat)
      throw new Error(t("gateHistory.noFormat"));
    if (!reportRecipientIds.length)
      throw new Error(t("gateHistory.noRecipients"));
    await apiFetch("/api/gate-report/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        reportKind: "shift_notes",
        format: reportFormat,
        recipientUserIds: reportRecipientIds,
        filters: reportFilters,
      }),
    });
    setError(t("gateHistory.emailed"));
  };
  const [pendingWatch, setPendingWatch] = useState<{
    stationId: string;
    body: {
      operationId: string;
      source: "web" | "ios";
      expectedWatchId: string | null;
      allowUnprepared: boolean;
      preparationId: string | null;
      reviewedRevision?: string;
      acknowledged: boolean;
    };
  } | null>(null);
  const assumeWatch = async () => {
    const command = pendingWatch ?? {
      stationId,
      body: {
        operationId: Crypto.randomUUID(),
        source: "ios" as const,
        expectedWatchId: (current?.shift ?? current?.releasedWatch)?.id ?? null,
        allowUnprepared: !prep,
        preparationId: prep?.id ?? null,
        reviewedRevision: revision,
        acknowledged: true,
      },
    };
    setPendingWatch(command);
    try {
      await request(`/${command.stationId}/watch/assume`, command.body);
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status && status >= 400 && status < 500) {
        setPendingWatch(null);
        void state.refetch();
      }
      throw error;
    }
    setPendingWatch(null);
    setAssumeOpen(false);
    await state.refetch();
  };
  const recoverAbandonedWatch = async () => {
    if ((!current?.shift && !pendingRecovery) || pendingWatch) return;
    const command = pendingRecovery ?? {
      stationId,
      body: {
        expectedShiftId: current!.shift!.id,
        reason: recoveryReason.trim(),
        acknowledged: true as const,
        ...(recoveryTarget !== "self"
          ? { targetMembershipId: Number(recoveryTarget) }
          : {}),
      },
    };
    setPendingRecovery(command);
    try {
      await request(`/${command.stationId}/recover`, command.body);
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status && status >= 400 && status < 500) {
        setPendingRecovery(null);
        void state.refetch();
      }
      throw error;
    }
    setPendingRecovery(null);
    setRecoveryReason("");
    setRecoveryTarget("self");

    await state.refetch();
    await cache.invalidateQueries({ queryKey: ["gate-watch-own-duty"] });
    await cache.invalidateQueries({ queryKey: ["work-hub-workforce"] });
  };
  useEffect(() => {
    if (!pendingWatch || !online) return;
    let active = true;
    void request<{ receipt: unknown }>(
      `/${pendingWatch.stationId}/watch/operations/${pendingWatch.body.operationId}`,
    )
      .then((result) => {
        if (active && result.receipt) {
          setPendingWatch(null);
          void state.refetch();
        }
      })
      .catch(() => {
        /* Retain the immutable original command for explicit retry. */
      });
    return () => {
      active = false;
    };
  }, [pendingWatch, online, state.dataUpdatedAt]);
  const scroll = useRef<ScrollView>(null),
    reviewY = useRef(0);
  const confirmAssume = () =>
    void act(async () => {
      if (pendingWatch) {
        const result = await request<{ receipt: unknown }>(
          `/${pendingWatch.stationId}/watch/operations/${pendingWatch.body.operationId}`,
        );
        if (result.receipt) {
          setPendingWatch(null);
          setAssumeOpen(false);
          await state.refetch();
          return;
        }
        if (result.receipt !== null)
          throw Error("The watch change could not be confirmed.");
      }
      await assumeWatch();
    });
  if (assumeReview)
    return (
      <ScreenSafeArea>
        {assumeOpen && (
          <GateAssumeWatchFlyout
            open
            current={current}
            busy={busy}
            blocked={
              !online ||
              state.isError ||
              state.isFetching ||
              !current ||
              ownShift
            }
            pending={Boolean(pendingWatch)}
            error={error}
            onClose={() => setAssumeOpen(false)}
            onAssume={confirmAssume}
          />
        )}
        <ScrollView contentContainerStyle={{ padding: 20, paddingHorizontal: pageSideInset(20), gap: 16 }}>
          <BrandTitleRow
            subtitle="iOS Portal"
            logoTestId="change-over-company-logo"
            platformLogoTestId="change-over-vndrly-logo"
          />
          
          <Text
            accessibilityRole="header"
            style={{
              color: colors.foreground,
              fontSize: 20,
              fontWeight: "700",
            }}
          >
            {t("watch.assume")}
          </Text>
          <TogglePillButton
            compactOnTablet
            onPress={() => router.push("/work-hub" as never)}
          >
            {t("workHub.title", { defaultValue: "Work Hub" })}
          </TogglePillButton>
          {current ? (
            <Text style={{ color: colors.foreground }}>
              {current.site.name} · {current.station.name}
            </Text>
          ) : null}
          {Boolean(loadError || error) ? (
            <Text
              accessibilityRole="alert"
              style={{ color: colors.destructive }}
            >
              {error || (loadError as Error).message}
            </Text>
          ) : null}
          {button(
            t("changeOver.refresh"),
            async () => {
              await state.refetch();
            },
            false,
            true,
          )}
          {current && ownShift ? (
            <>
              <Text style={{ color: colors.foreground }}>
                {t("watch.ready")}
              </Text>
              <TogglePillButton
                compactOnTablet
                onPress={() =>
                  router.replace(
                    `/(tabs)/change-over?siteId=${siteId}&stationId=${stationId}${params.workHubShiftId ? `&workHubShiftId=${params.workHubShiftId}` : ""}&gateMode=1` as never,
                  )
                }
              >
                {t("changeOver.title")}
              </TogglePillButton>
            </>
          ) : (
            <TogglePillButton
              compactOnTablet
              disabled={
                busy || !online || !current || state.isError || state.isFetching
              }
              onPress={() => setAssumeOpen(true)}
            >
              {t("watch.assume")}
            </TogglePillButton>
          )}
        </ScrollView>
      </ScreenSafeArea>
    );
  return (
    <ScreenSafeArea includeTopGap={!iosPageLayout}>
      {!history && assumeOpen && (
        <GateAssumeWatchFlyout
          open={assumeOpen}
          current={current}
          busy={busy}
          blocked={
            !online || state.isError || state.isFetching || !current || ownShift
          }
          pending={Boolean(pendingWatch)}
          error={error}
          onClose={() => setAssumeOpen(false)}
          onAssume={confirmAssume}
        />
      )}
      <ScrollView
        ref={scroll}
        contentContainerStyle={{ padding: 20, paddingHorizontal: pageSideInset(20), paddingTop: iosPageLayout ? SCREEN_TOP_GAP : 20, gap: 16 }}
        keyboardShouldPersistTaps="handled"
      >
        <BrandTitleRow
          subtitle="iOS Portal"
          logoTestId="change-over-company-logo"
          platformLogoTestId="change-over-vndrly-logo"
        />
        
        <View
          style={{
            alignItems: "center",
            flexDirection: "row",
            gap: 12,
            justifyContent: "space-between",
          }}
        >
          <View
            style={{
              alignItems: "center",
              flex: 1,
              flexDirection: "row",
              gap: 10,
              minWidth: 0,
            }}
          >
            <SphereBackButton
              onPress={() => pageBack()}
              size={40}
              testID={history ? "shift-notes-page-back" : "dashboard-page-back"}
            />
            <Text
              accessibilityRole="header"
              style={{
                color: colors.foreground,
                flexShrink: 1,
                fontSize: 20,
                fontWeight: "700",
              }}
            >
              {dashboard && !assumeReview
                ? c("Gate Dashboard", "Panel de acceso")
                : t(history ? "changeOver.shiftNotes" : "changeOver.handoff")}
            </Text>
          </View>
          <AskVVoiceIndicator inline />
        </View>
        {!history && (
          <WorkdayControls
            showSelectors={!iosPageLayout}
            watchControl={
              <WatchPassControl
                active={ownShift}
                label={t(
                  pendingWatch
                    ? "watch.recover"
                    : ownShift
                      ? "watch.handover"
                      : "watch.assume",
                )}
                disabled={busy || !online || !current || state.isError}
                onPress={() => {
                  if (ownShift && !pendingWatch)
                    void act(() => mutate("prepare", { notes }));
                  else setAssumeOpen(true);
                }}
              />
            }
          />
        )}
        {label(t(history ? "changeOver.historyIntro" : "changeOver.intro"))}
        {(params.gateMode === "1" || isOfficeMobileViewer(user)) && (
          <View style={{ gap: 8 }}>
            <TogglePillButton
              compactOnTablet
              onPress={() => router.push("/vendor-dashboard" as never)}
            >
              {t("gateDuty.returnToAdmin")}
            </TogglePillButton>
            <TogglePillButton
              compactOnTablet
              onPress={() => router.push("/work-hub" as never)}
            >
              {t("workHub.title", { defaultValue: "Work Hub" })}
            </TogglePillButton>
          </View>
        )}
        {!history ? (
          <View
            testID="dashboard-blank-card"
            style={[cardStyle, { backgroundColor: "#28282a" }]}
          >
            <GateSiteGateSelect
              sites={sites.data?.sites ?? []}
              siteId={siteId}
              gate={stations.data?.stations.find((row) => row.id === stationId)}
              onChange={(nextSite, nextGate) => {
                setSite(nextSite);
                setGate(nextGate);
                rememberedGate.save(nextSite, nextGate);
              }}
            />
          </View>
        ) : null}
        {history ? (
          <View
            testID="shift-notes-browser-card"
            style={[cardStyle, { backgroundColor: "#28282a" }]}
          >
            {sectionHeading(t("changeOver.shiftNotes"))}
            {!log.isLoading &&
              noteRows.length === 0 &&
              label(t("changeOver.noNotes"))}
            <ScrollView
              nestedScrollEnabled
              style={{ maxHeight: 520 }}
              onScroll={({ nativeEvent }) => {
                const nearBottom =
                  nativeEvent.contentOffset.y +
                    nativeEvent.layoutMeasurement.height >=
                  nativeEvent.contentSize.height - 24;
                if (nearBottom)
                  void revealOlderNotes(nativeEvent.contentSize.height);
              }}
              scrollEventThrottle={80}
            >
              <View style={{ gap: 8 }}>
                {noteRows.slice(0, visibleNoteCount).map((row) => {
                  const expanded = expandedNoteId === String(row.id);
                  return (
                    <Pressable
                      key={row.id}
                      accessibilityRole="button"
                      accessibilityState={{ expanded }}
                      onPress={() =>
                        setExpandedNoteId(expanded ? null : String(row.id))
                      }
                      style={{
                        borderColor: colors.primary,
                        borderWidth: 2,
                        borderRadius: 10,
                        padding: 12,
                        gap: 6,
                      }}
                    >
                      <Text
                        style={{ color: colors.foreground, fontWeight: "700" }}
                      >
                        {new Date(row.acknowledged_at).toLocaleString()} ·{" "}
                        {row.outgoing_name} → {row.incoming_name}
                      </Text>
                      {expanded ? (
                        <>
                          <Text style={{ color: colors.foreground }}>
                            {row.notes}
                          </Text>
                          {row.summary.facts.map((fact) => (
                            <Text
                              key={fact.id}
                              style={{ color: colors.foreground }}
                            >
                              {fact.text}
                            </Text>
                          ))}
                          {row.snapshot.openItems.map((item) => (
                            <Text
                              key={item.id}
                              style={{ color: colors.foreground }}
                            >
                              {t("changeOver.carryForward")}: {item.text}
                            </Text>
                          ))}
                          <Snapshot snapshot={row.snapshot} />
                        </>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        ) : null}
        {!history &&
          current?.shift &&
          !ownShift &&
          !prep &&
          label(t("watch.waiting"))}
        {sites.isLoading && label(t("changeOver.loading"))}
        {sites.data?.sites.length === 0 && label(t("changeOver.noSites"))}
        {Boolean(loadError) && (
          <Text accessibilityRole="alert" style={{ color: colors.destructive }}>
            {t("changeOver.offline")} {(loadError as Error).message}
          </Text>
        )}
        {Boolean(error) && (
          <Text accessibilityRole="alert" style={{ color: colors.destructive }}>
            {error}
          </Text>
        )}
        {button(
          t("changeOver.refresh"),
          async () => {
            await sites.refetch();
            if (siteId) await stations.refetch();
            if (stationId) {
              if (history) await log.refetch();
              else await state.refetch();
            }
          },
          false,
          true,
        )}
        {!history && stationId ? (
          <GateDutyCard
            readOnly
            stationId={stationId}
            workHubShiftId={params.workHubShiftId}
            startShiftDisabled={!online}
          />
        ) : null}
        {history ? (
          <>
            <View
              testID="shift-notes-report-card"
              style={[cardStyle, { backgroundColor: "#28282a", gap: 14 }]}
            >
              {sectionHeading(
                t("gateHistory.sendReports", { defaultValue: "Send Reports" }),
              )}
              <View style={{ backgroundColor: colors.border, height: 1 }} />
              <View
                testID="shift-notes-report-selectors"
                style={{
                  flexDirection: wideLandscape ? "row" : "column",
                  gap: 12,
                }}
              >
                <View style={{ flex: 1, gap: 8 }}>
                  {sectionHeading(t("changeOver.site"))}
                  {sites.data?.sites
                    .filter((site) => site.id === siteId)
                    .map((site) => (
                      <TogglePillButton
                        compactOnTablet
                        key={site.id}
                        solid
                        accessibilityState={{ expanded: siteMenuOpen }}
                        onPress={() => {
                          if ((sites.data?.sites.length ?? 0) > 1)
                            setSiteMenuOpen((open) => !open);
                        }}
                      >
                        {site.name}
                      </TogglePillButton>
                    ))}
                  {siteMenuOpen &&
                    sites.data?.sites
                      .filter((site) => site.id !== siteId)
                      .map((site) => (
                        <TogglePillButton
                          compactOnTablet
                          key={site.id}
                          onPress={() => {
                            setSite(site.id);
                            setGate("");
                            rememberedGate.save(site.id, "");
                            setSiteMenuOpen(false);
                            setGateMenuOpen(false);
                          }}
                        >
                          {site.name}
                        </TogglePillButton>
                      ))}
                </View>
                <View style={{ flex: 1, gap: 8 }}>
                  {sectionHeading(t("changeOver.gate"))}
                  {stations.data?.stations
                    .filter((station) => station.id === stationId)
                    .map((station) => (
                      <TogglePillButton
                        compactOnTablet
                        key={station.id}
                        solid
                        accessibilityState={{ expanded: gateMenuOpen }}
                        onPress={() => {
                          if ((stations.data?.stations.length ?? 0) > 1)
                            setGateMenuOpen((open) => !open);
                        }}
                      >
                        {station.name}
                      </TogglePillButton>
                    ))}
                  {gateMenuOpen &&
                    stations.data?.stations
                      .filter((station) => station.id !== stationId)
                      .map((station) => (
                        <TogglePillButton
                          compactOnTablet
                          key={station.id}
                          onPress={() => {
                            setGate(station.id);
                            if (siteId) rememberedGate.save(siteId, station.id);
                            setGateMenuOpen(false);
                          }}
                        >
                          {station.name}
                        </TogglePillButton>
                      ))}
                </View>
              </View>
              <View style={{ backgroundColor: colors.border, height: 1 }} />
              <View testID="shift-notes-recipients-card" style={{ gap: 12 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("gateHistory.toggleRecipients")}
                  accessibilityState={{ expanded: recipientsOpen }}
                  onPress={() => setRecipientsOpen((open) => !open)}
                  style={{
                    alignItems: "center",
                    flexDirection: "row",
                    gap: 8,
                    justifyContent: "space-between",
                  }}
                  testID="shift-notes-recipients-toggle"
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    {sectionHeading(t("gateHistory.recipients"))}
                    <Text
                      style={{ color: colors.mutedForeground, fontSize: 13 }}
                    >
                      {t("gateHistory.selected", {
                        count: reportRecipientIds.length,
                      })}
                    </Text>
                  </View>
                  <Text
                    aria-hidden
                    style={{
                      color: colors.foreground,
                      fontSize: 22,
                      lineHeight: 22,
                    }}
                  >
                    {recipientsOpen ? "⌃" : "⌄"}
                  </Text>
                </Pressable>
                {recipientsOpen ? (
                  <View
                    style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}
                  >
                    {reportRecipients.data?.recipients
                      .filter(isVisibleGateReportRecipient)
                      .map((recipient) => (
                        <TogglePillButton
                          compactOnTablet
                          key={recipient.userId}
                          solid={reportRecipientIds.includes(recipient.userId)}
                          onPress={() =>
                            setReportRecipientIds((current) =>
                              current.includes(recipient.userId)
                                ? current.filter(
                                    (id) => id !== recipient.userId,
                                  )
                                : [...current, recipient.userId],
                            )
                          }
                        >
                          {recipient.name}
                        </TogglePillButton>
                      ))}
                  </View>
                ) : null}
              </View>
              <View style={{ backgroundColor: colors.border, height: 1 }} />
              <View testID="shift-notes-search-card" style={{ gap: 12 }}>
                {sectionHeading(t("changeOver.search"))}
                <TextInput
                  accessibilityLabel={t("changeOver.search")}
                  placeholder={t("changeOver.search")}
                  placeholderTextColor={colors.mutedForeground}
                  style={[fieldStyle, { backgroundColor: colors.card }]}
                  value={search}
                  onChangeText={(value) => {
                    setSearch(value);
                  }}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("gateHistory.toggleTimePeriod")}
                  accessibilityState={{ expanded: timeframeOpen }}
                  onPress={() => setTimeframeOpen((open) => !open)}
                  style={{
                    alignItems: "center",
                    flexDirection: "row",
                    gap: 8,
                    justifyContent: "space-between",
                    minHeight: 30,
                  }}
                  testID="shift-notes-timeframe-toggle"
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{
                        color: colors.foreground,
                        fontSize: 15,
                        fontWeight: "700",
                      }}
                    >
                      {t("gateHistory.chooseTimePeriod")}
                    </Text>
                    <Text
                      style={{ color: colors.mutedForeground, fontSize: 13 }}
                    >{`${days} ${t("changeOver.days")}`}</Text>
                  </View>
                  <Text
                    aria-hidden
                    style={{
                      color: colors.foreground,
                      fontSize: 22,
                      lineHeight: 22,
                    }}
                  >
                    {timeframeOpen ? "⌃" : "⌄"}
                  </Text>
                </Pressable>
                {timeframeOpen ? (
                  <View
                    style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}
                  >
                    {[7, 30, 90, 365].map((n) => (
                      <TogglePillButton
                        compactOnTablet
                        key={n}
                        solid={days === n}
                        onPress={() => {
                          setDays(n);
                        }}
                      >
                        {`${n} ${t("changeOver.days")}`}
                      </TogglePillButton>
                    ))}
                  </View>
                ) : null}
              </View>
              <View style={{ backgroundColor: colors.border, height: 1 }} />
              <View
                testID="shift-notes-export-row"
                style={{ flexDirection: "row", gap: 8 }}
              >
                {(["pdf", "excel", "word"] as const).map((format) => (
                  <TogglePillButton
                    compactOnTablet
                    key={format}
                    color={
                      format === "pdf"
                        ? "red"
                        : format === "excel"
                          ? "green"
                          : "blue"
                    }
                    solid={reportFormat === format}
                    accessibilityState={{ selected: reportFormat === format }}
                    style={{ flex: 1 }}
                    onPress={() => setReportFormat(format)}
                  >
                    {format === "excel"
                      ? "CSV"
                      : format === "word"
                        ? "DOC"
                        : "PDF"}
                  </TogglePillButton>
                ))}
              </View>
              <TogglePillButton
                compactOnTablet
                testID="shift-notes-save"
                color="brand"
                solid
                disabled={!reportFormat}
                onPress={() => void act(exportShiftNotes)}
              >
                {t("gateHistory.saveCopy", { defaultValue: "Save a Copy" })}
              </TogglePillButton>
              <TogglePillButton
                compactOnTablet
                testID="shift-notes-email"
                color="brand"
                solid
                disabled={!reportFormat}
                onPress={() => void act(emailShiftNotes)}
              >
                {t("gateHistory.emailReport", { defaultValue: "Email Report" })}
              </TogglePillButton>
            </View>
          </>
        ) : (
          current && (
            <>
              {current.shift ? (
                <View style={cardStyle}>
                  {label(
                    `${current.shift.operator_name} · ${new Date(current.shift.started_at).toLocaleString()}`,
                  )}
                  {current.snapshot && <Snapshot snapshot={current.snapshot} />}
                </View>
              ) : null}
              <View style={cardStyle}>
                {sectionHeading(t("changeOver.shiftFollowUps"))}
                <View
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                >
                  <TogglePillButton
                    compactOnTablet
                    solid={itemView === "open"}
                    accessibilityState={{ selected: itemView === "open" }}
                    onPress={() => setItemView("open")}
                  >
                    {t("changeOver.openItems")}
                  </TogglePillButton>
                  <TogglePillButton
                    compactOnTablet
                    inactive
                    askVInactiveStyle
                    accessibilityState={{ selected: itemView === "resolved" }}
                    onPress={() => setItemView("resolved")}
                  >
                    {t("changeOver.resolvedItems")}
                  </TogglePillButton>
                </View>
                {current.items.filter((item) => item.status === itemView)
                  .length === 0 && label(t("changeOver.none"))}
                {current.items
                  .filter((item) => item.status === itemView)
                  .map((i) => (
                    <View
                      key={i.id}
                      style={{
                        gap: 8,
                        borderColor: colors.border,
                        borderWidth: 1,
                        borderRadius: 8,
                        padding: 10,
                      }}
                    >
                      {label(i.text)}
                      {(ownShift || current.supervisor) && (
                        <>
                          <TextInput
                            accessibilityLabel={t(
                              i.status === "open"
                                ? "changeOver.resolutionNote"
                                : "changeOver.reopenNote",
                            )}
                            placeholder={t(
                              i.status === "open"
                                ? "changeOver.resolutionNote"
                                : "changeOver.reopenNote",
                            )}
                            placeholderTextColor={colors.mutedForeground}
                            style={fieldStyle}
                            value={itemNotes[i.id] ?? ""}
                            onChangeText={(value) =>
                              setItemNotes((notesByItem) => ({
                                ...notesByItem,
                                [i.id]: value,
                              }))
                            }
                          />
                          {button(
                            t(
                              i.status === "open"
                                ? "changeOver.markResolved"
                                : "changeOver.reopen",
                            ),
                            async () => {
                              await mutate("items", {
                                itemId: i.id,
                                kind:
                                  i.status === "open" ? "resolve" : "reopen",
                                text: itemNotes[i.id].trim(),
                              });
                              setItemNotes((notesByItem) => ({
                                ...notesByItem,
                                [i.id]: "",
                              }));
                            },
                            !online || !itemNotes[i.id]?.trim(),
                          )}
                        </>
                      )}
                    </View>
                  ))}
                {itemView === "open" && (ownShift || current.supervisor) && (
                  <>
                    <TextInput
                      accessibilityLabel={t("changeOver.newItem")}
                      placeholder={t("changeOver.newItem")}
                      placeholderTextColor={colors.mutedForeground}
                      style={fieldStyle}
                      value={newItem}
                      maxLength={2000}
                      onChangeText={setNewItem}
                    />
                    {button(
                      t("changeOver.addItem"),
                      async () => {
                        await mutate("items", {
                          itemId: Crypto.randomUUID(),
                          kind: "open",
                          text: newItem,
                        });
                        setNewItem("");
                      },
                      !online || !newItem.trim(),
                      true,
                    )}
                  </>
                )}
              </View>
              {ownShift && (
                <View style={cardStyle}>
                  {label(t("changeOver.outgoingNotes"))}
                  <TextInput
                    accessibilityLabel={t("changeOver.outgoingNotes")}
                    style={[fieldStyle, { minHeight: 100 }]}
                    multiline
                    maxLength={8000}
                    value={notes}
                    onChangeText={(value) => {
                      setNotes(value);
                    }}
                  />
                  {button(
                    t(
                      prep ? "changeOver.refreshHandoff" : "changeOver.prepare",
                    ),
                    () => mutate("prepare", { notes }),
                    !online,
                    true,
                  )}
                </View>
              )}
              {ownShift && siteId && (
                <View style={cardStyle}>
                  <Text style={{ color: colors.mutedForeground }}>
                    {c(
                      "Save the handoff before switching users. The incoming gatekeeper must sign in, review and acknowledge it before assuming watch.",
                      "Guarda el relevo antes de cambiar usuario. El guardia entrante debe iniciar sesión, revisar y confirmar antes de asumir la guardia.",
                    )}
                  </Text>
                  {button(
                    c(
                      "Save handoff & switch user",
                      "Guardar relevo y cambiar usuario",
                    ),
                    async () => {
                      await request(`/${stationId}/prepare`, { notes });
                      const saved = await request<ChangeOverState>(
                        `/${stationId}/state`,
                      );
                      if (
                        !saved.preparation ||
                        saved.preparation.notes !== notes
                      )
                        throw new Error(
                          c(
                            "Handoff was not verified. Stay signed in and retry.",
                            "No se verificó el relevo. Mantén la sesión e intenta otra vez.",
                          ),
                        );
                      rememberGateHandoff(siteId, stationId);
                      await logout();
                      router.replace("/login");
                    },
                    !online,
                  )}
                </View>
              )}
              {prep && (
                <View
                  onLayout={(event) => {
                    reviewY.current = event.nativeEvent.layout.y;
                  }}
                  style={cardStyle}
                >
                  {label(t("changeOver.review"))}
                  {label(
                    t(
                      prep.summary.source === "ai_selected_facts"
                        ? "changeOver.aiFacts"
                        : "changeOver.factualSummary",
                    ),
                  )}
                  {prep.summary.facts.map((f) => (
                    <Text key={f.id} style={{ color: colors.foreground }}>
                      {f.text}
                    </Text>
                  ))}
                  {label(prep.notes)}
                  {prep.snapshot.openItems.map((i) => (
                    <Text key={i.id} style={{ color: colors.foreground }}>
                      {t("changeOver.carryForward")}: {i.text}
                    </Text>
                  ))}

                  {ownShift ? (
                    label(t("watch.ready"))
                  ) : (
                    <View style={{ gap: 10 }}>
                      {button(
                        t("watch.assume"),
                        async () => setAssumeOpen(true),
                        !online || state.isError,
                      )}
                    </View>
                  )}
                  {label(t("watch.independent"))}
                  {(ownShift || current.supervisor) && (
                    <>
                      <TextInput
                        accessibilityLabel={t("changeOver.reason")}
                        placeholder={t("changeOver.reason")}
                        placeholderTextColor={colors.mutedForeground}
                        style={fieldStyle}
                        value={reason}
                        onChangeText={setReason}
                      />
                      {button(
                        t("changeOver.cancel"),
                        () => mutate("cancel", { reason }),
                        !online || !reason.trim(),
                      )}
                    </>
                  )}
                </View>
              )}
              {current.supervisor && (
                <View style={cardStyle}>
                  {label(t("changeOver.supervisor"))}
                  {current.shift && !ownShift && (
                    <>
                      {label(t("changeOver.recoverExplanation"))}
                      <TextInput
                        accessibilityLabel={t("changeOver.recoveryReason")}
                        placeholder={t("changeOver.recoveryReason")}
                        placeholderTextColor={colors.mutedForeground}
                        style={fieldStyle}
                        maxLength={2000}
                        editable={!busy && !pendingRecovery}
                        value={recoveryReason}
                        onChangeText={setRecoveryReason}
                      />
                      <TogglePillButton
                        compactOnTablet
                        disabled={busy || Boolean(pendingRecovery)}
                        accessibilityLabel={t("changeOver.recoveryReplacement")}
                        accessibilityState={{ expanded: recoveryMenuOpen }}
                        onPress={() => setRecoveryMenuOpen((open) => !open)}
                      >
                        {recoveryTarget === "self"
                          ? t("changeOver.recoverySelf")
                          : (replacements.data?.operators.find(
                              (operator) =>
                                String(operator.membershipId) ===
                                recoveryTarget,
                            )?.name ?? t("changeOver.recoveryReplacement"))}
                      </TogglePillButton>
                      {recoveryMenuOpen && (
                        <View style={{ gap: 8 }}>
                          <TogglePillButton
                            compactOnTablet
                            disabled={busy || Boolean(pendingRecovery)}
                            onPress={() => {
                              setRecoveryTarget("self");
                              setRecoveryMenuOpen(false);
                            }}
                          >
                            {t("changeOver.recoverySelf")}
                          </TogglePillButton>
                          {replacements.data?.operators
                            .filter(
                              (operator) =>
                                operator.userId !==
                                  current.shift!.operator_id &&
                                operator.userId !== user?.id,
                            )
                            .map((operator) => (
                              <TogglePillButton
                                compactOnTablet
                                key={operator.membershipId}
                                disabled={busy || Boolean(pendingRecovery)}
                                onPress={() => {
                                  setRecoveryTarget(
                                    String(operator.membershipId),
                                  );
                                  setRecoveryMenuOpen(false);
                                }}
                              >
                                {operator.name} · {operator.companyName}
                              </TogglePillButton>
                            ))}
                        </View>
                      )}
                      {replacements.isError &&
                        label(t("changeOver.recoveryRosterUnavailable"))}
                      {label(t("changeOver.recoveryEffect"))}
                      {pendingRecovery &&
                        label(t("changeOver.recoveryUnconfirmed"))}
                      {button(
                        t(
                          pendingRecovery
                            ? "changeOver.recoveryRetry"
                            : recoveryTarget === "self"
                              ? "changeOver.recoveryAssume"
                              : "changeOver.recoveryAssign",
                        ),
                        recoverAbandonedWatch,
                        !online ||
                          Boolean(pendingWatch) ||
                          (!pendingRecovery &&
                            (!recoveryReason.trim() || state.isError)),
                      )}
                    </>
                  )}
                  <TextInput
                    accessibilityLabel={t("changeOver.newGate")}
                    placeholder={t("changeOver.newGate")}
                    placeholderTextColor={colors.mutedForeground}
                    style={fieldStyle}
                    value={newGate}
                    onChangeText={setNewGate}
                  />
                  {button(
                    t("changeOver.addGate"),
                    async () => {
                      await request("/stations", { siteId, name: newGate });
                      setNewGate("");
                      await stations.refetch();
                    },
                    !online || !newGate.trim(),
                  )}
                </View>
              )}
            </>
          )
        )}
      </ScrollView>
    </ScreenSafeArea>
  );
}
