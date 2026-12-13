const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const script=fs.readFileSync(path.join(__dirname,'../app/EmbeddedWorkspaceSession.js'),'utf8').replace('__VNDRLY_WEB_ORIGIN__',JSON.stringify('https://vndrly.ai'));
function fixture(origin='https://vndrly.ai'){
 const events={},messages=[],style={},styles=[];let observe,login=false;
 const document={documentElement:{style},querySelector:()=>login?{}:null,addEventListener:(type,fn)=>events[type]=fn,createElement:()=>({}),head:{append:s=>styles.push(s.textContent)}};
 vm.runInNewContext(script,{location:{origin},document,window:{chrome:{webview:{postMessage:m=>messages.push(m)}}},MutationObserver:class{constructor(fn){observe=fn}observe(){}}});
 return {events,messages,style,styles,login(){login=true;observe()},observe:()=>observe?.()};
}
const inline=fixture();inline.events.DOMContentLoaded();assert.match(inline.styles[0],/body:has\(#login-form\)/);inline.login();assert.equal(inline.style.visibility,'hidden');assert.deepEqual(inline.messages,['vwin-workspace-home']);inline.observe();assert.equal(inline.messages.length,1);
const signout=fixture();let prevented=false,stopped=false;signout.events.click({target:{closest:()=>({})},preventDefault(){prevented=true},stopImmediatePropagation(){stopped=true}});assert.ok(prevented&&stopped);assert.deepEqual(signout.messages,['vwin-workspace-home']);
const normal=fixture();normal.events.click({target:{closest:()=>null},preventDefault(){throw Error('ordinary click canceled')},stopImmediatePropagation(){throw Error('ordinary click intercepted')}});assert.equal(normal.messages.length,0);
const external=fixture('https://example.com');assert.equal(Object.keys(external.events).length,0);assert.equal(external.messages.length,0);
console.log('Embedded login form, sign-out capture, ordinary actions and origin isolation passed.');
