import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {test} from 'node:test';

test('Expo browser proxy forwards and exposes the server conversation identity used by typed Confirm',async()=>{
 const upstream=http.createServer((req,res)=>{
  res.setHeader('content-type','text/event-stream');
  res.setHeader('X-Conversation-Id','731');
  res.setHeader('cache-control','no-cache');
  res.end('event: done\ndata: {"content":"Synthetic transport fixture"}\n\n');
 });
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const upstreamPort=upstream.address().port;
 const reservation=http.createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
 const proxy=spawn(process.execPath,['scripts/expo-api-proxy.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,EXPO_LOCAL_API_PROXY_PORT:String(port),EXPO_LOCAL_API_PROXY_TARGET:`http://127.0.0.1:${upstreamPort}`},stdio:['ignore','pipe','pipe']});
 try{
  await Promise.race([once(proxy.stdout,'data'),new Promise((_,reject)=>setTimeout(()=>reject(Error('Proxy failed to start')),5000))]);
  const response=await fetch(`http://127.0.0.1:${port}/api/assistant/chat`,{method:'POST',headers:{origin:'http://localhost:28081','content-type':'application/json'},body:JSON.stringify({message:'Synthetic preview'})});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('x-conversation-id'),'731','The mobile client must retain the actual server conversation across preview and confirmation');
  assert(response.headers.get('access-control-expose-headers')?.toLowerCase().split(',').map(x=>x.trim()).includes('x-conversation-id'),'Browser CORS must allow the mobile hook to read the conversation identity');
  assert.match(await response.text(),/Synthetic transport fixture/);
 }finally{
  proxy.kill();await once(proxy,'exit');upstream.closeAllConnections();await new Promise(resolve=>upstream.close(resolve));
 }
});
