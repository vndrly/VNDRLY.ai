import {useBrand} from '@/hooks/use-brand';
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import SelectionPopup, { type SelectionAnchor } from "@/components/SelectionPopup";
import WorkHubIcon from "@/components/work-hub/WorkHubIcon";
import React, { useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { PLATE_STATE_PICKER_VISUALS } from "@/components/PlateStatePicker";
import { useColors } from "@/hooks/useColors";

export interface StaffingSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  group?:string;
}

/** The website's branded select on the Gate form, as a native dropdown. */
export default function StaffingSelect({
  testID,
  label,
  value,
  options,
  onChange,
  disabled = false,
  fontSize = 14,
  placeholder,
}: {
  testID?: string;
  label: string;
  value: string;
  options: StaffingSelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  fontSize?: number;
  placeholder?:string;
}) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<SelectionAnchor | null>(null);
  const triggerRef = useRef<View>(null);
  const selected = options.find((option) => option.value === value);
  return (
    <View>
      <Pressable
        ref={triggerRef}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => triggerRef.current?.measureInWindow((x, y, width, height) => {
          setAnchor({ x, y, width, height }); setOpen(true);
        })}
        testID={testID}
        style={[
          styles.trigger,
          {
            backgroundColor: PLATE_STATE_PICKER_VISUALS.surface,
            borderColor: colors.primary,
            opacity: disabled ? 0.55 : 1,
          },
        ]}
      >
        <Text numberOfLines={1} style={[styles.triggerText, { color: colors.foreground, fontSize }]}>
          {selected?.label ?? placeholder ?? options[0]?.label ?? ""}
        </Text>
        <WorkHubIcon name="chevron-down" size={16} color={colors.primary} />
      </Pressable>
      {open ? (
        <SelectionPopup visible label={label} anchor={anchor} onClose={() => setOpen(false)}>
              <ScrollView keyboardShouldPersistTaps="handled">
                {options.map((option,index) => {
                  const chosen = option.value === value;
                  return (
                    <View key={option.value}>{option.group&&option.group!==options[index-1]?.group&&<Text accessibilityRole="header" style={{paddingHorizontal:10,paddingVertical:6,color:colors.foreground,fontFamily:'Inter_700Bold',fontSize:12}}>{option.group}</Text>}<Pressable
                      testID={testID?`${testID}-option-${option.value}`:undefined}
                      accessibilityRole="button"
                      accessibilityState={{ selected: chosen, disabled: option.disabled }}
                      disabled={option.disabled}
                      onPress={() => {
                        onChange(option.value);
                        setOpen(false);
                      }}
                      style={[
                        styles.option,
                        {
                          backgroundColor: PLATE_STATE_PICKER_VISUALS.surface,
                          borderColor: colors.primary,
                          opacity: option.disabled ? 0.55 : 1,
                        },
                      ]}
                    >
                      <WorkHubIcon name="check" size={14} color={chosen ? colors.primary : "transparent"} />
                      <Text style={[styles.optionText, { color: colors.foreground }]}>
                        {option.label}
                      </Text>
                    </Pressable></View>
                  );
                })}
              </ScrollView>
        </SelectionPopup>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  trigger: {
    alignItems: "center",
    borderRadius: PLATE_STATE_PICKER_VISUALS.pillRadius,
    borderWidth: PLATE_STATE_PICKER_VISUALS.borderWidth,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: PLATE_STATE_PICKER_VISUALS.compactHeight,
    paddingHorizontal: 12,
    gap: 8,
  },
  triggerText: { flex: 1, fontFamily: "Inter_400Regular", fontSize: 14 },
  option: { minHeight: 32, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10 },
  optionText: { fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 20 },
});

export function StaffingCategoryInput({label,value,options,onChange}:{label:string;value:string;options:string[];onChange:(value:string)=>void}){
 const brand=useBrand(),ref=useRef<TextInput>(null),[anchor,setAnchor]=useState<SelectionAnchor|null>(null);
 const choices=options.filter(option=>option.toLocaleLowerCase().includes(value.toLocaleLowerCase()));
 const measure=()=>ref.current?.measureInWindow((x,y,width,height)=>setAnchor({x,y,width,height}));
 return <View style={{gap:4}}><Text style={{fontFamily:'Inter_400Regular',fontSize:12,color:'#ececec'}}>{label}</Text><TextInput ref={ref} accessibilityLabel={label} value={value} maxLength={80} onFocus={measure} onChangeText={next=>{onChange(next);measure();}} style={{minHeight:40,borderWidth:1,borderColor:brand.primary,borderRadius:8,backgroundColor:'#303034',paddingHorizontal:12,paddingVertical:9,fontFamily:'Inter_400Regular',fontSize:14,color:'#ececec'}}/>{anchor&&!!choices.length&&<SelectionPopup visible label={label} anchor={anchor} onClose={()=>setAnchor(null)}><ScrollView keyboardShouldPersistTaps="handled">{choices.map(option=><Pressable key={option} accessibilityRole="button" onPress={()=>{onChange(option);setAnchor(null);}} style={{minHeight:32,paddingHorizontal:10,justifyContent:'center'}}><Text style={{fontFamily:'Inter_400Regular',fontSize:14,lineHeight:20,color:'#ececec'}}>{option}</Text></Pressable>)}</ScrollView></SelectionPopup>}</View>;
}
