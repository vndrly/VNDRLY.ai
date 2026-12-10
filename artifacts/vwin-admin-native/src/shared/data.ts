import {useCallback,useEffect,useRef,useState} from 'react';
import {secureStore,useAdmin} from './context';
import {AdminRequestError,readableError} from './api';

const remoteCache=new Map<string,unknown>();
const listeners=new Map<string,Set<(data:unknown)=>void>>();
const flights=new Map<string,Promise<unknown>>();
const flightMarks=new Map<string,number>();
const stamps=new Map<string,number>();
const persisted=new Set<string>();
let stamp=0,flightSerial=0;
const storageKey=(cacheKey:string)=>`vwin-card:${cacheKey}`;

export function clearRemoteCache(){
 remoteCache.clear();
 stamps.clear();
 flights.clear();
 flightMarks.clear();
 for(const key of persisted)void secureStore.remove(storageKey(key)).catch(()=>{});
 persisted.clear();
}

function publish(cacheKey:string,data:unknown,persist:boolean){
 stamps.set(cacheKey,++stamp);
 remoteCache.set(cacheKey,data);
 if(persist){
  persisted.add(cacheKey);
  try{
   const body=JSON.stringify(data);
   if(body.length<=180000)void secureStore.set(storageKey(cacheKey),body).catch(()=>{});
  }catch{/* a value that cannot be stored still stays in memory */}
 }
 listeners.get(cacheKey)?.forEach(listener=>listener(data));
}

export function useRemote<T>(key:string,loader:()=>Promise<T>,options?:{persist?:boolean;enabled?:boolean}){
 const {contextKey}=useAdmin(),load=useRef(loader),persist=options?.persist!==false,enabled=options?.enabled!==false;load.current=loader;
 const cacheKey=`${contextKey}\0${key}`;
 const version=useRef(0),mounted=useRef(true);
 const reload=useCallback(async()=>{
  if(!enabled)return;
  const request=++version.current;
  setState(current=>({...current,loading:current.data===undefined,error:null,errorStatus:null}));
  const flightId=++flightSerial;
  const flight=load.current();
  flightMarks.set(cacheKey,flightId);
  flights.set(cacheKey,flight);
  try{
   const data=await flight as T;
   if(flightMarks.get(cacheKey)!==flightId)return;
   if(flights.get(cacheKey)===flight)flights.delete(cacheKey);
   publish(cacheKey,data,persist);
   if(mounted.current&&request===version.current)setState({data,loading:false,error:null,errorStatus:null});
  }catch(error){
   if(flightMarks.get(cacheKey)===flightId&&flights.get(cacheKey)===flight)flights.delete(cacheKey);
   if(flightMarks.get(cacheKey)!==flightId)return;
   const status=error instanceof AdminRequestError?error.status:null;
   if(mounted.current&&request===version.current)setState(current=>({...current,data:status===401||status===403?undefined:current.data,loading:false,error:readableError(error),errorStatus:status}));
  }
 },[cacheKey,persist,enabled]);
 const [state,setState]=useState<{data:T|undefined;loading:boolean;error:string|null;errorStatus:number|null}>(()=>{const data=remoteCache.get(cacheKey) as T|undefined;return {data,loading:enabled&&data===undefined,error:null,errorStatus:null};});
 useEffect(()=>{
  const listener=(data:unknown)=>{if(mounted.current)setState(current=>({...current,data:data as T,loading:false,error:null,errorStatus:null}));};
  let bucket=listeners.get(cacheKey);
  if(!bucket)listeners.set(cacheKey,bucket=new Set());
  bucket.add(listener);
  return()=>{bucket.delete(listener);};
 },[cacheKey]);
 useEffect(()=>{
  mounted.current=true;
  const cached=remoteCache.get(cacheKey) as T|undefined;
  const seen=stamps.get(cacheKey)??0;
  setState({data:cached,loading:enabled&&cached===undefined,error:null,errorStatus:null});
  let cancel=false;
  if(cached===undefined&&persist)void secureStore.get(storageKey(cacheKey)).then(raw=>{
   if(cancel||!raw||(stamps.get(cacheKey)??0)!==seen||remoteCache.has(cacheKey))return;
   try{const data=JSON.parse(raw) as T;remoteCache.set(cacheKey,data);if(mounted.current)setState(current=>current.data!==undefined?current:{...current,data,loading:false});}catch{/* ignore a damaged cache entry */}
  }).catch(()=>{});
  if(!enabled)return()=>{cancel=true;mounted.current=false;version.current++;};
  const existing=flights.get(cacheKey);
  if(existing)void existing.then(data=>{if(!cancel&&mounted.current&&(stamps.get(cacheKey)??0)===seen)setState({data:data as T,loading:false,error:null,errorStatus:null});},error=>{if(!cancel&&mounted.current&&(stamps.get(cacheKey)??0)===seen)setState(current=>({...current,loading:false,error:readableError(error),errorStatus:error instanceof AdminRequestError?error.status:null}));});
  else void reload();
  return()=>{cancel=true;mounted.current=false;version.current++;};
 },[reload,cacheKey,persist,enabled]);
 return {...state,reload};
}

/** Paint the last result immediately, then replace it when the next response arrives. */
export function useCachedRemote<T>(key:string,loader:()=>Promise<T>){
 return useRemote(key,loader,{persist:true});
}
