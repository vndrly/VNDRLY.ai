vi.mock("expo-router",()=>({router:{push:vi.fn(),replace:vi.fn()}}));
import React from 'react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
const state=vi.hoisted(()=>({active:null as string|null,setActive:vi.fn(),request:vi.fn()}));
vi.mock('@/hooks/use-auth',()=>({useAuth:()=>({user:{id:7,activeMembershipId:9}})}));
vi.mock('@/hooks/useColors',()=>({useColors:()=>({primary:'#00a8b8'})}));
vi.mock('@/lib/api',()=>({apiFetch:(...args:unknown[])=>state.request(...args)}));
vi.mock('@/lib/gate-directory',()=>({useGateSelectorOptions:()=>({data:{sites:[{id:11,name:'Authorized site'}],gates:[{id:'gate-1',siteId:11,name:'Outer'}]}})}));
vi.mock('./WorkHubFullscreen',()=>({useWorkHubFullscreen:()=>({active:state.active,setActive:state.setActive})}));
vi.mock('@/components/GateSelectField',()=>({default:({label,value,options,onChange}:any)=><select aria-label={label} value={value} onChange={event=>onChange(event.target.value)}>{options.map((item:any)=><option key={item.value} value={item.value}>{item.label}</option>)}</select>}));
vi.mock('@/components/VendorEditFlyoutNative',()=>({default:({visible,title,children}:any)=>visible?<div role="dialog" aria-label={title}>{children}</div>:null}));
vi.mock('react-native-webview',()=>({WebView:()=>null}));
import NativeSiteAwarenessCard from './NativeSiteAwarenessCard';
afterEach(()=>{cleanup();vi.clearAllMocks();state.active=null;});
function mount(){state.request.mockImplementation(async(path:string)=>path.endsWith('/playback')?{url:'https://example.test/signed.m3u8'}:{gateways:[{status:'online',devices:[{status:'online',channels:[{id:'camera-1',name:'Authorized camera',enabled:true,status:'online'}]}]}]});return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><NativeSiteAwarenessCard/></QueryClientProvider>);}
it('starts with four views and scopes registered cameras to the selected site',async()=>{
 mount();expect(screen.getAllByTestId('native-awareness-player')).toHaveLength(4);
 await waitFor(()=>expect(screen.getAllByRole('option',{name:'Authorized site | Authorized camera'}).length).toBe(4));
 fireEvent.change(screen.getByRole('combobox',{name:'Site | Gate'}),{target:{value:'gate-1'}});
 expect(screen.getAllByTestId('native-awareness-player')).toHaveLength(1);
 expect((screen.getByRole('combobox',{name:'1 through 4'}) as HTMLSelectElement).value).toBe('1');
 await waitFor(()=>expect(state.request).toHaveBeenCalledWith('/api/camera-channels/camera-1/playback',expect.objectContaining({method:'POST'})));
 expect(state.request.mock.calls.every(([path])=>!String(path).includes('/sites/')||path==='/api/sites/11/cameras')).toBe(true);
});
it('opens the chosen view with sound muted and preserves fullscreen controls',async()=>{
 mount();await waitFor(()=>expect(screen.queryByRole('button',{name:'Open Authorized camera in larger view'})).toBeTruthy());
 fireEvent.click(screen.getByRole('button',{name:'Open Authorized camera in larger view'}));
 expect(screen.getByRole('dialog',{name:'Authorized camera'})).toBeTruthy();
 expect(screen.getByRole('button',{name:'Unmute camera sound'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Unmute camera sound'}));
 expect(screen.getByRole('button',{name:'Mute camera sound'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Close'}));
 expect(screen.queryByRole('dialog')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Expand Site awareness to full screen'}));
 expect(state.setActive).toHaveBeenCalledWith('awareness');
});
