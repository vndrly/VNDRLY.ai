import React from "react";
import { useLocalSearchParams } from "expo-router";
import TrackingDetailsPage from "@/components/admin/TrackingDetailsPage";

export default function TrackingDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ticketId = Number(Array.isArray(id) ? id[0] : id);
  return <TrackingDetailsPage ticketId={Number.isSafeInteger(ticketId) ? ticketId : 0} />;
}
