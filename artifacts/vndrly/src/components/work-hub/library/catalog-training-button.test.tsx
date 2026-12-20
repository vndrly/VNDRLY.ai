import React from 'react';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {beforeEach,it,expect,vi} from 'vitest';
const state=vi.hoisted(()=>({data:{} as any,send:vi.fn(),reload:vi.fn()}));
vi.mock('./use-library',()=>({useLibrary:()=>({data:state.data,loading:false,error:'',contextKey:'synthetic-company',reload:state.reload})}));
vi.mock('@/lib/work-hub-client',()=>({workHubRequest:state.send}));
vi.mock('@/components/gate-profile-chrome',()=>({ProfileActionButton:({color:_,...props}:any)=><button {...props}/>}));
import CatalogTrainingButton from './catalog-training-button';
beforeEach(()=>{
 vi.clearAllMocks();
 state.data={available:true,assigned:true,sessions:[{id:'s1',title:'Synthetic lesson',minutes:6,objective:'Identify evidence',instruction:'Explanation and worked example',checks:[{id:'q1',prompt:'Which is verified?',options:['Guess','Confirmation']}]}],progress:null};
 state.send.mockResolvedValue({});state.reload.mockResolvedValue({});
});
it('begins an assigned course and opens the actual instruction with interactive retention checks',async()=>{
 render(<CatalogTrainingButton id="VUC001-C04"/>);
 fireEvent.click(screen.getByRole('button',{name:'Start learning'}));
 await screen.findByRole('heading',{name:'Synthetic lesson'});
 expect(state.send).toHaveBeenCalledWith('/catalog/courses/VUC001-C04/instruction',{method:'POST',body:JSON.stringify({action:'start'})});
 fireEvent.click(screen.getByRole('radio',{name:'Confirmation'}));
 fireEvent.click(screen.getByRole('button',{name:'Check answer'}));
 await waitFor(()=>expect(state.send).toHaveBeenLastCalledWith('/catalog/courses/VUC001-C04/instruction',{method:'POST',body:JSON.stringify({action:'answer',sessionId:'s1',questionId:'q1',option:1})}));
});
it('does not start unassigned training',()=>{
 state.data.assigned=false;render(<CatalogTrainingButton id="VUC001-C04"/>);
 expect((screen.getByRole('button',{name:'Start learning'}) as HTMLButtonElement).disabled).toBe(true);
 expect(state.send).not.toHaveBeenCalled();
});
it('offers Continue for saved progress and reports a failed save honestly',async()=>{
 state.data.progress={sessionId:'s1',updatedAt:'2026-11-19T21:00:00Z',reviewed:[],responses:{}};
 state.send.mockRejectedValue(Error('Connection interrupted'));
 render(<CatalogTrainingButton id="VUC001-C04"/>);
 fireEvent.click(screen.getByRole('button',{name:'Continue learning'}));
 expect((await screen.findByRole('alert')).textContent).toContain('Connection interrupted');
 expect(screen.queryByLabelText('Current lesson')).toBeNull();
});

it('opens the saved section immediately on resume without starting or writing progress',()=>{
 state.data.sessions.push({...state.data.sessions[0],id:'s2',title:'Saved second section'});
 state.data.progress={sessionId:'s2',updatedAt:'2026-12-11T15:00:00Z',reviewed:['s1'],responses:{}};
 render(<CatalogTrainingButton id="VUC001-C04" resume/>);
 expect(screen.getByRole('heading',{name:'Saved second section'})).toBeTruthy();
 expect(screen.getByText(/Section 2 of 2/)).toBeTruthy();
 expect(state.send).not.toHaveBeenCalled();
});

it('returns a completed H2S learner to the certification assessment without another save',()=>{
 state.data.progress={sessionId:'s1',updatedAt:'2026-12-15T10:00:00Z',reviewed:['s1'],responses:{q1:{attempts:[{correct:true}]}}};
 render(<CatalogTrainingButton id="VUC003-C02"/>);
 expect(screen.getByRole('link',{name:'Course complete · Return to certification'}).getAttribute('href')).toBe('/vndrly-u/bundle/VUC003');
 expect(state.send).not.toHaveBeenCalled();
});

it('navigates directly from the outline using the saved progress endpoint',async()=>{
 state.data.sessions.push({...state.data.sessions[0],id:'s2',title:'Second lesson',checks:[]});
 state.data.progress={sessionId:'s1',updatedAt:'2026-12-20T10:00:00Z',reviewed:[],responses:{}};
 render(<CatalogTrainingButton id="VUC001-C04" resume/>);
 fireEvent.click(screen.getByRole('button',{name:/Second lesson/}));
 await waitFor(()=>expect(state.send).toHaveBeenCalledWith('/catalog/courses/VUC001-C04/instruction',{method:'POST',body:JSON.stringify({action:'visit',sessionId:'s2'})}));
});
it('keeps reviewed lessons distinct from passed knowledge checks',()=>{
 state.data.progress={sessionId:'s1',updatedAt:'2026-12-20T10:00:00Z',reviewed:['s1'],responses:{q1:{attempts:[{correct:false}]}}};
 render(<CatalogTrainingButton id="VUC001-C04" resume/>);
 expect(screen.getByText('1 of 1 lessons reviewed')).toBeTruthy();
 expect(screen.getByText('0 of 1 checks passed')).toBeTruthy();
 expect(screen.getByText('Knowledge checks remaining')).toBeTruthy();
 expect(screen.queryByText('Instruction complete')).toBeNull();
});
it('shows instruction completion only after review and successful checks',()=>{
 state.data.progress={sessionId:'s1',updatedAt:'2026-12-20T10:00:00Z',reviewed:['s1'],responses:{q1:{attempts:[{correct:true}]}}};
 render(<CatalogTrainingButton id="VUC001-C04"/>);
 expect(screen.getByText('Instruction complete')).toBeTruthy();
});
