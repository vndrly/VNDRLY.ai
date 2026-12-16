import React,{useEffect,useState} from 'react';
import {Pressable,Text,View,useWindowDimensions} from 'react-native';
import {Feather} from '@expo/vector-icons';
import ProfileMiniCardButton from '../ProfileMiniCardButton';
import {useColors} from '@/hooks/useColors';
import {useGateCopy} from '../gate/GateChrome';

export type ProfileSetupStep={id:string;label:string;complete:boolean;optional?:boolean;optionalActionLabel?:string};
export default function ProfileSetupSummary({steps,loading,onOpen,onKeepOff}:{steps:ProfileSetupStep[];loading:boolean;onOpen:(id:string)=>void;onKeepOff:(id:string)=>void}){
 const c=useGateCopy(),colors=useColors(),{width}=useWindowDimensions();
 const count=steps.filter(step=>step.complete).length,next=steps.find(step=>!step.complete),allComplete=!loading&&steps.length>0&&count===steps.length;
 const [expanded,setExpanded]=useState(false),[innerWidth,setInnerWidth]=useState(0);
 useEffect(()=>{if(allComplete)setExpanded(false);},[allComplete]);
 const text={color:'#ececec',fontFamily:'Inter_400Regular',fontSize:14,lineHeight:20} as const;
 return <View testID="profile-setup-summary" style={{borderRadius:12,borderWidth:1,borderColor:colors.primary,backgroundColor:'#ffffff05',padding:16,gap:12}}>
  <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:12}}><View><Text accessibilityRole="header" style={[text,{fontFamily:'Inter_700Bold',fontWeight:'700'}]}>{c('Profile setup','Configuración del perfil')}</Text><Text accessibilityLiveRegion="polite" style={[text,{color:'#b3b3b3'}]}>{loading?'':c(`${count} of ${steps.length} complete`,`${count} de ${steps.length} completados`)}</Text></View><ProfileMiniCardButton borderColor={colors.primary} disabled={loading} accessibilityState={allComplete?{expanded}:undefined} onPress={()=>allComplete?setExpanded(value=>!value):onOpen(next?.id??'language')}>{next?c('Continue setup','Continuar configuración'):c('Review setup','Revisar configuración')}</ProfileMiniCardButton></View>
  {!loading&&(!allComplete||expanded)&&<View style={{gap:12}}><View accessibilityRole="progressbar" accessibilityLabel={c('Profile setup progress','Progreso de configuración')} accessibilityValue={{min:0,max:steps.length,now:count}} style={{height:8,width:'100%',backgroundColor:'#ffffff20',borderRadius:4,overflow:'hidden'}}><View style={{height:8,width:`${steps.length?count/steps.length*100:0}%`,backgroundColor:colors.primary}}/></View>
   <View onLayout={event=>setInnerWidth(event.nativeEvent.layout.width)} style={{flexDirection:'row',flexWrap:'wrap',columnGap:24,rowGap:8}}>{steps.map(step=><View key={step.id} style={{width:width>=640&&innerWidth?Math.max(0,(innerWidth-24)/2):'100%',flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}><Pressable accessibilityRole="button" onPress={()=>onOpen(step.id)} style={{minHeight:32,flexShrink:1,flexDirection:'row',alignItems:'center',gap:8}}><Feather name={step.complete?'check-circle':'circle'} size={16} color={step.complete?'#34d399':'#fbbf24'}/><Text style={text}>{step.label}</Text></Pressable>{step.complete?<Text style={{color:'#34d399',fontFamily:'Inter_400Regular',fontSize:12}}>{c('Complete','Completo')}</Text>:step.optional?<Pressable accessibilityRole="button" onPress={()=>onKeepOff(step.id)}><Text style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:12,textDecorationLine:'underline'}}>{step.optionalActionLabel??c('Keep off','Mantener desactivado')}</Text></Pressable>:<Text style={{color:'#fbbf24',fontFamily:'Inter_400Regular',fontSize:12}}>{c('Needs review','Revisar')}</Text>}</View>)}</View>
   <Text style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:12,lineHeight:16}}>{c('An optional setting can stay off and still count as a completed choice.','Una opción puede permanecer desactivada y contar como una elección completada.')}</Text>
  </View>}
 </View>;
}
