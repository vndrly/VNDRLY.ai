import React, { useEffect, useId, useRef, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { WebView } from 'react-native-webview';
import * as SecureStore from 'expo-secure-store';
import { GateRow, gateStyle, useGateCopy } from '../gate/GateChrome';
import StatusShield from '../StatusShield';
import { useColors } from '@/hooks/useColors';
import { useBrand } from '@/hooks/use-brand';

const names = ['Rivet', 'V', 'Beacon', 'Scout', 'Relay', 'Tally', 'Field Worker'];
const avatars: Record<string,string> = { Rivet:'814 128 288 313',V:'57 145 294 296',Beacon:'417 145 325 296',Scout:'1212 128 273 313',Relay:'196 545 277 359',Tally:'599 550 312 354','Field Worker':'1047 544 356 360' };
const badges: Record<string,[number,number,number]> = {Rivet:[946,289,63],V:[187,304,43],Beacon:[541,361,52],Scout:[1313,133,47],Relay:[347,791,48],Tally:[750,786,50],'Field Worker':[1244,794,48]};
function AvatarImage({name}:{name:string}) {
  const brand=useBrand(),id=useId().replace(/[^a-zA-Z0-9]/g,''),[x,y,size]=badges[name];
  const escape=(value:string)=>value.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
  const uri='https://vndrly.ai/next-steps-avatars.png';
  const filter=brand.isOrgBranded?`<defs><filter id="${id}" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB"><feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2 0 -2 0 -.22" result="accents"/><feFlood flood-color="${escape(brand.primary)}" result="brandColor"/><feBlend in="brandColor" in2="SourceGraphic" mode="color" result="tinted"/><feComposite in="tinted" in2="accents" operator="in"/><feComposite in2="SourceGraphic" operator="over"/></filter></defs>`:'';
  const xml=`<svg xmlns="http://www.w3.org/2000/svg" width="112" height="112" viewBox="${avatars[name]}">${filter}<image href="${escape(uri)}" width="1536" height="1024"${brand.isOrgBranded?` filter="url(#${id})"`:''}/>${brand.logoSquareUrl?`<image href="${escape(brand.logoSquareUrl)}" x="${x}" y="${y}" width="${size}" height="${size}"/>`:''}</svg>`;
  // Keep the source SVG color-blend filter; native SVG supports fewer blend modes.
  return Platform.OS==='web' ? <SvgXml width={112} height={112} accessibilityLabel={name} xml={xml}/> : <View pointerEvents="none" accessibilityLabel={name} style={{width:112,height:112}}><WebView originWhitelist={['*']} scrollEnabled={false} style={{width:112,height:112,backgroundColor:'transparent'}} source={{html:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:transparent;overflow:hidden}</style>${xml}`,baseUrl:'https://vndrly.ai/'}}/></View>;
}
export default function ProfileAvatar({ userId }: { userId?: number }) {
  const c = useGateCopy(), colors = useColors();
  const container=useRef<View>(null),[gridWidth,setGridWidth]=useState(0);
  const [selected,setSelected] = useState(''), [open,setOpen] = useState(false), [error,setError] = useState('');
  const key = `vndrly:next-steps-avatar:${userId}`;
  const nativeKey = `vndrly.next-steps-avatar.${userId}`;
  useEffect(()=>{
    let current=true;
    const read=Promise.resolve().then(()=>Platform.OS==='web'?localStorage.getItem(key):SecureStore.getItemAsync(nativeKey));
    void read.then(value=>{if(current)setSelected(value&&names.includes(value)?value:'');}).catch(()=>{if(current)setError(c('Could not load avatar.','No se pudo cargar el avatar.'));});
    return ()=>{current=false;};
  },[key]);
  async function choose(name:string) {
    try {
      if(Platform.OS==='web'){localStorage.setItem(key,name);window.dispatchEvent(new Event('vndrly:next-steps-avatar'));}else await SecureStore.setItemAsync(nativeKey,name);
      setSelected(name);setOpen(false);setError('');if(Platform.OS==='web')requestAnimationFrame(()=>{const node=container.current as unknown as HTMLElement;node?.querySelector<HTMLElement>('[role=button]')?.focus();});
    } catch {setError(c('Could not save avatar.','No se pudo guardar el avatar.'));}
  }
  return <View ref={container}>
    <GateRow label="VNDRLY Avatar" expanded={open} icon={open?'chevron-down':'chevron-right'} onPress={()=>setOpen(!open)}
      trailing={<View style={{flexDirection:'row',alignItems:'center',gap:12}}><Text style={gateStyle.muted}>{selected}</Text><StatusShield status={selected?'green':'grey'} label={c(selected?'Avatar selected':'Avatar not selected',selected?'Avatar seleccionado':'Avatar sin seleccionar')}/></View>}/>
    {open&&<View style={{gap:12}}>{!!error&&<Text accessibilityRole="alert" style={gateStyle.text}>{error}</Text>}<View accessibilityLabel="VNDRLY avatars" onLayout={event=>setGridWidth(event.nativeEvent.layout.width)} style={{flexDirection:'row',flexWrap:'wrap',gap:12}}>{names.map(name=><Pressable key={name} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{selected:(selected||'Rivet')===name}} onPress={()=>void choose(name)} style={{width:gridWidth?Math.max(0,(gridWidth-12*(Math.min(7,Math.max(1,Math.floor((gridWidth+12)/132)))-1))/Math.min(7,Math.max(1,Math.floor((gridWidth+12)/132)))):120,alignItems:'center',gap:8,borderRadius:12,borderWidth:1,borderColor:(selected||'Rivet')===name?colors.primary:'transparent',padding:12}}><AvatarImage name={name}/><Text style={gateStyle.text}>{name}</Text></Pressable>)}</View></View>}
  </View>;
}
