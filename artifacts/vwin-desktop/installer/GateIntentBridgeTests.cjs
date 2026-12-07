const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../app/WebWorkspaceDesk.cs'), 'utf8');
const method = source.slice(source.indexOf('private async Task<object> ApplyWebGateIntent'));
const script = method.match(/var script = @"([\s\S]*?)";/)[1].replaceAll('""', '"');
(async () => {
 const intent = {name:'prefill_gate_visit',arguments:{mode:'check-in',values:{firstName:'Synthetic',lastName:'Visitor'}}};
 const input = {key:'fixtureReceipt',page:'https://vndrly.ai/gate',intent};
 let resolve, received;
 const context = {window:{__vndrlyAskVClientIntent: async value => {received=value; return new Promise(done => {resolve=done;});}},location:{href:input.page},setTimeout};
 vm.runInNewContext(script.replace('JSONVALUE', JSON.stringify(input)), context);
 await new Promise(done=>setImmediate(done));
 assert.deepEqual(JSON.parse(JSON.stringify(received)),intent);
 assert.equal(context.window.fixtureReceipt.pending,true,'native handoff cannot report success before canonical form acknowledgement');
 resolve({ok:true,message:'Review Synthetic Visitor. Nothing saved.',reviewKey:'fixture-review'});
 await new Promise(done=>setImmediate(done));
 assert.equal(context.window.fixtureReceipt.pending,false);
 assert.equal(context.window.fixtureReceipt.result.reviewKey,'fixture-review');
 context.window.__vndrlyAskVClientIntent=async()=>{throw new Error('Not mounted');};
 vm.runInNewContext(script.replace('JSONVALUE', JSON.stringify(input)), context);
 await new Promise(done=>setImmediate(done));
 assert.equal(context.window.fixtureReceipt.result.ok,false,'failed canonical form cannot become phantom success');
 const flush=()=>new Promise(done=>setImmediate(done));
 for(const action of ['delete','replace']){
   let timer, calls=0;
   const late={window:{},location:{href:input.page},setTimeout:callback=>{timer=callback;}};
   const confirm={...input,intent:{name:'focus_control',arguments:{controlId:'save-check-in',value:'confirm:fixture-token'}}};
   vm.runInNewContext(script.replace('JSONVALUE',JSON.stringify(confirm)),late);
   assert.equal(late.window.fixtureReceipt.pending,true);
   if(action==='delete')delete late.window.fixtureReceipt;
   else late.window.fixtureReceipt={pending:true,scope:'new-account'};
   late.window.__vndrlyAskVClientIntent=async()=>{calls++;return {ok:true,message:'Should not save'};};
   timer();await flush();
   assert.equal(calls,0,`${action} cancellation must prevent late confirmation dispatch on same URL`);
 }
 {
   let timer,calls=0,scope='actor:old';
   const changed={window:{__vndrlyAskVGateScope:()=>scope},location:{href:input.page},setTimeout:callback=>{timer=callback;}};
   vm.runInNewContext(script.replace('JSONVALUE',JSON.stringify(input)),changed);
   scope='actor:new';
   changed.window.__vndrlyAskVClientIntent=async()=>{calls++;return {ok:true};};
   timer();await flush();
   assert.equal(calls,0,'same-URL account scope change must prevent pending dispatch');
   assert.equal(changed.window.fixtureReceipt.result.ok,false,'scope change must return an explicit failure');
 }
 {
   let timer,calls=0,scope=null;
   const mounting={window:{__vndrlyAskVGateScope:()=>scope},location:{href:input.page},setTimeout:callback=>{timer=callback;}};
   vm.runInNewContext(script.replace('JSONVALUE',JSON.stringify(input)),mounting);
   scope='mounted:old';timer();await flush();
   scope='mounted:new';
   mounting.window.__vndrlyAskVClientIntent=async()=>{calls++;return {ok:true};};
   timer();await flush();
   assert.equal(calls,0,'first mounted scope must stay bound until dispatch');
 }
 console.log('Native Gate handoff script: original intent, awaited receipt, failed form, and late confirmation cancellation checks passed. No HTTP writes.');
})().catch(error=>{console.error(error);process.exitCode=1;});



