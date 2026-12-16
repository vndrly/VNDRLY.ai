import React from 'react';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import en from '@/lib/locales/en.json';
const mock=vi.hoisted(()=>({data:null as any,send:vi.fn()}));
vi.mock('@/lib/use-form-campaigns',()=>({useFormCampaigns:()=>({data:mock.data,send:mock.send,busy:false,uncertain:false})}));
vi.mock('@/hooks/useColors',()=>({useColors:()=>({primary:'#08b5d5',text:'#ececec'})}));
vi.mock('react-i18next',()=>({useTranslation:()=>({t:(key:string)=>key.split('.').reduce((value:any,k)=>value?.[k],en)??key})}));
vi.mock('react-native',()=>({View:({children}:any)=><div>{children}</div>,Text:({children}:any)=><span>{children}</span>,ScrollView:({children}:any)=><div>{children}</div>,Share:{share:vi.fn()}}));
vi.mock('../ProfileMiniCardButton',()=>({default:({children,onPress,disabled}:any)=><button disabled={disabled} onClick={onPress}>{children}</button>}));
vi.mock('./WorkHubIcon',()=>({default:()=>null}));
vi.mock('./FormCampaignEditor',()=>({default:()=>null}));
import Progress from './FormCampaignProgress';
afterEach(()=>{cleanup();mock.send.mockReset();});
function setup(status='published'){
 mock.data={config:{kind:'acknowledgement',title:'Safety policy',anonymous:false},state:{status,version:4},counts:{responded:1,eligible:2,pending:1,overdue:1,excluded:0},receipts:[{instanceId:'signed',name:'Signed worker',excluded:false,submittedAt:'2026-12-01T12:00:00Z',late:false,acceptanceDueAt:'2026-12-02T12:00:00Z'},{instanceId:'pending',name:'Pending worker',excluded:false,submittedAt:null,overdue:true,late:false}],briefings:[],totals:null};
 mock.send.mockResolvedValue({resource:{audienceCount:2}});
}
it('opening policy receipts neither archives nor publishes and retains individual compliance states',async()=>{
 setup();const deleted=vi.fn();render(<Progress policyView campaignId="policy" onDeleted={deleted}/>);
 expect(screen.getByText('Signed worker')).toBeTruthy();expect(screen.getByText('Signed')).toBeTruthy();expect(screen.getByText('Overdue · Unsigned')).toBeTruthy();expect(mock.send).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'Archive'}));
 await waitFor(()=>expect(mock.send).toHaveBeenCalledWith('/api/work-hub/form-campaigns/policy/archive',{},4));expect(deleted).toHaveBeenCalledTimes(1);
});
it('publishes a draft only through the explicit Save & Publish action with its version',async()=>{
 setup('draft');render(<Progress policyView campaignId="policy" onEdit={vi.fn()}/>);
 expect(mock.send).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button',{name:'Save & Publish'}));
 await waitFor(()=>expect(mock.send).toHaveBeenCalledWith('/api/work-hub/form-campaigns/policy/publish',{},4));
});
