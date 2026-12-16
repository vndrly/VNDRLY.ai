import { ModalTextInput as TextInput } from "@/components/ModalDraft";
import SelectionPopup, { type SelectionAnchor } from "./SelectionPopup";
import { ModalPressable as Pressable } from "./ModalDraft";
import { Feather } from "@expo/vector-icons";
import React, { useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import TogglePillButton from "./TogglePillButton";
import { useColors } from "@/hooks/useColors";
export default function FleetChoiceField({
  label,
  value,
  options,
  onChange,
  disabled = false,
  placeholder = "Choose",
  compact=false,
  compactHeight=40,
  compactFontSize,
  labelLineHeight,
  compactRadius=8,
  labelGap,
  accessibilityLabel,
  compactBackgroundColor='#303236',
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (id: string) => void;
  disabled?: boolean;
  placeholder?:string;
  compact?:boolean;
  compactHeight?:number;
  compactFontSize?:number;
  labelLineHeight?:number;
  compactRadius?:number;
  labelGap?:number;
  accessibilityLabel?:string;
  compactBackgroundColor?:string;
}) {
  const colors = useColors(),
    [open, setOpen] = useState(false),
    [search, setSearch] = useState("");
  const [anchor, setAnchor] = useState<SelectionAnchor | null>(null);
  const triggerRef = useRef<View>(null);
  return (
    <View style={{ gap:labelGap??(compact?(compactHeight===36?4:6):8), flexGrow: 1, minWidth:compact?0:200 }}>
      <Text style={{ color: colors.text, fontWeight:compact?'400':"700",...(compact?{fontFamily:'Inter_400Regular',fontSize:compactHeight===36?12:13,lineHeight:labelLineHeight??(compactHeight===36?18:19)}:{}) }}>{label}</Text>
      {compact?<Pressable ref={triggerRef} accessibilityRole="button" accessibilityLabel={accessibilityLabel??label} disabled={disabled} onPress={()=>triggerRef.current?.measureInWindow((x,y,width,height)=>{setAnchor({x,y,width,height});setOpen(true);})} style={{minHeight:compactHeight,paddingVertical:compactFontSize?8:(compactHeight===36?8:9),paddingHorizontal:12,borderWidth:1,borderColor:colors.primary,borderRadius:compactRadius,backgroundColor:compactBackgroundColor,flexDirection:'row',alignItems:'center',gap:8}}><Text style={{flex:1,color:'#ececec',fontFamily:'Inter_400Regular',fontSize:compactFontSize??(compactHeight===36?12:13),lineHeight:compactFontSize?compactFontSize*1.45:(compactHeight===36?18:19)}}>{options.find(item=>item.id===value)?.label??placeholder}</Text><Feather name="chevron-down" size={16} color={colors.primary}/></Pressable>:<TogglePillButton
        accessibilityLabel={accessibilityLabel??label}
        disabled={disabled}
        onPress={() => {
          setSearch("");
          setOpen(true);
        }}
      >
        {options.find((item) => item.id === value)?.label ?? placeholder} ▾
      </TogglePillButton>}
      <SelectionPopup visible={open} label={label} anchor={compact?anchor:undefined} onClose={() => setOpen(false)}>
            {!compact&&<TextInput
              accessibilityLabel={`Search ${label}`}
              placeholder="Search"
              value={search}
              onChangeText={setSearch}
              style={{
                color: colors.text,
                borderWidth: 2,
                borderColor: colors.primary,
                borderRadius: 8,
                padding: 12,
              }}
            />}
            <ScrollView keyboardShouldPersistTaps="handled">
              {options
                .filter((item) =>
                  item.label.toLowerCase().includes(search.toLowerCase()),
                )
                .map((item) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{selected:item.id===value}}
                    style={{minHeight:32,flexDirection:"row",alignItems:"center",gap:8,paddingHorizontal:10}}
                    key={item.id}
                    accessibilityLabel={item.label}
                    onPress={() => {
                      onChange(item.id);
                      setOpen(false);
                    }}
                  >
                    <Feather name="check" size={14} color={item.id===value?colors.primary:"transparent"}/>
                    <Text style={{color:item.id===value?colors.primary:colors.foreground,...(compact?{fontFamily:'Inter_400Regular',fontWeight:'400',fontSize:12}:{})}}>{item.label}</Text>
                  </Pressable>
                ))}
            </ScrollView>
      </SelectionPopup>
    </View>
  );
}
