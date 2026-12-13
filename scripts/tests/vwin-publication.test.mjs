import {test} from 'node:test';
import assert from 'node:assert/strict';
import {advanceManifest,releaseManifest,verifyPublicAssets} from '../publish-vwin-package.mjs';
import crypto from 'node:crypto';
const proof={version:'2026.12.13.1',sourceCommit:'a'.repeat(40),sha256:'b'.repeat(64),bytes:1,updateSha256:'c'.repeat(64),updateBytes:2};
test('an unavailable package cannot advance the installed-client manifest',async()=>{
 let writes=0;
 await assert.rejects(advanceManifest(releaseManifest(proof),{api:async()=>{writes++;},verify:async()=>{throw Error('download failed');}}),/download failed/);
 assert.equal(writes,0);
});
test('only verified downloads may advance the pointer, preserving newer concurrent releases',async()=>{
 const events=[];const manifest=releaseManifest(proof);
 const api=async(path,method)=>{events.push(method??'GET');return method==='PUT'?{commit:{sha:'d'.repeat(40)}}:{sha:'old',content:Buffer.from(JSON.stringify({version:'2026.12.12.2'})).toString('base64')};};
 await advanceManifest(manifest,{api,verify:async()=>{events.push('verified');return [];}});
 assert.deepEqual(events,['verified','GET','PUT']);
 let changed=false;
 const result=await advanceManifest(manifest,{api:async(path,method)=>{if(method==='PUT')changed=true;return {content:Buffer.from(JSON.stringify({version:'2026.12.14.1'})).toString('base64')};},verify:async()=>[]});
 assert.equal(result.superseded,true);assert.equal(changed,false);
});
test('download verification detects corrupted bytes even when HTTP succeeds',async()=>{
 const bytes=Buffer.from('good'),sha=crypto.createHash('sha256').update(bytes).digest('hex');
 const manifest={...releaseManifest(proof),sha256:sha,bytes:4,updateSha256:sha,updateBytes:4};
 await assert.rejects(verifyPublicAssets(manifest,async()=>new Response('evil')),/checksum\/size mismatch/);
 assert.equal((await verifyPublicAssets(manifest,async()=>new Response(bytes))).length,2);
});
