import { afterEach, expect, it, vi } from 'vitest';
import { createSiteSaveControl } from './askv-site-save';
afterEach(()=>{localStorage.clear();vi.unstubAllGlobals();document.body.innerHTML='';});
const payload={partnerId:2,name:'Synthetic Site',address:'Synthetic address',latitude:35,longitude:-97,siteRadiusMeters:1609,autoAssignAllVendors:false,afe:null,photoUrl:null};
it('requires exact review, then one POST and exact persisted GET',async()=>{
 let snapshot='a'; const element=document.createElement('button');document.body.append(element);
 const fetcher=vi.fn(async(input:any)=>Response.json(String(input).endsWith('/9')?{id:9,...payload}:{id:9,...payload}));vi.stubGlobal('fetch',fetcher);
 const control=createSiteSaveControl({element,actor:'actor',snapshot:()=>snapshot,payload:()=>payload,available:()=>true,onSaved:vi.fn()});
 expect((await control.run('confirm')).ok).toBe(false);expect(fetcher).not.toHaveBeenCalled();
 await control.run('review'); const confirm=control.options!().find(x=>x.startsWith('confirm:'))!;
 snapshot='b';expect((await control.run(confirm)).ok).toBe(false);expect(fetcher).not.toHaveBeenCalled();
 await control.run('review');expect((await control.run(control.options!().find(x=>x.startsWith('confirm:'))!)).ok).toBe(true);
 expect(fetcher).toHaveBeenCalledTimes(2);expect((await control.run(confirm)).ok).toBe(false);
});
it('retains exact operation after lost response and recovers without creating a new identity',async()=>{
 const element=document.createElement('button');document.body.append(element);let lost=true;const bodies:any[]=[];
 vi.stubGlobal('fetch',vi.fn(async(input:any,init:any)=>{if(init?.method==='POST'){bodies.push(JSON.parse(init.body));if(lost){lost=false;throw Error('lost');}return Response.json({id:9,...payload});}return Response.json({id:9,...payload});}));
 const create=()=>createSiteSaveControl({element,actor:'actor',snapshot:()=>'same',payload:()=>payload,available:()=>true,onSaved:vi.fn()});
 let c=create();await c.run('review');expect((await c.run(c.options!().find(x=>x.startsWith('confirm:'))!)).ok).toBe(false);
 c=create();expect(c.options!()).toContain('recover');expect((await c.run('recover')).ok).toBe(true);expect(bodies[0].operationId).toBe(bodies[1].operationId);
});
it('reports failed or mismatched readback honestly and never permits a replacement create',async()=>{
 const element=document.createElement('button');document.body.append(element);let current=true;const writes:any[]=[];
 vi.stubGlobal('fetch',vi.fn(async(_input:any,init:any)=>{if(init?.method==='POST'){writes.push(JSON.parse(init.body));return Response.json({id:9,...payload});}return Response.json({id:9,...payload,name:'Wrong saved site'});}));
 const c=createSiteSaveControl({element,actor:'actor',snapshot:()=>'same',payload:()=>payload,available:()=>current,onSaved:vi.fn()});
 await c.run('review');const result=await c.run(c.options!().find(x=>x.startsWith('confirm:'))!);expect(result.ok).toBe(false);expect(result.message).toMatch(/unverified/);
 expect((await c.run('review')).ok).toBe(false);expect(writes).toHaveLength(1);
 current=false;expect((await c.run('recover')).ok).toBe(false);expect(writes).toHaveLength(1);
});
it('cancels and expires reviews without writes',async()=>{
 const element=document.createElement('button');document.body.append(element);const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);
 const c=createSiteSaveControl({element,actor:'actor',snapshot:()=>'same',payload:()=>payload,available:()=>true,onSaved:vi.fn()});
 await c.run('review');const confirm=c.options!().find(x=>x.startsWith('confirm:'))!;await c.run('cancel');expect((await c.run(confirm)).ok).toBe(false);
 await c.run('review');const expired=c.options!().find(x=>x.startsWith('confirm:'))!;const now=Date.now();vi.spyOn(Date,'now').mockReturnValue(now+120001);expect((await c.run(expired)).ok).toBe(false);vi.restoreAllMocks();expect(fetcher).not.toHaveBeenCalled();
});
