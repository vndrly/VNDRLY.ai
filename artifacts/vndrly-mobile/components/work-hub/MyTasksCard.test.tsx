import React from 'react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
const {apiFetch,push}=vi.hoisted(()=>({apiFetch:vi.fn(),push:vi.fn()}));
vi.mock('@/lib/api',()=>({apiFetch}));
vi.mock('@/lib/auth',()=>({captureAuthScope:()=>({generation:1}),isAuthScopeCurrent:()=>true}));
vi.mock('@/hooks/use-auth',()=>({useAuth:()=>({user:{id:7,vendorId:8,activeMembershipId:9}})}));
vi.mock('@/hooks/useColors',()=>({useColors:()=>({primary:'#00bdd5',text:'#ececec',border:'#555'})}));
vi.mock('@/components/gate/GateChrome',()=>({useGateCopy:()=>(en:string)=>en}));
vi.mock('expo-router',()=>({router:{push}}));
vi.mock('./WorkHubIcon',()=>({default:()=>null}));
vi.mock('./WorkHubMiniCardButton',()=>({default:({children,onPress,disabled}:any)=><button disabled={disabled} onClick={onPress}>{children}</button>}));
import MyTasksCard from './MyTasksCard';
const planTask={id:'saved-plan',title:'Saved field plan',status:'open',version:4,assigneeUserId:7,createdAt:'2026-12-15T12:00:00Z',description:JSON.stringify({schemaVersion:1,id:'plan-1',steps:[]})};
const projection=(version=4)=>({taskId:'saved-plan',taskVersion:version,executionStarted:false,backgroundExecutionAvailable:false,verifiedCompletionStepIds:[],eligibleStepIds:['read'],overdueStepIds:[],plan:{steps:[{id:'read',specialist:'Work Hub',state:'pending',dependsOn:[],detail:'Read the saved assignment'}]}});
const clients:QueryClient[]=[];
function mount(){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});clients.push(client);return render(<QueryClientProvider client={client}><MyTasksCard/></QueryClientProvider>);}
afterEach(()=>{cleanup();clients.splice(0).forEach(client=>client.clear());apiFetch.mockReset();push.mockReset();});

it('reads the saved plan in place only when requested and makes no operational writes',async()=>{
 apiFetch.mockImplementation(async(path:string)=>path.endsWith('/plan')?projection():[planTask,{...planTask,id:'someone-else',title:'Another worker',assigneeUserId:22}]);
 mount();
 await screen.findByRole('button',{name:'View saved plan'});
 expect(screen.queryByText('Another worker')).toBeNull();
 expect(screen.queryByRole('button',{name:'Create task'})).toBeNull();
 expect(apiFetch.mock.calls.some(([path])=>path.endsWith('/plan'))).toBe(false);
 fireEvent.click(screen.getByRole('button',{name:'View saved plan'}));
 await screen.findByText('Read the saved assignment');
 expect(push).not.toHaveBeenCalled();
 expect(apiFetch.mock.calls.every(([,options])=>!options?.method||options.method==='GET')).toBe(true);
});

it('rejects a plan response for a different task revision',async()=>{
 apiFetch.mockImplementation(async(path:string)=>path.endsWith('/plan')?projection(3):[planTask]);
 mount();
 fireEvent.click(await screen.findByRole('button',{name:'View saved plan'}));
 await waitFor(()=>expect(screen.getByRole('alert').textContent).toContain('The plan changed or access is unavailable.'));
 expect(screen.queryByText('Read the saved assignment')).toBeNull();
});
