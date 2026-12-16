import { ModalTextInput as TextInput, ModalPressable as Pressable } from "@/components/ModalDraft";
import React from "react";
import {
  Text,
  View,
  type TextProps,
  type TextInputProps,
} from "react-native";
import { useColors } from "@/hooks/useColors";
import { Feather } from '@expo/vector-icons';
export function OnboardingText({ style, ...props }: TextProps) {
  const colors = useColors();
  return <Text {...props} style={[{ color: colors.text }, style]} />;
}
export function OnboardingInput({ style, ...props }: TextInputProps) {
  const colors = useColors();
  return (
    <TextInput
      placeholderTextColor={colors.mutedForeground}
      {...props}
      style={[
        {
          color: colors.text,
          backgroundColor: colors.card,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: 8,
          padding: 10,
          minHeight: 44,
          minWidth: 0,
          maxWidth: "100%",
        },
        style,
      ]}
    />
  );
}

export function BrandedOnboardingField({ label, compact=false, compactHeight=36, ...props }: TextInputProps & { label: string; compact?:boolean;compactHeight?:number }) {
  const { primary } = useColors();
  return (
    <View style={{ gap: 6, minWidth: 0, maxWidth: "100%" }}>
      <Text style={{ color: "#fff", fontSize: compact?14:12, ...(compact?{fontFamily:'Inter_400Regular',lineHeight:20}:{}) }}>{label}</Text>
      <OnboardingInput
        {...props}
        accessibilityLabel={label}
        style={{ backgroundColor: "#303034", borderColor: primary, borderRadius: 9999, paddingHorizontal: 12, ...(compact?{height:compactHeight,minHeight:compactHeight,paddingVertical:4,fontFamily:'Inter_400Regular',fontSize:14,lineHeight:20}:{}) }}
      />
    </View>
  );
}

export function BrandedOnboardingSelect({label, value, onPress, testID, expanded,compact=false,compactHeight=36}: {
  label: string; value: string; onPress: () => void; testID?: string; expanded?: boolean;compact?:boolean;compactHeight?:number;
}) {
  const {primary} = useColors();
  return <View style={{gap:6,minWidth:0,maxWidth:'100%'}}>
    <Text style={{color:'#fff',fontSize:compact?14:12,...(compact?{fontFamily:'Inter_400Regular',lineHeight:20}:{})}}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} accessibilityState={{expanded}}
      onPress={onPress} testID={testID} style={{minWidth:0,maxWidth:'100%',minHeight:compact?compactHeight:44,borderWidth:1,borderColor:primary,
        borderRadius:9999,backgroundColor:'#303034',paddingVertical:compact?4:10,paddingHorizontal:12,flexDirection:'row',alignItems:'center',gap:8}}>
      <Text numberOfLines={2} style={{flex:1,minWidth:0,color:'#ececec',fontSize:14,lineHeight:20}}>{value}</Text>
      <Feather name="chevron-down" size={16} color={primary}/>
    </Pressable>
  </View>;
}
