import {NativeEventEmitter, NativeModules} from 'react-native';
import type {AdminSurfaceTheme} from './theme';

export interface AdminIdentity {userId:number;role:string;vendorId:number|null;partnerId:number|null;activeMembershipId:number|null;orgName:string;membershipRole?:string;displayName?:string;availableMemberships?:{id:number;orgType:string;orgId:number;orgName:string;role:string}[]}
export interface AdminBrand {primary:string;accent?:string;companyLogoUrl?:string;squareLogoUrl?:string}
export interface AdminBootstrap {route:string;contextKey:string;apiBaseUrl?:string;identity:AdminIdentity;brand:AdminBrand;theme?:AdminSurfaceTheme;locale:string;appearance?:"web";features?:{semanticServiceMarketplaceEnabled?:boolean;accountingEnabled?:boolean;taxReportingEnabled?:boolean}}
export interface FileSelection {selectionId:string;name:string;mimeType:string;size:number;previewUri?:string}
interface NativeAdminHost {
 getBootstrap():Promise<string>;
 request(method:string,path:string,bodyJson:string,contextKey:string,headersJson:string):Promise<string>;
 pickFile(kind:string,optionsJson:string):Promise<string>;
 releaseSelection(selectionId:string):Promise<void>;
 upload(path:string,fieldsJson:string,selectionId:string,contextKey:string):Promise<string>;
 saveFile(name:string,base64:string,mimeType:string):Promise<boolean>;
 download(url:string,fileName:string,contextKey:string):Promise<boolean>;
 downloadRequest(method:string,path:string,bodyJson:string,fileName:string,contextKey:string,headersJson:string):Promise<boolean>;
 openExternal(url:string):Promise<void>;
 getCurrentLocation():Promise<string>;
 cropImage(selectionId:string,rectJson:string):Promise<string>;
 readFile(selectionId:string):Promise<string>;
 printDocument(title:string,documentJson:string):Promise<boolean>;
 resolveImage(url:string,contextKey:string):Promise<string>;
 playCamera(channelId:string,title:string,contextKey:string):Promise<boolean>;
 createOperationId():Promise<string>;
 getSecureValue(key:string):Promise<string|null>;
 setSecureValue(key:string,value:string):Promise<void>;
 removeSecureValue(key:string):Promise<void>;
 close():Promise<void>;
 navigate(route:string):Promise<void>;
 addListener?(name:string):void;
 removeListeners?(count:number):void;
}
export const nativeHost=NativeModules.VWinAdminHost as NativeAdminHost|undefined;
export function requireHost():NativeAdminHost {const host=(NativeModules.VWinAdminHost as NativeAdminHost|undefined)??nativeHost;if(!host)throw new Error('The native Admin host is unavailable. Reopen Admin from V/Win.');return host;}
export const parseNative=<T,>(value:string):T=>JSON.parse(value) as T;
export function subscribeHost(event:'VWinAdminContextChanged'|'VWinAdminRouteChanged',listener:(bootstrap:AdminBootstrap)=>void){
 const host=requireHost(),emitter=new NativeEventEmitter(host as never);
 const subscription=emitter.addListener(event,(raw:string|AdminBootstrap)=>{listener(typeof raw==='string'?parseNative<AdminBootstrap>(raw):raw);});
 return ()=>subscription.remove();
}
export const createOperationId=()=>requireHost().createOperationId();
export const uuid=createOperationId;
export const secureStore={get:(key:string)=>requireHost().getSecureValue(key),set:(key:string,value:string)=>requireHost().setSecureValue(key,value),remove:(key:string)=>requireHost().removeSecureValue(key)};
export async function pickFile(kind='file',options:Record<string,unknown>={}):Promise<FileSelection|null>{const raw=await requireHost().pickFile(kind,JSON.stringify(options));return raw?parseNative<FileSelection|null>(raw):null;}
export const getCurrentLocation=async()=>parseNative<{latitude:number;longitude:number;accuracy?:number}>(await requireHost().getCurrentLocation());
export const cropImage=async(selectionId:string,rect:{x:number;y:number;width:number;height:number})=>parseNative<FileSelection>(await requireHost().cropImage(selectionId,JSON.stringify(rect)));
export const saveFile=(name:string,base64:string,mimeType:string)=>requireHost().saveFile(name,base64,mimeType);
export const openExternal=(url:string)=>requireHost().openExternal(url);
export const readFile=(selectionId:string)=>requireHost().readFile(selectionId);
export const releaseSelection=(selectionId:string)=>requireHost().releaseSelection(selectionId);
export const printDocument=(title:string,document:unknown)=>requireHost().printDocument(title,JSON.stringify(document));
