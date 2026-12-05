import React from 'react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
const state=vi.hoisted(()=>({canOperate:true,read:vi.fn(),record:vi.fn(),correct:vi.fn()}));
vi.mock('@/hooks/use-auth',()=>({useAuth:()=>({user:{id:7},activeMembershipId:1})}));
vi.mock('@/hooks/useColors',()=>({useColors:()=>({foreground:'#fff',primary:'#f90'})}));
vi.mock('@/hooks/use-gate-operating-context',()=>({useGateOperatingContext:()=>({canOperate:()=>state.canOperate})}));
vi.mock('@/lib/gate-traffic',async()=>({parallelGateGroup:(await import('@workspace/gate-booth')).parallelGateGroup,readGateAreaTraffic:state.read,recordGateMovement:state.record}));
vi.mock('@/lib/gatekeeper',()=>({gatekeeperCheckOut:vi.fn()}));
vi.mock('@/lib/change-over-api',()=>({changeOverRequest:state.correct}));
vi.mock('react-i18next',()=>({useTranslation:()=>({t:(key:string)=>key})}));
vi.mock('./work-hub/WorkHubMiniCardButton',()=>({default:({children,disabled,onPress,testID}:any)=><button data-testid={testID} disabled={disabled} onClick={onPress}>{children}</button>}));
vi.mock('./TogglePillButton',()=>({default:({children,disabled,onPress}:any)=><button disabled={disabled} onClick={onPress}>{children}</button>}));
vi.mock('./DismissibleModal',()=>({default:({children,visible}:any)=>visible?<div>{children}</div>:null}));
vi.mock('./ModalDraft',()=>({ModalPressable:({children,onPress}:any)=><button onClick={onPress}>{children}</button>}));
vi.mock('expo-crypto',()=>({randomUUID:()=> 'stable-operation'}));
import GateAreaTraffic from './GateAreaTraffic';
beforeEach(()=>{state.canOperate=true;state.record.mockReset();state.correct.mockReset();state.correct.mockResolvedValue({});state.read.mockResolvedValue({gates:[{id:'inner',siteId:2,name:'Inner',active:true,topology:{area:'secure',parentGateId:null}}],movementGateIds:['inner'],visits:[{id:4,firstName:'Pat',lastName:'Driver',vehiclePlate:'ABC',checkOutTime:null,movements:[],presence:{currentGateId:null,expectedGateId:'inner',label:'Awaiting arrival'}}]});});
afterEach(cleanup);
function mount(history=false,view:'arrivals'|'on_site'|'departures'='arrivals'){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});return render(<QueryClientProvider client={client}><GateAreaTraffic siteId={2} gateId="inner" history={history} view={view}/></QueryClientProvider>);}
it('browsing another gate cannot record an internal arrival',async()=>{state.canOperate=false;mount();const button=await screen.findByText('Confirm arrival');expect((button as HTMLButtonElement).disabled).toBe(true);fireEvent.click(button);expect(state.record).not.toHaveBeenCalled();});
it('retains operation ID on uncertain-response retry',async()=>{state.record.mockRejectedValueOnce(Error('timeout')).mockResolvedValueOnce({});mount();fireEvent.click(await screen.findByText('Confirm arrival'));await waitFor(()=>expect(state.record).toHaveBeenCalledTimes(1));await waitFor(()=>expect((screen.getByText('Confirm arrival') as HTMLButtonElement).disabled).toBe(false));fireEvent.click(screen.getByText('Confirm arrival'));await waitFor(()=>expect(state.record).toHaveBeenCalledTimes(2));expect(state.record.mock.calls[0][0]).toEqual(state.record.mock.calls[1][0]);expect(state.record.mock.calls[0][0]).toMatchObject({siteId:2,gateId:'inner',visitId:4,kind:'enter',operationId:'stable-operation'});});
it('shows movement history and visit correction controls in the Gate Log card',async()=>{state.read.mockResolvedValueOnce({gates:[{id:'inner',siteId:2,name:'Inner',active:true,topology:{area:'secure',parentGateId:null}}],movementGateIds:['inner'],visits:[{id:4,firstName:'Pat',lastName:'Driver',vehiclePlate:'ABC',checkOutTime:null,movements:[{operationId:'movement-1',kind:'enter',gateId:'inner',gateName:'Inner',area:'secure',destination:'remain',at:'2026-11-23T12:00:00Z'}],presence:{currentGateId:'inner',expectedGateId:null,label:'Inside secure area'}}]});mount(true);await screen.findByText('Pat Driver');expect(screen.getByText('Movement history (1)')).toBeTruthy();fireEvent.click(screen.getByText('Edit'));expect(screen.getByText('Edit visit')).toBeTruthy();expect(screen.getByText('First name')).toBeTruthy();});
it('sends the selected Gate Log visit correction with an operation ID',async()=>{state.read.mockResolvedValueOnce({gates:[{id:'inner',siteId:2,name:'Inner',active:true,topology:{area:'secure',parentGateId:null}}],movementGateIds:['inner'],visits:[{id:4,firstName:'Pat',lastName:'Driver',vehiclePlate:'ABC',checkOutTime:null,movements:[],presence:{currentGateId:'inner',expectedGateId:null,label:'Inside secure area'}}]});mount(true);await screen.findByText('Pat Driver');fireEvent.click(screen.getByText('Edit'));fireEvent.click(screen.getByText('Save'));await waitFor(()=>expect(state.correct).toHaveBeenCalledWith('/visit-corrections',expect.objectContaining({siteId:2,gateId:'inner',visitId:4,action:'edit',operationId:'stable-operation',details:expect.objectContaining({firstName:'Pat',lastName:'Driver'})})));});
it('gives an on-site row a labelled Check out with Confirm, the exit photo action and Edit',async()=>{state.read.mockResolvedValueOnce({gates:[{id:'main',siteId:2,name:'Main',active:true,topology:null},{id:'inner',siteId:2,name:'Inner',active:true,topology:{area:'secure',parentGateId:'main'}}],movementGateIds:['main'],visits:[{id:9,firstName:'Sam',lastName:'Hill',vehiclePlate:'XYZ',checkInTime:'2026-11-28T10:00:00Z',checkOutTime:null,entryGateId:'main',movements:[],presence:{currentGateId:'main',expectedGateId:null,label:'Checked in at Main'}}]});const onSiteExit=vi.fn(async()=>undefined);const client=new QueryClient({defaultOptions:{queries:{retry:false}}});render(<QueryClientProvider client={client}><GateAreaTraffic siteId={2} gateId="main" view="on_site" onSiteExit={onSiteExit} exitAction={id=><button>Exit photo {id}</button>}/></QueryClientProvider>);await screen.findByText('Sam Hill');expect(screen.getByText('Exit photo 9')).toBeTruthy();expect(screen.getByText('Edit')).toBeTruthy();fireEvent.click(screen.getByTestId('gate-checkout-9'));expect(onSiteExit).not.toHaveBeenCalled();fireEvent.click(screen.getByTestId('gate-confirm-checkout-9'));await waitFor(()=>expect(onSiteExit).toHaveBeenCalledWith(9));});

it('shows the outer checkout queue with a ready departure and a regular completed checkout', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const saveCheckout = vi.fn(async () => undefined);
  const ready = {
    id: 11, firstName: "Ready", lastName: "Driver", checkOutTime: null,
    entryGateId: "outer", movements: [{ kind: "leave", gateId: "inner", area: "Yard", destination: "site_exit" }],
    presence: { currentGateId: null, expectedSiteExit: true, lastConfirmedGateId: "inner" },
  };
  state.read.mockResolvedValueOnce({
    gates: [
      { id: "outer", siteId: 2, name: "Outer", topology: null },
      { id: "inner", siteId: 2, name: "Inner", topology: { area: "Yard", parentGateId: "outer" } },
    ],
    movementGateIds: ["outer"],
    visits: [ready, { ...ready, id: 12, firstName: "Completed", checkOutTime: "2026-12-04T19:00:00Z" }],
  });
  render(<QueryClientProvider client={client}>
    <GateAreaTraffic siteId={2} gateId="outer" view="checked_out" onSiteExit={saveCheckout} />
  </QueryClientProvider>);
  expect(await screen.findByText("Ready to check out")).toBeTruthy();
  expect(screen.getByText("Checked Out")).toBeTruthy();
  expect(screen.queryByTestId("gate-checkout-12")).toBeNull();
  fireEvent.click(screen.getByTestId("gate-checkout-11"));
  expect(saveCheckout).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("gate-confirm-checkout-11"));
  await waitFor(() => expect(saveCheckout).toHaveBeenCalledWith(11));
});
