import React,{createContext,useContext,useMemo,type ReactNode} from 'react';
import {AdminApi,type DownloadOptions} from './api';
import {requireHost,type AdminBootstrap} from './native';
import {adminRecoveryKey,normalizeAdminBrand} from './scope';
export * from './native';
export {readableError,AdminRequestError} from './api';
interface AdminContextValue extends Omit<AdminBootstrap,'features'> {api:AdminApi;recoveryKey:string;navigate:(route:string)=>void;features:{semanticServiceMarketplaceEnabled:boolean;accountingEnabled:boolean;taxReportingEnabled:boolean};uploadFile:<T>(path:string,fields:Record<string,unknown>,selectionId:string)=>Promise<T>;downloadFile:(url:string,name:string,options?:DownloadOptions)=>Promise<boolean>;playCamera:(channelId:string,title:string)=>Promise<boolean>}
const AdminContext=createContext<AdminContextValue|null>(null);
export function AdminProvider({bootstrap,navigate,children}:{bootstrap:AdminBootstrap;navigate:(route:string)=>void;children:ReactNode}){
 // Old async forms retain their original context-bound API. The host rejects
 // them after a company change instead of accepting an old draft in a new org.
 const api=useMemo(()=>new AdminApi(()=>bootstrap.contextKey),[bootstrap.contextKey]);
 const value=useMemo<AdminContextValue>(()=>({...bootstrap,brand:normalizeAdminBrand(bootstrap.brand),recoveryKey:adminRecoveryKey(bootstrap),api,navigate,features:{semanticServiceMarketplaceEnabled:bootstrap.features?.semanticServiceMarketplaceEnabled??true,accountingEnabled:bootstrap.features?.accountingEnabled??false,taxReportingEnabled:bootstrap.features?.taxReportingEnabled??false},uploadFile:<T,>(path:string,fields:Record<string,unknown>,selectionId:string)=>api.upload<T>(path,fields,selectionId),downloadFile:(url:string,name:string,options?:DownloadOptions)=>api.download(url,name,options),playCamera:(channelId:string,title:string)=>requireHost().playCamera(channelId,title,bootstrap.contextKey)}),[bootstrap,api,navigate]);
 return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}
export function useAdmin(){const value=useContext(AdminContext);if(!value)throw new Error('Admin page is not attached to its native host.');return value;}
