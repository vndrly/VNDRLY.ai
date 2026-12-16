import React from 'react';
import {ScrollView,Text,View,useWindowDimensions} from 'react-native';
import {Feather} from '@expo/vector-icons';
import {SvgXml} from 'react-native-svg';
import halftone from '@/assets/images/shift-modal-halftone.json';
import {ModalPressable as Pressable} from './ModalDraft';
import DismissibleModal from './DismissibleModal';
import AuthedImage from './AuthedImage';
import {useBrand} from '@/hooks/use-brand';
/** React Native conversion of the web employee dialog's header, body and footer. */
export default function EmployeeDialogContent({visible,title,onClose,busy=false,children,footer,draftValue,bodyGap=16,showIcon=true,description,maxWidth=600}:{visible:boolean;title:string;onClose:()=>void;busy?:boolean;children:React.ReactNode;footer?:React.ReactNode;draftValue?:unknown;bodyGap?:number;showIcon?:boolean;description?:string;maxWidth?:number}){
 const brand=useBrand(),{height}=useWindowDimensions();
 return <DismissibleModal transparentSurface visible={visible} transparent onRequestClose={onClose} dismissDisabled={busy} draftValue={draftValue} contentHasCloseControl><View style={{flex:1,justifyContent:'center',padding:12,backgroundColor:'#000b'}}><View style={{width:'100%',maxWidth,alignSelf:'center',maxHeight:height-24,borderWidth:2,borderColor:brand.primary,borderRadius:12,overflow:'hidden',backgroundColor:'#242426'}}>
 <SvgXml pointerEvents="none" xml={halftone.replace('fill="white"',`fill="${brand.primary}"`)} width="100%" height={350} style={{position:'absolute',top:0,left:0,opacity:.13}}/>
 <View style={{minHeight:65,paddingVertical:10,paddingHorizontal:16,flexDirection:'row',alignItems:'center',gap:10,borderBottomWidth:1,borderBottomColor:'#ffffff26'}}>
 <View style={{width:44,height:44,justifyContent:'center',alignItems:'center'}}>{brand.logoSquareUrl||brand.logoUrl?<AuthedImage uri={brand.logoSquareUrl||brand.logoUrl} resizeMode="contain" style={{width:44,height:44}} accessibilityLabel={brand.name?`${brand.name} logo`:'Company logo'}/>:<Text style={{color:'#fff',fontFamily:'Inter_700Bold',fontSize:14}}>{brand.name??'VNDRLY'}</Text>}</View>
 {showIcon&&<Feather name="user" size={20} color={brand.primary}/>}<View style={{flex:1,minWidth:0}}><Text accessibilityRole="header" style={{color:'#ececec',fontFamily:'Inter_700Bold',fontWeight:'700',fontSize:17,lineHeight:22}}>{title}</Text>{description&&<Text style={{marginTop:4,color:"#b3b3b3",fontFamily:"Inter_400Regular",fontSize:12,lineHeight:16.8}}>{description}</Text>}</View>
 <Pressable accessibilityRole="button" accessibilityLabel="Close" disabled={busy} onPress={onClose} style={{width:44,height:44,justifyContent:'center',alignItems:'center'}}><Feather name="x" size={16} color="#d1d5db"/></Pressable>
 </View><ScrollView keyboardShouldPersistTaps="handled" style={{minHeight:0}} contentContainerStyle={{padding:16,gap:bodyGap}}>{children}</ScrollView>
 <View style={{paddingVertical:8,paddingHorizontal:16,borderTopWidth:1,borderTopColor:'#ffffff26',flexDirection:'row',justifyContent:'flex-end',gap:8}}>{footer}</View>
 </View></View></DismissibleModal>;
}
