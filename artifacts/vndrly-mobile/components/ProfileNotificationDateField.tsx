import React,{useState} from 'react';
import {Platform,Text,View} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import {ModalPressable as Pressable} from './ModalDraft';
import {useBrand} from '@/hooks/use-brand';
export default function ProfileNotificationDateField({label,mode,value,disabled,onChange}:{label:string;mode:'date'|'time';value:string;disabled:boolean;onChange:(value:string)=>void}){
 const {primary}=useBrand(),[open,setOpen]=useState(false);
 const date=mode==='date'&&value?new Date(value+'T12:00:00'):new Date();
 if(mode==='time'&&/^\d{2}:\d{2}$/.test(value)){const [h,m]=value.split(':').map(Number);date.setHours(h,m,0,0);}
 return <View style={{gap:6,minWidth:0}}><Text style={{fontFamily:'Inter_400Regular',fontSize:13,lineHeight:18,color:'#ececec'}}>{label}</Text>{Platform.OS==='web'?React.createElement('input',{type:mode,value,disabled,'aria-label':label,onChange:(event:React.ChangeEvent<HTMLInputElement>)=>onChange(event.target.value),style:{boxSizing:'border-box',width:'100%',minWidth:0,height:36,padding:'4px 12px',color:'#ececec',colorScheme:'dark',background:'#303034',border:'1px solid '+primary,borderRadius:9999,fontFamily:'Inter',fontSize:14}}):<><Pressable disabled={disabled} accessibilityRole="button" accessibilityLabel={label} onPress={()=>setOpen(true)} style={{height:36,borderWidth:1,borderColor:primary,borderRadius:9999,paddingHorizontal:12,justifyContent:'center',backgroundColor:'#303034',opacity:disabled?0.5:1}}><Text style={{fontFamily:'Inter_400Regular',fontSize:14,color:'#ececec'}}>{value||(mode==='date'?'mm/dd/yyyy':'--:-- --')}</Text></Pressable>{open&&<DateTimePicker mode={mode} value={Number.isFinite(date.getTime())?date:new Date()} themeVariant="dark" onChange={(_,selected)=>{setOpen(false);if(selected)onChange(mode==='date'?selected.getFullYear()+'-'+String(selected.getMonth()+1).padStart(2,'0')+'-'+String(selected.getDate()).padStart(2,'0'):String(selected.getHours()).padStart(2,'0')+':'+String(selected.getMinutes()).padStart(2,'0'));}}/>}</>}</View>;
}
