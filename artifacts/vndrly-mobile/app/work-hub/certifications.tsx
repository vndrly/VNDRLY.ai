import React from "react";
import { View } from "react-native";
import InPageHeader from "@/components/InPageHeader";
import { pageSideInset } from "@/lib/screen-insets";

export default function CertificationsPlaceholder() {
  return (
    <View style={{ flex: 1, padding: 16, paddingHorizontal: pageSideInset(16) }}>
      <InPageHeader title="Certifications" />
    </View>
  );
}
