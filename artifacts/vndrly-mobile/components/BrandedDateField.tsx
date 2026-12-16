import { ModalPressable as Pressable } from "@/components/ModalDraft";
import React, {useState} from 'react';
import {Platform, Text, View} from "react-native";
import DateTimePicker from '@react-native-community/datetimepicker';
import {Feather} from '@expo/vector-icons';
import {useColors} from '@/hooks/useColors';
import {useTranslation} from 'react-i18next';

export default function BrandedDateField({label,value,onChange,compact=false,compactHeight=36}: {label:string;value:string;onChange:(value:string)=>void;compact?:boolean;compactHeight?:number}) {
  const {primary} = useColors();
  const {t} = useTranslation();
  const [open,setOpen] = useState(false);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date();
  const style = {minWidth:0,maxWidth:'100%' as const,minHeight:compact?compactHeight:44,height:compact?compactHeight:undefined,borderWidth:1,borderColor:primary,borderRadius:9999,
    paddingVertical:compact?4:10,paddingHorizontal:12,backgroundColor:'#303034'};
  return <View style={{gap:6,minWidth:0,maxWidth:'100%'}}>
    <Text style={{color:'#fff',fontSize:compact?14:12,...(compact?{fontFamily:'Inter_400Regular',lineHeight:20}:{})}}>{label}</Text>
    {Platform.OS === 'web' ? React.createElement('input',{type:'date',value,'aria-label':label,
      onChange:(event:React.ChangeEvent<HTMLInputElement>)=>onChange(event.target.value),
      style:{boxSizing:'border-box',width:'100%',minWidth:0,maxWidth:'100%',minHeight:compact?compactHeight:44,height:compact?compactHeight:undefined,border:`1px solid ${primary}`,
        borderRadius:9999,padding:compact?'4px 12px':'10px 12px',background:'#303034',color:'#ececec',colorScheme:'dark',fontSize:compact?14:16,...(compact?{fontFamily:'Inter',lineHeight:'20px'}:{})}}) : <>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={()=>setOpen(!open)} style={{...style,flexDirection:'row',alignItems:'center',gap:8}}>
        <Text style={{flex:1,minWidth:0,color:'#ececec',...(compact?{fontFamily:'Inter_400Regular',fontSize:14,lineHeight:20}:{})}}>{value || 'MM/DD/YYYY'}</Text><Feather name="calendar" size={16} color={primary}/>
      </Pressable>
      {open && <DateTimePicker mode="date" value={date} themeVariant="dark" onChange={(_,selected)=>{
        setOpen(false);if(selected)onChange(`${selected.getFullYear()}-${String(selected.getMonth()+1).padStart(2,'0')}-${String(selected.getDate()).padStart(2,'0')}`);
      }}/>}
      {!!value && <Pressable accessibilityRole="button" accessibilityLabel={`${t('common.clear',{defaultValue:'Clear'})} ${label}`} onPress={()=>onChange('')} style={{alignSelf:'flex-end',minHeight:compact?32:44,justifyContent:'center'}}>
        <Text style={{color:primary}}>{t('common.clear',{defaultValue:'Clear'})}</Text>
      </Pressable>}
    </>}
  </View>;
}
