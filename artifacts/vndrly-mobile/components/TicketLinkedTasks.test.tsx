import React from 'react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
const request=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/api',()=>({apiFetch:request}));
vi.mock('@/lib/auth',()=>({captureAuthScope:()=>({generation:1})}));
vi.mock('@/hooks/use-auth',()=>({useAuth:()=>({user:{id:7,vendorId:2},activeMembershipId:3})}));
vi.mock('@/hooks/useColors',()=>({useColors:()=>({primary:'#00bdd5'})}));
vi.mock('react-i18next',()=>({useTranslation:()=>({i18n:{language:'en'}})}));
vi.mock('expo-crypto',()=>({randomUUID:()=> '00000000-0000-4000-8000-000000000001'}));
vi.mock('./work-hub/CalendarStaffingControls',()=>({
 StaffingNote:({children}:any)=><p>{children}</p>,
 StaffingInput:({label,value,onChange}:any)=><input aria-label={label} value={value} onChange={e=>onChange(e.target.value)}/>,
 StaffingDateField:({label,value,onChange}:any)=><input aria-label={label} value={value} onChange={e=>onChange(e.target.value)}/>,
 StaffingSelect:({label,value,onChange,options}:any)=><select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>{options.map((option:any)=><option key={option.value} value={option.value}>{option.label}</option>)}</select>,
}));
import TicketLinkedTasks from './TicketLinkedTasks';
const clients:QueryClient[]=[];
afterEach(()=>{cleanup();clients.splice(0).forEach(client=>client.clear());request.mockReset();});
it('preserves each worker and date while saving only the current workers additional contribution',async()=>{
 const rows=[7,8,9].map((id,index)=>({id:`task-${id}`,title:`Work ${id}`,description:null,minutesWorked:60,version:3,owner:{type:'vendor',id:2},canContribute:id===7,services:[{id:8,code:'W-01',name:'Welding',description:'Pipe weld'}],contributions:[{serviceId:8,workedOn:`2026-12-${12+index}`,minutesWorked:60,notes:`Weld ${index+1}`,actorUserId:id,actorName:`Worker ${id}`,recordedAt:'2026-12-15T00:00:00Z'}]}));
 request.mockImplementation(async(_path,options)=>options?.method?{resource:{taskId:'task-7'}}:rows);
 const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});clients.push(client);
 render(<QueryClientProvider client={client}><TicketLinkedTasks ticketId={42}/></QueryClientProvider>);
 await screen.findByText('Work 7');
 for(const id of [7,8,9])expect(screen.getByText(new RegExp(`Worker ${id} · 2026-12-`))).toBeTruthy();
 expect(screen.getAllByRole('button',{name:'Add my work'})).toHaveLength(1);
 fireEvent.click(screen.getByRole('button',{name:'Add my work'}));
 fireEvent.change(screen.getByLabelText('Date performed'),{target:{value:'2026-12-15'}});
 fireEvent.change(screen.getByLabelText('Minutes worked'),{target:{value:'45'}});
 fireEvent.change(screen.getByLabelText('Work performed'),{target:{value:'Additional weld'}});
 fireEvent.click(screen.getByRole('button',{name:'Save work'}));
 await waitFor(()=>expect(request.mock.calls.some(([,options])=>options?.method==='POST')).toBe(true));
 const writes=request.mock.calls.filter(([,options])=>options?.method);
 expect(writes).toHaveLength(1);expect(writes[0][0]).toBe('/api/work-hub/tasks/task-7/work-contributions');
 expect(JSON.parse(writes[0][1].body)).toMatchObject({expectedVersion:3,payload:{serviceId:8,workedOn:'2026-12-15',minutesWorked:45,notes:'Additional weld'}});
 expect(JSON.parse(writes[0][1].body).payload).not.toHaveProperty('actorUserId');
});
