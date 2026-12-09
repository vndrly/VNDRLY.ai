import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import { GATE_ONLY_RELEASE } from "@/lib/gate-release";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Feather } from "@expo/vector-icons";
import React, { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Platform,
  Text,
  View,
} from "react-native";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import {
  buildWorkHubSearchPath,
  type WorkHubSearchFilters,
} from "@/lib/work-hub-mobile";

export { buildWorkHubSearchPath as searchQueryPath };

export type WorkHubSearchDestination = {
  module: string;
  section?: string;
  itemId?: string;
  assetId?: string;
  occurrenceId?: string;
};

type SearchResult = {
  id: string;
  subjectType: string;
  subjectId: string;
  title: string;
  destination: WorkHubSearchDestination;
  updatedAt?: string;
};

type SearchResponse = {
  results: SearchResult[];
  cappedSources: string[];
  nextCursor?: string | null;
};
const contentTypes = (
  [
    "message",
    "note",
    "meeting",
    "transcript",
    "file",
    "task",
    "form",
    "announcement",
    "asset",
  ] as const
).filter((type) => !GATE_ONLY_RELEASE || type !== "asset");

function responseShape(value: SearchResponse | SearchResult[]): SearchResponse {
  return Array.isArray(value) ? { results: value, cappedSources: [] } : value;
}

function blankDateChrome() {
  if (typeof document === "undefined" || document.getElementById("search-date-blank")) return;
  const style = document.createElement("style");
  style.id = "search-date-blank";
  style.textContent = `input[data-search-date="1"]:not([data-filled="1"])::-webkit-datetime-edit,input[data-search-date="1"]:not([data-filled="1"])::-webkit-datetime-edit-text,input[data-search-date="1"]:not([data-filled="1"])::-webkit-datetime-edit-month-field,input[data-search-date="1"]:not([data-filled="1"])::-webkit-datetime-edit-day-field,input[data-search-date="1"]:not([data-filled="1"])::-webkit-datetime-edit-year-field{color:transparent;-webkit-text-fill-color:transparent}`;
  document.head.appendChild(style);
}

function isoDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function SearchDateField({ label, value, onChange, borderColor }: { label: string; value: string; onChange: (value: string) => void; borderColor: string }) {
  const [open, setOpen] = useState(false);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date();
  if (Platform.OS === "web") {
    blankDateChrome();
    return (
      <View style={{ flex: 1, minWidth: 0 }}>
        {React.createElement("input", {
          type: "date",
          "aria-label": label,
          value,
          "data-search-date": "1",
          "data-filled": value ? "1" : undefined,
          onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChange(event.target.value),
          style: {
            boxSizing: "border-box",
            width: "100%",
            minWidth: 0,
            minHeight: 44,
            border: `2px solid ${borderColor}`,
            borderRadius: 12,
            padding: "0 12px",
            background: "#303236",
            color: value ? "#ececec" : "transparent",
            WebkitTextFillColor: value ? "#ececec" : "transparent",
            colorScheme: "dark",
            fontSize: 14,
          },
        })}
      </View>
    );
  }
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen((current) => !current)} style={{ minWidth: 0, minHeight: 44, borderWidth: 2, borderColor, borderRadius: 12, paddingHorizontal: 12, backgroundColor: "#303236", flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={{ flex: 1, minWidth: 0, color: "#ececec" }}>{value ? date.toLocaleDateString() : ""}</Text>
        <Feather name="calendar" size={16} color={borderColor} />
      </Pressable>
      {open ? <DateTimePicker mode="date" value={date} themeVariant="dark" onChange={(_, selected) => {
        setOpen(false);
        if (selected) onChange(isoDate(selected));
      }} /> : null}
    </View>
  );
}

export function WorkHubSearch({
  onOpen,
  initialFilters,
  embedded = false,
  quiet = false,
  autoSearch = false,
}: {
  onOpen: (destination: WorkHubSearchDestination) => void;
  initialFilters?: WorkHubSearchFilters;
  embedded?: boolean;
  quiet?: boolean;
  autoSearch?: boolean;
}) {
  const { t } = useTranslation();
  const typeLabel = (type: string) =>
    t(`workHubSearch.types.${type}`, {
      defaultValue: t("workHubSearch.records"),
    });
  const colors = useColors();
  const [query, setQuery] = useState(initialFilters?.query ?? "");
  const [start, setStart] = useState(initialFilters?.start ?? "");
  const [end, setEnd] = useState(initialFilters?.end ?? "");
  const [typesOpen, setTypesOpen] = useState(false);
  const [types, setTypes] = useState<string[]>(
    (initialFilters?.types ?? []).filter((type) =>
      contentTypes.includes(type as never),
    ),
  );
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [cappedSources, setCappedSources] = useState<string[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [submittedFilters, setSubmittedFilters] =
    useState<WorkHubSearchFilters | null>(null);
  const [loading, setLoading] = useState(false);
  const [openingTitle, setOpeningTitle] = useState("");
  const [error, setError] = useState("");
  const queryRef = useRef<TextInput>(null);
  const errorId = useId();
  const [invalidQuery, setInvalidQuery] = useState(false);

  const submit = async () => {
    if (query.trim().length < 2) {
      setInvalidQuery(true);
      queryRef.current?.focus();
      setError(t("workHubSearch.minimumQuery"));
      return;
    }
    setLoading(true);
    setInvalidQuery(false);
    setError("");
    setResults(null);
    try {
      const filters: WorkHubSearchFilters = {
        query: query.trim(),
        ...(start ? { start } : {}),
        ...(end ? { end } : {}),
        ...(types.length
          ? { types }
          : GATE_ONLY_RELEASE
            ? { types: [...contentTypes] }
            : {}),
      };
      const response = responseShape(
        await apiFetch<SearchResponse | SearchResult[]>(
          buildWorkHubSearchPath(filters),
        ),
      );
      setSubmittedFilters(filters);
      setResults(
        response.results.filter(
          (item) =>
            !GATE_ONLY_RELEASE ||
            contentTypes.includes(item.subjectType as never),
        ),
      );
      setCappedSources(response.cappedSources);
      setNextCursor(response.nextCursor ?? null);
    } catch {
      setError(t("workHubSearch.searchFailed"));
    } finally {
      setLoading(false);
    }
  };

  const initialSearchStarted = useRef(false);
  useEffect(() => {
    // Home's existing ?q= link should open its results without a second submit.
    if (!initialSearchStarted.current && autoSearch && (initialFilters?.query.trim().length ?? 0) >= 2) {
      initialSearchStarted.current = true;
      void submit();
    }
  }, []);

  const loadMore = async () => {
    if (!nextCursor || !submittedFilters) return;
    setLoading(true);
    setError("");
    try {
      const path = `${buildWorkHubSearchPath(submittedFilters)}&cursor=${encodeURIComponent(nextCursor)}`;
      const response = responseShape(
        await apiFetch<SearchResponse | SearchResult[]>(path),
      );
      setResults((current) => [
        ...(current ?? []),
        ...response.results.filter(
          (item) =>
            !GATE_ONLY_RELEASE ||
            contentTypes.includes(item.subjectType as never),
        ),
      ]);
      setCappedSources(response.cappedSources);
      setNextCursor(response.nextCursor ?? null);
    } catch {
      setError(t("workHubSearch.moreFailed"));
    } finally {
      setLoading(false);
    }
  };

  const open = async (result: SearchResult) => {
    setOpeningTitle(result.title);
    setError("");
    try {
      const detailPath =
        result.subjectType === "asset"
          ? `/api/implementation-a/assets/${encodeURIComponent(result.subjectId)}`
          : `/api/work-hub/search/items/${encodeURIComponent(result.subjectType)}/${encodeURIComponent(result.subjectId)}`;
      await apiFetch(detailPath);
      onOpen(result.destination);
    } catch {
      setError(t("workHubSearch.itemUnavailable"));
    } finally {
      setOpeningTitle("");
    }
  };

  const inputStyle = {
    color: colors.text,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 12,
    minHeight: 44,
    minWidth: 0,
    paddingHorizontal: 12,
  } as const;
  return (
    <View style={{ gap: 14, borderWidth: embedded ? 0 : 2, borderColor: colors.primary, borderRadius: 16, backgroundColor: colors.card, padding: embedded ? 8 : 16 }}>
      <View
        style={{
          gap: 12,
        }}
      >
        <Text style={{ color: colors.text, fontSize: 17, fontWeight: "700" }}>
          {t("workHubSearch.title")}
        </Text>
        <TextInput
          ref={queryRef}
          {...{
            "aria-invalid": invalidQuery,
            "aria-describedby": invalidQuery ? errorId : undefined,
          }}
          accessibilityHint={invalidQuery ? error : undefined}
          accessibilityLabel={t("workHubSearch.queryLabel")}
          value={query}
          onChangeText={setQuery}
          placeholder={t("workHubSearch.queryPlaceholder")}
          placeholderTextColor={colors.mutedForeground}
          style={inputStyle}
        />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <SearchDateField label={t("workHubSearch.fromLabel")} value={start} onChange={setStart} borderColor={colors.primary} />
          <SearchDateField label={t("workHubSearch.throughLabel")} value={end} onChange={setEnd} borderColor={colors.primary} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("workHubSearch.contentType")}
          accessibilityState={{ expanded: typesOpen }}
          onPress={() => setTypesOpen((open) => !open)}
          style={[inputStyle, { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }]}
        >
          <Text numberOfLines={1} style={{ flex: 1, color: types.length ? colors.text : colors.mutedForeground }}>
            {types.length ? types.map(typeLabel).join(", ") : t("workHubSearch.contentType")}
          </Text>
          <Feather name={typesOpen ? "chevron-up" : "chevron-down"} size={16} color={colors.mutedForeground} />
        </Pressable>
        {typesOpen ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {contentTypes.map((value) => (
            <ProfileMiniCardButton
              key={value}
              borderColor={colors.primary}
              selected={types.includes(value)}
              onPress={() =>
                setTypes((current) =>
                  current.includes(value)
                    ? current.filter((type) => type !== value)
                    : [...current, value],
                )
              }
            >
              {typeLabel(value)}
            </ProfileMiniCardButton>
          ))}
        </View> : null}
        <ProfileMiniCardButton
          borderColor={colors.primary}
          accessibilityLabel={t("workHubSearch.search")}
          onPress={() => void submit()}
        >
          {t("workHubSearch.search")}
        </ProfileMiniCardButton>
      </View>
      <View
        testID="search-results-divider"
        style={{ height: 2, backgroundColor: colors.primary }}
      />
      {!quiet && error ? (
        <Text
          nativeID={errorId}
          accessibilityRole="alert"
          style={{
            color: colors.text,
            backgroundColor: colors.card,
            borderColor: colors.destructive,
            borderWidth: 1,
            borderRadius: 6,
            padding: 8,
          }}
        >
          {error}
        </Text>
      ) : null}
      {!quiet && loading ? (
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <ActivityIndicator color={colors.primary} />
          <Text style={{ color: colors.text }}>
            {t("workHubSearch.searching")}
          </Text>
        </View>
      ) : null}
      {!quiet && !loading && results === null ? (
        <Text style={{ color: colors.mutedForeground }}>
          {t("workHubSearch.initial")}
        </Text>
      ) : null}
      {!quiet && !loading && results?.length === 0 ? (
        <Text style={{ color: colors.mutedForeground }}>
          {t("workHubSearch.empty")}
        </Text>
      ) : null}
      {!quiet && cappedSources.length > 0 ? (
        <Text style={{ color: colors.mutedForeground }}>
          {t("workHubSearch.capped", {
            sources: cappedSources.map(typeLabel).join(", "),
          })}
        </Text>
      ) : null}
      {results?.map((result) => (
        <Pressable
          key={result.id}
          accessibilityRole="button"
          accessibilityLabel={t("workHubSearch.open", { title: result.title })}
          onPress={() => void open(result)}
          style={{
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 12,
            backgroundColor: colors.card,
            padding: 16,
            minHeight: 56,
            gap: 4,
          }}
        >
          <Text
            style={{
              color: colors.primary,
              fontWeight: "700",
              textTransform: "uppercase",
            }}
          >
            {typeLabel(result.subjectType)}
          </Text>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: "700" }}>
            {result.title}
          </Text>
        </Pressable>
      ))}
      {nextCursor ? (
        <ProfileMiniCardButton
          borderColor={colors.primary}
          accessibilityLabel={t("workHubSearch.loadMore")}
          disabled={loading}
          onPress={() => void loadMore()}
        >
          {t("workHubSearch.loadMore")}
        </ProfileMiniCardButton>
      ) : null}
      {!quiet && openingTitle ? (
        <Text style={{ color: colors.mutedForeground }}>
          {t("workHubSearch.opening", { title: openingTitle })}
        </Text>
      ) : null}
    </View>
  );
}
