import React from 'react';
import {Text,View} from 'react-native';
import {useColors} from '@/hooks/useColors';
import WorkHubIcon,{type WorkHubIconName} from './WorkHubIcon';
export default function CommsUnreadIconNative({name,count=0,label,compact=false}:{name:WorkHubIconName;count?:number;label:string;compact?:boolean}){
 const {primary}=useColors();
 return <View style={{position:'relative',flexDirection:'row',alignItems:'center',width:compact?undefined:38,height:24,flexShrink:0}}><WorkHubIcon name={name} size={20} color={primary}/>{count>0&&<View accessibilityLabel={count+' unread '+label} style={{position:compact?'relative':'absolute',top:compact?-6:-5,...compact?{marginLeft:-10}:{left:10},height:18,minWidth:22,paddingHorizontal:4,borderRadius:999,backgroundColor:'#dc2626',alignItems:'center',justifyContent:'center'}}><Text style={{color:'#fff',fontFamily:'Inter_700Bold',fontSize:10,lineHeight:10}}>{count>99?'99+':count}</Text></View>}</View>;
}
