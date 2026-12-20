import React from "react";
import { useLocalSearchParams } from "expo-router";
import GateWebPage from "@/components/GateWebPage";
import { vendorLinkedPage } from "@/lib/vendor-linked-page";

/** Open the original linked page through the existing authenticated web host. */
export default function VendorLinkedPage() {
  const { href } = useLocalSearchParams<{ href?: string }>();
  const path = vendorLinkedPage(href);
  return <GateWebPage path={path ?? "/"} />;
}
