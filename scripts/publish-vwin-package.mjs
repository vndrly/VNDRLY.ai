import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const repository='vndrly/VNDRLY.ai';
const digest=async stream=>{const hash=crypto.createHash('sha256');let bytes=0;for await(const chunk of stream){hash.update(chunk);bytes+=chunk.length;}return {sha256:hash.digest('hex'),bytes};};
export function releaseManifest(proof){
 if(!/^\d{4}\.\d{1,2}\.\d{1,2}\.\d+$/.test(proof.version)||!/^([a-f0-9]{40})$/.test(proof.sourceCommit))throw Error('Invalid Windows package provenance');
 for(const [hash,size]of [[proof.sha256,proof.bytes],[proof.updateSha256,proof.updateBytes]])if(!/^[a-f0-9]{64}$/.test(hash)||!Number.isSafeInteger(size)||size<1||size>250*1024*1024)throw Error('Invalid package hash or size');
 const base=`https://github.com/${repository}/releases/download/vwin-${proof.version}/`;
 return {version:proof.version,url:base+`VWIN-Setup-${proof.version}.exe`,sha256:proof.sha256,bytes:proof.bytes,updateUrl:base+`VWIN-Update-${proof.version}.zip`,updateSha256:proof.updateSha256,updateBytes:proof.updateBytes,sourceCommit:proof.sourceCommit};
}
export async function verifyPublicAssets(manifest,fetcher=fetch){
 const verified=[];
 for(const [url,sha256,bytes]of [[manifest.url,manifest.sha256,manifest.bytes],[manifest.updateUrl,manifest.updateSha256,manifest.updateBytes]]){
  const response=await fetcher(url,{signal:AbortSignal.timeout(300000),cache:'no-store'});
  if(!response.ok)throw Error('Published package unavailable: '+response.status);
  const actual=await digest(response.body);
  if(actual.sha256!==sha256||actual.bytes!==bytes)throw Error('Published Windows package checksum/size mismatch');
  verified.push({url,...actual});
 }
 return verified;
}
export async function advanceManifest(manifest,{api,verify=verifyPublicAssets}){
 // Never advertise a partial, missing or corrupt package to installed clients.
 const assets=await verify(manifest);
 for(let attempt=0;attempt<3;attempt++){
  const current=await api('/contents/artifacts/vwin-desktop/release.json?ref=main');
  const value=JSON.parse(Buffer.from(current.content,'base64').toString('utf8'));
  const compare=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<4;i++)if(x[i]!==y[i])return x[i]-y[i];return 0;};
  if(compare(value.version,manifest.version)>0)return {superseded:true,version:value.version,assets};
  if(value.version===manifest.version){if(value.sha256!==manifest.sha256||value.updateSha256!==manifest.updateSha256)throw Error('Published version is immutable');return {alreadyCurrent:true,assets};}
  try{
   const result=await api('/contents/artifacts/vwin-desktop/release.json','PUT',{message:`Publish verified V/Win ${manifest.version} [skip-vwin]`,sha:current.sha,branch:'main',content:Buffer.from(JSON.stringify(manifest,null,2)+'\n').toString('base64')});
   return {manifestCommit:result.commit.sha,assets};
  }catch(error){if(error.status!==409||attempt===2)throw error;}
 }
}
async function main(){
 const directory=path.resolve(process.argv[2]??'.local/vwin-ci/package'),proof=JSON.parse(fs.readFileSync(path.join(directory,'package-proof.json')));
 const token=process.env.GH_TOKEN??process.env.GITHUB_TOKEN;if(!token)throw Error('Configured GitHub release token is required');
 const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json','User-Agent':'VNDRLY-Windows-release'};
 const api=async(route,method='GET',body)=>{const response=await fetch(`https://api.github.com/repos/${repository}`+route,{method,headers:{...headers,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});if(!response.ok){const error=Error('GitHub publication '+response.status);error.status=response.status;throw error;}return response.status===204?null:response.json();};
 const tag='vwin-'+proof.version;
 let release;try{release=await api('/releases/tags/'+tag);}catch(error){if(error.status!==404)throw error;}
 let manifest=releaseManifest(proof);
 if(release&&!release.draft){
  const response=await fetch(`https://github.com/${repository}/releases/download/${tag}/release-proof.json`);if(!response.ok)throw Error('Existing immutable release lacks provenance');
  const published=await response.json();if(published.sourceCommit!==proof.sourceCommit)throw Error('Version already belongs to a different source commit');manifest=releaseManifest(published);
 }else{
  if(!release)release=await api('/releases','POST',{tag_name:tag,target_commitish:proof.sourceCommit,name:'V/Win '+proof.version,draft:true,body:'Native desktop update with verified in-place package, current SiteCom navigation and current Admin bundle. Settings are retained.'});
  const sanitized={version:proof.version,sourceCommit:proof.sourceCommit,sha256:proof.sha256,bytes:proof.bytes,updateSha256:proof.updateSha256,updateBytes:proof.updateBytes};
  fs.writeFileSync(path.join(directory,'release-proof.json'),JSON.stringify(sanitized,null,2));
  const names=[`VWIN-Setup-${proof.version}.exe`,`VWIN-Update-${proof.version}.zip`,`VWIN-Setup-${proof.version}.exe.sha256`,`VWIN-Update-${proof.version}.zip.sha256`,'release-proof.json'];
  for(const name of names){
   const file=path.join(directory,name),actual=await digest(fs.createReadStream(file));
   if(name.endsWith('.exe')&&(actual.sha256!==proof.sha256||actual.bytes!==proof.bytes)||name.endsWith('.zip')&&(actual.sha256!==proof.updateSha256||actual.bytes!==proof.updateBytes))throw Error('Local package proof mismatch');
   const existing=release.assets?.find(asset=>asset.name===name);
   if(existing){if(existing.digest==='sha256:'+actual.sha256)continue;await api('/releases/assets/'+existing.id,'DELETE');}
   const response=await fetch(`https://uploads.github.com/repos/${repository}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`,{method:'POST',headers:{...headers,'Content-Type':'application/octet-stream','Content-Length':String(actual.bytes)},body:fs.createReadStream(file),duplex:'half',signal:AbortSignal.timeout(300000)});if(!response.ok)throw Error('Windows asset upload '+response.status);
  }
  release=await api('/releases/'+release.id,'PATCH',{draft:false});
 }
 const result=await advanceManifest(manifest,{api});
 const pointer=await fetch(`https://raw.githubusercontent.com/${repository}/main/artifacts/vwin-desktop/release.json?check=${Date.now()}`,{cache:'no-store'});if(!pointer.ok)throw Error('Public updater pointer unavailable');
 const live=await pointer.json();if(!result.superseded&&(live.sha256!==manifest.sha256||live.updateSha256!==manifest.updateSha256))throw Error('Public updater pointer mismatch');
 // The website imports this pointer for its installer button. Token-authored
 // commits do not trigger push workflows, so publish that owning web change.
 if(!result.superseded)await api('/actions/workflows/publish.yml/dispatches','POST',{ref:'main'});
 const receipt={...result,version:manifest.version,sourceCommit:manifest.sourceCommit,releaseUrl:release.html_url,manifest,publicManifest:live,webPublicationDispatched:!result.superseded,verifiedAt:new Date().toISOString()};
 fs.writeFileSync(path.join(directory,'publication-proof.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===path.resolve(process.argv[1]))main().catch(error=>{console.error(error.message);process.exitCode=1;});
