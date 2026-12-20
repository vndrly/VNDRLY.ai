import React, { useState } from "react";
import { View, Text, TextInput, Pressable, Alert } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetVendorRatings,
  getGetVendorRatingsQueryKey,
  useUpsertVendorRating,
  useDeleteVendorRating,
} from "@workspace/api-client-react";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import Svg, { Path } from "react-native-svg";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
const text = {
  fontFamily: "Inter_400Regular",
  fontSize: 14,
  lineHeight: 20,
  color: "#ececec",
} as const;
function Stars({
  value,
  onChange,
  size = 19,
}: {
  value: number;
  onChange?: (value: number) => void;
  size?: number;
}) {
  return (
    <View
      accessibilityLabel={`${value} of 5`}
      style={{ flexDirection: "row", gap: 4 }}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable
          key={n}
          disabled={!onChange}
          accessibilityRole={onChange ? "button" : undefined}
          accessibilityLabel={`${n} of 5`}
          onPress={() => onChange?.(n)}
        >
          <Svg width={size} height={size} viewBox="0 0 24 24">
            <Path
              d="m12 3 2.8 5.7 6.3.9-4.6 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z"
              stroke={value >= n - 0.5 ? "#fbbf24" : "#d1d5db"}
              fill={
                value >= n ? "#fbbf24" : value >= n - 0.5 ? "#fde68a" : "none"
              }
              strokeWidth={2}
            />
          </Svg>
        </Pressable>
      ))}
    </View>
  );
}
export default function ProfileRatings({ vendorId }: { vendorId: number }) {
  const { user } = useAuth(),
    brand = useBrand(),
    qc = useQueryClient();
  const { data } = useGetVendorRatings(vendorId, {
    query: {
      enabled: !!vendorId,
      queryKey: getGetVendorRatingsQueryKey(vendorId),
    },
  });
  const upsert = useUpsertVendorRating(),
    remove = useDeleteVendorRating();
  const [editing, setEditing] = useState(false),
    [draftRating, setDraftRating] = useState(0),
    [draftReview, setDraftReview] = useState(""),
    [expanded, setExpanded] = useState(false);
  const mine = data?.myRating;
  const start = () => {
    setDraftRating(mine?.rating ?? 0);
    setDraftReview(mine?.review ?? "");
    setEditing(true);
  };
  const action = (label: string, press: () => void, disabled = false) => (
    <ProfileMiniCardButton
      inHeader
      borderColor={brand.primary}
      onPress={press}
      disabled={disabled}
    >
      {label}
    </ProfileMiniCardButton>
  );
  const refresh = () => {
    void qc.invalidateQueries({
      queryKey: getGetVendorRatingsQueryKey(vendorId),
    });
    setEditing(false);
  };
  const save = () => {
    if (draftRating < 1 || draftRating > 5) {
      Alert.alert("Pick a rating", "Please select 1 to 5 stars before saving.");
      return;
    }
    upsert.mutate(
      {
        vendorId,
        data: { rating: draftRating, review: draftReview.trim() || null },
      },
      {
        onSuccess: () => {
          refresh();
          Alert.alert("Rating saved");
        },
        onError: (err) =>
          Alert.alert(
            "Could not save rating",
            err instanceof Error ? err.message : undefined,
          ),
      },
    );
  };
  return (
    <View accessibilityLabel="Ratings and reviews" style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={text}>Ratings</Text>
        <Stars value={data?.average ?? 0} />
      </View>
      {user?.role === "partner" && !!user.partnerId && (
        <View style={{ gap: 12 }}>
          <Text style={text}>Your rating</Text>
          {editing ? (
            <>
              <View
                style={{ flexDirection: "row", gap: 8, alignItems: "center" }}
              >
                <Stars
                  value={draftRating}
                  onChange={setDraftRating}
                  size={28}
                />
                <Text style={text}>
                  {draftRating > 0 ? `${draftRating} of 5` : "Pick a rating"}
                </Text>
              </View>
              <TextInput
                value={draftReview}
                onChangeText={setDraftReview}
                multiline
                placeholder="Share your experience working with this vendor (optional)."
                placeholderTextColor="#b8bec6"
                style={[
                  text,
                  {
                    minHeight: 72,
                    borderWidth: 1,
                    borderColor: brand.primary,
                    padding: 8,
                  },
                ]}
              />
              <View style={{ flexDirection: "row", gap: 12 }}>
                {action(
                  upsert.isPending ? "Saving..." : "Save",
                  save,
                  upsert.isPending,
                )}
                {action("Cancel", () => setEditing(false))}
              </View>
            </>
          ) : (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 12,
              }}
            >
              {mine ? (
                <>
                  <Stars value={mine.rating} size={20} />
                  {mine.review && (
                    <Text numberOfLines={1} style={text}>
                      {'"'}
                      {mine.review}
                      {'"'}
                    </Text>
                  )}
                  {action("Edit", start)}
                  {action("Remove", () =>
                    Alert.alert("Remove your rating for this vendor?", "", [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Remove",
                        style: "destructive",
                        onPress: () =>
                          remove.mutate(
                            { vendorId },
                            {
                              onSuccess: () => {
                                refresh();
                                Alert.alert("Rating removed");
                              },
                            },
                          ),
                      },
                    ]),
                  )}
                </>
              ) : (
                <>
                  <Text style={text}>You haven't rated this vendor.</Text>
                  {action("Add Rating", start)}
                </>
              )}
            </View>
          )}
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={{
          height: 32,
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Text style={text}>{expanded ? "▾" : "▸"} Reviews</Text>
        <Text style={text}>{data?.count ?? 0}</Text>
      </Pressable>
      {expanded &&
        (data?.items?.length ? (
          data.items.map((row) => (
            <View
              key={row.id}
              style={{
                borderTopWidth: 1,
                borderTopColor: "#ffffff20",
                paddingTop: 12,
                gap: 6,
              }}
            >
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Stars value={row.rating} size={16} />
                <Text style={text}>{row.partnerName}</Text>
                <Text style={text}>· {row.userDisplayName}</Text>
                <Text style={[text, { fontSize: 12 }]}>
                  {new Date(row.updatedAt).toLocaleDateString()}
                </Text>
              </View>
              {!!row.review && <Text style={text}>{row.review}</Text>}
            </View>
          ))
        ) : (
          <Text style={text}>No reviews yet.</Text>
        ))}
    </View>
  );
}
