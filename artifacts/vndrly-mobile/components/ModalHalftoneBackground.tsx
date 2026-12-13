import React from "react";
import { Image } from "expo-image";
import { useColors } from "@/hooks/useColors";

/** Exact shared modal mask; keep the bundled SVG identical to the website asset. */
export default function ModalHalftoneBackground() {
  const {primary}=useColors();
  return <Image source={require("@/assets/images/shift-modal-halftone.svg")} contentFit="fill" tintColor={primary} cachePolicy="memory-disk" pointerEvents="none" accessible={false} style={{position:"absolute",top:0,left:0,right:0,height:350,maxHeight:"100%",opacity:0.13}}/>;
}
