import { ModalTextInput as TextInput } from "@/components/ModalDraft";
import SelectionPopup from "./SelectionPopup";
import { ModalPressable as Pressable } from "./ModalDraft";
import { Feather } from "@expo/vector-icons";
import React, { useState } from "react";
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
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (id: string) => void;
  disabled?: boolean;
  placeholder?:string;
}) {
  const colors = useColors(),
    [open, setOpen] = useState(false),
    [search, setSearch] = useState("");
  return (
    <View style={{ gap: 8, flexGrow: 1, minWidth: 200 }}>
      <Text style={{ color: colors.text, fontWeight: "700" }}>{label}</Text>
      <TogglePillButton
        accessibilityLabel={label}
        disabled={disabled}
        onPress={() => {
          setSearch("");
          setOpen(true);
        }}
      >
        {options.find((item) => item.id === value)?.label ?? placeholder} ▾
      </TogglePillButton>
      <SelectionPopup visible={open} label={label} onClose={() => setOpen(false)}>
            <TextInput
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
            />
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
                    <Text style={{color:item.id===value?colors.primary:colors.foreground}}>{item.label}</Text>
                  </Pressable>
                ))}
            </ScrollView>
      </SelectionPopup>
    </View>
  );
}
