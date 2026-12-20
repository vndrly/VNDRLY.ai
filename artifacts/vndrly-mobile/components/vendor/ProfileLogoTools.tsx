import type { GetVendorQueryResult } from "@workspace/api-client-react";
import React, { useState } from "react";
import { View, Text, Image, Alert } from "react-native";
import { File } from "expo-file-system";
import { useQueryClient } from "@tanstack/react-query";
import {
  useUpdateVendor,
  useGetVendor,
  getGetVendorQueryKey,
  getListVendorsQueryKey,
} from "@workspace/api-client-react";
import { getDocumentAsync } from "@/lib/native-document-picker";
import { apiFetch } from "@/lib/api";
import { useBrand } from "@/hooks/use-brand";
import { useProfileImageProcessing } from "./ProfileImageProcessing";
import AuthedImage from "@/components/AuthedImage";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
type Vendor = GetVendorQueryResult;
export default function ProfileLogoTools({ vendor }: { vendor: Vendor }) {
  const imageProcessing = useProfileImageProcessing();
  const brand = useBrand(),
    cache = useQueryClient(),
    update = useUpdateVendor(),
    [busy, setBusy] = useState("");
  const refresh = () => {
    void cache.invalidateQueries({ queryKey: getGetVendorQueryKey(vendor.id) });
    void cache.invalidateQueries({ queryKey: getListVendorsQueryKey() });
  };
  async function upload(field: "logoUrl" | "logoSquareUrl") {
    const picked = await getDocumentAsync({ type: "image/*", multiple: false });
    if (picked.canceled) return;
    let asset = picked.assets[0];
    if (!asset.mimeType?.startsWith("image/")) {
      Alert.alert("Please select an image file");
      return;
    }
    setBusy(field);
    try {
      const normalized = await imageProcessing.normalize(
        asset,
        field === "logoSquareUrl",
      );
      if (!normalized) return;
      asset = normalized;
      const file = new File(asset.uri),
        bytes = await file.bytes();
      const ticket = await apiFetch<{ uploadURL: string; objectPath: string }>(
        "/api/storage/uploads/request-url",
        {
          method: "POST",
          body: JSON.stringify({
            name: asset.name,
            size: bytes.length,
            contentType: asset.mimeType,
          }),
        },
      );
      const response = await fetch(ticket.uploadURL, {
        method: "PUT",
        headers: { "Content-Type": asset.mimeType! },
        body: bytes.buffer as ArrayBuffer,
      });
      if (!response.ok) throw Error("Upload failed");
      await apiFetch("/api/storage/uploads/finalize", {
        method: "POST",
        body: JSON.stringify({
          objectURL: ticket.uploadURL,
          visibility: "public",
        }),
      });
      await update.mutateAsync({
        id: vendor.id,
        data: { [field]: `/api/storage${ticket.objectPath}` },
      });
      refresh();
      Alert.alert(
        field === "logoUrl" ? "Logo uploaded" : "Square logo uploaded",
      );
    } catch (cause) {
      Alert.alert(
        field === "logoUrl"
          ? "Failed to upload logo"
          : "Failed to upload square logo",
        cause instanceof Error ? cause.message : undefined,
      );
    } finally {
      setBusy("");
    }
  }
  function remove(field: "logoUrl" | "logoSquareUrl") {
    Alert.alert(
      field === "logoUrl"
        ? "Remove the company logo?"
        : "Remove the square logo?",
      "",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () =>
            update.mutate(
              { id: vendor.id, data: { [field]: null } },
              {
                onSuccess: () => {
                  refresh();
                  Alert.alert(
                    field === "logoUrl"
                      ? "Logo removed"
                      : "Square logo removed",
                  );
                },
                onError: (cause) =>
                  Alert.alert(
                    "Failed to remove logo",
                    cause instanceof Error ? cause.message : undefined,
                  ),
              },
            ),
        },
      ],
    );
  }
  const text = {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    color: "#ececec",
  } as const;
  return (
    <View style={{ gap: 16 }}>
      {imageProcessing.element}
      {(["logoUrl", "logoSquareUrl"] as const).map((field) => (
        <View
          key={field}
          style={{ flexDirection: "row", alignItems: "flex-start", gap: 16 }}
        >
          <View
            style={{
              width: 80,
              height: 80,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: "#e5e7eb",
              backgroundColor: "white",
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            {vendor[field] && (
              <AuthedImage
                uri={vendor[field]!}
                accessibilityLabel={`${vendor.name}${field === "logoSquareUrl" ? " square" : ""} logo`}
                style={{ width: 78, height: 78 }}
                resizeMode="contain"
              />
            )}
          </View>
          <View style={{ flex: 1, gap: 8 }}>
            <Text style={text}>
              {field === "logoUrl" ? "Company Logo" : "Square Logo (1:1)"}
            </Text>
            <Text style={[text, { fontSize: 12, color: "#b8bec6" }]}>
              {field === "logoUrl"
                ? "PNG, JPG, SVG, or animated GIF. Used in your portal sidebar and on tickets."
                : "PNG, JPG, SVG, or GIF, max 512x512, ideally a 1:1 square image. . Shown at 64×64 in the navigation sidebar."}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <ProfileMiniCardButton
                inHeader
                borderColor={brand.primary}
                disabled={busy === field}
                onPress={() => void upload(field)}
              >
                {busy === field
                  ? "Uploading..."
                  : field === "logoUrl"
                    ? vendor[field]
                      ? "Replace Logo"
                      : "Upload Logo"
                    : vendor[field]
                      ? "Replace Square Logo"
                      : "Upload Square Logo"}
              </ProfileMiniCardButton>
              {vendor[field] && (
                <ProfileMiniCardButton
                  inHeader
                  borderColor={brand.primary}
                  onPress={() => remove(field)}
                >
                  Remove
                </ProfileMiniCardButton>
              )}
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}
