import {useProductAskVControls} from "@/lib/use-product-askv-controls";
import React,{useState} from 'react';
import {Platform,Text,View} from 'react-native';
import {useQueries,useQuery} from '@tanstack/react-query';
import {Feather} from '@expo/vector-icons';
import {WebView} from 'react-native-webview';
import {useAuth} from '@/hooks/use-auth';
import {useColors} from '@/hooks/useColors';
import {apiFetch} from '@/lib/api';
import {useGateSelectorOptions} from '@/lib/gate-directory';
import GateSelectField from '@/components/GateSelectField';
import VendorEditFlyoutNative from '@/components/VendorEditFlyoutNative';
import Button from './WorkHubMiniCardButton';
import {useWorkHubFullscreen} from './WorkHubFullscreen';
import {siteComDemoCameras} from '../../../vndrly/src/lib/sitecom-demo-camera-sources';

type Camera={id:string;name:string;siteId:number|null;siteName:string;online:boolean;demoId?:string};
type Registry={gateways:{status:string;devices:{status:string;channels:{id:string;name:string;enabled:boolean;status:string}[]}[]}[]};
const text={color:'#ececec',fontFamily:'Inter_400Regular',fontSize:12} as const;
function CameraVideo({camera,muted=true}:{camera:Camera|undefined;muted?:boolean}){
 const {user}=useAuth();
 const playback=useQuery({queryKey:['native-site-awareness-playback',user?.id,user?.activeMembershipId,camera?.id],enabled:!!user&&!!camera?.online&&!camera.demoId,retry:false,staleTime:60000,refetchInterval:90000,queryFn:()=>apiFetch<{url:string}>(`/api/camera-channels/${encodeURIComponent(camera!.id)}/playback`,{method:'POST',body:JSON.stringify({protocol:'hls'})})});
 if(!camera)return <Text style={text}>No camera selected</Text>;
 if(!camera.online)return <Text style={text}>Camera offline</Text>;
 if(playback.isError)return <Text accessibilityRole="alert" style={text}>Camera playback is unavailable.</Text>;
 const uri=camera.demoId?`https://www.youtube.com/embed/${camera.demoId}?autoplay=1&mute=${muted?1:0}&playsinline=1&rel=0`:playback.data?.url;
 if(!uri)return <Text accessibilityLiveRegion="polite" style={text}>Loading camera…</Text>;
 if(Platform.OS==='web')return camera.demoId?React.createElement('iframe',{title:camera.name,src:uri,allow:'autoplay; fullscreen',allowFullScreen:true,style:{width:'100%',height:'100%',border:0}}):React.createElement('video',{src:uri,controls:true,autoPlay:true,muted,playsInline:true,style:{width:'100%',height:'100%',objectFit:'contain'}});
 const html=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:#000;height:100%;overflow:hidden}video{width:100%;height:100%;object-fit:contain}</style><video src=${JSON.stringify(uri).replaceAll('<','&lt;')} controls autoplay playsinline ${muted?'muted':''}></video>`;
 return <WebView key={`${camera.id}:${muted}`} accessibilityLabel={camera.name} source={camera.demoId?{uri}:{html}} allowsInlineMediaPlayback allowsFullscreenVideo mediaPlaybackRequiresUserAction={false} style={{flex:1,backgroundColor:'#000'}}/>;
}
export default function NativeSiteAwarenessCard(){
 const {user}=useAuth(),colors=useColors(),frame=useWorkHubFullscreen();
 const choices=useGateSelectorOptions(),sites=choices.data?.sites??[];
 const [gate,setGate]=useState(''),[count,setCount]=useState('4'),[selected,setSelected]=useState<string[]>([]),[opened,setOpened]=useState<number|null>(null),[sound,setSound]=useState(false),[large,setLarge]=useState(false);
 const siteId=choices.data?.gates.find(item=>item.id===gate)?.siteId,registrySites=sites.filter(site=>!siteId||site.id===siteId);
 const queries=useQueries({queries:registrySites.map(site=>({queryKey:['native-site-awareness-cameras',user?.id,user?.activeMembershipId,site.id],queryFn:()=>apiFetch<Registry>(`/api/sites/${site.id}/cameras`),enabled:!!user,retry:false,staleTime:30000,refetchInterval:30000}))});
 const live:Camera[]=queries.flatMap((query,index)=>(query.data?.gateways??[]).flatMap(gateway=>gateway.devices.flatMap(device=>device.channels.filter(channel=>channel.enabled).map(channel=>({id:channel.id,name:channel.name,siteId:registrySites[index].id,siteName:registrySites[index].name,online:gateway.status==='online'&&device.status==='online'&&channel.status==='online'})))));
 const all:Camera[]=[...live,...siteComDemoCameras.map(camera=>({id:`demo-${camera.id}`,name:camera.name,siteId:null,siteName:'Recorded demo',online:true,demoId:camera.id}))];
 const cameras=all.filter(camera=>!siteId||camera.siteId===siteId),maximum=Math.min(4,cameras.length||4),shown=Math.min(Number(count),maximum);
 const at=(index:number)=>cameras.find(camera=>camera.id===selected[index])??cameras[index],current=opened===null?undefined:at(opened),expanded=frame?.active==='awareness';
 useProductAskVControls("/work-hub",opened===null?"Workhub Dashboard":"Camera view",opened===null?[
  {id:"awareness-gate",label:"Site | Gate",kind:"choice",value:gate,options:["",...(choices.data?.gates??[]).map(item=>item.id)],run:setGate},
  {id:"awareness-count",label:"Camera view count",kind:"choice",value:String(shown),options:Array.from({length:maximum},(_,i)=>String(i+1)),run:setCount},
  {id:"awareness-fullscreen",label:"Site awareness fullscreen",kind:"choice",value:expanded?"on":"off",options:["on","off"],run:value=>frame?.setActive(value==="on"?"awareness":null)},
  ...Array.from({length:shown},(_,index)=>({id:`awareness-camera-${index+1}`,label:`Camera view ${index+1}`,kind:"choice" as const,value:at(index)?.id,options:cameras.map(camera=>camera.id),run:(value:string)=>setSelected(previous=>{const next=[...previous];next[index]=value;return next;})})),
  {id:"awareness-open",label:"Open a camera in larger view",kind:"choice",options:Array.from({length:shown},(_,i)=>String(i+1)),run:value=>{setSound(false);setLarge(false);setOpened(Number(value)-1);}},
 ]:[
  {id:"awareness-modal-fullscreen",label:"Camera fullscreen",kind:"choice",options:["on","off"],value:large?"on":"off",run:value=>setLarge(value==="on")},
  {id:"awareness-modal-sound",label:"Camera sound",kind:"choice",options:["on","off"],value:sound?"on":"off",run:value=>setSound(value==="on")},
  {id:"awareness-modal-close",label:"Close camera",kind:"button",options:["activate"],run:()=>setOpened(null)},
 ],opened!==null);
 const icon=(name:React.ComponentProps<typeof Feather>['name'])=><Feather name={name} size={18} color={colors.primary}/>;
 return <View accessibilityLabel="Site awareness" testID="native-site-awareness" style={{backgroundColor:'#242426',borderWidth:2,borderColor:colors.primary,borderRadius:14,padding:12,gap:8,...(expanded?{flex:1}:null)}}>
  <View style={{flexDirection:'row',alignItems:'center',gap:8,flexWrap:'wrap'}}><Feather name="eye" size={20} color={colors.primary}/><Text accessibilityRole="header" style={{...text,fontFamily:'Inter_700Bold',fontWeight:'700',fontSize:17,lineHeight:22,flexGrow:1}}>Site awareness</Text><View style={{width:64}}><GateSelectField label="1 through 4" value={String(shown)} onChange={setCount} options={Array.from({length:maximum},(_,i)=>({value:String(i+1),label:String(i+1)}))}/></View><View style={{minWidth:160,flexGrow:1}}><GateSelectField label="Site | Gate" value={gate} onChange={setGate} options={[{value:'',label:'Site | Gate (All)'},...(choices.data?.gates??[]).map(item=>({value:item.id,label:`${sites.find(site=>site.id===item.siteId)?.name??''} | ${item.name}`}))]}/></View><Button accessibilityLabel={expanded?'Exit Site awareness fullscreen':'Expand Site awareness to full screen'} onPress={()=>frame?.setActive(expanded?null:'awareness')}>{icon(expanded?'minimize-2':'maximize-2')}</Button></View>
  <View style={{flexDirection:'row',gap:8,alignItems:'flex-start'}}>{Array.from({length:shown},(_,index)=>{const camera=at(index);return <View key={index} style={{flex:1,minWidth:0,gap:8}}><GateSelectField label={`Camera view ${index+1}`} value={camera?.id??''} options={cameras.map(item=>({value:item.id,label:item.demoId?item.name:`${item.siteName} | ${item.name}`}))} onChange={value=>setSelected(previous=>{const next=[...previous];next[index]=value;return next;})}/><View testID="native-awareness-player" style={{width:'100%',aspectRatio:16/9,backgroundColor:'#000',borderWidth:1,borderColor:colors.primary,borderRadius:12,overflow:'hidden'}}><CameraVideo camera={camera}/><View style={{position:"absolute",top:4,right:4}}><Button style={{width:32,minWidth:32,paddingHorizontal:0}} accessibilityLabel={`Open ${camera?.name??`camera ${index+1}`} in larger view`} onPress={()=>{setSound(false);setLarge(false);setOpened(index);}}>{icon('maximize-2')}</Button></View></View></View>;})}</View>
  <VendorEditFlyoutNative visible={opened!==null} fullscreen={large} title={current?.name??'Camera view'} description={current?.demoId?undefined:current?.siteName} onClose={()=>setOpened(null)}><View style={{flexDirection:'row',justifyContent:'flex-end',gap:8}}><Button accessibilityLabel={large?'Exit camera fullscreen':'Expand camera to full screen'} onPress={()=>setLarge(value=>!value)}>{icon(large?'minimize-2':'maximize-2')}</Button><Button accessibilityLabel={sound?'Mute camera sound':'Unmute camera sound'} onPress={()=>setSound(value=>!value)}>{icon(sound?'volume-2':'volume-x')}</Button></View><View style={{width:'100%',aspectRatio:large?4/3:16/9,backgroundColor:'#000'}}><CameraVideo camera={current} muted={!sound}/></View><View style={{alignItems:'flex-end'}}><Button onPress={()=>setOpened(null)}>Close</Button></View></VendorEditFlyoutNative>
 </View>;
}
