import React,{useState} from 'react';
import {Platform,Text,View} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import {ModalPressable as Pressable} from '../ModalDraft';
import {useColors} from '@/hooks/useColors';
export function localDateTime(value:Date){return `${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,'0')}-${String(value.getDate()).padStart(2,'0')}T${String(value.getHours()).padStart(2,'0')}:${String(value.getMinutes()).padStart(2,'0')}`;}
export default function LocalDateTimeField({label,value,onChange,disabled=false,hideLabel=false}:{label:string;value:string;onChange:(value:string)=>void;disabled?:boolean;hideLabel?:boolean}){
 const {primary}=useColors(),[open,setOpen]=useState<'date'|'time'|null>(null),[picked,setPicked]=useState<Date>();
 const parsed=new Date(value),date=Number.isFinite(parsed.getTime())?parsed:new Date();
 const style={minHeight:42,borderWidth:1,borderColor:primary,borderRadius:9,backgroundColor:'#303236',paddingHorizontal:12,paddingVertical:9,justifyContent:'center' as const,opacity:disabled?0.5:1};
 return <View style={{minWidth:0,gap:6}}>{!hideLabel&&<Text style={{color:'#ececec',fontFamily:'Inter_600SemiBold',fontSize:13}}>{label}</Text>}{Platform.OS==='web'?React.createElement('input',{type:'datetime-local',value,disabled,'aria-label':label,onChange:(event:React.ChangeEvent<HTMLInputElement>)=>onChange(event.target.value),style:{boxSizing:'border-box',width:'100%',minWidth:0,minHeight:42,border:`1px solid ${primary}`,borderRadius:9,background:'#303236',color:'#ececec',colorScheme:'dark',padding:'9px 12px',fontFamily:'Inter',fontSize:13}}):<><Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={()=>{setPicked(undefined);setOpen('date');}} style={style}><Text style={{color:'#ececec',fontFamily:'Inter_400Regular',fontSize:13}}>{value?date.toLocaleString():'mm/dd/yyyy --:--'}</Text></Pressable>{open&&<DateTimePicker value={picked??date} mode={Platform.OS==='ios'?'datetime':open} themeVariant="dark" onChange={(event,selected)=>{if(event.type==='dismissed'||!selected){setOpen(null);return;}if(Platform.OS!=='ios'&&open==='date'){setPicked(selected);setOpen('time');return;}setOpen(null);onChange(localDateTime(selected));}}/>}</>}</View>;
}
