import React from 'react';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
const {apiFetch}=vi.hoisted(()=>({apiFetch:vi.fn()}));
vi.mock('@/lib/api',()=>({apiFetch}));
vi.mock('@/lib/auth',()=>({captureAuthScope:()=>({generation:1}),isAuthScopeCurrent:()=>true}));
vi.mock('@/hooks/useColors',()=>({useColors:()=>({primary:'#00bdd5'})}));
vi.mock('@/lib/use-form-campaigns',()=>({useFormCampaigns:()=>({contextKey:'7:8',loading:false,error:'',data:{people:[{userId:11,name:'Worker A'}],groups:[{id:'crew-2',name:'Crew B'}],positions:[{id:'operator',label:'Operator',userIds:[11,12]}]}})}));
vi.mock('@/components/DismissibleModal',()=>({default:({visible,children}:any)=>visible?<div role="dialog">{children}</div>:null}));
import CatalogAssign from './CatalogAssign';
afterEach(()=>{cleanup();apiFetch.mockReset();});

it('keeps assignment disabled until a recipient is selected and sends the exact combined audience once',async()=>{
 apiFetch.mockResolvedValue({});
 render(<CatalogAssign id="VUC003-C01" title="Hydrogen Sulfide"/>);
 fireEvent.click(screen.getByRole('button',{name:'Assign'}));
 expect((screen.getByRole('button',{name:'Assign training'}) as HTMLButtonElement).disabled).toBe(true);
 expect(apiFetch).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('checkbox',{name:'Worker A'}));
 fireEvent.click(screen.getByRole('checkbox',{name:'Operator'}));
 fireEvent.click(screen.getByRole('checkbox',{name:'Crew B'}));
 fireEvent.click(screen.getByRole('button',{name:'Assign training'}));
 await waitFor(()=>expect(apiFetch).toHaveBeenCalledOnce());
 expect(apiFetch.mock.calls[0][0]).toBe('/api/work-hub/catalog/training/assign');
 expect(JSON.parse(apiFetch.mock.calls[0][1].body)).toEqual({targetId:'VUC003-C01',audience:{mode:'selected',userIds:[11,12],groupIds:['crew-2']}});
 await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());
});

it('canceling an assignment does not write',()=>{
 render(<CatalogAssign id="VUC003" title="Hydrogen Sulfide"/>);
 fireEvent.click(screen.getByRole('button',{name:'Assign'}));
 expect(screen.getByText('Assign certification')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Cancel'}));
 expect(screen.queryByRole('dialog')).toBeNull();
 expect(apiFetch).not.toHaveBeenCalled();
});
