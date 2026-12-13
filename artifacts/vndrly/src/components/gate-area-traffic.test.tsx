import React from 'react';
import {render,screen,fireEvent,waitFor,cleanup,within} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({request:vi.fn(),checkout:vi.fn(),data:{} as any,helper:null as any,pending:undefined as Promise<unknown> | undefined}));
vi.mock('@/components/next-steps',()=>({useNextSteps:()=>mocks.helper}));
vi.mock('@/hooks/use-auth',()=>({useAuth:()=>({user:{userId:1}})}));
vi.mock('react-i18next',()=>({useTranslation:()=>({i18n:{language:'en'}})}));
vi.mock('@/lib/change-over-api',()=>({changeOverRequest:(path:string,body?:any)=>body?mocks.request(path,body):mocks.pending??Promise.resolve({canManage:true,movementGateIds:(mocks.data.gates??[]).filter((g:any)=>g.active!==false).map((g:any)=>g.id),...mocks.data})}));
vi.mock('@/lib/visits-api',()=>({visitsApi:{gateCheckOut:mocks.checkout}}));
vi.mock('./work-hub/chrome',()=>({BrandedSelect:(props:any)=><select {...props}/>}));
import {GateAreaTraffic,GateMovementLocationSummary,gateCheckInDestinationDefaults,parallelGateGroup} from './gate-area-traffic';
import { GuidedTargetProvider, GuidanceTargetStatus } from './guided-target';
import type { GateAreaTrafficResponse } from '@workspace/gate-booth';
beforeEach(()=>{mocks.helper=null;mocks.pending=undefined;Object.defineProperty(navigator,'onLine',{value:true,configurable:true});});
afterEach(()=>{cleanup();vi.clearAllMocks();});
const gates=[{id:'main',name:'Main',active:true,topology:null},{id:'one',name:'Well 1',active:true,topology:{area:'Area 1'}},{id:'two',name:'Well 2',active:true,topology:{area:'Area 2'}}];
const visit=(id:number,current:string,expected:string|null=null,exit=false)=>({id,firstName:'Visitor'+id,lastName:'Test',movements:[],checkOutTime:null,presence:{currentGateId:current,expectedGateId:expected,expectedSiteExit:exit,label:'On site'}});
function show(gateId:string,view:any,showDestinationControls=true){render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateAreaTraffic siteId={1} gateId={gateId} view={view} showDestinationControls={showDestinationControls}/></QueryClientProvider>);}
it('shows on-site visits without a loading message when it is disabled', async () => {
 mocks.data = {gates,visits:[visit(1,'one')]};
 render(<QueryClientProvider client={new QueryClient()}><GateAreaTraffic siteId={1} gateId="one" view="on_site" showLoadingMessage={false}/></QueryClientProvider>);
 expect(screen.queryByText('Loading site movements…')).toBeNull();
 expect(await screen.findByText('Visitor1 Test')).toBeTruthy();
});
it('shows recent visits for search while keeping actions disabled until the live response', async () => {
 let resolve!: (value:unknown) => void;
 mocks.pending = new Promise(done => { resolve = done; });
 const preview: GateAreaTrafficResponse = {
  gates: [{id:'one',name:'Well 1',siteId:1,latitude:null,longitude:null,version:1,active:true,
    topology:{kind:'series',area:'Area 1',parentGateId:null,parallelGateId:null}}],
  visits: [{...visit(1,'one'),company:null,vehiclePlate:null}],
  canManage: false,
  movementGateIds: [],
 };
 render(<QueryClientProvider client={new QueryClient()}><GateAreaTraffic siteId={1} gateId="one" view="on_site" preview={preview} /></QueryClientProvider>);
 expect(screen.getByText('Visitor1 Test')).toBeTruthy();
 expect((screen.getByRole('button',{name:'Check out'}) as HTMLButtonElement).disabled).toBe(true);
 resolve({...preview,visits:[visit(2,'one')],movementGateIds:['one']});
 expect(await screen.findByText('Visitor2 Test')).toBeTruthy();
 expect(screen.queryByText('Visitor1 Test')).toBeNull();
 expect((screen.getByRole('button',{name:'Check out'}) as HTMLButtonElement).disabled).toBe(false);
});
it('shows only this secure area then lets the gatekeeper find an unexpected arrival already on site',async()=>{
 mocks.data={gates,visits:[visit(1,'one'),visit(2,'two')]};show('one','on_site');await screen.findByText('Visitor1 Test');expect(screen.queryByText('Visitor2 Test')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:/Find someone/}));await screen.findByText('Visitor2 Test');
 const second=screen.getByText('Visitor2 Test').closest('article')!;fireEvent.click(within(second).getByRole('button',{name:'Confirm arrival'}));await waitFor(()=>expect(mocks.request).toHaveBeenCalledWith('/movements',expect.objectContaining({visitId:2,gateId:'one',kind:'enter'})));
});
it('uses the established site checkout for an expected Main Gate departure',async()=>{
 mocks.checkout.mockResolvedValue({});mocks.data={gates,visits:[visit(3,'main',null,true)]};show('main','departures');fireEvent.click(await screen.findByRole('button',{name:'Check out'}));fireEvent.click(screen.getByRole('button',{name:'Confirm'}));await waitFor(()=>expect(mocks.checkout).toHaveBeenCalledWith(3,undefined,undefined,undefined,'main'));expect(mocks.request).not.toHaveBeenCalled();
});
it('does not invent an expected arrival at a different secure area',async()=>{mocks.data={gates,visits:[visit(4,'one','two'),visit(5,'main',null,true)]};show('two','arrivals');await screen.findByText('Visitor4 Test');expect(screen.queryByText('Visitor5 Test')).toBeNull();});

it('keeps confirmed arrivals neutral and restricts their controls to the responsible gate',async()=>{
 const arrived=visit(6,'one');arrived.movements=[{operationId:'arrival',kind:'enter',gateId:'one',gateName:'Well 1',area:'Area 1',destination:'remain',at:new Date().toISOString()}] as any;
 mocks.data={gates,visits:[arrived]};show('one','arrivals');const row=(await screen.findByText('Visitor6 Test')).closest('article')!;
 expect(row.className).not.toContain('gate-movement-pending');expect(screen.queryByRole('button',{name:'Confirm arrival'})).toBeNull();expect(screen.getByRole('button',{name:'Check out'})).toBeTruthy();
});
it('marks expected arrivals pending and confirms only at their destination gate',async()=>{
 mocks.data={gates,visits:[{...visit(7,'main','one'),entryGateId:'main',movements:[{kind:'route',gateId:'main',area:'',destinationGateId:'one'}]}]};show('one','on_site');const row=(await screen.findByText('Visitor7 Test')).closest('article')!;expect(row.className).toContain('gate-movement-pending');
 fireEvent.click(screen.getByRole('button',{name:'Confirm arrival'}));await waitFor(()=>expect(mocks.request).toHaveBeenCalledWith('/movements',expect.objectContaining({visitId:7,gateId:'one',kind:'enter'})));
});
it('offers outer checkout for both early turnaround and a missed inner departure',async()=>{
 mocks.data={gates,visits:[visit(8,'main','one'),visit(9,'one')]};show('main','on_site');await screen.findByText('Visitor8 Test');const rows=screen.getAllByRole('article');expect(rows[0].querySelector('button')?.textContent).toBe('Check out');expect(Array.from(rows[1].querySelectorAll('button'), button => button.textContent)).toEqual(['Check out','Edit']);
});
it('lets an inner gate record an unexpected departure without a separately invented arrival',async()=>{
 mocks.data={gates,visits:[visit(91,'main')]};mocks.request.mockResolvedValue({});show('one','on_site');
 fireEvent.click(await screen.findByRole('button',{name:/Find someone/}));await screen.findByText('Visitor91 Test');
 fireEvent.change(screen.getByRole('combobox'),{target:{value:'remain'}});fireEvent.click(screen.getByRole('button',{name:'Check out'}));fireEvent.click(screen.getByRole('button',{name:'Confirm'}));
 await waitFor(()=>expect(mocks.request).toHaveBeenCalledWith('/movements',expect.objectContaining({visitId:91,gateId:'one',kind:'leave',destination:'remain'})));
});
it('offers an ungated named destination on inner checkout using the destination contract',async()=>{
 mocks.data={gates:[{...gates[0],topology:{area:'',destinations:[{id:'yard',name:'Equipment yard',gateId:null}]}},{...gates[1],topology:{area:'Area 1',parentGateId:'main'}}],visits:[visit(10,'one')]};show('one','on_site');await screen.findByText('Visitor10 Test');fireEvent.change(screen.getByRole('combobox'),{target:{value:'yard'}});fireEvent.click(screen.getByRole('button',{name:'Check out'}));fireEvent.click(screen.getByRole('button',{name:'Confirm'}));await waitFor(()=>expect(mocks.request).toHaveBeenCalledWith('/movements',expect.objectContaining({kind:'leave',destinationId:'yard'})));
});
it('shows a stale-state failure and refreshes the queue',async()=>{
 mocks.request.mockRejectedValueOnce(new Error('Presence changed. Refresh and try again.'));
 mocks.data={gates,visits:[visit(11,'main','one')]};show('one','arrivals');fireEvent.click(await screen.findByRole('button',{name:'Confirm arrival'}));await waitFor(()=>expect((screen.getByRole('button',{name:'Confirm arrival'}) as HTMLButtonElement).disabled).toBe(false));expect(mocks.request).toHaveBeenCalledTimes(1);expect(screen.getByRole('alert').textContent).toBe('Presence changed. Refresh and try again.');expect(screen.getByRole('button',{name:'Confirm arrival'}).hasAttribute('disabled')).toBe(false);
});
it('words a failed site checkout plainly instead of showing the HTTP status',async()=>{
 mocks.checkout.mockRejectedValueOnce(new Error('HTTP 500'));mocks.data={gates,visits:[visit(14,'main',null,true)]};show('main','departures');
 fireEvent.click(await screen.findByRole('button',{name:'Check out'}));fireEvent.click(screen.getByRole('button',{name:'Confirm'}));
 await waitFor(()=>expect((screen.getByRole('button',{name:'Check out'}) as HTMLButtonElement).disabled).toBe(false));expect(mocks.checkout).toHaveBeenCalledTimes(1);expect(screen.getByRole('alert').textContent).toBe('We hit a snag on our end. Please try again in a moment.');expect(screen.queryByText('HTTP 500')).toBeNull();
 expect(screen.getByRole('alert').hasAttribute('data-native-entry-error')).toBe(true);
 expect(screen.getByText('Visitor14 Test')).toBeTruthy();
 mocks.checkout.mockResolvedValueOnce({id:14});
 fireEvent.click(screen.getByRole('button',{name:'Check out'}));fireEvent.click(screen.getByRole('button',{name:'Confirm'}));
 await waitFor(()=>expect(mocks.checkout).toHaveBeenCalledTimes(2));
 expect(await screen.findByRole('status')).toBeTruthy();
 expect(screen.getByRole('status').textContent).toBe('Movement recorded.');
 expect(screen.queryByRole('alert')).toBeNull();
});

it('shows last confirmed location separately from intended destination and disclaims live GPS',async()=>{
 const v=visit(12,'main','one');Object.assign(v.presence,{lastConfirmedGateId:'main',lastConfirmedLocation:'Warwick Completions 1',intendedDestination:'Warwick Roman Completions 2'});mocks.data={gates,visits:[v]};
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateMovementLocationSummary siteId={1} gateId="one"/></QueryClientProvider>);
 await screen.findByText('Last confirmed location: Warwick Completions 1');expect(screen.getByText('Intended destination: Warwick Roman Completions 2')).toBeTruthy();expect(screen.getByText(/not live GPS/)).toBeTruthy();
});

it('defaults the sole active child without inventing a choice when several children exist',()=>{
 const child={...gates[1],topology:{area:'Area 1',parentGateId:'main'}};expect(gateCheckInDestinationDefaults([gates[0],child] as any,'main')).toEqual({destinationGateId:'one',destinationId:undefined});
 expect(gateCheckInDestinationDefaults([gates[0],child,{...gates[2],topology:{area:'Area 2',parentGateId:'main'}}] as any,'main').destinationGateId).toBeUndefined();
});
it('respects an explicit named default including an ungated destination',()=>{
 const main={...gates[0],topology:{destinations:[{id:'yard',name:'Equipment yard',gateId:null},{id:'well',name:'Well',gateId:'one'}],defaultDestinationId:'yard'}};
 expect(gateCheckInDestinationDefaults([main] as any,'main')).toEqual({destinationId:'yard',destinationGateId:undefined});
});
it('routes or clears a pending destination from the outer gate without an inner confirmation',async()=>{
 mocks.data={gates:[gates[0],{...gates[1],topology:{area:'Area 1',parentGateId:'main'}}],visits:[visit(13,'main','one')]};show('main','on_site');await screen.findByText('Visitor13 Test');
 fireEvent.click(screen.getByRole('button',{name:'Set destination'}));await waitFor(()=>expect(mocks.request).toHaveBeenCalledWith('/movements',expect.objectContaining({visitId:13,kind:'route',destination:'remain'})));
 fireEvent.change(screen.getByRole('combobox'),{target:{value:'one'}});fireEvent.click(screen.getByRole('button',{name:'Set destination'}));await waitFor(()=>expect(mocks.request).toHaveBeenCalledWith('/movements',expect.objectContaining({visitId:13,kind:'route',destinationGateId:'one'})));
});
it.each(['main', 'one'])('moves %s visit actions into the former destination row', async gateId => {
 const child = {...gates[1], topology:{area:'Area 1',parentGateId:'main'}};
 mocks.data = {gates:[gates[0],child],visits:[{...visit(13,gateId),company:'Test Hauling',vehiclePlate:'TEST13',checkInTime:new Date().toISOString()}]};
 show(gateId,'on_site',false);
 const row = (await screen.findByText('Visitor13 Test')).closest('article')!;
 const actions = within(row).getByText(/Movement history/).closest('details')!.previousElementSibling as HTMLElement;
 const card = within(row);
 expect(card.queryByText('Next destination')).toBeNull();
 expect(card.queryByText('Remaining on site')).toBeNull();
 expect(card.queryByRole('button',{name:'Set destination'})).toBeNull();
 expect(actions.contains(card.getByRole('button',{name:'Edit'}))).toBe(true);
 const title = card.getByRole('heading',{name:'Visitor13 Test'});
 expect(title.nextElementSibling?.textContent).toMatch(/^Test Hauling · TEST13 · Time on site: \d+:\d{2} · On site$/);
 expect(title.nextElementSibling?.nextElementSibling).toBeNull();
 expect(within(actions).queryByRole('heading')).toBeNull();
 fireEvent.click(within(actions).getByRole('button',{name:'Check out'}));
 expect(within(actions).getByRole('button',{name:'Confirm'})).toBeTruthy();
 fireEvent.click(within(actions).getByRole('button',{name:'Cancel'}));
 expect(card.getByRole('heading',{name:'Visitor13 Test'})).toBe(title);
 expect(within(actions).getByRole('button',{name:'Check out'})).toBeTruthy();
});
it('supports an ungated-only destination configuration and shows the early-exit audit note',async()=>{
 const v=visit(14,'main');v.movements=[{operationId:'exit',kind:'site_exit',gateId:'main',gateName:'Main',at:new Date().toISOString(),destination:'site_exit',note:'Exited before inner arrival'}] as any;
 mocks.data={gates:[{...gates[0],topology:{area:'',destinations:[{id:'yard',name:'Equipment yard',gateId:null}]}}],visits:[v]};show('main','on_site');await screen.findByText('Visitor14 Test');expect(screen.getByText(/Exited before inner arrival/)).toBeTruthy();
 fireEvent.change(screen.getByRole('combobox'),{target:{value:'yard'}});fireEvent.click(screen.getByRole('button',{name:'Set destination'}));await waitFor(()=>expect(mocks.request).toHaveBeenCalledWith('/movements',expect.objectContaining({kind:'route',destinationId:'yard'})));
});
it('allows checkout at a parallel gate for confirmed presence in the same area',async()=>{
 mocks.data={gates:[gates[0],gates[1],{...gates[2],topology:{area:'Area 1',kind:'parallel',parallelGateId:'one'}}],visits:[visit(15,'one')]};show('two','on_site');await screen.findByText('Visitor15 Test');expect(screen.queryByRole('button',{name:'Confirm arrival'})).toBeNull();fireEvent.click(screen.getByRole('button',{name:'Check out'}));fireEvent.click(screen.getByRole('button',{name:'Confirm'}));await waitFor(()=>expect(mocks.request).toHaveBeenCalledWith('/movements',expect.objectContaining({visitId:15,gateId:'two',kind:'leave'})));
});
it('does not offer confirmation at a parallel gate when arrival is assigned to its sibling',async()=>{
 mocks.data={gates:[gates[0],gates[1],{...gates[2],topology:{area:'Area 1',kind:'parallel',parallelGateId:'one'}}],visits:[visit(16,'main','one')]};show('two','arrivals');await screen.findByText('No internal movements in this queue.');expect(screen.queryByRole('button',{name:'Confirm arrival'})).toBeNull();
});

it('shares outer visits across an undirected parallel gate group in both directions',async()=>{
 const sibling={...gates[0],id:'side',name:'Side',topology:{area:'',parallelGateId:'main'}};
 const first={...visit(17,'main'),entryGateId:'main'},second={...visit(18,'side'),entryGateId:'side'};mocks.data={gates:[...gates,sibling],visits:[first,second]};
 show('main','on_site');await screen.findByText('Visitor17 Test');expect(screen.getByText('Visitor18 Test')).toBeTruthy();cleanup();show('side','on_site');await screen.findByText('Visitor18 Test');expect(screen.getByText('Visitor17 Test')).toBeTruthy();
});
it('resolves parallel gate groups transitively and excludes unrelated roots',()=>{
 const chain=[{id:'a',topology:null},{id:'b',topology:{parallelGateId:'a'}},{id:'c',topology:{parallelGateId:'b'}},{id:'other',topology:null}] as any;
 expect([...parallelGateGroup(chain,'a')].sort()).toEqual(['a','b','c']);expect([...parallelGateGroup(chain,'c')].sort()).toEqual(['a','b','c']);
});

function guide(key:string,vehicleId:number,stationId='one') {
 mocks.helper={enabled:true,selected:{id:key,context:{siteId:1,stationId,vehicleId}},recordCompletion:vi.fn().mockResolvedValue(true),updateHelperStep:vi.fn(),startHelper:vi.fn()};
}
function guidedShow(gateId:string,view:any) {
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GuidedTargetProvider scope="company:1" active><GateAreaTraffic siteId={1} gateId={gateId} view={view}/><GuidanceTargetStatus/></GuidedTargetProvider></QueryClientProvider>);
}
it('targets only the selected saved inner arrival and records completion only after its movement saves',async()=>{
 guide('gate-inner-arrival',71);mocks.data={gates,canManage:true,visits:[visit(71,'main','one'),visit(72,'main','one')]};
 let saved!:(value:any)=>void;mocks.request.mockImplementationOnce(()=>new Promise(resolve=>{saved=resolve;}));guidedShow('one','arrivals');
 const row=(await screen.findByText('Visitor71 Test')).closest('article')!;
 expect(row.getAttribute('data-guidance-scope')).toBe('gate-guide:movement:1:one:71');
 expect(row.querySelector('[data-guidance-id="enter"]')).toBeTruthy();
 await screen.findByText(/Confirm this selected vehicle has physically arrived/);
 fireEvent.click(row.querySelector('[data-guidance-id="enter"]')!);
 expect(mocks.helper.recordCompletion).not.toHaveBeenCalled();
 saved({});await waitFor(()=>expect(mocks.helper.recordCompletion).toHaveBeenCalledWith('gate-inner-arrival',{recordType:'gate-visit',recordId:71,siteId:1}));
});
it('keeps failed and offline movements from advancing the helper',async()=>{
 guide('gate-inner-arrival',73);mocks.data={gates,canManage:true,visits:[visit(73,'main','one')]};mocks.request.mockRejectedValueOnce(new Error('Save failed'));guidedShow('one','arrivals');
 fireEvent.click(await screen.findByRole('button',{name:'Confirm arrival'}));await waitFor(()=>expect((screen.getByRole('button',{name:'Confirm arrival'}) as HTMLButtonElement).disabled).toBe(false));expect(mocks.request).toHaveBeenCalledTimes(1);expect(screen.getByRole('alert').textContent).toBe('Save failed');expect(mocks.helper.recordCompletion).not.toHaveBeenCalled();
 Object.defineProperty(navigator,'onLine',{value:false,configurable:true});fireEvent.click(screen.getByRole('button',{name:'Confirm arrival'}));expect(mocks.request).toHaveBeenCalledTimes(1);expect(mocks.helper.recordCompletion).not.toHaveBeenCalled();
});
it.each([['gate-early-turnaround',true],['gate-vehicle-check-out',false]] as const)('uses the actual saved outer checkout finishline for %s',async(key,early)=>{
 guide(key,74,'main');mocks.data={gates,canManage:true,visits:[visit(74,'main',early?'one':null,!early)]};mocks.checkout.mockResolvedValueOnce({id:74,checkOutTime:new Date().toISOString()});guidedShow('main',early?'on_site':'departures');
 fireEvent.click(await screen.findByRole('button',{name:'Check out'}));fireEvent.click(screen.getByRole('button',{name:'Confirm'}));await waitFor(()=>expect(mocks.helper.recordCompletion).toHaveBeenCalledWith(key,{recordType:'gate-visit',recordId:74,siteId:1}));
});
it('requires an explicit finder selection and saved re-entry before completing a return to inner',async()=>{
 guide('gate-return-to-inner',75);const returning=visit(75,'main',null,true);returning.movements=[{operationId:'first-enter',kind:'enter',gateId:'one',gateName:'Well 1',area:'Area 1',destination:'remain',at:'2026-11-09T06:00:00Z'},{operationId:'left-inner',kind:'leave',gateId:'one',gateName:'Well 1',area:'Area 1',destination:'site_exit',at:'2026-11-09T07:00:00Z'}] as any;
 mocks.data={gates,canManage:true,visits:[returning]};mocks.request.mockResolvedValueOnce({});guidedShow('one','on_site');
 await screen.findByText(/Open the existing on-site vehicle list/);expect(screen.queryByText('Visitor75 Test')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:/Find someone already/}));const row=(await screen.findByText('Visitor75 Test')).closest('article')!;
 expect(mocks.helper.recordCompletion).not.toHaveBeenCalled();fireEvent.click(row.querySelector('[data-guidance-id="enter"]')!);
 await waitFor(()=>expect(mocks.helper.recordCompletion).toHaveBeenCalledWith('gate-return-to-inner',{recordType:'gate-visit',recordId:75,siteId:1}));
});
it('waits for the outer colleague after saved inner departure without claiming final checkout or changing gate',async()=>{
 guide('gate-vehicle-check-out',76);const exiting={...visit(76,'one'),entryGateId:'main'};mocks.data={gates,canManage:true,visits:[exiting]};mocks.request.mockResolvedValueOnce({});guidedShow('one','on_site');
 fireEvent.click(await screen.findByRole('button',{name:'Check out'}));fireEvent.click(screen.getByRole('button',{name:'Confirm'}));await waitFor(()=>expect(mocks.helper.updateHelperStep).toHaveBeenCalledWith('gate-vehicle-check-out',expect.objectContaining({action:null,message:expect.stringContaining('Keep your current watch')})));
 expect(mocks.helper.recordCompletion).not.toHaveBeenCalled();
});
it('does not guide a revoked reader or a different selected gate',async()=>{
 guide('gate-inner-arrival',77,'two');mocks.data={gates,canManage:false,visits:[visit(77,'main','one')]};guidedShow('one','arrivals');await screen.findByText('Visitor77 Test');
 expect(screen.queryByText(/Confirm this selected vehicle has physically arrived/)).toBeNull();
});

it('disables movement writes for view-only readers',async()=>{
 mocks.data={canManage:false,movementGateIds:[],gates,visits:[visit(1,'main',null,true)]};show('main','departures');
 const button=await screen.findByRole('button',{name:'Check out'});expect((button as HTMLButtonElement).disabled).toBe(true);fireEvent.click(button);
 expect(mocks.checkout).not.toHaveBeenCalled();expect(screen.getByRole('status').textContent).toMatch(/View only.*permission/);
});

it('allows an assigned gatekeeper to record movement without topology administration',async()=>{
 mocks.checkout.mockResolvedValue({});mocks.data={canManage:false,movementGateIds:['main'],gates,visits:[visit(3,'main',null,true)]};
 show('main','departures');fireEvent.click(await screen.findByRole('button',{name:'Check out'}));fireEvent.click(screen.getByRole('button',{name:'Confirm'}));
 await waitFor(()=>expect(mocks.checkout).toHaveBeenCalledWith(3,undefined,undefined,undefined,'main'));
});

it.each([true,false])('honors showStatusMessages=%s for offline and read-only guards',async(showStatusMessages)=>{
 Object.defineProperty(navigator,'onLine',{value:false,configurable:true});
 mocks.data={gates,movementGateIds:[],visits:[visit(91,'main',null,true)]};
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateAreaTraffic siteId={1} gateId="main" view="departures" showStatusMessages={showStatusMessages}/></QueryClientProvider>);
 const button=await screen.findByRole('button',{name:'Check out'});
 expect((button as HTMLButtonElement).disabled).toBe(true);
 if(showStatusMessages)expect(screen.getByRole('status').textContent).toMatch(/No connection.*cannot be saved/);
 else expect(screen.queryByRole('status')).toBeNull();
 Object.defineProperty(navigator,'onLine',{value:true,configurable:true});
 fireEvent(window,new Event('online'));
 if(showStatusMessages)expect(screen.getByRole('status').textContent).toMatch(/View only.*permission/);
 else expect(screen.queryByRole('status')).toBeNull();
 fireEvent.click(button);expect(mocks.checkout).not.toHaveBeenCalled();
});
it('keeps failed action feedback visible when routine status messages are hidden, without dropping the visit',async()=>{
 mocks.checkout.mockRejectedValueOnce(new Error('HTTP 500'));mocks.data={gates,visits:[visit(92,'main',null,true)]};
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateAreaTraffic siteId={1} gateId="main" view="departures" showStatusMessages={false}/></QueryClientProvider>);
 fireEvent.click(await screen.findByRole('button',{name:'Check out'}));fireEvent.click(screen.getByRole('button',{name:'Confirm'}));
 await waitFor(()=>expect((screen.getByRole('button',{name:'Check out'}) as HTMLButtonElement).disabled).toBe(false));
 expect(mocks.checkout).toHaveBeenCalledTimes(1);expect(screen.getByText('Visitor92 Test')).toBeTruthy();
 expect(screen.getByRole('alert').textContent).toMatch(/snag|could not|try again/i);expect(screen.queryByText('HTTP 500')).toBeNull();
});
