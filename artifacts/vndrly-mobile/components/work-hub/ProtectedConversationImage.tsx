import React,{useEffect,useState} from 'react';
import {Image,type ImageProps} from 'react-native';
import {apiFetchRaw} from '@/lib/api';
import {captureAuthScope,isAuthScopeCurrent} from '@/lib/auth';

export default function ProtectedConversationImage({uri,...props}:Omit<ImageProps,'source'>&{uri:string}){
 const [source,setSource]=useState<string|null>(null);
 useEffect(()=>{
  let active=true;const scope=captureAuthScope();setSource(null);
  if(uri.startsWith('data:')){setSource(uri);return;}
  void(async()=>{
   try{
    const response=await apiFetchRaw(uri,undefined,scope);
    if(!response.ok)throw Error('Photo could not load.');
    const bytes=new Uint8Array(await response.arrayBuffer());let binary='';
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    if(active&&isAuthScopeCurrent(scope))setSource(`data:${response.headers.get('content-type')||'image/jpeg'};base64,${btoa(binary)}`);
   }catch{if(active)setSource(null);}
  })();
  return()=>{active=false;};
 },[uri]);
 return source?<Image {...props} source={{uri:source}}/>:null;
}
