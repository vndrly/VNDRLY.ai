import {Platform} from 'react-native';
import {requireOptionalNativeModule} from 'expo';
import {File} from 'expo-file-system';
export type DocumentAsset={uri:string;name:string;mimeType?:string;size?:number};
export type DocumentResult={canceled:true;assets:null}|{canceled:false;assets:DocumentAsset[]};
export async function getDocumentAsync({type='*/*',multiple=false}:{type?:string|string[];multiple?:boolean;copyToCacheDirectory?:boolean}={}):Promise<DocumentResult>{
 if(Platform.OS==='web')return new Promise(resolve=>{const input=document.createElement('input');input.type='file';input.multiple=multiple;const types=Array.isArray(type)?type:[type];input.accept=types.includes('*/*')?'':types.join(',');input.oncancel=()=>resolve({canceled:true,assets:null});input.onchange=()=>{const files=Array.from(input.files??[]);resolve(files.length?{canceled:false,assets:files.map(file=>({uri:URL.createObjectURL(file),name:file.name,mimeType:file.type,size:file.size}))}:{canceled:true,assets:null});};input.click();});
 if(Platform.OS==='ios'){const native=requireOptionalNativeModule<{pickDocument:(types:string[],multiple:boolean)=>Promise<DocumentResult>}>('WorkHubMeeting');if(!native?.pickDocument)throw Error('Document picker is unavailable in this app version.');return native.pickDocument(Array.isArray(type)?type:[type],multiple);}
 const picked=await File.pickFileAsync(undefined,typeof type==='string'?type:undefined),files=Array.isArray(picked)?picked:[picked];return {canceled:false,assets:files.map(file=>({uri:file.uri,name:decodeURIComponent(file.uri.split("/").pop()||"file"),mimeType:file.type,size:file.size}))};
}
