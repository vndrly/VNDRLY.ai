import {parseNative,requireHost} from './native';
interface Envelope {status:number;body:unknown}
export interface ApiOptions {headers?:Record<string,string>}
export interface DownloadOptions extends ApiOptions {method?:string;body?:unknown}
export class AdminRequestError extends Error {constructor(message:string,public status:number,public code?:string,public details?:unknown){super(message);this.name='AdminRequestError';}}
const rawError=/failed to fetch|internal server error|HTTP\s*\d{3}|ECONN|ENOTFOUND|SQLSTATE/i;
export function readableError(error:unknown,fallback='The request could not be completed. Please try again.'):string{
 const message=error instanceof Error?error.message:typeof error==='string'?error:'';
 return message.trim()&&!rawError.test(message)&&!/^\w+(?:\.\w+)+$/.test(message)?message:fallback;
}
function responseBody<T>(envelope:Envelope):T{
 if(envelope.status>=200&&envelope.status<300)return envelope.body as T;
 const body=envelope.body&&typeof envelope.body==='object'?envelope.body as Record<string,unknown>:{};
 const fallback=envelope.status===401?'Your sign-in expired. Sign in again in V/Win.':envelope.status===403?'Your current account does not have permission for this action.':envelope.status===409?'This record changed. Refresh it before trying again.':envelope.status>=500?'The server could not complete this request. Your changes have not been discarded. Please try again.':'The request could not be completed. Check the fields and try again.';
 const supplied=typeof body.message==='string'?body.message:typeof body.error==='string'?body.error:'';
 throw new AdminRequestError(readableError(supplied,fallback),envelope.status,typeof body.code==='string'?body.code:undefined,body);
}
export class AdminApi {
 constructor(private readonly currentContextKey:()=>string){}
 async request<T>(method:string,path:string,body?:unknown,options?:ApiOptions):Promise<T>{
  if(!/^\/api\//.test(path)||/^\/api\/\//.test(path)||path.includes('\\'))throw new Error('An Admin API path is required.');
  return responseBody<T>(parseNative<Envelope>(await requireHost().request(method.toUpperCase(),path,body===undefined?'':JSON.stringify(body),this.currentContextKey(),JSON.stringify(options?.headers??{}))));
 }
 get<T>(path:string){return this.request<T>('GET',path);}
 post<T>(path:string,body?:unknown,options?:ApiOptions){return this.request<T>('POST',path,body,options);}
 patch<T>(path:string,body?:unknown,options?:ApiOptions){return this.request<T>('PATCH',path,body,options);}
 put<T>(path:string,body?:unknown,options?:ApiOptions){return this.request<T>('PUT',path,body,options);}
 delete<T>(path:string,body?:unknown,options?:ApiOptions){return this.request<T>('DELETE',path,body,options);}
 async upload<T>(path:string,fields:Record<string,unknown>,selectionId:string):Promise<T>{
  // The host accepts HTTPS upload URLs only when that exact URL was issued by
  // the current context's upload-ticket API; it never forwards bearer tokens.
  if(!path.startsWith('/api/')&&!path.startsWith('https://'))throw new Error('An Admin upload path is required.');
  return responseBody<T>(parseNative<Envelope>(await requireHost().upload(path,JSON.stringify(fields),selectionId,this.currentContextKey())));
 }
 download(url:string,fileName:string,options?:DownloadOptions){return options?.method&&options.method.toUpperCase()!=='GET'?requireHost().downloadRequest(options.method.toUpperCase(),url,JSON.stringify(options.body??{}),fileName,this.currentContextKey(),JSON.stringify(options.headers??{})):requireHost().download(url,fileName,this.currentContextKey());}
}
