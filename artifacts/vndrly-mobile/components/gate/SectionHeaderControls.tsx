import React from 'react';
import {Text,View,type StyleProp,type TextStyle} from 'react-native';
import {Feather} from '@expo/vector-icons';
import {ModalPressable as Pressable} from '@/components/ModalDraft';
import GateSelectField from '@/components/GateSelectField';
import type {AppNavigationItem} from '@/lib/app-navigation';

export function SectionDropdown({label,items,activeKey,onSelect,compact=false}:{label:string;items:AppNavigationItem[];activeKey:string;onSelect:(item:AppNavigationItem)=>void;compact?:boolean}) {
  return <View style={{width:compact?140:156,maxWidth:'100%'}}>
    <GateSelectField testID="section-dropdown" label={label} value={activeKey}
      options={items.map(item=>({value:item.key,label:item.label}))}
      onChange={key=>{const item=items.find(item=>item.key===key);if(item)onSelect(item);}}/>
  </View>;
}

export default function SectionHeaderControls({title,menuLabel,onOpenMenu,actions,textStyle}:{
  title:string;menuLabel:string;onOpenMenu:()=>void;actions:React.ReactNode;textStyle?:StyleProp<TextStyle>;
}) {
  return <>
    <Pressable testID="section-switcher" accessibilityRole="button" accessibilityLabel={menuLabel} onPress={onOpenMenu}
        style={{minHeight:44,flexDirection:'row',alignItems:'center',gap:9,flexShrink:1}}>
        <Feather name="menu" size={22} color="#ececec"/>
        <Text numberOfLines={1} style={[textStyle,{flexShrink:1}]}>{title}</Text>
      </Pressable>
    <View testID="section-header-right" style={{flexDirection:'row',alignItems:'center'}}>
      {actions}
    </View>
  </>;
}
