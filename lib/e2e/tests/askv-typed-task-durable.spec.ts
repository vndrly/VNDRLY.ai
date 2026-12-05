import {randomUUID} from 'node:crypto';
import {test,expect} from '@playwright/test';
import {assertFreshLocalTestDatabaseEnvironment} from '../../../scripts/fresh-test-database.mjs';
import {createPool,hashPassword} from '../helpers/db';
import {createUser,createVendor,createUserOrgMembership,createVendorPerson,setActiveMembership} from '../helpers/fixtures';
import {loginAsVendor} from '../helpers/auth';

// This is real rendered UI + SSE + production coordinator/domain HTTP + SQL.
// Only model responses are deterministic; it is not real-model or physical-iOS proof.
// The default browser suite discovers but explicitly skips this specialized fixture.
test('typed task preview saves only after rendered Confirm and survives reload',async({page},testInfo)=>{
 test.skip(testInfo.project.metadata.typedAskVFixture!==true,'Requires askv-typed.playwright.config.ts and its isolated deterministic provider preload');
 assertFreshLocalTestDatabaseEnvironment(process.env);
 const mobile=testInfo.project.metadata.surface==='iphone-web-preview';
 const pool=createPool(),id=randomUUID(),title=`Synthetic typed UI task ${id}`;
 const username=`typed-ui-${id}@example.invalid`,password=`Fixture-${id}`;
 try{
  const identity=(await pool.query('SELECT current_database() AS name,host(inet_server_addr()) AS address')).rows[0];
  expect(identity).toEqual({name:process.env.VNDRLY_FRESH_TEST_DB_NAME,address:'127.0.0.1'});
  const vendor=await createVendor(pool,{name:`Synthetic typed UI ${id}`,contactName:'Fixture',contactEmail:username});
  const user=await createUser(pool,{username,email:username,passwordHash:hashPassword(password),role:'vendor',displayName:'Synthetic typed UI reviewer'});
  const person=await createVendorPerson(pool,{vendorId:vendor.id,userId:user.id,vendorRole:'office',firstName:'Synthetic',lastName:'Reviewer',email:username,isActive:true});
  const membership=await createUserOrgMembership(pool,{userId:user.id,vendorId:vendor.id,orgType:'vendor',role:'admin'});
  await pool.query('UPDATE user_org_memberships SET vendor_people_id=$2 WHERE id=$1',[membership.id,person.id]);
  await pool.query("UPDATE users SET preferred_language='en' WHERE id=$1",[user.id]);
  await setActiveMembership(pool,{userId:user.id,membershipId:membership.id});
  await page.route('**/*',route=>{const host=new URL(route.request().url()).hostname;return ['localhost','127.0.0.1','[::1]'].includes(host)||route.request().url().startsWith('data:')?route.continue():route.abort('blockedbyclient');});
  if(mobile){
   const login=await page.request.post('http://localhost:28099/api/auth/login',{data:{username,password}});expect(login.ok()).toBe(true);
   const account=await login.json();expect(account.vendorId).toBe(vendor.id);expect(account.token).toBeTruthy();
   const {token,...stored}=account;
   // Auth comes from the real login endpoint, in this fresh Playwright tab only.
   await page.addInitScript(({token,stored})=>{if(location.origin==='http://localhost:28081'){sessionStorage.setItem('vndrly.token',token);sessionStorage.setItem('vndrly.user',JSON.stringify(stored));}},{token,stored});
   await page.goto('http://localhost:28081/askv');
   await expect(page.getByTestId('askv-screen')).toBeVisible();
  }else{
   await loginAsVendor(page,{username,password});await page.goto('/work-hub/askv');
  }
  const input=page.getByTestId(mobile?'askv-input':'assistant-input'),send=page.getByTestId(mobile?'askv-send':'assistant-send');
  await expect(input).toBeVisible();
  const count=async()=>(await pool.query('SELECT count(*)::int AS count FROM work_hub_tasks WHERE owner_org_type=\'vendor\' AND owner_org_id=$1 AND title=$2',[vendor.id,title])).rows[0].count;
  expect(await count()).toBe(0);
  const requestMatches=(response:import('@playwright/test').Response)=>response.request().method()==='POST'&&(mobile?new URL(response.url()).pathname==='/api/assistant/chat':/\/api\/assistant\/conversations\/\d+\/messages$/.test(new URL(response.url()).pathname));
  await input.fill(`Create ${title} as an unassigned task with no due date.`);
  const previewResponse=page.waitForResponse(requestMatches);await send.click();
  const preview=await previewResponse;expect(preview.ok()).toBe(true);expect(preview.headers()['content-type']).toContain('text/event-stream');
  // Expo's browser transport can release CDP response bodies before Playwright
  // reads them. Observe network completion plus the actual confirmation control.
  if(mobile)expect(await preview.finished()).toBeNull();
  else{const previewEvents=await preview.text();expect(previewEvents).toContain('event: confirmation');}
  const confirm=mobile?page.getByTestId('askv-confirm'):page.getByRole('button',{name:'Confirm',exact:true});
  await expect(confirm).toBeVisible();expect(await count()).toBe(0);
  await page.screenshot({path:testInfo.outputPath('typed-task-preview.png'),fullPage:true});
  const saveResponse=page.waitForResponse(requestMatches);await confirm.click();
  const saved=await saveResponse;expect(saved.ok()).toBe(true);expect(saved.request().postDataJSON()).toMatchObject({message:'Confirm',confirmationReference:expect.any(String)});
  if(mobile){expect(saved.headers()['content-type']).toContain('text/event-stream');expect(await saved.finished()).toBeNull();}
  else{const savedEvents=await saved.text();expect(savedEvents).toContain('event: done');}
  await expect.poll(count).toBe(1);
  const task=(await pool.query('SELECT id,title,status,assignee_user_id,due_at,owner_org_type,owner_org_id FROM work_hub_tasks WHERE owner_org_id=$1 AND title=$2',[vendor.id,title])).rows[0];
  expect(task).toMatchObject({title,assignee_user_id:null,due_at:null,owner_org_type:'vendor',owner_org_id:vendor.id});
  // Do not infer success from a spinner, toast, or the user's echoed title.
  await expect(page.getByText(`Saved task ${task.id}: ${title}.`,{exact:false})).toBeVisible();
  if(mobile)await expect(input).toBeEditable();
  expect((await pool.query("SELECT count(*)::int AS count FROM work_hub_task_events WHERE task_id=$1 AND event_type='created'",[task.id])).rows[0].count).toBe(1);
  expect((await pool.query("SELECT count(*)::int AS count FROM work_hub_client_operations WHERE user_id=$1 AND operation_id=$2 AND command_kind='task.create'",[user.id,id])).rows[0].count).toBe(1);
  const canonical=await page.request.get(`http://localhost:18080/api/work-hub/tasks?task=${task.id}`,mobile?{headers:{Authorization:`Bearer ${(await page.evaluate(()=>sessionStorage.getItem('vndrly.token')))}`}}:{});
  expect(canonical.ok()).toBe(true);expect(await canonical.json()).toEqual(expect.arrayContaining([expect.objectContaining({id:task.id,title})]));
  await page.reload();await expect(input).toBeVisible();
  expect(await count()).toBe(1);
  await page.screenshot({path:testInfo.outputPath('typed-task-saved.png'),fullPage:true});
  await testInfo.attach('canonical-task-proof',{body:JSON.stringify({surface:mobile?'Expo iPhone web preview':'web',physicalIOS:false,realModel:false,syntheticProvider:true,database:identity.name,task,createdEvents:1,commandReceipts:1}),contentType:'application/json'});
 }finally{await pool.end();}
});
