import type {useAuth} from '@/hooks/use-auth';
type AuthUser = NonNullable<ReturnType<typeof useAuth>['user']>;
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {beforeEach,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({request:vi.fn(),user:{userId:1,vendorId:7,partnerId:null,role:'vendor',displayName:'Synthetic admin',vendorPeopleId:null,vendorRole:null,preferredLanguage:null,activeMembershipId:2,availableMemberships:[{id:2,role:'admin',orgType:'vendor',orgId:7,orgName:'Synthetic company',orgLogoUrl:null,vendorPeopleId:null}],requiresContextChoice:false,mustChangePassword:false} satisfies AuthUser}));
vi.mock('@/hooks/use-auth',()=>({useAuth:()=>({user:mocks.user})}));
vi.mock('@/lib/work-hub-client',()=>({workHubRequest:mocks.request,createWorkHubOperationId:()=> '17795fa1-bb5f-4abc-a5f8-7e9b33a0ea02'}));
vi.mock('@/components/png-pill-rollover',()=>({PngPillButton:({children,color,...props}:any)=><button {...props}>{children}</button>}));
import CompanyTranscriptionPolicy from './company-transcription-policy';
beforeEach(()=>{mocks.user.userId=1;mocks.request.mockReset();});
it('reviews then confirms and reads back the saved company policy',async()=>{
 mocks.request.mockResolvedValueOnce({policy:null,available:true}).mockResolvedValueOnce({policy:{enabled:true,version:1},available:true}).mockResolvedValueOnce({policy:{enabled:true,version:1,verifiedByUserId:1,effectiveAt:'2026-01-01'},available:true});
 render(<CompanyTranscriptionPolicy vendorId={7}/>);
 fireEvent.click(await screen.findByRole('button',{name:'Enable company transcription'}));
 expect(mocks.request).toHaveBeenCalledTimes(1);
 expect(screen.getAllByText(/all company employees/).length).toBeGreaterThan(0);
 fireEvent.click(screen.getByRole('button',{name:'Confirm company policy'}));
 await screen.findByText('Company policy saved and verified.');
 expect(mocks.request).toHaveBeenNthCalledWith(2,'/calls/transcription-policy',expect.objectContaining({method:'PUT',body:JSON.stringify({enabled:true,expectedVersion:0,operationId:'17795fa1-bb5f-4abc-a5f8-7e9b33a0ea02'})}));
 expect(mocks.request).toHaveBeenCalledTimes(3);
});
it('does not claim success when readback differs',async()=>{
 mocks.request.mockResolvedValueOnce({policy:null,available:true}).mockResolvedValueOnce({policy:{enabled:true,version:1},available:true}).mockResolvedValueOnce({policy:{enabled:false,version:2},available:true});
 render(<CompanyTranscriptionPolicy vendorId={7}/>);fireEvent.click(await screen.findByRole('button',{name:'Enable company transcription'}));fireEvent.click(screen.getByRole('button',{name:'Confirm company policy'}));
 await screen.findByText('Could not verify the saved policy. Refresh before retrying.');expect(screen.queryByText('Company policy saved and verified.')).toBeNull();
});
it('never queries or exposes controls for another company',()=>{render(<CompanyTranscriptionPolicy vendorId={8}/>);expect(mocks.request).not.toHaveBeenCalled();expect(screen.queryByRole('button')).toBeNull();});

it('refreshes company policy when the authenticated account changes',async()=>{
 mocks.request.mockResolvedValue({policy:null,available:true});
 const view=render(<CompanyTranscriptionPolicy vendorId={7}/>);
 await waitFor(()=>expect(mocks.request).toHaveBeenCalledTimes(1));
 mocks.user.userId=2;view.rerender(<CompanyTranscriptionPolicy vendorId={7}/>);
 await waitFor(()=>expect(mocks.request).toHaveBeenCalledTimes(2));
});
