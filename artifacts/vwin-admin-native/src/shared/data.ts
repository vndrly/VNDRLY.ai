import {useCallback,useEffect,useRef,useState} from 'react';
import {useAdmin} from './context';
import {readableError} from './api';
export function useRemote<T>(key:string,loader:()=>Promise<T>){
 const {contextKey}=useAdmin(),load=useRef(loader);load.current=loader;
 const [state,setState]=useState<{data:T|undefined;loading:boolean;error:string|null}>({data:undefined,loading:true,error:null});
 const version=useRef(0),mounted=useRef(true);
 const reload=useCallback(async()=>{const request=++version.current;setState(s=>({...s,loading:true,error:null}));try{const data=await load.current();if(mounted.current&&request===version.current)setState({data,loading:false,error:null});}catch(error){if(mounted.current&&request===version.current)setState(s=>({...s,loading:false,error:readableError(error)}));}},[key,contextKey]);
 useEffect(()=>{mounted.current=true;setState({data:undefined,loading:true,error:null});void reload();return()=>{mounted.current=false;version.current++;};},[reload]);
 return {...state,reload};
}
