import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {test,expect,type Page} from '@playwright/test';
import {assertFreshLocalTestDatabaseEnvironment} from '../../../scripts/fresh-test-database.mjs';
import {createPool,hashPassword} from '../helpers/db';
import {createPartner,createUser,createUserOrgMembership,setActiveMembership} from '../helpers/fixtures';

// Actual rendered product components -> verified Ask V client intent -> canonical
// HTTP and PostgreSQL. This deliberately does not claim model selection or iOS proof.
const fixtureModule=fileURLToPath(new URL('../helpers/askv-four-gaps-rendered.tsx',import.meta.url)).replaceAll('\\','/');
async function run(page:Page,id:string,value:string){return page.evaluate(async({id,value})=>(window as any).askvFourGaps.run(id,value),{id,value});}
async function controls(page:Page){return page.evaluate(()=>(window as any).askvFourGaps.controls() as Array<{id:string;kind:string;options?:string[];disabled:boolean}>);}
async function readyControl(page:Page,id:string,option?:string){await expect.poll(async()=>{const c=(await controls(page)).find(c=>c.id===id);return !!c&&!c.disabled&&(!option||c.options?.includes(option));}).toBe(true);}
async function confirmToken(page:Page,id:string){await expect.poll(async()=>((await controls(page)).find(c=>c.id===id)?.options??[]).find(v=>v.startsWith('confirm:'))??'').not.toBe('');return ((await controls(page)).find(c=>c.id===id)!.options!).find(v=>v.startsWith('confirm:'))!;}
async function setup(page:Page,mode:string){
 assertFreshLocalTestDatabaseEnvironment(process.env);
 const pool=createPool(),tag=randomUUID(),username=`askv-gaps-${tag}@example.invalid`,password=`Fixture-${tag}`;
 const identity=(await pool.query('SELECT current_database() AS name,host(inet_server_addr()) AS address')).rows[0];
 expect(identity).toEqual({name:process.env.VNDRLY_FRESH_TEST_DB_NAME,address:'127.0.0.1'});
 const partner=await createPartner(pool,{name:`Synthetic gaps ${tag}`,contactName:'Fixture',contactEmail:username});
 const user=await createUser(pool,{username,email:username,passwordHash:hashPassword(password),role:'partner',displayName:'Synthetic gaps reviewer'});
 const membership=await createUserOrgMembership(pool,{userId:user.id,partnerId:partner.id,orgType:'partner',role:'admin'});
 await setActiveMembership(pool,{userId:user.id,membershipId:membership.id});
 await pool.query("UPDATE users SET preferred_language='en',must_change_password=false WHERE id=$1",[user.id]);
 let previousIat:number|undefined;
 const login=async()=>{if(previousIat!==undefined)await expect.poll(()=>Math.floor(Date.now()/1000)).toBeGreaterThan(previousIat);const response=await page.request.post('http://localhost:18080/api/auth/login',{data:{username,password}});expect(response.ok()).toBe(true);const account=await response.json();expect(account.partnerId).toBe(partner.id);if(previousIat!==undefined)expect(account.iat).toBeGreaterThan(previousIat);previousIat=account.iat;};
 await login();
 await page.route('**/*',route=>{const url=new URL(route.request().url());return ['localhost','127.0.0.1','[::1]'].includes(url.hostname)||url.protocol==='data:'?route.continue():route.abort('blockedbyclient');});
 await page.route('**/askv-four-gaps-fixture**',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><html><body><div id="root"></div><script type="module">import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>(type)=>type; window.__vite_plugin_react_preamble_installed__=true;</script><script type="module" src="/@vite/client"></script><script type="module" src="/@fs/${fixtureModule}"></script></body></html>`}));
 const open=async(campaignId?:string)=>{await page.goto(`/askv-four-gaps-fixture?mode=${mode}${campaignId?`&campaignId=${campaignId}`:""}`);await expect(page.getByTestId('askv-four-gaps-ready')).toHaveAttribute('data-user',String(user.id));};
 await open();
 return {pool,tag,user,partner,login,open,identity};
}
async function loseOneCommittedResponse(page:Page,path:string){let lost=false;const bodies:unknown[]=[];
 await page.route(`**${path}`,async route=>{if(route.request().method()!=='POST')return route.continue();bodies.push(route.request().postDataJSON());if(lost)return route.continue();lost=true;const response=await route.fetch();expect(response.ok()).toBe(true);await route.abort('failed');});
 return bodies;
}
for(const loseResponse of [false,true])test(`Add Site actual rendered Ask V save ${loseResponse?'recovers after committed response loss and re-login':'requires one exact confirmation and verifies persistence'}`,async({page},info)=>{
 test.skip(info.project.metadata.askvFourGaps!==true,'Requires dedicated isolated component config');
 const f=await setup(page,'site');const title=`Synthetic Ask V site ${f.tag}`;
 try{
  const count=async()=>(await f.pool.query('SELECT count(*)::int AS count FROM site_locations WHERE partner_id=$1 AND name=$2',[f.partner.id,title])).rows[0].count;
  await readyControl(page,'button-add-site','activate');expect((await run(page,'button-add-site','activate')).ok).toBe(true);
  await readyControl(page,'input-site-name');
  for(const [id,value] of Object.entries({'input-site-name':title,'input-address':'100 Synthetic Test Road, Midland, TX','input-latitude':'31.9973','input-longitude':'-102.0779','input-create-radius-meters':'500','input-create-afe':'SYNTHETIC-E2E'})){expect((await run(page,id,value)).ok,id).toBe(true);await expect(page.getByTestId(id)).toHaveValue(value);}
  expect(await count()).toBe(0);expect((await run(page,'button-submit-site','review')).ok).toBe(true);expect(await count()).toBe(0);
  const token=await confirmToken(page,'button-submit-site');expect((await run(page,'button-submit-site','confirm:wrong')).ok).toBe(false);expect(await count()).toBe(0);
  const bodies=loseResponse?await loseOneCommittedResponse(page,'/api/site-locations'):[];
  const result=await run(page,'button-submit-site',token);
  await expect.poll(count).toBe(1);
  if(loseResponse){
   expect(result.ok).toBe(false);await f.login();await f.open();await readyControl(page,'button-add-site','activate');await run(page,'button-add-site','activate');
   await readyControl(page,'button-submit-site','recover');expect((await run(page,'button-submit-site','recover')).ok).toBe(true);
   expect(bodies).toHaveLength(2);expect((bodies[0] as any).operationId).toBe((bodies[1] as any).operationId);
  }else expect(result).toMatchObject({ok:true,verified:true});
  expect((await run(page,'button-submit-site',token)).ok).toBe(false);
  expect(await count()).toBe(1);
  const site=(await f.pool.query('SELECT id,name,partner_id,address,latitude,longitude,site_radius_meters,afe FROM site_locations WHERE partner_id=$1 AND name=$2',[f.partner.id,title])).rows[0];
  expect(site).toMatchObject({name:title,partner_id:f.partner.id,site_radius_meters:500,afe:'SYNTHETIC-E2E'});
  const canonical=await page.request.get(`http://localhost:18080/api/site-locations/${site.id}`);expect(canonical.ok()).toBe(true);expect(await canonical.json()).toMatchObject({id:site.id,name:title,partnerId:f.partner.id,siteRadiusMeters:500});
  expect((await f.pool.query("SELECT count(*)::int AS count FROM work_hub_client_operations WHERE user_id=$1 AND command_kind='site_location.create'",[f.user.id])).rows[0].count).toBe(1);
  await page.screenshot({path:info.outputPath('site-saved.png'),fullPage:true});await info.attach('site-sql-proof',{body:JSON.stringify({database:f.identity.name,site,oneReceipt:true,responseLoss:loseResponse,realModel:false}),contentType:'application/json'});
 }finally{await f.pool.end();}
});
for(const failure of ['none','create','publish'] as const)test(`Poll rendered Ask V draft and publication ${failure==='none'?'require separate confirmations and canonical readbacks':`recover exact ${failure} after committed response loss and re-login`}`,async({page},info)=>{
 test.skip(info.project.metadata.askvFourGaps!==true,'Requires dedicated isolated component config');
 const loseResponse=failure==='create';const f=await setup(page,'poll');const title=`Synthetic Ask V poll ${f.tag}`;
 try{
  const count=async()=>(await f.pool.query('SELECT count(*)::int AS count FROM work_hub_form_templates WHERE owner_org_type=\'partner\' AND owner_org_id=$1 AND name=$2',[f.partner.id,title])).rows[0].count;
  await readyControl(page,'poll-title');for(const [id,value] of Object.entries({'poll-title':title,'poll-question':'Which synthetic shift?','poll-choices':'Morning\nEvening'})){expect((await run(page,id,value)).ok,id).toBe(true);await expect(page.locator(`#${id}`)).toHaveValue(value);}
  await readyControl(page,'poll-timezone');
  expect((await controls(page)).find(c=>c.id==='poll-timezone')).toMatchObject({kind:'text'});
  expect((await controls(page)).find(c=>c.id==='poll-timezone')?.options).toBeUndefined();
  expect((await run(page,'poll-timezone','Not/A_Real_Zone')).ok).toBe(false);
  expect((await run(page,'poll-timezone','America/Denver')).ok).toBe(true);
  expect(await count()).toBe(0);expect((await run(page,'poll-review','review')).ok).toBe(true);expect(await count()).toBe(0);
  const token=await confirmToken(page,'poll-save');expect((await run(page,'poll-save','confirm:wrong')).ok).toBe(false);expect(await count()).toBe(0);
  const bodies=loseResponse?await loseOneCommittedResponse(page,'/api/work-hub/form-campaigns'):[];
  const result=await run(page,'poll-save',token);await expect.poll(count).toBe(1);
  if(loseResponse){expect(result.ok).toBe(false);await f.login();await f.open();await readyControl(page,'poll-review','recover');expect((await run(page,'poll-review','recover')).ok).toBe(true);expect(bodies).toHaveLength(2);expect((bodies[0] as any).operationId).toBe((bodies[1] as any).operationId);}
  else {expect(result).toMatchObject({ok:true,verified:true});expect(result.message).toContain('not published');}
  expect((await run(page,'poll-save',token)).ok).toBe(false);
  const saved=(await f.pool.query('SELECT id,campaign_config,campaign_state FROM work_hub_form_templates WHERE owner_org_type=\'partner\' AND owner_org_id=$1 AND name=$2',[f.partner.id,title])).rows[0];
  expect(saved.campaign_config).toMatchObject({title,question:'Which synthetic shift?',timezone:'America/Denver'});expect(saved.campaign_state.status).toBe('draft');
  const publishId=`poll-publication-review-${saved.id}`;await readyControl(page,publishId,'review');expect((await run(page,publishId,'review')).ok).toBe(true);
  expect((await f.pool.query('SELECT campaign_state FROM work_hub_form_templates WHERE id=$1',[saved.id])).rows[0].campaign_state.status).toBe('draft');
  const publishToken=await confirmToken(page,`poll-publication-confirm-${saved.id}`);expect((await run(page,`poll-publication-confirm-${saved.id}`,'confirm:wrong')).ok).toBe(false);
  const publicationBodies=failure==='publish'?await loseOneCommittedResponse(page,`/api/work-hub/form-campaigns/${saved.id}/publish`):[];
  const publicationResult=await run(page,`poll-publication-confirm-${saved.id}`,publishToken);
  if(failure==='publish'){
   expect(publicationResult.ok).toBe(false);await f.login();await f.open(saved.id);
   // Canonical state is already published; recovery must remain visibly available.
   await expect.poll(async()=>((await controls(page)).find(c=>c.options?.includes('recover')&&!c.disabled)?.id??'')).not.toBe('');
   const recovery=(await controls(page)).find(c=>c.options?.includes('recover')&&!c.disabled)!.id;
   expect((await run(page,recovery,'recover')).ok).toBe(true);
   expect(publicationBodies).toHaveLength(2);expect((publicationBodies[0] as any).operationId).toBe((publicationBodies[1] as any).operationId);
  }else expect(publicationResult.ok).toBe(true);
  expect((await f.pool.query('SELECT campaign_state FROM work_hub_form_templates WHERE id=$1',[saved.id])).rows[0].campaign_state.status).toBe('published');expect(await count()).toBe(1);
  expect((await run(page,`poll-publication-confirm-${saved.id}`,publishToken)).ok).toBe(false);
  expect((await f.pool.query('SELECT count(*)::int AS count FROM work_hub_form_instances WHERE template_id=$1',[saved.id])).rows[0].count).toBe(1);
  const read=await page.request.get(`http://localhost:18080/api/work-hub/form-campaigns/${saved.id}`);expect(read.ok()).toBe(true);expect(await read.json()).toMatchObject({config:{title},state:{status:'published'}});
  const receipts=(await f.pool.query("SELECT command_kind,count(*)::int AS count FROM work_hub_client_operations WHERE user_id=$1 AND command_kind IN ('campaign.create','campaign.publish') GROUP BY command_kind ORDER BY command_kind",[f.user.id])).rows;
  expect(receipts).toEqual([{command_kind:'campaign.create',count:1},{command_kind:'campaign.publish',count:1}]);
  await page.screenshot({path:info.outputPath('poll-published.png'),fullPage:true});await info.attach('poll-sql-proof',{body:JSON.stringify({database:f.identity.name,campaignId:saved.id,receipts,responseLoss:failure,realModel:false}),contentType:'application/json'});
 }finally{await f.pool.end();}
});
