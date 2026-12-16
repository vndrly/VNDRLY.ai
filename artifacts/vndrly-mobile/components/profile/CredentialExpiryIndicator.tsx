import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { credentialExpiryStatus } from "../../../vndrly/src/lib/credential-expiry";
import StatusShield from "../StatusShield";

export default function CredentialExpiryIndicator({expires,noExpiration=false}:{expires?:string|null;noExpiration?:boolean}) {
  const {i18n}=useTranslation(),es=i18n.language.startsWith("es");
  const date=expires?.slice(0,10),status=credentialExpiryStatus(expires,noExpiration);
  const label=date?`${es?"Vence":"Expires"} ${date}`:noExpiration?(es?"Sin vencimiento":"No expiration"):(es?"Sin fecha de vencimiento":"No expiration recorded");
  return <View style={{flexDirection:"row",alignItems:"center",gap:8}}><Text style={{color:"#b3b3b3",fontFamily:"Inter_400Regular",fontSize:12,lineHeight:18}}>{date||(noExpiration?(es?"Sin vencimiento":"No expiration"):"")}</Text><StatusShield status={status} label={label}/></View>;
}
