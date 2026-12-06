import {useCallback,useEffect,useRef,useState} from 'react';
import {useAdmin} from './context';
import {AdminRequestError,readableError} from './api';
export function useRemote<T>(key:string,loader:()=>Promise<T>){
 const {contextKey}=useAdmin(),load=useRef(loader);load.current=loader;
 const [state,setState]=useState<{data:T|undefined;loading:boolean;error:string|null;errorStatus:number|null}>({data:undefined,loading:true,error:null,errorStatus:null});
 const version=useRef(0),mounted=useRef(true);
 const reload=useCallback(async()=>{const request=++version.current;setState(s=>({...s,loading:true,error:null,errorStatus:null}));try{const data=await load.current();if(mounted.current&&request===version.current)setState({data,loading:false,error:null,errorStatus:null});}catch(error){const status=error instanceof AdminRequestError?error.status:null;if(mounted.current&&request===version.current)setState(s=>({...s,data:status===401||status===403?undefined:s.data,loading:false,error:readableError(error),errorStatus:status}));}},[key,contextKey]);
 useEffect(()=>{mounted.current=true;setState({data:undefined,loading:true,error:null,errorStatus:null});void reload();return()=>{mounted.current=false;version.current++;};},[reload]);
 return {...state,reload};
}
