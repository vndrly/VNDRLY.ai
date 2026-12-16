import WorkHubIcon,{type WorkHubIconName} from './WorkHubIcon';
import React from 'react';
import {Text,View,type StyleProp,type ViewStyle} from 'react-native';
import {useBrand} from '@/hooks/use-brand';
import AuthedImage from '../AuthedImage';
export default function AppModalHeaderNative({title,description,compact=false,controls,style,icon}:{title:string;description?:string;icon?:WorkHubIconName;compact?:boolean;controls?:React.ReactNode;style?:StyleProp<ViewStyle>}){
 const brand=useBrand(),size=compact?40:48;
 return <View testID="app-modal-header" style={[{minHeight:compact?64:86,paddingHorizontal:12,paddingVertical:compact?8:12,flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:12,borderBottomWidth:1,borderBottomColor:'#454548'},style]}><View style={{width:size,height:size,alignItems:'center',justifyContent:'center',borderRadius:6,overflow:'hidden'}}>{brand.logoSquareUrl||brand.logoUrl?<AuthedImage uri={brand.logoSquareUrl||brand.logoUrl} accessibilityLabel={brand.name??'Company logo'} resizeMode="contain" style={{width:size,height:size}}/>:<Text style={{color:'#fff',fontFamily:'Inter_700Bold',fontSize:14}}>{brand.name??'VNDRLY'}</Text>}</View><View style={{flex:1,minWidth:0}}><View style={{flexDirection:'row',alignItems:'center',gap:8}}>{icon&&<WorkHubIcon name={icon} size={20} color="#ececec"/>}<Text accessibilityRole="header" style={{color:'#ececec',fontFamily:'Inter_700Bold',fontWeight:'700',fontSize:17,lineHeight:22,flexShrink:1}}>{title}</Text></View>{description&&<Text style={{color:'#b3b3b3',fontFamily:'Inter_400Regular',fontSize:12,lineHeight:18,marginTop:8}}>{description}</Text>}</View>{controls&&<View testID="app-modal-header-controls" style={{marginLeft:'auto',flexDirection:'row',alignItems:'center',gap:4}}>{controls}</View>}</View>;
}
